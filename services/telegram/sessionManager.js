/**
 * services/telegram/sessionManager.js
 *
 * Maps Telegram chat.id (BIGINT) → internal system UUID.
 *
 * On first message: inserts a new session row with a generated UUID.
 * On repeat visits: updates last_seen_at and returns the same UUID.
 *
 * In-memory cache (Map) prevents a DB round-trip on every single message.
 * Cache is per-process, so it resets on restart — DB is the source of truth.
 */

import 'dotenv/config';
import { query } from '../../db/client.js';

// ─── In-memory session cache ──────────────────────────────────────────────────
// telegramId (number) → internalUuid (string)

const _cache = new Map();

// ─── getOrCreateSession ───────────────────────────────────────────────────────

/**
 * Retrieve (or create) the internal UUID for a Telegram user.
 * This is the primary mapping function called on every incoming message.
 *
 * @param {number} telegramId  - msg.chat.id from Telegram
 * @param {{
 *   username?:   string,
 *   first_name?: string,
 * }} [userInfo]               - Optional Telegram profile info to store/update
 *
 * @returns {Promise<string>} Internal UUID for this Telegram user
 */
export async function getOrCreateSession(telegramId, userInfo = {}) {
    // ── Cache hit ───────────────────────────────────────────────────────────────
    if (_cache.has(telegramId)) {
        // Still update last_seen_at in background — fire and forget
        query(
            `UPDATE telegram_sessions SET last_seen_at = NOW() WHERE telegram_id = $1`,
            [telegramId]
        ).catch(() => { }); // non-critical

        return _cache.get(telegramId);
    }

    // ── DB lookup ───────────────────────────────────────────────────────────────
    const { username = null, first_name = null } = userInfo;

    const result = await query(
        `INSERT INTO telegram_sessions (telegram_id, username, first_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (telegram_id) DO UPDATE
       SET last_seen_at = NOW(),
           username      = COALESCE(EXCLUDED.username, telegram_sessions.username),
           first_name    = COALESCE(EXCLUDED.first_name, telegram_sessions.first_name)
     RETURNING internal_uuid`,
        [telegramId, username, first_name]
    );

    const internalUuid = result.rows[0].internal_uuid;

    // Populate cache for subsequent messages
    _cache.set(telegramId, internalUuid);

    return internalUuid;
}

/**
 * Look up an existing session by telegram_id.
 * Returns null if no session exists (user has never messaged the bot).
 *
 * @param {number} telegramId
 * @returns {Promise<{ internal_uuid: string, username: string, created_at: Date } | null>}
 */
export async function getSessionByTelegramId(telegramId) {
    const result = await query(
        `SELECT internal_uuid, username, first_name, created_at, last_seen_at
     FROM   telegram_sessions
     WHERE  telegram_id = $1`,
        [telegramId]
    );
    return result.rows.length > 0 ? result.rows[0] : null;
}

/**
 * Clear the in-memory cache (used in tests and after DB resets).
 */
export function clearSessionCache() {
    _cache.clear();
}
