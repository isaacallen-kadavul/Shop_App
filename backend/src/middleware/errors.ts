import type { ErrorRequestHandler, Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'REQUEST_FAILED') {
    super(message);
  }
}

export const notFound = (_req: Request, _res: Response, next: NextFunction) =>
  next(new ApiError(404, 'Endpoint not found.', 'NOT_FOUND'));

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Check the submitted fields.', details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) } });
    return;
  }
  const status = err instanceof ApiError ? err.status : 500;
  const code = err instanceof ApiError ? err.code : 'INTERNAL_ERROR';
  const message = err instanceof ApiError ? err.message : 'An unexpected server error occurred.';
  if (status >= 500) console.error('request_failed', { code, name: err?.name });
  res.status(status).json({ error: { code, message } });
};
