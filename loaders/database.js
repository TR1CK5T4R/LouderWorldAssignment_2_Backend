/**
 * loaders/database.js
 * Initializes and verifies connectivity for all databases.
 */
import { connectMongo } from '../db/mongo.js';
import { pool } from '../db/client.js';
import logger from '../utils/logger.js';

export default async () => {
    logger.info('[Loader] Initialising databases...');

    // MongoDB
    try {
        await connectMongo();
        logger.info('[Loader] MongoDB connected');
    } catch (err) {
        logger.error('[Loader] MongoDB initialisation failed', { error: err.message });
        // Non-fatal: app can still serve recommendations if cache is warm
    }

    // PostgreSQL
    try {
        const client = await pool.connect();
        await client.query('SELECT 1');
        client.release();
        logger.info('[Loader] PostgreSQL connected');
    } catch (err) {
        logger.error('[Loader] PostgreSQL connection failed', { error: err.message });
        logger.warn('[Loader] Verify DATABASE_URL is set and the DB is running.');
        // Non-fatal start but readiness probe will report degraded
    }
};
