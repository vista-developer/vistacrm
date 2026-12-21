import { ATTACHMENT_MAX_BYTES } from './constants';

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
