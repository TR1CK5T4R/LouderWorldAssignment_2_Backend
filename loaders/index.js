/**
 * loaders/index.js
 *
 * Orchestrates application startup in a strict order:
 *  1. Databases (Postgres + MongoDB)
 *  2. Socket.io (depends on httpServer)
 *  3. Express (depends on routes & middleware)
 *
 * Also registers a graceful shutdown handler so that:
 *  - Existing connections are drained before the process exits
 *  - DB pools are closed cleanly
 *  - No abrupt termination of in-flight requests
 */
import expressLoader from './express.js';
import databaseLoader from './database.js';
import { initSocket } from '../services/notifications/socketService.js';
import { pool } from '../db/client.js';
import logger from '../utils/logger.js';

let _httpServer = null;

export default async ({ expressApp, httpServer }) => {
    _httpServer = httpServer;

    // 1. Databases
    await databaseLoader();
    logger.info('[Loader] Databases initialised');

    // 2. Socket.io
    initSocket(httpServer);
    logger.info('[Loader] Socket.io initialised');

    // 3. Express (routes, middleware, error handler)
    expressLoader(expressApp);
    logger.info('[Loader] Express initialised');

    // 4. Graceful shutdown
    registerGracefulShutdown();
};

/* ── Graceful shutdown ──────────────────────────────────────────── */
function registerGracefulShutdown() {
    let isShuttingDown = false;

    const shutdown = (signal) => async () => {
        if (isShuttingDown) return;
        isShuttingDown = true;

        logger.info(`[Loader] ${signal} received — starting graceful shutdown`);

        // 1. Stop accepting new connections (3s timeout for in-flight requests)
        if (_httpServer) {
            await Promise.race([
                new Promise((resolve) => _httpServer.close(resolve)),
                new Promise((resolve) => setTimeout(resolve, 3000)),
            ]);
            logger.info('[Loader] HTTP server closed');
        }

        // 2. Drain PostgreSQL pool
        try {
            await pool.end();
            logger.info('[Loader] PostgreSQL pool closed');
        } catch (err) {
            logger.error('[Loader] Error closing PostgreSQL pool', { error: err.message });
        }

        logger.info('[Loader] Shutdown complete');
        process.exit(0);
    };

    process.on('SIGTERM', shutdown('SIGTERM'));
    process.on('SIGINT', shutdown('SIGINT'));

    process.on('unhandledRejection', (reason) => {
        logger.error('[Process] Unhandled promise rejection', {
            reason: String(reason),
        });
    });

    process.on('uncaughtException', (err) => {
        logger.error('[Process] Uncaught exception — shutting down', {
            message: err.message,
            stack: err.stack,
        });
        process.exit(1);
    });
}
