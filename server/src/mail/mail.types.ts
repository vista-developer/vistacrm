export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export class MailNotConfiguredError extends Error {
  constructor() {
    super('SMTP is not configured');
    this.name = 'MailNotConfiguredError';
  }
}
