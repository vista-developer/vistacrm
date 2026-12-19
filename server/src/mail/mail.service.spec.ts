import { Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { SmtpConfig } from '../common/config/env';
import {
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
} from '../common/constants';
import { MailService } from './mail.service';
import { MailNotConfiguredError } from './mail.types';

jest.mock('nodemailer');

const sendMail = jest.fn();
const createTransport = nodemailer.createTransport as unknown as jest.Mock;
const firstOptions = (): Record<string, unknown> =>
  (createTransport.mock.calls[0] as [Record<string, unknown>])[0];

const config = (over: Partial<SmtpConfig> = {}): SmtpConfig => ({
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  auth: { user: 'u', pass: 'p' },
  from: 'Vista CRM <no-reply@example.test>',
  ...over,
});
const message = {
  to: 'person@client.test',
  subject: 'S',
  text: 'SECRET-BODY-TEXT',
  html: '<p>SECRET-BODY-HTML</p>',
};

describe('MailService', () => {
  const env = process.env.NODE_ENV;
  beforeEach(() => {
    jest.clearAllMocks();
    createTransport.mockReturnValue({ sendMail });
    sendMail.mockResolvedValue({});
  });
  afterEach(() => {
    process.env.NODE_ENV = env;
    jest.restoreAllMocks();
  });

  it('passes timeouts, host, port, auth and secure from the config', async () => {
    process.env.NODE_ENV = 'development';
    await new MailService(config({ port: 465, secure: true })).send(message);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.test',
      port: 465,
      secure: true,
      requireTLS: false,
      auth: { user: 'u', pass: 'p' },
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Vista CRM <no-reply@example.test>',
        to: message.to,
      }),
    );
  });

  it('sets requireTLS only in production on non-465 ports', async () => {
    process.env.NODE_ENV = 'production';
    await new MailService(config()).send(message);
    expect(firstOptions()).toMatchObject({
      secure: false,
      requireTLS: true,
    });
    createTransport.mockClear();
    await new MailService(config({ port: 465, secure: true })).send(message);
    expect(firstOptions()).toMatchObject({
      secure: true,
      requireTLS: false,
    });
    createTransport.mockClear();
    process.env.NODE_ENV = 'development';
    await new MailService(config()).send(message);
    expect(firstOptions()).toMatchObject({
      requireTLS: false,
    });
  });

  it('omits auth for an unauthenticated relay and creates the transport once', async () => {
    const svc = new MailService(config({ auth: null }));
    await svc.send(message);
    await svc.send(message);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(firstOptions()).not.toHaveProperty('auth');
  });

  it('reports configured state', () => {
    expect(new MailService(config()).isConfigured()).toBe(true);
    expect(new MailService(null).isConfigured()).toBe(false);
  });

  it('throws MailNotConfiguredError when smtp is null, without a transport', async () => {
    await expect(new MailService(null).send(message)).rejects.toBeInstanceOf(
      MailNotConfiguredError,
    );
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('rethrows transport errors and logs no body, only the recipient domain', async () => {
    const err = Object.assign(new Error('550 rejected person@client.test'), {
      code: 'EENVELOPE',
      responseCode: 550,
    });
    sendMail.mockRejectedValue(err);
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    await expect(new MailService(config()).send(message)).rejects.toBe(err);
    expect(logged).toHaveBeenCalledTimes(1);
    const line = String(logged.mock.calls[0][0]);
    expect(line).toContain('[mail:send]');
    expect(line).toContain('code=EENVELOPE');
    expect(line).toContain('responseCode=550');
    expect(line).not.toContain('rejected');
    expect(line).toContain('client.test');
    expect(line).not.toContain('person@');
    expect(line).not.toContain('SECRET-BODY');
  });

  it('logs the domain of each recipient, never a second address', async () => {
    sendMail.mockRejectedValue(new Error('550 failed'));
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    await expect(
      new MailService(config()).send({
        ...message,
        to: 'first@one.test, second@two.test',
      }),
    ).rejects.toThrow();
    const line = String(logged.mock.calls[0][0]);
    expect(line).toContain('one.test');
    expect(line).toContain('two.test');
    expect(line).not.toContain('second');
    expect(line).not.toContain('first');
  });
});
