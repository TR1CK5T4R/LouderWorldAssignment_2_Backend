/**
 * services/recommendations/recommendationEngine.js
 *
 * Cross-database recommendation engine.
 *
 * Pipeline:
 *  1. Load user preference embedding  → PostgreSQL (user_preferences.embedding_vector)
 *  2. Query candidate events          → MongoDB    (events with embedding, location=Sydney)
 *  3. Score each event                → cosine similarity
 *  4. Filter by budget + date         → JS-side
 *  5. Sort descending by score        → return top N (default 5)
 *
 * Usage:
 *   import { recommendEvents } from './services/recommendations/index.js';
 *   const events = await recommendEvents(userId);
 */

import { getPreferencesByUser } from '../db/userPreferencesService.js';
import { connectMongo } from '../../db/mongo.js';
import Event from '../../models/Event.js';
import { cosineSimilarity } from './cosineSimilarity.js';

// ─── Custom Errors ────────────────────────────────────────────────────────────

export class UserPreferencesNotFoundError extends Error {
    constructor(userId) {
        super(`[recommendEvents] No preferences found for user: ${userId}`);
        this.name = 'UserPreferencesNotFoundError';
        this.userId = userId;
    }
}

export class MissingEmbeddingError extends Error {
    constructor(userId) {
        super(
            `[recommendEvents] User ${userId} has no embedding vector. ` +
            'Call saveOrUpdatePreferences() with an embeddingVector first.'
        );
        this.name = 'MissingEmbeddingError';
        this.userId = userId;
    }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Build a MongoDB query filter for candidate events.
 *
 * City filter is applied at the DB level for efficiency.
 * Date filter (>= today) prunes past events before scoring.
 *
 * @param {number} budget  - User's max budget (0 = no restriction)
 * @param {string} city    - City to restrict to (default 'Sydney')
 * @returns {Object} Mongoose query filter
 */
function buildEventFilter(budget, city = 'Sydney') {
    const now = new Date();

    const filter = {
        // Must have a valid embedding stored
        embedding: { $exists: true, $not: { $size: 0 } },
        // City filter — case-insensitive regex on location field
        location: { $regex: city, $options: 'i' },
        // Upcoming events only
        date: { $gte: now },
    };

    // Budget constraint — only enforce when user has set a budget
    if (budget > 0) {
        filter.price = { $lte: budget };
    }

    return filter;
}

/**
 * Shape a raw Mongoose event doc into a clean recommendation result.
 * Excludes the raw embedding array from the response payload.
 *
 * @param {Object} event         - Mongoose lean document
 * @param {number} similarityScore
 * @returns {Object}
 */
function toRecommendationResult(event, similarityScore) {
    return {
        _id: event._id,
        title: event.title,
        description: event.description,
        category: event.category,
        location: event.location,
        date: event.date,
        price: event.price,
        source: event.source,
        sourceUrl: event.sourceUrl,
        similarityScore: parseFloat(similarityScore.toFixed(4)),
    };
}

// ─── Main Export ──────────────────────────────────────────────────────────────

/**
 * Recommend events for a user using cosine similarity on embeddings.
 *
 * @param {string} userId - UUID of the user (must have preferences + embedding saved)
 * @param {{
 *   limit?:     number,   // max results to return (default 5)
 *   minScore?:  number,   // minimum similarity threshold, -1..1 (default 0)
 *   forceCity?: string,   // override city filter (default 'Sydney')
 * }} [options]
 *
 * @returns {Promise<Array<{
 *   _id: string,
 *   title: string,
 *   description: string,
 *   category: string,
 *   location: string,
 *   date: Date,
 *   price: number,
 *   source: string,
 *   sourceUrl: string,
 *   similarityScore: number,
 * }>>}
 *
 * @throws {UserPreferencesNotFoundError} No preferences record for userId
 * @throws {MissingEmbeddingError}        User has no embedding_vector stored
 */
export async function recommendEvents(userId, options = {}) {
    const {
        limit = 5,
        minScore = 0,
        forceCity = 'Sydney',
    } = options;

    // ── Step 1: Load user preferences from PostgreSQL ─────────────────────────
    const userPrefs = await getPreferencesByUser(userId);

    if (!userPrefs) {
        throw new UserPreferencesNotFoundError(userId);
    }

    const userEmbedding = userPrefs.embedding_vector;

    if (!Array.isArray(userEmbedding) || userEmbedding.length === 0) {
        throw new MissingEmbeddingError(userId);
    }

    // ── Step 2: Query candidate events from MongoDB ───────────────────────────
    await connectMongo();

    const filter = buildEventFilter(userPrefs.budget, forceCity);

    const events = await Event
        .find(filter)
        .lean();   // plain objects → faster, no Mongoose overhead

    if (events.length === 0) {
        console.log(`[recommendEvents] No candidate events found for city="${forceCity}".`);
        return [];
    }

    console.log(`[recommendEvents] Scoring ${events.length} candidate event(s) for user ${userId}`);

    // ── Step 3 & 4: Score + filter by similarity threshold ───────────────────
    const scored = [];

    for (const event of events) {
        if (!Array.isArray(event.embedding) || event.embedding.length === 0) continue;

        // JS-side budget guard — catches events that slipped through
        // (e.g. price field missing, mock environments, edge cases)
        if (userPrefs.budget > 0 && event.price > userPrefs.budget) continue;

        let score;
        try {
            score = cosineSimilarity(userEmbedding, event.embedding);
        } catch (err) {
            // Mismatched dims or zero vector — skip gracefully
            console.warn(`[recommendEvents] Skipping event "${event.title}": ${err.message}`);
            continue;
        }

        if (score >= minScore) {
            scored.push({ event, score });
        }
    }

    // ── Step 5: Sort descending by score ──────────────────────────────────────
    scored.sort((a, b) => b.score - a.score);

    // ── Step 6: Slice + shape output ──────────────────────────────────────────
    const top = scored.slice(0, limit);

    console.log(`[recommendEvents] Returning top ${top.length} recommendation(s).`);

    return top.map(({ event, score }) => toRecommendationResult(event, score));
}
