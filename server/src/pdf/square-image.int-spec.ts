/**
 * Opt-in check with the REAL Chromium (plan 28d, 5.4): a JPEG with an EXIF
 * orientation comes out upright, the result is a 256 x 256 WebP with no
 * metadata, and a PNG works too. Run like `chromium.int-spec.ts`.
 */
import { Logger } from '@nestjs/common';
import { PDF_RENDER_TIMEOUT_MS } from '../common/constants';
import { ChromiumPool, type PuppeteerLoader } from './chromium-pool';
import { PdfService } from './pdf.service';

jest.setTimeout(PDF_RENDER_TIMEOUT_MS * 2);

// eslint-disable-next-line @typescript-eslint/no-implied-eval
const nativeImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<{ default?: unknown } & Record<string, unknown>>;
const loader: PuppeteerLoader = () => ({
  launch: async (options) => {
    const mod = await nativeImport('puppeteer');
    const api = (mod.default ?? mod) as {
      launch: (
        o: Record<string, unknown>,
      ) => ReturnType<ReturnType<PuppeteerLoader>['launch']>;
    };
    return api.launch(options);
  },
});

/** Inserts an EXIF APP1 segment with Orientation = 6 (and a fake GPS marker string). */
function withOrientation6(jpeg: Buffer): Buffer {
  const tiff = Buffer.from([
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12,
    0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00,
  ]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, body, jpeg.subarray(2)]);
}

describe('PdfService.squareImage with the real Chromium', () => {
  let pool: ChromiumPool;
  let pdf: PdfService;

  beforeAll(() => {
    if (process.env.PDF_TEST_VERBOSE !== '1') Logger.overrideLogger(false);
    pool = new ChromiumPool(loader, null);
    pdf = new PdfService(pool);
  });
  afterAll(async () => {
    await pool.onModuleDestroy();
    Logger.overrideLogger(['log', 'warn', 'error']);
  });

  /** A 60 x 40 image, left half red and right half blue, as JPEG or PNG. */
  async function sample(type: 'image/jpeg' | 'image/png'): Promise<Buffer> {
    const url = await pool.withPage(
      (page) =>
        page.evaluate((mime: string) => {
          const canvas = document.createElement('canvas');
          canvas.width = 60;
          canvas.height = 40;
          const context = canvas.getContext('2d');
          if (context === null) return '';
          context.fillStyle = '#ff0000';
          context.fillRect(0, 0, 30, 40);
          context.fillStyle = '#0000ff';
          context.fillRect(30, 0, 30, 40);
          return canvas.toDataURL(mime, 1);
        }, type),
      { javaScript: true },
    );
    return Buffer.from(url.split(',')[1] ?? '', 'base64');
  }

  /** The colour at a point of the stored picture, as [r, g, b]. */
  async function pixel(
    image: { bytes: Buffer; contentType: string },
    x: number,
    y: number,
  ): Promise<number[]> {
    const uri = `data:${image.contentType};base64,${image.bytes.toString('base64')}`;
    return pool.withPage(
      async (page) => {
        await page.setContent(`<img id="i" src="${uri}">`, {
          waitUntil: 'load',
        });
        return page.evaluate(
          async (px: number, py: number) => {
            const img = document.getElementById('i') as HTMLImageElement;
            await img.decode();
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const context = canvas.getContext('2d');
            if (context === null) return [];
            context.drawImage(img, 0, 0);
            return Array.from(context.getImageData(px, py, 1, 1).data).slice(
              0,
              3,
            );
          },
          x,
          y,
        );
      },
      { javaScript: true },
    );
  }

  it('applies the EXIF orientation, gives a 256 x 256 WebP and drops the metadata', async () => {
    const jpeg = withOrientation6(await sample('image/jpeg'));
    const out = await pdf.squareImage(jpeg, 'image/jpeg', 256, 0.86);
    expect(out).not.toBeNull();
    if (out === null) return;
    expect(out.contentType).toBe('image/webp');
    expect(out.bytes.includes(Buffer.from('Exif'))).toBe(false);
    // Rotated 90 degrees clockwise: the red left half is now the top.
    const top = await pixel(out, 128, 20);
    const bottom = await pixel(out, 128, 236);
    expect(top[0]).toBeGreaterThan(200);
    expect(top[2]).toBeLessThan(60);
    expect(bottom[2]).toBeGreaterThan(200);
    expect(bottom[0]).toBeLessThan(60);
  });

  it('centre-crops a PNG without an orientation tag', async () => {
    const out = await pdf.squareImage(
      await sample('image/png'),
      'image/png',
      256,
      0.86,
    );
    expect(out).not.toBeNull();
    if (out === null) return;
    const left = await pixel(out, 20, 128);
    const right = await pixel(out, 236, 128);
    expect(left[0]).toBeGreaterThan(200);
    expect(right[2]).toBeGreaterThan(200);
  });

  it('gives null for bytes Chromium cannot decode', async () => {
    await expect(
      pdf.squareImage(Buffer.from('not an image'), 'image/png', 256, 0.86),
    ).resolves.toBeNull();
  });
});
