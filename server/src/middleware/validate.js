import { badRequest } from '../utils/http.js';

/** Validate req[part] with a zod schema; replaces it with the parsed (sanitised) value. */
export const validate = (schema, part = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[part] ?? {});
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return next(badRequest(issues[0] ? `${issues[0].path || 'input'}: ${issues[0].message}` : 'Invalid input', 'VALIDATION', issues));
  }
  if (part === 'query') req.validQuery = result.data;
  else req[part] = result.data;
  next();
};
