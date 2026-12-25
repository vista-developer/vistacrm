import { validate } from 'class-validator';
import {
  isWithinLines,
  IsSignatureLines,
} from './is-signature-lines.decorator';

class Sample {
  @IsSignatureLines(8, { message: 'Keep the signature to 8 lines' })
  value!: string;
}

async function errorsFor(value: string): Promise<number> {
  const sample = new Sample();
  sample.value = value;
  return (await validate(sample)).length;
}

describe('IsSignatureLines', () => {
  it('accepts eight lines and refuses nine', async () => {
    expect(await errorsFor(Array(8).fill('a').join('\n'))).toBe(0);
    expect(await errorsFor(Array(9).fill('a').join('\n'))).toBe(1);
  });

  it('counts blank lines', async () => {
    expect(await errorsFor('a\n\nb\n\nc\n\nd\n\ne')).toBe(1);
    expect(isWithinLines('a\n\nb', 3)).toBe(true);
  });

  it('leaves non-strings to other validators', () => {
    expect(isWithinLines(5, 1)).toBe(true);
  });
});
