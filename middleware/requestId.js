/**
 * middleware/requestId.js
 *
 * Attaches a unique request ID to every incoming request.
 * - If the caller supplies an `X-Request-ID` header (e.g. from an API gateway), that value is honoured.
 * - Otherwise a new ID is generated with crypto.randomUUID().
 *
 * The ID is:
 *  - Stored on `req.id` for downstream use (controllers, services, logger)
 *  - Echoed back in the `X-Request-ID` response header
 */
import { randomUUID } from 'crypto';

export const requestId = (req, res, next) => {
    req.id = req.headers['x-request-id'] || randomUUID();
    res.setHeader('X-Request-ID', req.id);
    next();
};
