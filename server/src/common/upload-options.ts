import { ATTACHMENT_MAX_BYTES, IMPORT_MAX_BYTES } from './constants';

/**
 * Memory storage, one file in the part named `file`, no other field or part.
 * The limits are enforced while the request is read, so an oversized or
 * crowded request is stopped early. The charset keeps Arabic and other
 * non-Latin file names intact. Guards run before this interceptor, so nobody
 * without permission makes the server read a file. Busboy fires its limit when
 * the size equals `fileSize`, so the limit is one byte above the maximum; the
 * service refuses anything over the maximum. A file over the limit ends as a
 * 413 in the JSON envelope. Shared by record attachments and signed copies
 * (both 10 MB).
 */
export const UPLOAD_OPTIONS = {
  limits: {
    fileSize: ATTACHMENT_MAX_BYTES + 1,
    files: 1,
    fields: 0,
    parts: 2,
    headerPairs: 20,
  },
  defParamCharset: 'utf8',
};

/**
 * A payment with its optional proof file (plan 22): the file plus the five
 * text fields of the payment. Same size limit as every attachment.
 */
export const PAYMENT_UPLOAD_OPTIONS = {
  ...UPLOAD_OPTIONS,
  limits: { ...UPLOAD_OPTIONS.limits, fields: 5, parts: 6 },
};

/** A tax invoice PDF with its four text fields (plan 22). */
export const TAX_INVOICE_UPLOAD_OPTIONS = {
  ...UPLOAD_OPTIONS,
  limits: { ...UPLOAD_OPTIONS.limits, fields: 4, parts: 5 },
};

/**
 * An import file (CSV or Excel, at most 5 MB) with its three text fields
 * (plan 27, 4 Part C). The limit is one byte above the maximum, as for
 * attachments; the service refuses anything over it.
 */
export const IMPORT_UPLOAD_OPTIONS = {
  limits: {
    fileSize: IMPORT_MAX_BYTES + 1,
    files: 1,
    fields: 3,
    parts: 4,
    headerPairs: 20,
  },
  defParamCharset: 'utf8',
};
