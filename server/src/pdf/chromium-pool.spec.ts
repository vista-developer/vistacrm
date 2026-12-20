/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { Logger } from '@nestjs/common';
import {
  ChromiumPool,
  type PoolConfig,
  type PuppeteerLoader,
} from './chromium-pool';
import { PdfBusyError, PdfRenderError } from './pdf.errors';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

type Fake = ReturnType<typeof makeFake>;

/** A fake puppeteer: records launches, contexts, pages and what was set on them. */
function makeFake(
  options: {
    launchFails?: boolean;
    launchDelay?: number;
  } = {},
) {
  const state = {
    launches: [] as Record<string, unknown>[],
    browsers: [] as any[],
    contexts: [] as any[],
    pages: [] as any[],
  };
  const loader: PuppeteerLoader = () => ({
    launch: async (launchOptions: Record<string, unknown>) => {
      state.launches.push(launchOptions);
      if (options.launchDelay) {
        await new Promise((resolve) =>
          setTimeout(resolve, options.launchDelay),
        );
      }
      if (options.launchFails) throw new Error('no chrome');
      const listeners: Record<string, () => void> = {};
      const browser: any = {
        closed: false,
        killed: false,
        connected: true,
        on: (event: string, listener: () => void) => {
          listeners[event] = listener;
        },
        emit: (event: string) => listeners[event]?.(),
        process: () => ({
          kill: () => {
            browser.killed = true;
          },
        }),
        close: () => {
          browser.closed = true;
          return Promise.resolve();
        },
        createBrowserContext: () => {
          const context: any = {
            closed: false,
            hangOnClose: false,
            close: () =>
              context.hangOnClose
                ? new Promise<void>(() => undefined)
                : ((context.closed = true), Promise.resolve()),
            newPage: () => {
              const page: any = {
                js: undefined as boolean | undefined,
                interception: false,
                media: undefined as string | undefined,
                handlers: {} as Record<string, (request: any) => void>,
                setJavaScriptEnabled: (on: boolean) => {
                  page.js = on;
                  return Promise.resolve();
                },
                setRequestInterception: (on: boolean) => {
                  page.interception = on;
                  return Promise.resolve();
                },
                emulateMediaType: (media: string) => {
                  page.media = media;
                  return Promise.resolve();
                },
                on: (event: string, handler: (request: any) => void) => {
                  page.handlers[event] = handler;
                },
              };
              state.pages.push(page);
              return Promise.resolve(page);
            },
          };
          state.contexts.push(context);
          return Promise.resolve(context);
        },
      };
      state.browsers.push(browser);
      return browser;
    },
  });
  return { loader, state };
}

const FAST: Partial<PoolConfig> = {
  maxConcurrent: 2,
  queueMax: 2,
  queueWaitMs: 200,
  renderTimeoutMs: 300,
  launchTimeoutMs: 1000,
  recycleAfter: 3,
  idleCloseMs: 60_000,
  killAfterMs: 100,
  shutdownWaitMs: 200,
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function pool(fake: Fake, config: Partial<PoolConfig> = {}): ChromiumPool {
  return new ChromiumPool(fake.loader, { ...FAST, ...config });
}

describe('ChromiumPool: launching', () => {
  it('launches lazily, once, for concurrent first renders, with the hardening flags', async () => {
    const fake = makeFake({ launchDelay: 20 });
    const p = pool(fake);
    expect(fake.state.launches).toHaveLength(0);
    await Promise.all([
      p.withPage(() => Promise.resolve(1)),
      p.withPage(() => Promise.resolve(2)),
    ]);
    expect(fake.state.launches).toHaveLength(1);
    const launch = fake.state.launches[0] as any;
    expect(launch.headless).toBe(true);
    expect(launch.args).toEqual(
      expect.arrayContaining([
        '--proxy-server=http://127.0.0.1:9',
        '--host-resolver-rules=MAP * ~NOTFOUND',
      ]),
    );
    expect(launch.args).not.toContain('--no-sandbox');
    await p.onModuleDestroy();
  });

  it('adds the no-sandbox flags only when asked by the environment', async () => {
    process.env.PDF_CHROMIUM_NO_SANDBOX = 'true';
    process.env.PUPPETEER_EXECUTABLE_PATH = '/usr/bin/chromium';
    try {
      const fake = makeFake();
      const p = pool(fake);
      await p.withPage(() => Promise.resolve(1));
      const launch = fake.state.launches[0] as any;
      expect(launch.args).toEqual(
        expect.arrayContaining(['--no-sandbox', '--disable-setuid-sandbox']),
      );
      expect(launch.executablePath).toBe('/usr/bin/chromium');
      await p.onModuleDestroy();
    } finally {
      delete process.env.PDF_CHROMIUM_NO_SANDBOX;
      delete process.env.PUPPETEER_EXECUTABLE_PATH;
    }
  });

  it('gives 503 "could not be made" when the browser cannot start, and tries again next time', async () => {
    const fake = makeFake({ launchFails: true });
    const p = pool(fake);
    const error = await p
      .withPage(() => Promise.resolve(1))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfRenderError);
    expect((error as PdfRenderError).getStatus()).toBe(503);
    expect((error as PdfRenderError).message).toBe(
      'The PDF could not be made right now. Nothing was changed. Try again in a minute',
    );
    await p.withPage(() => Promise.resolve(1)).catch(() => undefined);
    expect(fake.state.launches).toHaveLength(2);
    await p.onModuleDestroy();
  });
});

