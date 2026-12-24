import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListLeadsDto } from './dto/list-leads.dto';

function problems(input: Record<string, string>): string[] {
  return validateSync(plainToInstance(ListLeadsDto, input)).map(
    (error) => error.property,
  );
}

describe('ListLeadsDto added between', () => {
  it('accepts company dates', () => {
    expect(
      problems({ createdFrom: '2026-12-01', createdTo: '2026-12-31' }),
    ).toEqual([]);
  });

  it('refuses text that is not a date, on its own field', () => {
    expect(problems({ createdFrom: 'December' })).toEqual(['createdFrom']);
    expect(problems({ createdTo: '12/31/2026' })).toEqual(['createdTo']);
  });
});
