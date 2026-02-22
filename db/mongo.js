/**
 * db/mongo.js
 * Mongoose connection singleton for MongoDB.
 *
 * Usage:
 *   import { connectMongo, disconnectMongo } from './db/mongo.js';
 *   await connectMongo();
 */

import mongoose from 'mongoose';
import 'dotenv/config';

let _connected = false;

/**
 * Connect to MongoDB using MONGODB_URI from .env.
 * Safe to call multiple times — skips if already connected.
 */
export async function connectMongo() {
    if (_connected || mongoose.connection.readyState === 1) return;

    const uri = process.env.MONGODB_URI;
    if (!uri) {
        throw new Error(
            '[mongo] MONGODB_URI is not set. Add it to your .env file.\n' +
            'Example: MONGODB_URI=mongodb://localhost:27017/louderworld'
        );
    }

    try {
        await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 5000,
        });

        _connected = true;
        console.log('[mongo] Connected to MongoDB:', mongoose.connection.host);
    } catch (err) {
        console.error('[mongo] Failed to connect to MongoDB:', err.message);
        console.warn('[mongo] Running without MongoDB. Some features may be unavailable.');
    }
}

/**
 * Gracefully close the MongoDB connection.
 */
export async function disconnectMongo() {
    if (!_connected) return;
    await mongoose.disconnect();
    _connected = false;
    console.log('[mongo] Disconnected from MongoDB.');
}

// Surface the mongoose instance for advanced use
export { mongoose };
