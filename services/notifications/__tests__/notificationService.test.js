/**
 * services/notifications/__tests__/notificationService.test.js
 * Unit tests for notifyMatchingUsers() and related helpers.
 *
 * All I/O mocked — no PostgreSQL or HuggingFace token required.
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockQuery = jest.fn();
const mockGenerateEmbedding = jest.fn();

jest.unstable_mockModule('../../../db/client.js', () => ({
    query: mockQuery,
}));

jest.unstable_mockModule('../../embeddings/embeddings.js', () => ({
    generateEventEmbedding: mockGenerateEmbedding,
}));

// Dynamic import after mocks
const {
    notifyMatchingUsers,
    getUnreadNotifications,
    markNotificationRead,
} = await import('../notificationService.js');

// ─── Fixtures ─────────────────────────────────────────────────────────────────

// 3-dim unit vectors for predictable cosine scores
const HIGH_SIM_USER = {
    user_id: 'user-aaa',
    embedding_vector: [1, 0, 0],   // identical direction → score ~1.0
    budget: 50,
    genres: ['jazz'],
};

const LOW_SIM_USER = {
    user_id: 'user-bbb',
    embedding_vector: [0, 1, 0],   // orthogonal → score 0
    budget: 50,
    genres: ['metal'],
};

const EVENT_EMBEDDING = [1, 0, 0];

const SAMPLE_EVENT = {
    _id: 'evt_mongo_001',
    title: 'Jazz Night at Darling Harbour',
    description: 'Live jazz in Sydney',
    category: 'music',
    location: 'Sydney CBD',
    date: new Date('2025-08-01'),
    price: 30,
    embedding: EVENT_EMBEDDING,    // pre-computed — should be reused
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Stub for the getAllUsersWithEmbeddings() SELECT */
function mockUsersQuery(users) {
    mockQuery.mockResolvedValueOnce({ rows: users, rowCount: users.length });
}

/** Stub for the INSERT ... ON CONFLICT RETURNING id */
function mockInsertQuery(insertedCount) {
    mockQuery.mockResolvedValueOnce({
        rows: Array.from({ length: insertedCount }, (_, i) => ({ id: `notif_${i}` })),
        rowCount: insertedCount,
    });
}

// ─── Tests: notifyMatchingUsers ───────────────────────────────────────────────

