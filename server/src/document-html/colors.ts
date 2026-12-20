/** Brand colours are written into CSS, so every one is checked again at render. */
import { HEX_COLOR } from './content';

export function assertColor(value: string): string {
  if (!HEX_COLOR.test(value)) throw new Error('Invalid brand colour');
  return value;
}

function channel(hex: string, from: number): number {
  const value = parseInt(hex.slice(from, from + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return (
    0.2126 * channel(hex, 1) +
    0.7152 * channel(hex, 3) +
    0.0722 * channel(hex, 5)
  );
}

export const INK = '#1A1A1A';

/** White or near-black, whichever has the higher WCAG contrast with the colour. */
export function readableOn(hex: string): '#FFFFFF' | '#1A1A1A' {
  const l = luminance(assertColor(hex));
  const white = 1.05 / (l + 0.05);
  const dark = (l + 0.05) / (luminance(INK.toUpperCase()) + 0.05);
  return white >= dark ? '#FFFFFF' : '#1A1A1A';
}
