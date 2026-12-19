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

  it('refuses a zero size', () => {
    expect(imageSize(png(0, 10))).toBeNull();
  });
});
