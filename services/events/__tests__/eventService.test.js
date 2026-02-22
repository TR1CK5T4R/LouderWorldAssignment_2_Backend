/**
 * services/events/__tests__/eventService.test.js
 * Unit tests for saveScrapedEvent and query helpers.
 *
 * Both the embedding utility AND mongoose are mocked —
 * no MongoDB instance or HuggingFace token needed.
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ─── Mock generateEventEmbedding ─────────────────────────────────────────────

const mockGenerateEmbedding = jest.fn();

jest.unstable_mockModule('../../embeddings/embeddings.js', () => ({
    generateEventEmbedding: mockGenerateEmbedding,
}));

// ─── Mock db/mongo.js ─────────────────────────────────────────────────────────

jest.unstable_mockModule('../../../db/mongo.js', () => ({
    connectMongo: jest.fn().mockResolvedValue(undefined),
    disconnectMongo: jest.fn().mockResolvedValue(undefined),
    mongoose: {},
}));

// ─── Mock mongoose Event model ────────────────────────────────────────────────

const mockFindOneAndUpdate = jest.fn();
const mockFind = jest.fn();
const mockFindById = jest.fn();

jest.unstable_mockModule('../../../models/Event.js', () => ({
    default: {
        findOneAndUpdate: mockFindOneAndUpdate,
        find: mockFind,
        findById: mockFindById,
    },
}));

// Dynamic imports after mocks
const { saveScrapedEvent, getEventsByCategory, getEventById } =
    await import('../eventService.js');

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const FAKE_VECTOR = Array.from({ length: 384 }, (_, i) => i * 0.001);

const SAMPLE_EVENT_DATA = {
    title: 'Jazz Night at the Park',
    description: 'A relaxing evening of live jazz and blues.',
    category: 'music',
    location: 'Central Park',
    date: '2025-07-12',
    price: 15,
    source: 'eventbrite',
    sourceUrl: 'https://eventbrite.com/jazz-night-123',
};

const SAVED_DOC = {
    _id: '65f1a2b3c4d5e6f7a8b9c0d1',
    ...SAMPLE_EVENT_DATA,
    embedding: FAKE_VECTOR,
    embeddedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
};

// ─── Tests: saveScrapedEvent ──────────────────────────────────────────────────

describe('saveScrapedEvent()', () => {
    beforeEach(() => {
        mockGenerateEmbedding.mockReset();
        mockFindOneAndUpdate.mockReset();
    });

    it('returns the saved document with embedding', async () => {
        mockGenerateEmbedding.mockResolvedValueOnce(FAKE_VECTOR);
        mockFindOneAndUpdate.mockResolvedValueOnce(SAVED_DOC);

        const result = await saveScrapedEvent(SAMPLE_EVENT_DATA);

        expect(result).toEqual(SAVED_DOC);
        expect(result.embedding).toHaveLength(384);
    });

    it('builds embedding text from title + description + category', async () => {
        mockGenerateEmbedding.mockResolvedValueOnce(FAKE_VECTOR);
        mockFindOneAndUpdate.mockResolvedValueOnce(SAVED_DOC);

        await saveScrapedEvent(SAMPLE_EVENT_DATA);

        // Verify embedding was called with the concatenated string
        const expectedText = 'Jazz Night at the Park A relaxing evening of live jazz and blues. music';
        expect(mockGenerateEmbedding).toHaveBeenCalledWith(expectedText);
    });

    it('stores the embedding vector in the $set update', async () => {
        mockGenerateEmbedding.mockResolvedValueOnce(FAKE_VECTOR);
        mockFindOneAndUpdate.mockResolvedValueOnce(SAVED_DOC);

        await saveScrapedEvent(SAMPLE_EVENT_DATA);

        const [, updateDoc] = mockFindOneAndUpdate.mock.calls[0];
        expect(updateDoc.$set.embedding).toEqual(FAKE_VECTOR);
        expect(updateDoc.$set.embeddedAt).toBeInstanceOf(Date);
    });

    it('upserts by sourceUrl when provided', async () => {
        mockGenerateEmbedding.mockResolvedValueOnce(FAKE_VECTOR);
        mockFindOneAndUpdate.mockResolvedValueOnce(SAVED_DOC);

        await saveScrapedEvent(SAMPLE_EVENT_DATA);

        const [filter, , options] = mockFindOneAndUpdate.mock.calls[0];
        expect(filter).toEqual({ sourceUrl: SAMPLE_EVENT_DATA.sourceUrl });
        expect(options.upsert).toBe(true);
        expect(options.new).toBe(true);
    });

    it('falls back to title+source filter when sourceUrl is absent', async () => {
        mockGenerateEmbedding.mockResolvedValueOnce(FAKE_VECTOR);
        mockFindOneAndUpdate.mockResolvedValueOnce(SAVED_DOC);

        const { sourceUrl: _, ...noUrlData } = SAMPLE_EVENT_DATA;
        await saveScrapedEvent(noUrlData);

        const [filter] = mockFindOneAndUpdate.mock.calls[0];
        expect(filter).toEqual({ title: SAMPLE_EVENT_DATA.title, source: SAMPLE_EVENT_DATA.source });
    });

    it('uses empty string defaults for missing description/category', async () => {
        mockGenerateEmbedding.mockResolvedValueOnce(FAKE_VECTOR);
        mockFindOneAndUpdate.mockResolvedValueOnce({ ...SAVED_DOC, description: '', category: '' });

        await saveScrapedEvent({ title: 'Mystery Event' });

        // Embedding text should just be the title when description/category are empty
        expect(mockGenerateEmbedding).toHaveBeenCalledWith('Mystery Event');
    });

    it('re-throws errors from the embedding utility', async () => {
        mockGenerateEmbedding.mockRejectedValueOnce(new Error('HuggingFace API timeout'));

        await expect(saveScrapedEvent(SAMPLE_EVENT_DATA))
            .rejects.toThrow('HuggingFace API timeout');
        expect(mockFindOneAndUpdate).not.toHaveBeenCalled();
    });

    it('re-throws database errors without calling embedding twice', async () => {
        mockGenerateEmbedding.mockResolvedValueOnce(FAKE_VECTOR);
        mockFindOneAndUpdate.mockRejectedValueOnce(new Error('Duplicate key'));

        await expect(saveScrapedEvent(SAMPLE_EVENT_DATA))
            .rejects.toThrow('Duplicate key');
        expect(mockGenerateEmbedding).toHaveBeenCalledTimes(1);
    });
});

// ─── Tests: getEventsByCategory ───────────────────────────────────────────────

describe('getEventsByCategory()', () => {
    beforeEach(() => mockFind.mockReset());

    it('returns events for the given category', async () => {
        const chainMock = {
            sort: jest.fn().mockReturnThis(),
            skip: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockResolvedValueOnce([SAVED_DOC]),
        };
        mockFind.mockReturnValueOnce(chainMock);

        const results = await getEventsByCategory('music');
        expect(results).toEqual([SAVED_DOC]);
        expect(mockFind).toHaveBeenCalledWith({ category: 'music' });
    });
});

// ─── Tests: getEventById ──────────────────────────────────────────────────────

describe('getEventById()', () => {
    beforeEach(() => mockFindById.mockReset());

    it('returns the event document by id', async () => {
        mockFindById.mockReturnValueOnce({ lean: jest.fn().mockResolvedValueOnce(SAVED_DOC) });

        const result = await getEventById('65f1a2b3c4d5e6f7a8b9c0d1');
        expect(result).toEqual(SAVED_DOC);
    });

    it('returns null when event is not found', async () => {
        mockFindById.mockReturnValueOnce({ lean: jest.fn().mockResolvedValueOnce(null) });

        const result = await getEventById('nonexistent-id');
        expect(result).toBeNull();
    });
});
