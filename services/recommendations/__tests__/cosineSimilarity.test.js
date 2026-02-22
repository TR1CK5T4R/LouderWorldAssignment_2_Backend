/**
 * services/recommendations/__tests__/cosineSimilarity.test.js
 * Pure unit tests — no mocks, no external dependencies.
 */

import { describe, it, expect } from '@jest/globals';
import { cosineSimilarity } from '../cosineSimilarity.js';

describe('cosineSimilarity()', () => {

    // ── Core math ──────────────────────────────────────────────────────────────

    it('returns 1.0 for identical vectors', () => {
        const v = [0.1, 0.5, 0.3, 0.8];
        expect(cosineSimilarity(v, v)).toBeCloseTo(1.0, 5);
    });

    it('returns 0 for orthogonal vectors', () => {
        // [1, 0] and [0, 1] are perpendicular — zero dot product
        expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    });

    it('returns -1 for exactly opposite vectors', () => {
        expect(cosineSimilarity([1, 0, 0], [-1, 0, 0])).toBeCloseTo(-1, 5);
    });

    it('returns a value in [-1, 1] for arbitrary vectors', () => {
        const a = [0.2, 0.8, -0.5, 0.1];
        const b = [-0.3, 0.4, 0.9, 0.7];
        const score = cosineSimilarity(a, b);
        expect(score).toBeGreaterThanOrEqual(-1);
        expect(score).toBeLessThanOrEqual(1);
    });

    it('is symmetric: similarity(a, b) === similarity(b, a)', () => {
        const a = [0.6, 0.3, 0.1];
        const b = [0.1, 0.8, 0.5];
        expect(cosineSimilarity(a, b)).toBeCloseTo(cosineSimilarity(b, a), 10);
    });

    it('correctly scores higher for semantically closer vectors', () => {
        // "query" is closer to "similar" than to "different"
        const query = [1.0, 1.0, 0.0];
        const similar = [0.9, 0.8, 0.1];   // same general direction
        const diff = [0.0, 0.1, 1.0];   // very different direction

        expect(cosineSimilarity(query, similar))
            .toBeGreaterThan(cosineSimilarity(query, diff));
    });

    it('works with high-dimensional vectors (384-dim)', () => {
        const a = Array.from({ length: 384 }, () => Math.random());
        const b = Array.from({ length: 384 }, () => Math.random());
        const score = cosineSimilarity(a, b);
        expect(score).toBeGreaterThanOrEqual(-1);
        expect(score).toBeLessThanOrEqual(1);
    });

    // ── Edge cases & validation ─────────────────────────────────────────────────

    it('throws when vectors have different lengths', () => {
        expect(() => cosineSimilarity([1, 2, 3], [1, 2])).toThrow('length mismatch');
    });

    it('throws for empty vectors', () => {
        expect(() => cosineSimilarity([], [])).toThrow('non-empty');
    });

    it('throws when either vector is a zero vector', () => {
        expect(() => cosineSimilarity([0, 0, 0], [1, 2, 3])).toThrow('zero-magnitude');
        expect(() => cosineSimilarity([1, 2, 3], [0, 0, 0])).toThrow('zero-magnitude');
    });

    it('throws when inputs are not arrays', () => {
        expect(() => cosineSimilarity('abc', [1, 2])).toThrow('arrays');
        expect(() => cosineSimilarity([1, 2], null)).toThrow('arrays');
    });
});
