/**
 * routes/chat.js
 * POST /api/chat
 *
 * Middleware chain (in order):
 *  1. chatRateLimiter  — max N requests/min per IP
 *  2. timeout()        — attaches AbortController on req.signal
 *  3. validate(schema) — Zod validation, responds 400 on failure
 *  4. handleChat       — pure HTTP adapter
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { handleChat } from '../controllers/chatController.js';
import { validate, z } from '../middleware/validate.js';
import { timeout } from '../middleware/timeout.js';
import { RateLimitError } from '../utils/errors.js';
import { config } from '../config/index.js';

const router = Router();

/* ── Zod schema for POST /api/chat body ── */
const chatSchema = z.object({
    userId: z.string().trim().min(1, '`userId` is required.'),
    message: z
        .string()
        .trim()
        .min(1, '`message` is required.')
        .max(500, 'Message is too long (max 500 chars).'),
});

/* ── Rate limiter ── */
const chatRateLimiter = config.isTest
    ? (_req, _res, next) => next()           // bypass in test env
    : rateLimit({
        windowMs: config.server.rateLimit.windowMs,
        max: config.server.rateLimit.max,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (_req, _res, next) =>
            next(new RateLimitError()),
    });

router.post('/',
    chatRateLimiter,
    timeout(),           // sets req.signal with auto-abort
    validate(chatSchema),
    handleChat
);

export default router;
