/**
 * controllers/__tests__/chatController.test.js
 * Integration-style tests for POST /api/chat.
 *
 * Uses supertest against the Express app.
 * All service dependencies are mocked — no LLM, DB, or MongoDB needed.
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ─── Mock all service dependencies ───────────────────────────────────────────

const mockExtractPreferences = jest.fn();
const mockGenerateEmbedding = jest.fn();
const mockSaveOrUpdatePrefs = jest.fn();
const mockRecommendEvents = jest.fn();

jest.unstable_mockModule('../../services/llm/preferenceExtractor.js', () => ({
    extractPreferences: mockExtractPreferences,
}));

jest.unstable_mockModule('../../services/embeddings/embeddings.js', () => ({
    generateEventEmbedding: mockGenerateEmbedding,
}));

jest.unstable_mockModule('../../services/db/userPreferencesService.js', () => ({
    saveOrUpdatePreferences: mockSaveOrUpdatePrefs,
    getPreferencesByUser: jest.fn(),   // required by recommendationEngine's static imports
}));

// Define the error class locally — avoids importing the real recommendationEngine
// (which would trigger its own transitive imports before mocks are ready)
class UserPreferencesNotFoundError extends Error {
    constructor(userId) {
        super(`No preferences found for user: ${userId}`);
        this.name = 'UserPreferencesNotFoundError';
    }
}

jest.unstable_mockModule('../../services/recommendations/recommendationEngine.js', () => ({
    recommendEvents: mockRecommendEvents,
    UserPreferencesNotFoundError: UserPreferencesNotFoundError,
    MissingEmbeddingError: class MissingEmbeddingError extends Error { },
}));

// Dynamic import of app AFTER all mocks are registered
const { default: app } = await import('../../server.js');
const { default: supertest } = await import('supertest');
const request = supertest(app);

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const VALID_USER_ID = '550e8400-e29b-41d4-a716-446655440000';
const VALID_MESSAGE = 'I want a jazz concert outdoors, $40 budget, family friendly';

const MOCK_PREFS = {
    genres: ['jazz'],
    budget: 40,
    preferredDates: [],
    locationPreference: 'outdoor',
    crowdType: 'family',
};

const MOCK_EMBEDDING = Array.from({ length: 384 }, () => 0.1);

const MOCK_RECOMMENDATIONS = [
    {
        _id: 'evt_001',
        title: 'Jazz Night at the Park',
        description: 'Live jazz in the open air',
        category: 'music',
        location: 'Sydney CBD',
        date: new Date('2025-07-12'),
        price: 35,
        source: 'eventbrite',
        sourceUrl: 'https://eventbrite.com/jazz-001',
        similarityScore: 0.9421,
    },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function setupHappyPath() {
    mockExtractPreferences.mockResolvedValue(MOCK_PREFS);
    mockGenerateEmbedding.mockResolvedValue(MOCK_EMBEDDING);
    mockSaveOrUpdatePrefs.mockResolvedValue({ user_id: VALID_USER_ID, ...MOCK_PREFS });
    mockRecommendEvents.mockResolvedValue(MOCK_RECOMMENDATIONS);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('POST /api/chat', () => {
    beforeEach(() => {
        mockExtractPreferences.mockReset();
        mockGenerateEmbedding.mockReset();
        mockSaveOrUpdatePrefs.mockReset();
        mockRecommendEvents.mockReset();
    });

    // ── Happy path ──────────────────────────────────────────────────────────────

    it('returns 200 with message and recommendations on valid input', async () => {
        setupHappyPath();

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('message');
        expect(res.body).toHaveProperty('recommendations');
        expect(Array.isArray(res.body.recommendations)).toBe(true);
    });

    it('recommendations array matches output from recommendEvents', async () => {
        setupHappyPath();

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.body.recommendations).toHaveLength(1);
        expect(res.body.recommendations[0].title).toBe('Jazz Night at the Park');
        expect(res.body.recommendations[0].similarityScore).toBe(0.9421);
    });

    it('AI message mentions the extracted genres', async () => {
        setupHappyPath();

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.body.message.toLowerCase()).toContain('jazz');
    });

    it('AI message mentions the budget', async () => {
        setupHappyPath();

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.body.message).toContain('40');
    });

    it('calls all 4 service functions in order', async () => {
        setupHappyPath();
        const callOrder = [];
        mockExtractPreferences.mockImplementation(async () => { callOrder.push('extract'); return MOCK_PREFS; });
        mockGenerateEmbedding.mockImplementation(async () => { callOrder.push('embed'); return MOCK_EMBEDDING; });
        mockSaveOrUpdatePrefs.mockImplementation(async () => { callOrder.push('save'); return {}; });
        mockRecommendEvents.mockImplementation(async () => { callOrder.push('recommend'); return MOCK_RECOMMENDATIONS; });

        await request.post('/api/chat').send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(callOrder).toEqual(['extract', 'embed', 'save', 'recommend']);
    });

    it('passes userId to saveOrUpdatePreferences', async () => {
        setupHappyPath();

        await request.post('/api/chat').send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(mockSaveOrUpdatePrefs).toHaveBeenCalledWith(
            VALID_USER_ID,
            expect.objectContaining({ embeddingVector: MOCK_EMBEDDING })
        );
    });

    it('returns empty recommendations array when no events found', async () => {
        mockExtractPreferences.mockResolvedValue(MOCK_PREFS);
        mockGenerateEmbedding.mockResolvedValue(MOCK_EMBEDDING);
        mockSaveOrUpdatePrefs.mockResolvedValue({});
        mockRecommendEvents.mockResolvedValue([]);

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.status).toBe(200);
        expect(res.body.recommendations).toEqual([]);
        expect(res.body.message.toLowerCase()).toContain("couldn't find");
    });

    // ── Validation errors ───────────────────────────────────────────────────────

    it('returns 400 when userId is missing', async () => {
        const res = await request
            .post('/api/chat')
            .send({ message: VALID_MESSAGE });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
        expect(mockExtractPreferences).not.toHaveBeenCalled();
    });

    it('returns 400 when message is missing', async () => {
        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
        expect(mockExtractPreferences).not.toHaveBeenCalled();
    });

    it('returns 400 when message is empty string', async () => {
        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: '   ' });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
    });

    it('returns 400 when request body is completely empty', async () => {
        const res = await request.post('/api/chat').send({});

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/userId/i);
    });

    // ── Error handling ──────────────────────────────────────────────────────────

    it('returns 500 when preferenceExtractor throws', async () => {
        mockExtractPreferences.mockRejectedValue(new Error('LLM unavailable'));

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.status).toBe(500);
        expect(res.body).toHaveProperty('error');
    });

    it('returns 500 when recommendEvents throws unexpectedly', async () => {
        mockExtractPreferences.mockResolvedValue(MOCK_PREFS);
        mockGenerateEmbedding.mockResolvedValue(MOCK_EMBEDDING);
        mockSaveOrUpdatePrefs.mockResolvedValue({});
        mockRecommendEvents.mockRejectedValue(new Error('MongoDB timeout'));

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.status).toBe(500);
    });

    // ── Security & Limits ───────────────────────────────────────────────────────

    it('returns 400 when message exceeds 500 characters', async () => {
        const longMessage = 'a'.repeat(501);
        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: longMessage });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('maximum allowed length');
        expect(mockExtractPreferences).not.toHaveBeenCalled();
    });

    it('returns 408 when LLM extraction times out / aborts', async () => {
        // Simulate an abort error thrown by LangChain
        const abortError = new Error('The operation was aborted');
        abortError.name = 'AbortError';
        mockExtractPreferences.mockRejectedValue(abortError);

        const res = await request
            .post('/api/chat')
            .send({ userId: VALID_USER_ID, message: VALID_MESSAGE });

        expect(res.status).toBe(408);
        expect(res.body.error).toContain('timeout or aborted');
    });

    // ── Health check ────────────────────────────────────────────────────────────

    it('GET /health returns 200 with status ok', async () => {
        const res = await request.get('/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('ok');
    });

    it('unknown routes return 404', async () => {
        const res = await request.get('/api/unknown');
        expect(res.status).toBe(404);
    });
});
