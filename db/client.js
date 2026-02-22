/**
 * db/client.js
 * Singleton PostgreSQL connection pool using node-postgres (pg).
 *
 * Priority:
 *  1. DATABASE_URL env var (full connection string)
 *  2. Individual DB_* env vars (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD)
 *
 * Usage:
 *   import { query, pool } from '../db/client.js';
 *   const result = await query('SELECT * FROM user_preferences WHERE user_id = $1', [userId]);
 */

import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

// ─── Connection Config ───────────────────────────────────────────────────────

const poolConfig = process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
    }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        database: process.env.DB_NAME || 'louderworld',
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || '',
        ssl: false,
    };

const pool = new Pool({
    ...poolConfig,
    max: parseInt(process.env.DB_POOL_MAX || '10', 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
});

// ─── Error Handler ───────────────────────────────────────────────────────────

pool.on('error', (err) => {
    console.error('[db/client] Unexpected pool error:', err.message);
});

// ─── Query Helper ────────────────────────────────────────────────────────────

const LOG_QUERIES = process.env.DB_LOG_QUERIES === 'true';

/**
 * Execute a parameterised SQL query using a pooled connection.
 *
 * @param {string}  text   - SQL statement with $1, $2 … placeholders
 * @param {Array}  [params] - Bound parameter values
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
    if (LOG_QUERIES) {
        console.log('[db/client] query:', text, params ?? []);
    }
    return pool.query(text, params);
}

/**
 * Gracefully shut down the connection pool.
 * Call this on process exit in long-running servers.
 */
async function closePool() {
    await pool.end();
}

export { pool, query, closePool };
