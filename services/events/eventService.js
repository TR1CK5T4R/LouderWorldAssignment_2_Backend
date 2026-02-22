/**
 * services/events/eventService.js
 * Scraper integration layer — saves events to MongoDB with embeddings.
 *
 * Called by any scraper after collecting raw event data.
 * Automatically generates and stores an embedding for each event
 * from: title + description + category
 */

import Event from '../../models/Event.js';
import { connectMongo } from '../../db/mongo.js';
import { generateEventEmbedding } from '../embeddings/embeddings.js';

// ─── saveScrapedEvent ─────────────────────────────────────────────────────────

/**
 * Persist a scraped event to MongoDB, auto-generating its embedding.
 *
 * If an event with the same `sourceUrl` already exists (upsert by sourceUrl),
 * it is updated in place and the embedding is refreshed.
 *
 * @param {{
 *   title:       string,
 *   description?:string,
 *   category?:   string,
 *   location?:   string,
 *   date?:       Date | string,
 *   price?:      number,
 *   source?:     string,
 *   sourceUrl?:  string,
 * }} eventData - Raw data from the scraper
 *
 * @returns {Promise<import('../../models/Event.js').default>} Saved Mongoose document
 * @throws  Will re-throw any embedding or database errors
 */
export async function saveScrapedEvent(eventData) {
    await connectMongo();

    const {
        title,
        description = '',
        category = '',
        location = '',
        date,
        price = 0,
        source = '',
        sourceUrl = undefined,
    } = eventData;

    // ── 1. Build embedding input text ──────────────────────────────────────────
    // Concatenate the three most semantically rich fields
    const embeddingText = [title, description, category]
        .map(s => s.trim())
        .filter(Boolean)
        .join(' ');

    // ── 2. Generate embedding vector ───────────────────────────────────────────
    console.log(`[eventService] Generating embedding for: "${title}"`);
    const embedding = await generateEventEmbedding(embeddingText);
    const embeddedAt = new Date();

    // ── 3. Upsert into MongoDB ─────────────────────────────────────────────────
    const filter = sourceUrl ? { sourceUrl } : { title, source };  // fallback key if no URL

    const saved = await Event.findOneAndUpdate(
        filter,
        {
            $set: {
                title,
                description,
                category,
                location,
                date: date ? new Date(date) : undefined,
                price,
                source,
                sourceUrl,
                embedding,
                embeddedAt,
            },
        },
        {
            upsert: true,   // create if not found
            new: true,   // return updated document
            setDefaultsOnInsert: true,
            runValidators: true,
        }
    );

    console.log(`[eventService] Saved event: "${saved.title}" (id: ${saved._id})`);
    console.log(`[eventService] Embedding dims: ${saved.embedding.length}`);

    return saved;
}

// ─── getEventsByCategory ──────────────────────────────────────────────────────

/**
 * Retrieve events filtered by category, sorted by date descending.
 *
 * @param {string} category
 * @param {{ limit?: number, skip?: number }} [options]
 * @returns {Promise<Array>}
 */
export async function getEventsByCategory(category, { limit = 20, skip = 0 } = {}) {
    await connectMongo();
    return Event.find({ category })
        .sort({ date: -1 })
        .skip(skip)
        .limit(limit)
        .select('-embedding')    // exclude large vector from list views
        .lean();
}

/**
 * Retrieve a single event with its embedding included.
 * @param {string} id - MongoDB ObjectId string
 * @returns {Promise<Object|null>}
 */
export async function getEventById(id) {
    await connectMongo();
    return Event.findById(id).lean();
}
