import { z } from 'zod';
import { HttpError } from './errors.js';

export const idParam = z.object({ id: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(2147483647)) });

export function validate(fields) {
  return (req, _res, next) => {
    req.validated = {};
    for (const [source, schema] of Object.entries(fields)) {
      const result = schema.safeParse(req[source]);
      if (!result.success) {
        const details = result.error.issues.map(({ path, message }) => ({
          field: path.length ? path.join('.') : source,
          message,
        }));
        return next(new HttpError(400, 'Проверьте данные запроса.', details));
      }
      req.validated[source] = result.data;
    }
    next();
  };
}
