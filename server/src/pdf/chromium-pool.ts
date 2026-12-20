/**
 * One shared headless Chromium (plan 19a, 5.6). Launched lazily, with a limit
 * on renders at once and a bounded queue; every render gets its own browser
 * context with network blocked and, unless asked, JavaScript off. A crashed or
 * hung browser is dropped and replaced; the browser is recycled after a number
 * of renders and closed when idle. Logs carry ids, durations and reason codes
 * only, never HTML, text or names.
 */
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { createRequire } from 'node:module';
import type { Browser, BrowserContext, Page } from 'puppeteer';
import {
  PDF_BROWSER_IDLE_CLOSE_MS,
  PDF_BROWSER_KILL_AFTER_MS,
  PDF_BROWSER_LAUNCH_TIMEOUT_MS,
  PDF_BROWSER_RECYCLE_AFTER,
  PDF_BROWSER_WARMUP_MS,
  PDF_MAX_CONCURRENT_RENDERS,
  PDF_QUEUE_MAX,
  PDF_QUEUE_WAIT_MS,
  PDF_RENDER_TIMEOUT_MS,
  PDF_SHUTDOWN_WAIT_MS,
} from '../common/constants';
import { PdfBusyError, PdfRenderError } from './pdf.errors';

/** Puppeteer is loaded on first use, through Node's own require, so Jest specs never load it. */
export type PuppeteerLoader = () => {
  launch(options: Record<string, unknown>): Promise<Browser>;
};
export const PUPPETEER_LOADER = Symbol('PUPPETEER_LOADER');
export const POOL_CONFIG = Symbol('POOL_CONFIG');

export type PoolConfig = {
  maxConcurrent: number;
  queueMax: number;
  queueWaitMs: number;
  renderTimeoutMs: number;
  launchTimeoutMs: number;
  recycleAfter: number;
  idleCloseMs: number;
  warmupMs: number;
  killAfterMs: number;
  shutdownWaitMs: number;
};

export const DEFAULT_POOL_CONFIG: PoolConfig = {
  maxConcurrent: PDF_MAX_CONCURRENT_RENDERS,
  queueMax: PDF_QUEUE_MAX,
  queueWaitMs: PDF_QUEUE_WAIT_MS,
  renderTimeoutMs: PDF_RENDER_TIMEOUT_MS,
  launchTimeoutMs: PDF_BROWSER_LAUNCH_TIMEOUT_MS,
  recycleAfter: PDF_BROWSER_RECYCLE_AFTER,
  idleCloseMs: PDF_BROWSER_IDLE_CLOSE_MS,
  warmupMs: PDF_BROWSER_WARMUP_MS,
  killAfterMs: PDF_BROWSER_KILL_AFTER_MS,
  shutdownWaitMs: PDF_SHUTDOWN_WAIT_MS,
};

const nodeRequire = createRequire(__filename);
export const realPuppeteerLoader: PuppeteerLoader = () =>
  nodeRequire('puppeteer') as ReturnType<PuppeteerLoader>;

export type PageOptions = {
  /** Only the image check turns it on; it needs `evaluate`. Our own markup, no script in it. */
  javaScript?: boolean;
};

function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

class RenderTimeout extends Error {
  constructor() {
    super('render timeout');
    this.name = 'RenderTimeout';
  }
}

const CLOSED_PATTERN =
  /target closed|session closed|connection closed|browser has disconnected|browser is closed|detached/i;

/** A failure that says the browser or its page went away mid-render. */
function isClosedFailure(error: unknown): boolean {
  if (error instanceof PdfBusyError || error instanceof RenderTimeout) {
    return false;
  }
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'TargetCloseError' ||
    error.name === 'ConnectionClosedError' ||
    CLOSED_PATTERN.test(error.message)
  );
}

function reasonOf(error: unknown): string {
  if (error instanceof RenderTimeout) return 'timeout';
  if (error instanceof PdfBusyError) return 'busy';
  if (error instanceof PdfRenderError) return error.reason;
  if (isClosedFailure(error)) return 'browser_closed';
  if (error instanceof Error && error.name !== 'Error') {
    return error.name.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'error';
  }
  return 'error';
}

