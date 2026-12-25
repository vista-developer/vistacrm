import { imageSize } from './image-size';

function png(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'latin1');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function jpeg(marker: number, width: number, height: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const frame = Buffer.alloc(19);
  frame[0] = 0xff;
  frame[1] = marker;
  frame.writeUInt16BE(17, 2);
  frame[4] = 8;
  frame.writeUInt16BE(height, 5);
  frame.writeUInt16BE(width, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, frame]);
}

describe('imageSize', () => {
  it('reads a PNG header', () => {
    expect(imageSize(png(640, 480))).toEqual({ width: 640, height: 480 });
  });

  it('reads baseline and progressive JPEG frames', () => {
    expect(imageSize(jpeg(0xc0, 300, 100))).toEqual({
      width: 300,
      height: 100,
    });
    expect(imageSize(jpeg(0xc2, 1200, 800))).toEqual({
      width: 1200,
      height: 800,
    });
  });

  it('gives null for a truncated or unknown header', () => {
    expect(imageSize(png(10, 10).subarray(0, 20))).toBeNull();
    expect(imageSize(jpeg(0xc0, 10, 10).subarray(0, 12))).toBeNull();
    expect(imageSize(Buffer.from('GIF89a......'))).toBeNull();
    expect(imageSize(Buffer.alloc(0))).toBeNull();
  });

  it('reads the three WebP chunk types', () => {
    const vp8 = Buffer.alloc(30);
    vp8.write('RIFF', 0, 'latin1');
    vp8.write('WEBP', 8, 'latin1');
    vp8.write('VP8 ', 12, 'latin1');
    vp8.set([0x9d, 0x01, 0x2a], 23);
    vp8.writeUInt16LE(640, 26);
    vp8.writeUInt16LE(480, 28);
    expect(imageSize(vp8)).toEqual({ width: 640, height: 480 });

    const vp8l = Buffer.alloc(30);
    vp8l.write('RIFF', 0, 'latin1');
    vp8l.write('WEBP', 8, 'latin1');
    vp8l.write('VP8L', 12, 'latin1');
    vp8l[20] = 0x2f;
    vp8l.writeUInt32LE(299 | (199 << 14), 21);
    expect(imageSize(vp8l)).toEqual({ width: 300, height: 200 });

    const vp8x = Buffer.alloc(30);
    vp8x.write('RIFF', 0, 'latin1');
    vp8x.write('WEBP', 8, 'latin1');
    vp8x.write('VP8X', 12, 'latin1');
    vp8x.writeUIntLE(1999, 24, 3);
    vp8x.writeUIntLE(999, 27, 3);
    expect(imageSize(vp8x)).toEqual({ width: 2000, height: 1000 });
  });

  it('gives null for a cut-short or wrong WebP', () => {
    const vp8 = Buffer.alloc(30);
    vp8.write('RIFF', 0, 'latin1');
    vp8.write('WEBP', 8, 'latin1');
    vp8.write('VP8 ', 12, 'latin1');
    expect(imageSize(vp8)).toBeNull(); // no start code
    vp8.set([0x9d, 0x01, 0x2a], 23);
    expect(imageSize(vp8.subarray(0, 27))).toBeNull();
    const other = Buffer.from(vp8);
    other.write('ABCD', 12, 'latin1');
    expect(imageSize(other)).toBeNull();
    expect(imageSize(Buffer.from('RIFF....WEBP'))).toBeNull();
  });

  it('refuses a zero size', () => {
    expect(imageSize(png(0, 10))).toBeNull();
  });
});
