import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

// ─── Schema ───────────────────────────────────────────────────────────────────

const EventSchema = new Schema(
    {
        // Core fields populated by scraper
        title: {
            type: String,
            required: [true, 'Event title is required'],
            trim: true,
        },
        description: {
            type: String,
            default: '',
            trim: true,
        },
        category: {
            type: String,
            default: '',
            trim: true,
            index: true,
        },
        location: {
            type: String,
            default: '',
        },
        date: {
            type: Date,
            index: true,
        },
        price: {
            type: Number,
            default: 0,
            min: 0,
        },
        source: {
            type: String,    // scraper identifier, e.g. "eventbrite", "meetup"
            index: true,
        },
        sourceUrl: {
            type: String,
            unique: true,     // prevents duplicate scrapes of the same URL
            sparse: true,     // allow null (some scrapers may not have a URL)
        },

        // ── Embedding ─────────────────────────────────────────────────────────────
        // Generated from: title + description + category
        // Model: sentence-transformers/all-MiniLM-L6-v2 → 384 dimensions
        // Can be used for vector similarity search (cosine similarity)
        embedding: {
            type: [Number],
            default: undefined,   // not stored until explicitly generated
        },
        embeddedAt: {
            type: Date,           // timestamp of last embedding generation
        },
    },
    {
        timestamps: true,       // adds createdAt + updatedAt automatically
        collection: 'events',
    }
);

// ─── Indices ──────────────────────────────────────────────────────────────────

// Text index for basic keyword search (complementary to vector search)
EventSchema.index({ title: 'text', description: 'text' });

// Compound index for date + category filtering
EventSchema.index({ date: 1, category: 1 });

// ─── Virtual: hasEmbedding ────────────────────────────────────────────────────

EventSchema.virtual('hasEmbedding').get(function () {
    return Array.isArray(this.embedding) && this.embedding.length > 0;
});

// ─── Model Export ─────────────────────────────────────────────────────────────

// Guard against model recompilation in watch/test environments
const Event = models.Event || model('Event', EventSchema);
export default Event;
