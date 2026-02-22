/**
 * services/embeddings/__tests__/embeddings.test.js
 * Unit tests for generateEventEmbedding utility.
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ─── Mock getGemini ──────────────────────────────────────────────────────────

const mockEmbedContent = jest.fn();
const mockGetGenerativeModel = jest.fn().mockImplementation(() => ({
    embedContent: mockEmbedContent,
}));

jest.unstable_mockModule('../../llm/geminiClient.js', () => ({
    getGemini: jest.fn().mockImplementation(() => ({
        getGenerativeModel: mockGetGenerativeModel,
    })),
    resetGemini: jest.fn(),
}));

const { generateEventEmbedding } = await import('../embeddings.js');

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('generateEventEmbedding()', () => {
    beforeEach(() => {
        mockEmbedContent.mockReset();
        mockGetGenerativeModel.mockClear();
    });

    // ── Happy path ──────────────────────────────────────────────────────────────

    it('returns a normalized number array from the embedding model', async () => {
        // [3, 4] normalized should be [0.6, 0.8] because magnitude is 5
        const fakeVector = [3, 4];
        mockEmbedContent.mockResolvedValueOnce({
            embedding: { values: fakeVector }
        });

        const result = await generateEventEmbedding('Jazz concert outdoors blues');

        expect(Array.isArray(result)).toBe(true);
        expect(result).toHaveLength(2);
        expect(result[0]).toBeCloseTo(0.6);
        expect(result[1]).toBeCloseTo(0.8);
    });

    it('passes trimmed text to embedContent', async () => {
        mockEmbedContent.mockResolvedValueOnce({
            embedding: { values: [0.1, 0.2, 0.3] }
        });

        await generateEventEmbedding('  Jazz festival  ');

        expect(mockEmbedContent).toHaveBeenCalledWith('Jazz festival');
    });

    it('calls the embedding model exactly once per invocation', async () => {
        mockEmbedContent.mockResolvedValue({
            embedding: { values: [0.1, 0.2, 0.3] }
        });

        await generateEventEmbedding('Event A');
        await generateEventEmbedding('Event B');

        // Two separate calls
        expect(mockEmbedContent).toHaveBeenCalledTimes(2);
    });

    // ── Input validation ────────────────────────────────────────────────────────

    it('throws on empty string input', async () => {
        await expect(generateEventEmbedding('')).rejects.toThrow(
            'generateEventEmbedding requires non-empty text input'
        );
        expect(mockEmbedContent).not.toHaveBeenCalled();
    });

    it('throws on whitespace-only input', async () => {
        await expect(generateEventEmbedding('   ')).rejects.toThrow(
            'generateEventEmbedding requires non-empty text input'
        );
    });

    it('throws on non-string input', async () => {
        await expect(generateEventEmbedding(null)).rejects.toThrow(
            'generateEventEmbedding requires non-empty text input'
        );
    });

    // ── Error propagation ───────────────────────────────────────────────────────

    it('propagates errors thrown by the embedding model', async () => {
        mockEmbedContent.mockRejectedValueOnce(new Error('API rate limit exceeded'));

        await expect(generateEventEmbedding('EDM Festival'))
            .rejects.toThrow('API rate limit exceeded');
    });

    it('throws if model returns an empty vector', async () => {
        mockEmbedContent.mockResolvedValueOnce({
            embedding: { values: [] }
        });

        await expect(generateEventEmbedding('Some event text'))
            .rejects.toThrow('empty or invalid vector');
    });
});

