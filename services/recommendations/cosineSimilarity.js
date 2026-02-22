/**
 * services/recommendations/cosineSimilarity.js
 * Pure math utility — no external dependencies.
 *
 * Computes the cosine similarity between two equal-length numeric vectors.
 * Result range: -1 (opposite) → 0 (orthogonal) → 1 (identical direction).
 *
 * For semantic embeddings, higher = more semantically similar.
 */

/**
 * Compute dot product of two vectors.
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number}
 */
function dot(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
}

/**
 * Compute the L2 (Euclidean) magnitude of a vector.
 * @param {number[]} v
 * @returns {number}
 */
function magnitude(v) {
    return Math.sqrt(v.reduce((sum, x) => sum + x * x, 0));
}

/**
 * Compute cosine similarity between two numeric vectors.
 *
 * @param {number[]} vecA - First embedding vector
 * @param {number[]} vecB - Second embedding vector
 * @returns {number} Similarity score in range [-1, 1]
 *
 * @throws {Error} If vectors have different lengths
 * @throws {Error} If either vector has zero magnitude (prevents division by zero)
 */
export function cosineSimilarity(vecA, vecB) {
    if (!Array.isArray(vecA) || !Array.isArray(vecB)) {
        throw new Error('[cosineSimilarity] Both inputs must be arrays.');
    }
    if (vecA.length !== vecB.length) {
        throw new Error(
            `[cosineSimilarity] Vector length mismatch: ${vecA.length} vs ${vecB.length}.`
        );
    }
    if (vecA.length === 0) {
        throw new Error('[cosineSimilarity] Vectors must be non-empty.');
    }

    const magA = magnitude(vecA);
    const magB = magnitude(vecB);

    if (magA === 0 || magB === 0) {
        throw new Error(
            '[cosineSimilarity] Cannot compute similarity for a zero-magnitude vector.'
        );
    }

    // Clamp to [-1, 1] to guard against floating-point precision issues
    return Math.max(-1, Math.min(1, dot(vecA, vecB) / (magA * magB)));
}
