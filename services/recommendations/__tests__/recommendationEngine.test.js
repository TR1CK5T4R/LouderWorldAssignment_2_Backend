/**
 * services/recommendations/__tests__/recommendationEngine.test.js
 * Unit tests for recommendEvents() — all external dependencies mocked.
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockGetPreferences = jest.fn();
const mockEventFind = jest.fn();
const mockConnectMongo = jest.fn().mockResolvedValue(undefined);

jest.unstable_mockModule('../../db/userPreferencesService.js', () => ({
    getPreferencesByUser: mockGetPreferences,
}));

jest.unstable_mockModule('../../../db/mongo.js', () => ({
    connectMongo: mockConnectMongo,
    disconnectMongo: jest.fn(),
    mongoose: {},
}));

jest.unstable_mockModule('../../../models/Event.js', () => ({
    default: { find: mockEventFind },
}));

// Dynamic import after mocks
const {
    recommendEvents,
    UserPreferencesNotFoundError,
    MissingEmbeddingError,
} = await import('../recommendationEngine.js');

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const USER_ID = '550e8400-e29b-41d4-a716-446655440000';

// 3-dim unit vectors for easy score prediction
const USER_EMBEDDING = [1, 0, 0];   // points in X direction

const FUTURE_DATE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days ahead
const PAST_DATE = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000); // 1 day ago

// Events: embeddings aligned differently so we can predict ranking
function makeEvent(overrides) {
    return {
        _id: `id_${Math.random()}`,
        title: 'Test Event',
        description: 'A test event',
        category: 'music',
        location: 'Sydney CBD',
        date: FUTURE_DATE,
        price: 20,
        source: 'test',
        sourceUrl: `https://example.com/${Math.random()}`,
        embedding: [0.5, 0.5, 0],  // default — moderate similarity to USER_EMBEDDING
        ...overrides,
    };
}

const HIGH_MATCH_EVENT = makeEvent({ title: 'High Match', embedding: [1, 0.1, 0], price: 30 });
const MED_MATCH_EVENT = makeEvent({ title: 'Med Match', embedding: [0.7, 0.7, 0], price: 15 });
const LOW_MATCH_EVENT = makeEvent({ title: 'Low Match', embedding: [0, 1, 0], price: 10 });

function mockFindChain(docs) {
    return { lean: jest.fn().mockResolvedValueOnce(docs) };
}

function mockUserPrefs(overrides = {}) {
    return {
        user_id: USER_ID,
        genres: ['jazz'],
        budget: 50,
        preferred_dates: [],
        location_preference: 'Sydney',
        crowd_type: 'any',
        embedding_vector: USER_EMBEDDING,
        ...overrides,
    };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('recommendEvents()', () => {
    beforeEach(() => {
        mockGetPreferences.mockReset();
        mockEventFind.mockReset();
        mockConnectMongo.mockResolvedValue(undefined);
    });

    // ── Happy path ──────────────────────────────────────────────────────────────

    it('returns top 5 events sorted by similarity score descending', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        // 6 events → should return only top 5
        const events = [
            makeEvent({ title: 'E1', embedding: [1, 0, 0] }),      // score ~1.0
            makeEvent({ title: 'E2', embedding: [0.9, 0.1, 0] }),  // score ~0.99
            makeEvent({ title: 'E3', embedding: [0.7, 0.7, 0] }),  // score ~0.7
            makeEvent({ title: 'E4', embedding: [0.5, 0.5, 0] }),  // score ~0.71
            makeEvent({ title: 'E5', embedding: [0.3, 0.9, 0] }),  // score ~0.3
            makeEvent({ title: 'E6', embedding: [0, 1, 0] }),       // score 0
        ];
        mockEventFind.mockReturnValueOnce(mockFindChain(events));

        const results = await recommendEvents(USER_ID);

        expect(results).toHaveLength(5);
        // Verify descending order
        for (let i = 0; i < results.length - 1; i++) {
            expect(results[i].similarityScore).toBeGreaterThanOrEqual(results[i + 1].similarityScore);
        }
    });

    it('includes similarityScore on each returned event', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        mockEventFind.mockReturnValueOnce(mockFindChain([HIGH_MATCH_EVENT]));

        const [result] = await recommendEvents(USER_ID);

        expect(result).toHaveProperty('similarityScore');
        expect(typeof result.similarityScore).toBe('number');
        expect(result.similarityScore).toBeGreaterThan(0);
        expect(result.similarityScore).toBeLessThanOrEqual(1);
    });

    it('does NOT include the embedding array in the response', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        mockEventFind.mockReturnValueOnce(mockFindChain([HIGH_MATCH_EVENT]));

        const [result] = await recommendEvents(USER_ID);

        expect(result).not.toHaveProperty('embedding');
        expect(result).not.toHaveProperty('embeddedAt');
    });

    // ── Budget filter ───────────────────────────────────────────────────────────

    it('filters out events over budget when budget > 0', async () => {
        const cheapEvent = makeEvent({ title: 'Cheap', price: 10, embedding: [0.9, 0.1, 0] });
        const expensiveEvent = makeEvent({ title: 'Expensive', price: 100, embedding: [1.0, 0.0, 0] });
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs({ budget: 20 }));
        mockEventFind.mockReturnValueOnce(mockFindChain([cheapEvent, expensiveEvent]));

        const results = await recommendEvents(USER_ID);

        const titles = results.map(r => r.title);
        expect(titles).toContain('Cheap');
        expect(titles).not.toContain('Expensive');
    });

    it('includes all events regardless of price when budget = 0', async () => {
        const anyPriceEvent = makeEvent({ title: 'Any Price', price: 999, embedding: [1, 0, 0] });
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs({ budget: 0 }));
        // Budget = 0 → no price filter applied at DB level;
        // We verify the returned filter doesn't have a price constraint
        mockEventFind.mockReturnValueOnce(mockFindChain([anyPriceEvent]));

        const results = await recommendEvents(USER_ID);

        expect(results[0].title).toBe('Any Price');
        // Verify the MongoDB filter used has no 'price' key
        const [mongoFilter] = mockEventFind.mock.calls[0];
        expect(mongoFilter).not.toHaveProperty('price');
    });

    // ── Date filter ─────────────────────────────────────────────────────────────

    it('only returns future events (date >= today)', async () => {
        // MongoDB query filter is built with date: { $gte: today }
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        mockEventFind.mockReturnValueOnce(mockFindChain([]));

        await recommendEvents(USER_ID);

        const [mongoFilter] = mockEventFind.mock.calls[0];
        expect(mongoFilter.date).toHaveProperty('$gte');
        const filterDate = mongoFilter.date.$gte;
        expect(filterDate).toBeInstanceOf(Date);
        // $gte date should be approximately now (within 60 seconds of test execution)
        expect(Date.now() - filterDate.getTime()).toBeLessThan(60_000);
    });

    // ── City filter ─────────────────────────────────────────────────────────────

    it('filters to Sydney by default', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        mockEventFind.mockReturnValueOnce(mockFindChain([]));

        await recommendEvents(USER_ID);

        const [mongoFilter] = mockEventFind.mock.calls[0];
        expect(mongoFilter.location).toEqual({ $regex: 'Sydney', $options: 'i' });
    });

    it('respects a custom forceCity option', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        mockEventFind.mockReturnValueOnce(mockFindChain([]));

        await recommendEvents(USER_ID, { forceCity: 'Melbourne' });

        const [mongoFilter] = mockEventFind.mock.calls[0];
        expect(mongoFilter.location.$regex).toBe('Melbourne');
    });

    // ── Limit option ────────────────────────────────────────────────────────────

    it('respects a custom limit option', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        const events = Array.from({ length: 10 }, (_, i) =>
            makeEvent({ title: `E${i}`, embedding: [1 - i * 0.05, i * 0.05, 0] })
        );
        mockEventFind.mockReturnValueOnce(mockFindChain(events));

        const results = await recommendEvents(USER_ID, { limit: 3 });

        expect(results).toHaveLength(3);
    });

    // ── minScore option ─────────────────────────────────────────────────────────

    it('filters out events below minScore threshold', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        mockEventFind.mockReturnValueOnce(mockFindChain([
            HIGH_MATCH_EVENT,   // score ~0.99
            LOW_MATCH_EVENT,    // score ~0  (orthogonal to user embedding [1,0,0])
        ]));

        const results = await recommendEvents(USER_ID, { minScore: 0.5 });

        expect(results).toHaveLength(1);
        expect(results[0].title).toBe('High Match');
    });

    // ── Empty results ───────────────────────────────────────────────────────────

    it('returns empty array when no matching events exist', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        mockEventFind.mockReturnValueOnce(mockFindChain([]));

        const results = await recommendEvents(USER_ID);

        expect(results).toEqual([]);
    });

    // ── Error cases ─────────────────────────────────────────────────────────────

    it('throws UserPreferencesNotFoundError when user has no preferences', async () => {
        mockGetPreferences.mockResolvedValueOnce(null);

        await expect(recommendEvents(USER_ID))
            .rejects.toThrow(UserPreferencesNotFoundError);
        await expect(recommendEvents(USER_ID))
            .rejects.toThrow(USER_ID);
    });

    it('throws MissingEmbeddingError when user has no embedding_vector', async () => {
        mockGetPreferences.mockResolvedValue(mockUserPrefs({ embedding_vector: null }));

        await expect(recommendEvents(USER_ID))
            .rejects.toThrow(MissingEmbeddingError);
    });

    it('skips events with missing or empty embeddings gracefully', async () => {
        mockGetPreferences.mockResolvedValueOnce(mockUserPrefs());
        const noEmbedEvent = makeEvent({ title: 'No Embed', embedding: [] });
        const goodEvent = makeEvent({ title: 'Good', embedding: [1, 0, 0] });
        mockEventFind.mockReturnValueOnce(mockFindChain([noEmbedEvent, goodEvent]));

        const results = await recommendEvents(USER_ID);

        const titles = results.map(r => r.title);
        expect(titles).not.toContain('No Embed');
        expect(titles).toContain('Good');
    });
});
