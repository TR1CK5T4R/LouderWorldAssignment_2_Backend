import { formatAIMessage } from '../llm/responseFormatter.js';
import { extractPreferences } from '../llm/preferenceExtractor.js';
import { generateEventEmbedding } from '../embeddings/embeddings.js';
import { saveOrUpdatePreferences } from '../db/userPreferencesService.js';
import { recommendEvents, UserPreferencesNotFoundError, MissingEmbeddingError } from '../recommendations/recommendationEngine.js';
import { TimeoutError } from '../../utils/errors.js';
import logger from '../../utils/logger.js';

/**
 * Throw a TimeoutError immediately if the abort signal has already fired.
 * Call this at the start of each expensive step so we bail out fast.
 */
function checkAborted(signal) {
    if (signal?.aborted) throw new TimeoutError();
}

class ChatService {
    /**
     * Process a user chat message and return a formatted response with recommendations.
     * Checks signal.aborted before every expensive step to avoid wasted API calls.
     */
    async processChatMessage(userId, message, signal) {
        try {
            // ── Step 1: Extract Preferences ───────────────────────────────
            checkAborted(signal);
            logger.info('[ChatService] Extracting preferences', { userId });
            const prefs = await extractPreferences(message, signal);

            // ── Step 2: Generate Embedding (best-effort) ──────────────────
            // Embedding via HuggingFace can fail/timeout on cold starts.
            // We catch here so the rest of the pipeline still runs.
            checkAborted(signal);
            let embeddingVector = null;
            try {
                const embeddingText = this._buildEmbeddingText(prefs, message);
                logger.info('[ChatService] Generating embedding', { embeddingText });
                embeddingVector = await generateEventEmbedding(embeddingText);
            } catch (embErr) {
                logger.warn('[ChatService] Embedding failed — continuing without vector', {
                    error: embErr.message,
                });
            }

            // ── Step 3: Persist Preferences ───────────────────────────────
            checkAborted(signal);
            logger.info('[ChatService] Saving preferences', { userId });
            try {
                await saveOrUpdatePreferences(userId, { ...prefs, embeddingVector });
            } catch (saveErr) {
                // Don't block the response if DB write fails
                logger.warn('[ChatService] Failed to save preferences', { error: saveErr.message });
            }

            // ── Step 4: Recommend Events ──────────────────────────────────
            // Skip recommendation if we have no embedding vector (HF cold start).
            // Return a helpful warming-up message rather than crashing with 500.
            if (!embeddingVector) {
                logger.warn('[ChatService] No embedding vector — skipping recommendations', { userId });
                return {
                    message: "I'm warming up my AI engine 🔥 — your preferences have been saved! Send another message in 10–15 seconds and I'll have personalised event recommendations ready for you.",
                    recommendations: [],
                };
            }

            checkAborted(signal);
            logger.info('[ChatService] Fetching recommendations', { userId });
            let recommendations;
            try {
                recommendations = await recommendEvents(userId);
            } catch (err) {
                if (err instanceof UserPreferencesNotFoundError) {
                    // Retry once — preferences may have just been saved
                    try {
                        recommendations = await recommendEvents(userId);
                    } catch (retryErr) {
                        logger.warn('[ChatService] Retry also failed', { error: retryErr.message });
                        recommendations = [];
                    }
                } else if (err instanceof MissingEmbeddingError) {
                    // Embedding was null when saved — treat as no results
                    logger.warn('[ChatService] MissingEmbeddingError on recommend', { userId });
                    recommendations = [];
                } else {
                    throw err;
                }
            }

            // ── Step 5: Format Response ───────────────────────────────────
            const aiMessage = formatAIMessage(prefs, recommendations.length);
            return { message: aiMessage, recommendations };

        } catch (err) {
            if (err instanceof TimeoutError) throw err;
            if (err.name === 'AbortError' || signal?.aborted) throw new TimeoutError();
            throw err;
        }
    }

    _buildEmbeddingText(prefs, rawMessage) {
        const parts = [
            prefs.genres?.join(' ') ?? '',
            prefs.locationPreference ?? '',
            prefs.crowdType ?? '',
        ].filter(s => s && s !== 'any').join(' ').trim();

        return parts || rawMessage.trim();
    }
}

export const chatService = new ChatService();
