import type { NextFunction, Request, Response } from 'express';

/**
 * Every answer of the public quotation routes, errors and 429 included, is
 * private to the person with the link (plan 19b, 4.2): never cached, never
 * indexed, never sniffed, and no referrer leaves the page.
 */
export function publicHeaders(
  _request: Request,
  response: Response,
  next: NextFunction,
): void {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Robots-Tag', 'noindex, nofollow');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  next();
}
