/**
 * middleware/timeout.js
 *
 * Attaches an AbortController to every request.
 * The signal is auto-aborted after `timeoutMs` milliseconds.
 * Services can read `req.signal` to cancel in-flight operations.
 *
 * On abort:
 *  - The `aborted` event fires `next(new TimeoutError())` so the
 *    global error handler can respond with 408.
 *  - The timeout is cleared whenever the response finishes normally,
 *    preventing memory leaks.
 *
 * Usage:
 *   app.use(timeout(20_000));   // apply globally
 *   router.post('/chat', timeout(30_000), handler);  // per-route override
 */
import { TimeoutError } from '../utils/errors.js';
import { config } from '../config/index.js';

export const timeout = (ms = config.server.chatTimeoutMs) => (req, res, next) => {
    const controller = new AbortController();
    req.signal = controller.signal;

    const timer = setTimeout(() => {
        controller.abort();
        if (!res.headersSent) next(new TimeoutError());
    }, ms);

    // Clear timer once the response is finished (success or error path)
    res.on('finish', () => clearTimeout(timer));
    res.on('close', () => clearTimeout(timer));

    // Also abort the upstream op if the client disconnects early
    req.on('close', () => controller.abort());

    next();
};
