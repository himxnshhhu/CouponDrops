/**
 * HTTP helpers: typed errors, async route wrapper, zod body validation.
 */
import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const unauthorized = (msg = 'Please log in to continue.') => new HttpError(401, msg);
export const forbidden = (msg = 'You do not have permission to do that.') => new HttpError(403, msg);
export const notFound = (msg = 'Not found.') => new HttpError(404, msg);
export const conflict = msg => new HttpError(409, msg);

/** Parse and validate `data` against a zod schema, throwing a 400 with the first problem. */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join('.');
    throw badRequest(issue.message.startsWith(field) || !field ? issue.message : `${field}: ${issue.message}`);
  }
  return result.data;
}

export { z };

/** Error-handling middleware (registered last). */
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That upload is too large.' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body.' });
  }
  console.error('[server] Unhandled error:', err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}
