import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateContactDto,
  UpdateContactDto,
} from '../contacts/dto/contact-fields.dto';
import { AskForDocumentsDto } from './dto/ask-for-documents.dto';

async function problems<T extends object>(
  type: new () => T,
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(type, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('AskForDocumentsDto', () => {
  it('accepts a message with or without a send-by date', async () => {
    expect(
      await problems(AskForDocumentsDto, { message: 'Bank statements' }),
    ).toEqual([]);
    expect(
      await problems(AskForDocumentsDto, {
        message: 'x',
        sendBy: '2027-02-20',
      }),
    ).toEqual([]);
    expect(
      await problems(AskForDocumentsDto, { message: 'x', sendBy: null }),
    ).toEqual([]);
  });

  it('refuses a message that is empty after trimming, or over 1000 characters', async () => {
    expect(await problems(AskForDocumentsDto, { message: '   ' })).toEqual([
      'message',
    ]);
    expect(await problems(AskForDocumentsDto, {})).toEqual(['message']);
    expect(
      await problems(AskForDocumentsDto, { message: 'x'.repeat(1000) }),
    ).toEqual([]);
    expect(
      await problems(AskForDocumentsDto, { message: 'x'.repeat(1001) }),
    ).toEqual(['message']);
  });

  it('refuses a bad date and unknown fields (no status, no totals)', async () => {
    expect(
      await problems(AskForDocumentsDto, {
        message: 'x',
        sendBy: '20/02/2027',
      }),
    ).toEqual(['sendBy']);
    expect(
      await problems(AskForDocumentsDto, {
        message: 'x',
        sendBy: '2027-02-31',
      }),
    ).toEqual(['sendBy']);
    expect(
      await problems(AskForDocumentsDto, { message: 'x', status: 'DONE' }),
    ).toEqual(['status']);
  });
});

describe('contact DTOs and isDocumentsContact', () => {
  it('accepts a boolean and refuses anything else', async () => {
    expect(
      await problems(UpdateContactDto, { isDocumentsContact: true }),
    ).toEqual([]);
    expect(
      await problems(UpdateContactDto, { isDocumentsContact: 'yes' }),
    ).toEqual(['isDocumentsContact']);
    expect(
      await problems(CreateContactDto, {
        firstName: 'Omar',
        isDocumentsContact: false,
      }),
    ).toEqual([]);
    expect(
      await problems(CreateContactDto, {
        firstName: 'Omar',
        isDocumentsContact: 1,
      }),
    ).toEqual(['isDocumentsContact']);
  });
});
