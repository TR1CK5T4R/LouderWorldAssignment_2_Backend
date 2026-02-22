/**
 * utils/logger.js
 * Lightweight structured logger.
 *
 * Every log line is JSON with: { level, timestamp, requestId?, message, ...meta }
 * In development the output is pretty-printed for readability.
 * In production it is single-line JSON suitable for log aggregators (Datadog, CloudWatch, etc.)
 *
 * Usage:
 *   import logger from '../utils/logger.js';
 *   logger.info('Server started', { port: 3000 });
 *   logger.error('DB connection failed', { error: err.message });
 *   // Inside middleware: logger.withRequest(req).info('handled');
 */

import { config } from '../config/index.js';

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const MIN_LEVEL = config.isDevelopment ? 'debug' : 'info';

function write(level, message, meta = {}) {
    if (LEVELS[level] < LEVELS[MIN_LEVEL]) return;

    const entry = {
        level,
        timestamp: new Date().toISOString(),
        message,
        ...meta,
    };

    const out = config.isDevelopment
        ? JSON.stringify(entry, null, 2)
        : JSON.stringify(entry);

    if (level === 'error') {
        process.stderr.write(out + '\n');
    } else {
        process.stdout.write(out + '\n');
    }
}

const logger = {
    debug: (msg, meta) => write('debug', msg, meta),
    info: (msg, meta) => write('info', msg, meta),
    warn: (msg, meta) => write('warn', msg, meta),
    error: (msg, meta) => write('error', msg, meta),

    /**
     * Returns a child logger that automatically includes requestId.
     * @param {import('express').Request} req
     */
    withRequest: (req) => ({
        debug: (msg, meta) => write('debug', msg, { requestId: req.id, ...meta }),
        info: (msg, meta) => write('info', msg, { requestId: req.id, ...meta }),
        warn: (msg, meta) => write('warn', msg, { requestId: req.id, ...meta }),
        error: (msg, meta) => write('error', msg, { requestId: req.id, ...meta }),
    }),
};

export default logger;