type Waiter = {
  resolve: () => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

@Injectable()
export class ChromiumPool implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChromiumPool.name);
  private readonly config: PoolConfig;
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;
  private running = 0;
  private rendered = 0;
  private closing = false;
  private readonly waiters: Waiter[] = [];
  private idleTimer: NodeJS.Timeout | null = null;
  private warmupTimer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(PUPPETEER_LOADER) private readonly load: PuppeteerLoader,
    @Inject(POOL_CONFIG) config: Partial<PoolConfig> | null,
  ) {
    this.config = { ...DEFAULT_POOL_CONFIG, ...(config ?? {}) };
  }

  /** One launch shortly after start, so a missing browser shows in the log early. */
  onModuleInit(): void {
    if (isTestRun()) return;
    this.warmupTimer = setTimeout(() => {
      void this.warmUp();
    }, this.config.warmupMs);
    this.warmupTimer.unref();
  }

  private async warmUp(): Promise<void> {
    try {
      await this.getBrowser();
      this.logger.log('[pdf:browser] ready');
      this.armIdleClose();
    } catch (error) {
      this.logger.error(
        `[pdf:browser] launch failed reason=${reasonOf(error)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.closing = true;
    if (this.warmupTimer !== null) clearTimeout(this.warmupTimer);
    this.clearIdle();
    for (const waiter of this.waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(new PdfRenderError('shutting_down'));
    }
    const deadline = Date.now() + this.config.shutdownWaitMs;
    while (this.running > 0 && Date.now() < deadline) {
      await new Promise<void>((done) => setTimeout(done, 50));
    }
    await this.closeBrowser();
  }

  /**
   * Runs `job` on a fresh page of a fresh browser context and returns its
   * result. Throws `PdfBusyError` when the queue is full or the wait is too
   * long, and `PdfRenderError` for any other failure.
   */
  async withPage<T>(
    job: (page: Page) => Promise<T>,
    options: PageOptions = {},
  ): Promise<T> {
    if (this.closing) throw new PdfRenderError('shutting_down');
    await this.acquire();
    const started = Date.now();
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          const result = await this.runOnce(job, options);
          this.rendered += 1;
          this.logger.log(`[pdf:render] ok ms=${Date.now() - started}`);
          return result;
        } catch (error) {
          if (attempt === 0 && isClosedFailure(error)) {
            this.logger.warn('[pdf:render] browser closed, retrying once');
            if (this.browser?.connected === false) this.dropBrowser();
            continue;
          }
          const reason = reasonOf(error);
          this.logger.error(
            `[pdf:render] failed reason=${reason} ms=${Date.now() - started}`,
          );
          if (error instanceof PdfRenderError) throw error;
          throw new PdfRenderError(reason);
        }
      }
    } finally {
      this.release();
      this.afterRender();
    }
  }

  // --- the queue ---------------------------------------------------------------

  private acquire(): Promise<void> {
    if (this.running < this.config.maxConcurrent) {
      this.running += 1;
      return Promise.resolve();
    }
    if (this.waiters.length >= this.config.queueMax) {
      return Promise.reject(new PdfBusyError());
    }
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = this.waiters.indexOf(waiter);
          if (index >= 0) this.waiters.splice(index, 1);
          reject(new PdfBusyError());
        }, this.config.queueWaitMs),
      };
      this.waiters.push(waiter);
    });
  }

  private release(): void {
    this.running -= 1;
    const next = this.waiters.shift();
    if (next !== undefined) {
      clearTimeout(next.timer);
      this.running += 1;
      next.resolve();
    }
  }

  /** Recycles a worn browser and arms the idle close, only when nothing runs. */
  private afterRender(): void {
    if (this.running > 0 || this.waiters.length > 0) return;
    if (this.rendered >= this.config.recycleAfter) {
      void this.closeBrowser();
      return;
    }
    this.armIdleClose();
  }

  private armIdleClose(): void {
    this.clearIdle();
    if (this.browser === null) return;
    this.idleTimer = setTimeout(() => {
      if (this.running === 0) void this.closeBrowser();
    }, this.config.idleCloseMs);
    this.idleTimer.unref();
  }

  private clearIdle(): void {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  // --- the browser ---------------------------------------------------------------

  private getBrowser(): Promise<Browser> {
    this.clearIdle();
    if (this.browser !== null) return Promise.resolve(this.browser);
    this.launching ??= this.launch().finally(() => {
      this.launching = null;
    });
    return this.launching;
  }

  private async launch(): Promise<Browser> {
    const args = [
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--mute-audio',
      '--font-render-hinting=none',
      '--disable-dev-shm-usage',
      // No network even if a request slipped past interception.
      '--proxy-server=http://127.0.0.1:9',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      ...(process.env.PDF_CHROMIUM_NO_SANDBOX === 'true'
        ? ['--no-sandbox', '--disable-setuid-sandbox']
        : []),
    ];
    const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
    const browser = await this.load().launch({
      headless: true,
      args,
      timeout: this.config.launchTimeoutMs,
      ...(executablePath === undefined || executablePath.trim() === ''
        ? {}
        : { executablePath }),
    });
    browser.on('disconnected', () => {
      if (this.browser === browser) {
        this.browser = null;
        this.logger.warn('[pdf:browser] disconnected');
      }
    });
    this.browser = browser;
    this.rendered = 0;
    return browser;
  }

  private async closeBrowser(): Promise<void> {
    const browser = this.browser;
    this.browser = null;
    this.rendered = 0;
    this.clearIdle();
    if (browser === null) return;
    try {
      await this.within(browser.close(), this.config.killAfterMs);
    } catch {
      this.kill(browser);
    }
  }

  /** Drops a broken browser and kills what is left of it. */
  private dropBrowser(): void {
    const browser = this.browser;
    this.browser = null;
    this.rendered = 0;
    if (browser === null) return;
    this.kill(browser);
  }

  private kill(browser: Browser): void {
    try {
      browser.process()?.kill('SIGKILL');
    } catch {
      // Already gone.
    }
    void Promise.resolve(browser.close()).catch(() => undefined);
  }

  /** The promise's value, or a timeout error. The loser keeps running unobserved. */
  private within<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new RenderTimeout()), ms);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error instanceof Error ? error : new Error('render failed'));
        },
      );
    });
  }

  // --- one render ---------------------------------------------------------------

  private async runOnce<T>(
    job: (page: Page) => Promise<T>,
    options: PageOptions,
  ): Promise<T> {
    let browser: Browser;
    try {
      browser = await this.getBrowser();
    } catch (error) {
      throw new PdfRenderError(
        error instanceof Error && error.name === 'RenderTimeout'
          ? 'launch_timeout'
          : 'launch_failed',
      );
    }
    let context: BrowserContext | null = null;
    try {
      context = await browser.createBrowserContext();
      const page = await context.newPage();
      await page.setJavaScriptEnabled(options.javaScript === true);
      await page.setRequestInterception(true);
      let blocked = 0;
      page.on('request', (request) => {
        if (request.url().startsWith('data:')) {
          void request.continue().catch(() => undefined);
        } else {
          blocked += 1;
          void request.abort().catch(() => undefined);
        }
      });
      await page.emulateMediaType('print');
      const outcome = this.within(job(page), this.config.renderTimeoutMs);
      // A job that outlives its timeout must not become an unhandled rejection.
      outcome.catch(() => undefined);
      const result = await outcome;
      if (blocked > 0) {
        this.logger.warn(`[pdf:render] blocked requests=${blocked}`);
      }
      return result;
    } finally {
      if (context !== null) await this.closeContext(browser, context);
    }
  }

  /** Closes the context; a close that hangs kills the whole browser. */
  private async closeContext(
    browser: Browser,
    context: BrowserContext,
  ): Promise<void> {
    try {
      await this.within(context.close(), this.config.killAfterMs);
    } catch {
      this.logger.warn('[pdf:render] context did not close, killing browser');
      if (this.browser === browser) this.browser = null;
      this.kill(browser);
    }
  }
}
