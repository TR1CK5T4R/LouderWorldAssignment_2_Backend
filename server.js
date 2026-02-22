/**
 * server.js
 * Application entry point.
 *
 * Responsibilities:
 *  - Create the HTTP server
 *  - Delegate all initialisation to loaders
 *  - Optionally start the Telegram bot
 *  - Fail-fast on startup errors
 *
 * Graceful shutdown (SIGTERM/SIGINT) is registered inside loaders/index.js.
 *
 * NOTE on EADDRINUSE with node --watch:
 *  node --watch sends SIGTERM to the old process before restarting.
 *  The graceful shutdown in loaders/index.js closes the HTTP server and DB pool
 *  before exit, so the port is always freed cleanly on restart.
 *  Never kill the port externally from inside the server — it kills yourself.
 */
import 'express-async-errors';
import express from 'express';
import { createServer } from 'http';
import { config } from './config/index.js';
import logger from './utils/logger.js';
import loaders from './loaders/index.js';

async function startServer() {
    const app = express();
    const httpServer = createServer(app);

    await loaders({ expressApp: app, httpServer });

    await new Promise((resolve, reject) => {
        httpServer.listen(config.server.port, resolve);
        httpServer.once('error', reject);
    });

    logger.info('Server started', { port: config.server.port, env: config.env });

    // Optionally start Telegram bot
    if (config.telegram.botToken && config.telegram.botToken !== 'your_bot_token_here') {
        try {
            const { startBot } = await import('./services/telegram/index.js');
            startBot();
            logger.info('[Telegram] Bot started');
        } catch (err) {
            logger.error('[Telegram] Failed to start bot', { error: err.message });
        }
    }
}

startServer().catch(err => {
    console.error('[Server] Critical failure during startup:', err);
    process.exit(1);
});

export default startServer;
