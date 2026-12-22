import { readableOn } from './colors';

describe('readableOn', () => {
  it('puts white text on the brand blue and green', () => {
    expect(readableOn('#013D62')).toBe('#FFFFFF');
    expect(readableOn('#00833F')).toBe('#FFFFFF');
    expect(readableOn('#1E9E4F')).toBe('#FFFFFF');
  });

  it('keeps dark text on light colours', () => {
    expect(readableOn('#FFD400')).toBe('#1A1A1A');
    expect(readableOn('#FFFFFF')).toBe('#1A1A1A');
  });
});
