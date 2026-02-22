/**
 * services/embeddings/embeddings.js
 *
 * Core utility for generating semantic embeddings from text using 
 * Hugging Face's sentence-transformers/all-MiniLM-L6-v2 model.
 *
 * Primary export:
 *   generateEventEmbedding(text: string) → Promise<number[]>
 */

// import { getGemini } from '../llm/geminiClient.js';
import { getHuggingFaceClient } from '../llm/huggingFaceClient.js';

// ─── Config ───────────────────────────────────────────────────────────────────

// const MODEL = 'gemini-embedding-001';
const MODEL = 'sentence-transformers/all-MiniLM-L6-v2';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Normalizes a vector to unit length (L2 norm = 1).
 * Crucial for pgvector and MongoDB vector search using dot product/cosine similarity.
 * @param {number[]} vector
 * @returns {number[]}
 */
function normalizeVector(vector) {
    const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    if (magnitude === 0) return vector;
    return vector.map(val => val / magnitude);
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Generate a normalized semantic embedding vector for the given text.
 *
 * For events, pass: `${title} ${description} ${category}`
 * The resulting vector can be used for cosine-similarity recommendation.
 *
 * @param   {string} text - Plain text to embed
 * @returns {Promise<number[]>}  Float array (384 dims for all-MiniLM-L6-v2)
 * @throws  {Error} If the embedding client fails or text is empty
 */
export async function generateEventEmbedding(text) {
    if (!text || typeof text !== 'string' || !text.trim()) {
        throw new Error('[embeddings] generateEventEmbedding requires non-empty text input.');
    }

    try {
        /* ==== GEMINI IMPLEMENTATION (COMMENTED OUT) ====
        const gemini = getGemini();
        const model = gemini.getGenerativeModel({ model: MODEL });
        const result = await model.embedContent(text.trim());
        const vector = result.embedding.values;

        if (!Array.isArray(vector) || vector.length === 0) {
            throw new Error('[embeddings] Gemini model returned an empty or invalid vector.');
        }
        */

        // ==== HUGGING FACE IMPLEMENTATION ====
        const hf = getHuggingFaceClient();
        const vector = await hf.featureExtraction({
            model: MODEL,
            inputs: text.trim(),
        });

        if (!Array.isArray(vector) || vector.length === 0) {
            throw new Error('[embeddings] Hugging Face model returned an empty or invalid vector.');
        }

        return normalizeVector(vector);
    } catch (err) {
        console.error('[embeddings] Error generating embedding via LLM:', err.message);
        throw err;
    }
}
