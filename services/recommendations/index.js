/**
 * services/recommendations/index.js
 * Barrel export for the recommendation engine.
 *
 * Usage:
 *   import { recommendEvents, cosineSimilarity } from './services/recommendations/index.js';
 */

export { recommendEvents, UserPreferencesNotFoundError, MissingEmbeddingError }
    from './recommendationEngine.js';

export { cosineSimilarity } from './cosineSimilarity.js';
