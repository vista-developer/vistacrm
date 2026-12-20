import { ServiceUnavailableException } from '@nestjs/common';

export const MSG_PDF_BUSY = 'PDFs are busy right now. Try again in a minute';
export const MSG_PDF_FAILED =
  'The PDF could not be made right now. Nothing was changed. Try again in a minute';

/** The queue is full, or this render waited too long for a free slot. */
export class PdfBusyError extends ServiceUnavailableException {
  constructor() {
    super(MSG_PDF_BUSY);
  }
}

/** Chromium failed, timed out or is not installed. Carries a reason code only. */
export class PdfRenderError extends ServiceUnavailableException {
  constructor(readonly reason: string) {
    super(MSG_PDF_FAILED);
  }
}
