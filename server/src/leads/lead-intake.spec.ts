import { readIntakeAnswers, toIntakeAnswers } from './lead-intake';

describe('lead intake answers', () => {
  it('reads only valid pairs without changing stored text', () => {
    expect(readIntakeAnswers(null)).toEqual([]);
    expect(
      readIntakeAnswers([
        false,
        { question: 42, answer: 'yes' },
        { question: 'Empty', answer: ' ' },
        { question: '  a_question  ', answer: '<p>Raw data</p>' },
      ]),
    ).toEqual([{ question: '  a_question  ', answer: '<p>Raw data</p>' }]);
  });

  it('trims and joins several values, dropping blank pairs', () => {
    expect(
      toIntakeAnswers([
        { question: ' Q ', answer: [' One ', '', ' Two '] },
        { question: ' ', answer: 'a' },
        { question: 'X', answer: ' ' },
      ]),
    ).toEqual([{ question: 'Q', answer: 'One, Two' }]);
  });

  it('limits the count, field lengths and serialized size', () => {
    const pairs = Array.from({ length: 60 }, () => ({
      question: 'Q',
      answer: 'A',
    }));
    expect(readIntakeAnswers(pairs)).toHaveLength(50);
    expect(toIntakeAnswers(pairs)).toHaveLength(50);
    const long = { question: 'Q'.repeat(400), answer: 'ش'.repeat(2100) };
    const formatted = toIntakeAnswers(Array.from({ length: 50 }, () => long));
    expect(formatted[0].question).toHaveLength(300);
    expect(formatted[0].answer).toHaveLength(2000);
    expect(Buffer.byteLength(JSON.stringify(formatted))).toBeLessThan(65_536);
  });
});
