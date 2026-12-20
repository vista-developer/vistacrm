/**
 * A fake puppeteer for DB tests (plan 19a). It stands in for PUPPETEER_LOADER,
 * so the real ChromiumPool, PdfService and HTML renderer run, but no browser
 * starts. Every `setContent` call is recorded, so a test can read the exact
 * HTML that was printed. PDFs are tiny fake documents that start with `%PDF-`
 * and carry a render counter, so two renders never give equal bytes.
 */
export type FakeRender = { html: string; javaScript: boolean };

export class FakeChromium {
  renders: FakeRender[] = [];
  launches = 0;
  /** When set, the next `pdf()` calls reject with this error (then it clears). */
  failPdf: Error | null = null;
  /** When set, `pdf()` waits for this promise first. */
  gate: Promise<void> | null = null;
  /** Natural width the image probe reports; 0 means "cannot decode". */
  imageWidth = 10;
  /** Size of the fake PDF, to test the 15 MB limit. */
  pdfBytes = 0;

  /** The HTML of the most recent document render (not an image probe). */
  lastHtml(): string {
    const docs = this.renders.filter((r) => !r.javaScript);
    return docs[docs.length - 1]?.html ?? '';
  }

  documentRenders(): FakeRender[] {
    return this.renders.filter((r) => !r.javaScript);
  }

  readonly loader = () => ({
    launch: () => {
      this.launches += 1;
      return Promise.resolve(this.browser());
    },
  });

  private browser(): unknown {
    return {
      on: () => undefined,
      process: () => null,
      close: () => Promise.resolve(),
      createBrowserContext: () =>
        Promise.resolve({
          close: () => Promise.resolve(),
          newPage: () => Promise.resolve(this.page()),
        }),
    };
  }

  private page(): unknown {
    let html = '';
    let javaScript = false;
    return {
      setJavaScriptEnabled: (on: boolean) => {
        javaScript = on;
        return Promise.resolve();
      },
      setRequestInterception: () => Promise.resolve(),
      on: () => undefined,
      emulateMediaType: () => Promise.resolve(),
      setContent: (content: string) => {
        html = content;
        this.renders.push({ html, javaScript });
        return Promise.resolve();
      },
      evaluate: () => Promise.resolve(this.imageWidth),
      pdf: async () => {
        if (this.gate) await this.gate;
        if (this.failPdf) {
          const error = this.failPdf;
          this.failPdf = null;
          throw error;
        }
        const head = Buffer.from(
          `%PDF-1.4\n% fake render ${this.renders.length}\n`,
        );
        return this.pdfBytes > head.length
          ? Buffer.concat([head, Buffer.alloc(this.pdfBytes - head.length, 32)])
          : head;
      },
    };
  }
}
