/**
 * routes/health.js
 *
 * GET /api/health/live   — Kubernetes liveness probe
 *   Always returns 200 if the process is running.
 *
 * GET /api/health/ready  — Kubernetes readiness probe
 *   Checks that PostgreSQL and MongoDB are reachable.
 *   Returns 503 if either dependency is unavailable.
 */
import { Router } from 'express';
import { pool } from '../db/client.js';
import { connectMongo } from '../db/mongo.js';

const router = Router();

/* ── Liveness ── */
router.get('/live', (_req, res) => {
    res.status(200).json({
        status: 'ok',
        timestamp: new Date().toISOString(),
    });
});

/* ── Readiness ── */
router.get('/ready', async (_req, res) => {
    const checks = {};
    let allOk = true;

    // PostgreSQL check
    try {
        const client = await pool.connect();
        await client.query('SELECT 1');
        client.release();
        checks.postgres = 'ok';
    } catch (err) {
        checks.postgres = `fail: ${err.message}`;
        allOk = false;
    }

    // MongoDB check
    try {
        await connectMongo();
        checks.mongo = 'ok';
    } catch (err) {
        checks.mongo = `fail: ${err.message}`;
        allOk = false;
    }

    const status = allOk ? 200 : 503;
    res.status(status).json({
        status: allOk ? 'ready' : 'degraded',
        checks,
        timestamp: new Date().toISOString(),
    });
});

export default router;
