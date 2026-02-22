/**
 * middleware/validate.js
 *
 * Zod-based request validation factory.
 *
 * Usage:
 *   import { validate, z } from '../middleware/validate.js';
 *
 *   router.post('/', validate(z.object({
 *       userId:  z.string().min(1),
 *       message: z.string().min(1).max(500),
 *   })), handler);
 *
 * On failure: responds 400 with { error, code, details[] }.
 * On success: places parsed (coerced/stripped) body back on req.body.
 */
export { z } from 'zod';
import { z } from 'zod';
import { ValidationError } from '../utils/errors.js';

/**
 * @param {import('zod').ZodTypeAny} schema  - Zod schema to validate req.body against
 * @param {'body'|'query'|'params'} [source] - Which part of the request to validate (default: 'body')
 */
export const validate = (schema, source = 'body') => (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
        const details = result.error.errors.map(e => ({
            field: e.path.join('.'),
            message: e.message,
        }));
        const first = details[0]?.message ?? 'Invalid request.';
        const err = new ValidationError(first);
        err.details = details;
        return next(err);
    }
    // Replace with parsed/coerced value (strips unknown fields)
    req[source] = result.data;
    next();
};
