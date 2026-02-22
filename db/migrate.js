/**
 * db/migrate.js
 * Simple SQL migration runner.
 *
 * Reads every *.sql file from db/migrations/ in lexicographic order
 * and executes each one against the configured PostgreSQL database.
 *
 * Usage:
 *   node db/migrate.js
 *   npm run db:migrate
 *
 * Idempotent — all DDL statements use IF NOT EXISTS / CREATE OR REPLACE,
 * so running migrations multiple times is safe.
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, closePool } from './client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function runMigrations() {
    console.log('[migrate] Connecting to database…');

    // Verify connection before reading files
    try {
        await pool.query('SELECT 1');
        console.log('[migrate] Connection OK.');
    } catch (err) {
        console.error('[migrate] Cannot connect to database:', err.message);
        console.error('[migrate] Check DATABASE_URL or DB_* vars in your .env file.');
        process.exit(1);
    }

    // Collect and sort migration files
    const files = fs
        .readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort();

    if (files.length === 0) {
        console.log('[migrate] No migration files found in', MIGRATIONS_DIR);
        await closePool();
        return;
    }

    for (const file of files) {
        const filePath = path.join(MIGRATIONS_DIR, file);
        const sql = fs.readFileSync(filePath, 'utf8');

        console.log(`[migrate] Running: ${file}`);
        try {
            await pool.query(sql);
            console.log(`[migrate] ✓ ${file}`);
        } catch (err) {
            console.error(`[migrate] ✗ ${file} — ${err.message}`);
            await closePool();
            process.exit(1);
        }
    }

    console.log(`[migrate] All ${files.length} migration(s) applied successfully.`);
    await closePool();
}

runMigrations();
