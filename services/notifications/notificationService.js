/**
 * services/notifications/notificationService.js
 *
 * Notification system — triggered when a new/updated event is inserted.
 *
 * Flow:
 *  1. Resolve event embedding (reuse if present; generate if absent)
 *  2. Load all user preference embeddings from PostgreSQL
 *  3. Score each user via cosine similarity
 *  4. Batch INSERT notifications for users above the threshold
 *  5. Return { notified, skipped }
 *
 * Key design choices:
 *  - INSERT ... ON CONFLICT DO NOTHING  → idempotent (safe to re-run)
 *  - Threshold controlled by NOTIFICATION_SIMILARITY_THRESHOLD env var (default 0.6)
 *  - Batch INSERT via parameterised VALUES list for efficiency
 */

import 'dotenv/config';
import { query } from '../../db/client.js';
import { generateEventEmbedding } from '../embeddings/embeddings.js';
import { cosineSimilarity } from '../recommendations/cosineSimilarity.js';
import { emitToUser } from './socketService.js';

// ... (config and helpers)

/**
 * Notify all users whose preference embedding is sufficiently similar
 * to the new/updated event.
 */
export async function notifyMatchingUsers(newEvent) {
    const eventId = String(newEvent._id);

    // 1. Resolve event embedding
    let eventEmbedding = newEvent.embedding;
    if (!Array.isArray(eventEmbedding) || eventEmbedding.length === 0) {
        const text = [newEvent.title, newEvent.description, newEvent.category]
            .filter(Boolean).join(' ');
        eventEmbedding = await generateEventEmbedding(text);
    }

    // 2. Load all users with embeddings
    const users = await getAllUsersWithEmbeddings();
    if (users.length === 0) return { notified: 0, skipped: 0 };

    // 3. Score each user
    const matches = [];
    for (const user of users) {
        const userEmbedding = user.embedding_vector;
        if (!Array.isArray(userEmbedding) || userEmbedding.length === 0) continue;

        let score;
        try {
            score = cosineSimilarity(eventEmbedding, userEmbedding);
        } catch (err) { continue; }

        if (score >= SIMILARITY_THRESHOLD) {
            matches.push({ userId: user.user_id, score });
        }
    }

    const skipped = users.length - matches.length;
    if (matches.length === 0) return { notified: 0, skipped };

    // 4. Batch INSERT notifications
    const message = buildNotificationMessage(newEvent);
    const values = [];
    const params = [];

    matches.forEach(({ userId }, i) => {
        const base = i * 3;
        values.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
        params.push(userId, eventId, message);
    });

    const insertSQL = `
        INSERT INTO notifications (user_id, event_id, message)
        VALUES ${values.join(', ')}
        ON CONFLICT (user_id, event_id) DO NOTHING
        RETURNING id;
    `;

    const result = await query(insertSQL, params);
    const actuallyInserted = result.rowCount ?? result.rows.length;

    // 5. Emit real-time events via Socket.io
    matches.forEach(({ userId }) => {
        emitToUser(userId, 'notification', {
            id: Date.now(), // Fallback ID for UI
            message,
            eventId,
            createdAt: new Date()
        });
    });

    console.log(`[notifications] Real-time alerts emitted to ${matches.length} user(s)`);

    return { notified: actuallyInserted, skipped };
}

// ─── Bonus Queries ────────────────────────────────────────────────────────────

/**
 * Retrieve all unread notifications for a user, most recent first.
 *
 * @param {string} userId
 * @returns {Promise<Array<{ id, user_id, event_id, message, is_read, created_at }>>}
 */
export async function getUnreadNotifications(userId) {
    const result = await query(
        `SELECT id, user_id, event_id, message, is_read, created_at
     FROM   notifications
     WHERE  user_id = $1 AND is_read = FALSE
     ORDER  BY created_at DESC`,
        [userId]
    );
    return result.rows;
}

/**
 * Mark a notification as read.
 *
 * @param {string} notificationId - UUID of the notification
 * @returns {Promise<boolean>} true if updated, false if not found
 */
export async function markNotificationRead(notificationId) {
    const result = await query(
        `UPDATE notifications SET is_read = TRUE WHERE id = $1 RETURNING id`,
        [notificationId]
    );
    return (result.rowCount ?? 0) > 0;
}

/**
 * Mark all notifications as read for a given user.
 *
 * @param {string} userId - ID of the user
 * @returns {Promise<number>} number of updated rows
 */
export async function markAllNotificationsRead(userId) {
    const result = await query(
        `UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE RETURNING id`,
        [userId]
    );
    return result.rowCount ?? result.rows.length;
}
