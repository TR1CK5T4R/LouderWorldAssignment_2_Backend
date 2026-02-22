/**
 * middleware/errorHandler.js
 *
 * Central Express error handler.
 *
 * Handles:
 *  - AppError subclasses → use their statusCode + message (if expose=true)
 *  - express-async-errors thrown errors
 *  - Unexpected errors (500) — logged with full stack, safe message to client
 *
 * Response shape:
 * {
 *   error:   string,        // human-readable message
 *   code:    string,        // machine-readable code (e.g. VALIDATION_ERROR)
 *   details: Array?,        // only for validation errors
 *   stack:   string?,       // only in development
 *   requestId: string?,     // for correlation
 * }
 */
import { AppError } from '../utils/errors.js';
import logger from '../utils/logger.js';

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, _next) => {
    const requestId = req.id;

    if (err instanceof AppError) {
        if (err.statusCode >= 500) {
            logger.error('Application error', {
                requestId,
                code: err.code,
                message: err.message,
                stack: err.stack,
            });
        } else {
            logger.warn('Client error', {
                requestId,
                code: err.code,
                message: err.message,
            });
        }

        return res.status(err.statusCode).json({
            error: err.expose ? err.message : 'An unexpected error occurred.',
            code: err.code,
            requestId,
            ...(err.details && { details: err.details }),
            ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
        });
    }

    // Unknown / unexpected error
    logger.error('Unhandled error', {
        requestId,
        message: err.message,
        stack: err.stack,
    });

    return res.status(500).json({
        error: 'An unexpected error occurred.',
        code: 'INTERNAL_ERROR',
        requestId,
        ...(process.env.NODE_ENV === 'development' && {
            detail: err.message,
            stack: err.stack,
        }),
    });
};
