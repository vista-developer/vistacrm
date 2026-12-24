import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { contentDisposition } from '../file-type';
import type { ExportFile } from './export-columns';

/** Sets the download headers and wraps the built file (plan 27, B2.1). */
export function sendExportFile(
  file: ExportFile,
  response: Response,
): StreamableFile {
  response.setHeader('Content-Type', file.contentType);
  response.setHeader(
    'Content-Disposition',
    contentDisposition(file.fileName, false),
  );
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Length', String(file.content.length));
  return new StreamableFile(file.content);
}