describe('notifyMatchingUsers()', () => {
    beforeEach(() => {
        mockQuery.mockReset();
        mockGenerateEmbedding.mockReset();
    });

    // ── Happy path ──────────────────────────────────────────────────────────────

    it('notifies users above threshold and skips those below', async () => {
        mockUsersQuery([HIGH_SIM_USER, LOW_SIM_USER]);
        mockInsertQuery(1);   // only HIGH_SIM_USER gets notified

        const result = await notifyMatchingUsers(SAMPLE_EVENT);

        expect(result.notified).toBe(1);
        expect(result.skipped).toBe(1);   // LOW_SIM_USER below threshold
    });

    it('notifies all users when all are above threshold', async () => {
        const user2 = { ...HIGH_SIM_USER, user_id: 'user-ccc', embedding_vector: [0.9, 0.1, 0] };
        mockUsersQuery([HIGH_SIM_USER, user2]);
        mockInsertQuery(2);

        const result = await notifyMatchingUsers(SAMPLE_EVENT);

        expect(result.notified).toBe(2);
        expect(result.skipped).toBe(0);
    });

    it('returns notified: 0 when no users have embeddings', async () => {
        mockUsersQuery([]);   // no rows returned

        const result = await notifyMatchingUsers(SAMPLE_EVENT);

        expect(result).toEqual({ notified: 0, skipped: 0 });
        // INSERT should NOT be called
        expect(mockQuery).toHaveBeenCalledTimes(1);   // only the SELECT
    });

    it('returns notified: 0 when all users are below threshold', async () => {
        mockUsersQuery([LOW_SIM_USER]);   // score ≈ 0, below 0.6

        const result = await notifyMatchingUsers(SAMPLE_EVENT);

        expect(result.notified).toBe(0);
        expect(result.skipped).toBe(1);
        // INSERT should NOT be called
        expect(mockQuery).toHaveBeenCalledTimes(1);
    });

    // ── Embedding reuse ─────────────────────────────────────────────────────────

    it('reuses event.embedding when already present — does not call generateEventEmbedding', async () => {
        mockUsersQuery([HIGH_SIM_USER]);
        mockInsertQuery(1);

        await notifyMatchingUsers(SAMPLE_EVENT);   // SAMPLE_EVENT has embedding

        expect(mockGenerateEmbedding).not.toHaveBeenCalled();
    });

    it('generates embedding when event.embedding is absent', async () => {
        const noEmbedEvent = { ...SAMPLE_EVENT, embedding: undefined };
        mockGenerateEmbedding.mockResolvedValueOnce(EVENT_EMBEDDING);
        mockUsersQuery([HIGH_SIM_USER]);
        mockInsertQuery(1);

        await notifyMatchingUsers(noEmbedEvent);

        expect(mockGenerateEmbedding).toHaveBeenCalledTimes(1);
        expect(mockGenerateEmbedding).toHaveBeenCalledWith(
            expect.stringContaining(noEmbedEvent.title)
        );
    });

    it('generates embedding when event.embedding is empty array', async () => {
        const emptyEmbedEvent = { ...SAMPLE_EVENT, embedding: [] };
        mockGenerateEmbedding.mockResolvedValueOnce(EVENT_EMBEDDING);
        mockUsersQuery([HIGH_SIM_USER]);
        mockInsertQuery(1);

        await notifyMatchingUsers(emptyEmbedEvent);

        expect(mockGenerateEmbedding).toHaveBeenCalledTimes(1);
    });

    // ── SQL structure ───────────────────────────────────────────────────────────

    it('INSERT uses ON CONFLICT DO NOTHING (idempotency)', async () => {
        mockUsersQuery([HIGH_SIM_USER]);
        mockInsertQuery(0);   // simulate duplicate — rowCount 0

        const result = await notifyMatchingUsers(SAMPLE_EVENT);

        // notified = 0 because ON CONFLICT skipped the row
        expect(result.notified).toBe(0);

        // Verify the INSERT SQL contains ON CONFLICT
        const insertCall = mockQuery.mock.calls[1];
        expect(insertCall[0]).toMatch(/ON CONFLICT.*DO NOTHING/is);
    });

    it('INSERT includes correct userId and eventId params', async () => {
        mockUsersQuery([HIGH_SIM_USER]);
        mockInsertQuery(1);

        await notifyMatchingUsers(SAMPLE_EVENT);

        const [, params] = mockQuery.mock.calls[1];
        expect(params).toContain(HIGH_SIM_USER.user_id);
        expect(params).toContain(String(SAMPLE_EVENT._id));
    });

    it('notification message includes event title and price', async () => {
        mockUsersQuery([HIGH_SIM_USER]);
        mockInsertQuery(1);

        await notifyMatchingUsers(SAMPLE_EVENT);

        const [, params] = mockQuery.mock.calls[1];
        const message = params[2];   // third param in first VALUES group is the message
        expect(message).toContain(SAMPLE_EVENT.title);
        expect(message).toContain(String(SAMPLE_EVENT.price));
    });

    // ── Error propagation ───────────────────────────────────────────────────────

    it('re-throws errors from generateEventEmbedding', async () => {
        const noEmbedEvent = { ...SAMPLE_EVENT, embedding: [] };
        mockGenerateEmbedding.mockRejectedValueOnce(new Error('HuggingFace timeout'));

        await expect(notifyMatchingUsers(noEmbedEvent))
            .rejects.toThrow('HuggingFace timeout');
    });

    it('re-throws errors from INSERT query', async () => {
        mockUsersQuery([HIGH_SIM_USER]);
        mockQuery.mockRejectedValueOnce(new Error('DB constraint violated'));

        await expect(notifyMatchingUsers(SAMPLE_EVENT))
            .rejects.toThrow('DB constraint violated');
    });
});

// ─── Tests: getUnreadNotifications ───────────────────────────────────────────

describe('getUnreadNotifications()', () => {
    beforeEach(() => mockQuery.mockReset());

    it('returns unread notification rows for a user', async () => {
        const rows = [
            { id: 'n1', user_id: 'user-aaa', event_id: 'evt_001', message: 'Test', is_read: false, created_at: new Date() },
        ];
        mockQuery.mockResolvedValueOnce({ rows, rowCount: 1 });

        const result = await getUnreadNotifications('user-aaa');

        expect(result).toEqual(rows);
        const [sql, params] = mockQuery.mock.calls[0];
        expect(sql).toMatch(/is_read = FALSE/i);
        expect(params[0]).toBe('user-aaa');
    });

    it('returns empty array when no unread notifications exist', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

        const result = await getUnreadNotifications('user-zzz');

        expect(result).toEqual([]);
    });
});

// ─── Tests: markNotificationRead ─────────────────────────────────────────────

describe('markNotificationRead()', () => {
    beforeEach(() => mockQuery.mockReset());

    it('returns true when notification is successfully marked read', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [{ id: 'n1' }], rowCount: 1 });

        const result = await markNotificationRead('n1');

        expect(result).toBe(true);
        const [sql, params] = mockQuery.mock.calls[0];
        expect(sql).toMatch(/SET is_read = TRUE/i);
        expect(params[0]).toBe('n1');
    });

    it('returns false when notification is not found', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

        const result = await markNotificationRead('nonexistent');

        expect(result).toBe(false);
    });
});
