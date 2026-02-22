/**
 * loaders/express.js
 *
 * Configures the Express application in a prescribed, testable order.
 *
 * Layer order (matters for correctness):
 *  1. Security headers
 *  2. Request parsing
 *  3. Request ID       — makes req.id available for all subsequent middleware
 *  4. Request logging  — includes requestId in every log line
 *  5. Input sanitization (global) — strips HTML/null-bytes before routes
 *  6. API routes
 *  7. 404 handler
 *  8. Central error handler
 */
import express from 'express';
import cors from 'cors';
import chatRouter from '../routes/chat.js';
import healthRouter from '../routes/health.js';
import notificationsRouter from '../routes/notifications.js';
import { requestId } from '../middleware/requestId.js';
import { sanitize } from '../middleware/sanitize.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';

export default (app) => {
    /* ── Security / transport ── */
    app.set('trust proxy', 1);   // required for rate limiting behind load balancers
    app.disable('x-powered-by'); // don't leak Express version

    app.use(cors({
        origin: config.server.corsOrigin,
        methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
        exposedHeaders: ['X-Request-ID'],
    }));

    /* ── Body parsing ── */
    app.use(express.json({ limit: '16kb' }));  // reject unreasonably large bodies

    /* ── Request ID (before logging so logs include it) ── */
    app.use(requestId);

    /* ── Request logging ── */
    app.use((req, _res, next) => {
        logger.info('Request', {
            requestId: req.id,
            method: req.method,
            path: req.path,
        });
        next();
    });

    /* ── Global input sanitization ── */
    app.use(sanitize());

    /* ── API Routes ── */
    app.use('/api/health', healthRouter);
    app.use('/api/chat', chatRouter);
    app.use('/api/notifications', notificationsRouter);

    /* ── 404 ── */
    app.use((_req, res) => {
        res.status(404).json({
            error: 'Route not found.',
            code: 'NOT_FOUND_ERROR',
        });
    });

    /* ── Central error handler (must be last, 4-arg signature) ── */
    app.use(errorHandler);
};