describe('ChromiumPool: one render', () => {
  it('uses a fresh context and page, JavaScript off, interception on, print media', async () => {
    const fake = makeFake();
    const p = pool(fake);
    await p.withPage(() => Promise.resolve(1));
    await p.withPage(() => Promise.resolve(2));
    expect(fake.state.contexts).toHaveLength(2);
    for (const page of fake.state.pages) {
      expect(page.js).toBe(false);
      expect(page.interception).toBe(true);
      expect(page.media).toBe('print');
    }
    expect(fake.state.contexts.every((c) => c.closed)).toBe(true);
    await p.onModuleDestroy();
  });

  it('turns JavaScript on only when the job asks for it', async () => {
    const fake = makeFake();
    const p = pool(fake);
    await p.withPage(() => Promise.resolve(1), { javaScript: true });
    expect(fake.state.pages[0].js).toBe(true);
    await p.onModuleDestroy();
  });

  it('lets data: requests through and aborts every other request', async () => {
    const fake = makeFake();
    const p = pool(fake);
    const requests = [
      {
        url: () => 'data:image/png;base64,AA',
        continue: jest.fn(() => Promise.resolve()),
        abort: jest.fn(() => Promise.resolve()),
      },
      {
        url: () => 'https://example.com/x.png',
        continue: jest.fn(() => Promise.resolve()),
        abort: jest.fn(() => Promise.resolve()),
      },
      {
        url: () => 'http://169.254.169.254/latest',
        continue: jest.fn(() => Promise.resolve()),
        abort: jest.fn(() => Promise.resolve()),
      },
      {
        url: () => 'file:///etc/passwd',
        continue: jest.fn(() => Promise.resolve()),
        abort: jest.fn(() => Promise.resolve()),
      },
    ];
    await p.withPage((page: any) => {
      for (const request of requests) page.handlers['request'](request);
      return Promise.resolve();
    });
    expect(requests[0]?.continue).toHaveBeenCalled();
    expect(requests[0]?.abort).not.toHaveBeenCalled();
    for (const request of requests.slice(1)) {
      expect(request.abort).toHaveBeenCalled();
      expect(request.continue).not.toHaveBeenCalled();
    }
    await p.onModuleDestroy();
  });

  it('returns the job result', async () => {
    const fake = makeFake();
    const p = pool(fake);
    await expect(p.withPage(() => Promise.resolve('pdf'))).resolves.toBe('pdf');
    await p.onModuleDestroy();
  });

  it('turns any job failure into a 503 with a reason code only, never the original text', async () => {
    const fake = makeFake();
    const p = pool(fake);
    const error = await p
      .withPage(() =>
        Promise.reject(new Error('secret client name Acme in the html')),
      )
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfRenderError);
    expect(
      JSON.stringify((error as PdfRenderError).getResponse()),
    ).not.toContain('Acme');
    await p.onModuleDestroy();
  });
});

