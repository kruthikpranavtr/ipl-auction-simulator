import { config } from '../config.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { message: `Route not found: ${req.method} ${req.originalUrl}`, code: 'NOT_FOUND' } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';
  let code = err.code;
  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid identifier';
    code = 'BAD_ID';
  } else if (err.name === 'ValidationError') {
    status = 400;
    code = 'VALIDATION';
  } else if (err.code === 11000) {
    status = 409;
    message = 'Duplicate record';
    code = 'DUPLICATE';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Payload too large';
  }
  if (status >= 500) {
    console.error('[error]', err);
    if (config.isProd) message = 'Internal server error';
  }
  res.status(status).json({ error: { message, code: typeof code === 'string' ? code : undefined, details: err.details } });
}
