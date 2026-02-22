/**
 * utils/errors.js
 * Unified application error hierarchy.
 *
 * All errors extend AppError which carries:
 *  - statusCode: HTTP status to respond with
 *  - expose:     whether the message is safe to send to clients
 *  - code:       machine-readable string for API consumers
 */

export class AppError extends Error {
    /**
     * @param {string}  message
     * @param {number}  statusCode - HTTP status code (default 500)
     * @param {boolean} expose     - Send message to client? (default true)
     * @param {string}  [code]     - Machine-readable error code
     */
    constructor(message, statusCode = 500, expose = true, code) {
        super(message);
        this.statusCode = statusCode;
        this.expose = expose;
        this.code = code ?? this.constructor.name.toUpperCase().replace('ERROR', '_ERROR');
        this.name = this.constructor.name;
        Error.captureStackTrace(this, this.constructor);
    }
}

/** 400 — Caller sent invalid/missing fields */
export class ValidationError extends AppError {
    constructor(message, code = 'VALIDATION_ERROR') {
        super(message, 400, true, code);
    }
}

/** 401 — Missing or invalid authentication */
export class AuthError extends AppError {
    constructor(message = 'Authentication required.') {
        super(message, 401, true, 'AUTH_ERROR');
    }
}

/** 403 — Authenticated but not authorised */
export class ForbiddenError extends AppError {
    constructor(message = 'Access denied.') {
        super(message, 403, true, 'FORBIDDEN_ERROR');
    }
}

/** 404 — Resource does not exist */
export class NotFoundError extends AppError {
    constructor(message = 'Resource not found.') {
        super(message, 404, true, 'NOT_FOUND_ERROR');
    }
}

/** 408 — Request or upstream call timed out */
export class TimeoutError extends AppError {
    constructor(message = 'Request timed out. Please try again.') {
        super(message, 408, true, 'TIMEOUT_ERROR');
    }
}

/** 429 — Caller exceeded rate limit */
export class RateLimitError extends AppError {
    constructor(message = 'Too many requests. Please wait and try again.') {
        super(message, 429, true, 'RATE_LIMIT_ERROR');
    }
}

/** 503 — Downstream dependency (LLM, DB) unavailable */
export class ServiceUnavailableError extends AppError {
    constructor(message = 'Service temporarily unavailable.') {
        super(message, 503, true, 'SERVICE_UNAVAILABLE_ERROR');
    }
}