describe('ChromiumPool: timeouts and crashes', () => {
  it('times out a hung render, closes only its context and keeps the browser for the next render', async () => {
    const fake = makeFake();
    const p = pool(fake, { renderTimeoutMs: 40 });
    const error = await p
      .withPage(() => new Promise<never>(() => undefined))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfRenderError);
    expect((error as PdfRenderError).reason).toBe('timeout');
    expect(fake.state.browsers[0].killed).toBe(false);
    expect(fake.state.contexts[0].closed).toBe(true);
    await p.withPage(() => Promise.resolve(1));
    expect(fake.state.launches).toHaveLength(1);
    await p.onModuleDestroy();
  });

  it('retries once on a closed browser with a new one, and succeeds', async () => {
    const fake = makeFake();
    const p = pool(fake);
    let calls = 0;
    const result = await p.withPage(() => {
      calls += 1;
      if (calls === 1) {
        fake.state.browsers[0].connected = false;
        const error = new Error('Protocol error: Target closed');
        error.name = 'TargetCloseError';
        return Promise.reject(error);
      }
      return Promise.resolve('ok');
    });
    expect(result).toBe('ok');
    expect(calls).toBe(2);
    expect(fake.state.launches).toHaveLength(2);
    expect(fake.state.browsers[0].killed).toBe(true);
    await p.onModuleDestroy();
  });

  it('gives 503 when the browser closes on the retry too (no endless loop)', async () => {
    const fake = makeFake();
    const p = pool(fake);
    let calls = 0;
    const error = await p
      .withPage(() => {
        calls += 1;
        return Promise.reject(new Error('Session closed'));
      })
      .catch((e: unknown) => e);
    expect(calls).toBe(2);
    expect(error).toBeInstanceOf(PdfRenderError);
    await p.onModuleDestroy();
  });

  it('replaces the browser after a disconnect', async () => {
    const fake = makeFake();
    const p = pool(fake);
    await p.withPage(() => Promise.resolve(1));
    fake.state.browsers[0].emit('disconnected');
    await p.withPage(() => Promise.resolve(2));
    expect(fake.state.launches).toHaveLength(2);
    await p.onModuleDestroy();
  });

  it('kills the whole browser when a context will not close', async () => {
    const fake = makeFake();
    const p = pool(fake);
    await p.withPage((page: any) => {
      void page;
      fake.state.contexts[0].hangOnClose = true;
      return Promise.resolve(1);
    });
    expect(fake.state.browsers[0].killed).toBe(true);
    await p.withPage(() => Promise.resolve(2));
    expect(fake.state.launches).toHaveLength(2);
    await p.onModuleDestroy();
  });

  it('recycles the browser after the configured number of renders', async () => {
    const fake = makeFake();
    const p = pool(fake, { recycleAfter: 3 });
    for (let i = 0; i < 3; i += 1) await p.withPage(() => Promise.resolve(i));
    await delay(10);
    expect(fake.state.browsers[0].closed).toBe(true);
    await p.withPage(() => Promise.resolve(4));
    expect(fake.state.launches).toHaveLength(2);
    await p.onModuleDestroy();
  });
});

describe('ChromiumPool: the queue', () => {
  it('runs at most maxConcurrent renders at once and the rest wait', async () => {
    const fake = makeFake();
    const p = pool(fake, {
      maxConcurrent: 2,
      queueMax: 5,
      queueWaitMs: 2000,
      renderTimeoutMs: 2000,
    });
    let active = 0;
    let peak = 0;
    const job = async (): Promise<void> => {
      active += 1;
      peak = Math.max(peak, active);
      await delay(30);
      active -= 1;
    };
    await Promise.all(Array.from({ length: 6 }, () => p.withPage(job)));
    expect(peak).toBe(2);
    await p.onModuleDestroy();
  });

  it('refuses with 503 "busy" when the queue is full', async () => {
    const fake = makeFake();
    const p = pool(fake, {
      maxConcurrent: 1,
      queueMax: 1,
      queueWaitMs: 2000,
      renderTimeoutMs: 2000,
    });
    const slow = (): Promise<void> => delay(80);
    const first = p.withPage(slow);
    await delay(5);
    const second = p.withPage(slow);
    await delay(5);
    const third = await p.withPage(slow).catch((e: unknown) => e);
    expect(third).toBeInstanceOf(PdfBusyError);
    expect((third as PdfBusyError).getStatus()).toBe(503);
    expect((third as PdfBusyError).message).toBe(
      'PDFs are busy right now. Try again in a minute',
    );
    await Promise.all([first, second]);
    await p.onModuleDestroy();
  });

  it('refuses with "busy" a render that waited too long, and frees its place', async () => {
    const fake = makeFake();
    const p = pool(fake, {
      maxConcurrent: 1,
      queueMax: 3,
      queueWaitMs: 30,
      renderTimeoutMs: 2000,
    });
    const first = p.withPage(() => delay(120));
    await delay(5);
    const waited = await p
      .withPage(() => Promise.resolve(1))
      .catch((e: unknown) => e);
    expect(waited).toBeInstanceOf(PdfBusyError);
    await first;
    await expect(p.withPage(() => Promise.resolve(2))).resolves.toBe(2);
    await p.onModuleDestroy();
  });

  it('runs a failed render and still releases its place', async () => {
    const fake = makeFake();
    const p = pool(fake, { maxConcurrent: 1 });
    await p
      .withPage(() => Promise.reject(new Error('x')))
      .catch(() => undefined);
    await expect(p.withPage(() => Promise.resolve(2))).resolves.toBe(2);
    await p.onModuleDestroy();
  });
});

describe('ChromiumPool: shutdown', () => {
  it('waits for a running render, closes the browser, and refuses new renders', async () => {
    const fake = makeFake();
    const p = pool(fake, { renderTimeoutMs: 2000, shutdownWaitMs: 1000 });
    const running = p.withPage(() => delay(60).then(() => 'done'));
    await delay(10);
    await p.onModuleDestroy();
    await expect(running).resolves.toBe('done');
    expect(fake.state.browsers[0].closed).toBe(true);
    await expect(p.withPage(() => Promise.resolve(1))).rejects.toBeInstanceOf(
      PdfRenderError,
    );
  });

  it('does not hang when nothing was ever launched', async () => {
    const fake = makeFake();
    const p = pool(fake);
    await expect(p.onModuleDestroy()).resolves.toBeUndefined();
    expect(fake.state.launches).toHaveLength(0);
  });

  it('does not start the warm-up timer in a test run', () => {
    const fake = makeFake();
    const p = pool(fake, { warmupMs: 1 });
    p.onModuleInit();
    return delay(20).then(() => expect(fake.state.launches).toHaveLength(0));
  });
});

describe('ChromiumPool: slots and idle (added by the 19a test pass)', () => {
  it('a timed-out render frees its slot: a queued render runs on the same browser', async () => {
    const fake = makeFake();
    const p = pool(fake, {
      maxConcurrent: 1,
      queueMax: 2,
      queueWaitMs: 2000,
      renderTimeoutMs: 40,
    });
    const hung = p
      .withPage(() => new Promise<never>(() => undefined))
      .catch((e: unknown) => e);
    const next = p.withPage(() => Promise.resolve('second'));
    expect(await hung).toBeInstanceOf(PdfRenderError);
    await expect(next).resolves.toBe('second');
    expect(fake.state.launches).toHaveLength(1);
    expect(fake.state.browsers[0].killed).toBe(false);
    await p.onModuleDestroy();
  });

  it('a failed render does not use up the slot for ever (ten failures with one slot)', async () => {
    const fake = makeFake();
    const p = pool(fake, { maxConcurrent: 1, queueMax: 0 });
    for (let i = 0; i < 10; i += 1) {
      await p
        .withPage(() => Promise.reject(new Error('x')))
        .catch(() => undefined);
    }
    await expect(p.withPage(() => Promise.resolve(1))).resolves.toBe(1);
    await p.onModuleDestroy();
  });

  it('closes an idle browser after idleCloseMs and launches a new one on demand', async () => {
    const fake = makeFake();
    const p = pool(fake, { idleCloseMs: 30 });
    await p.withPage(() => Promise.resolve(1));
    await delay(120);
    expect(fake.state.browsers[0].closed).toBe(true);
    await p.withPage(() => Promise.resolve(2));
    expect(fake.state.launches).toHaveLength(2);
    await p.onModuleDestroy();
  });

  it('does not close the browser while a render is running', async () => {
    const fake = makeFake();
    const p = pool(fake, { idleCloseMs: 20, renderTimeoutMs: 1000 });
    await p.withPage(async () => {
      await delay(100);
    });
    expect(fake.state.browsers[0].closed).toBe(false);
    await p.onModuleDestroy();
  });
});
