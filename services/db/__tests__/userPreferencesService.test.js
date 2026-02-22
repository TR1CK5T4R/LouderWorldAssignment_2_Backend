/**
 * services/db/__tests__/userPreferencesService.test.js
 * Unit tests for the user preferences database service.
 *
 * The pg pool is fully mocked — no real database connection needed.
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ─── Mock db/client.js ────────────────────────────────────────────────────────

const mockQuery = jest.fn();

jest.unstable_mockModule('../../../db/client.js', () => ({
    query: mockQuery,
    pool: { end: jest.fn() },
    closePool: jest.fn(),
}));

// Dynamic import AFTER mocking
const { saveOrUpdatePreferences, getPreferencesByUser } =
    await import('../userPreferencesService.js');

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const USER_ID = '550e8400-e29b-41d4-a716-446655440000';

const SAMPLE_PREFERENCES = {
    genres: ['jazz', 'blues'],
    budget: 40,
    preferredDates: ['2025-03-15'],
    locationPreference: 'outdoor',
    crowdType: 'family',
    embeddingVector: [0.12, 0.87, 0.34],
};

const SAMPLE_ROW = {
    id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    user_id: USER_ID,
    genres: ['jazz', 'blues'],
    budget: 40,
    preferred_dates: ['2025-03-15'],
    location_preference: 'outdoor',
    crowd_type: 'family',
    embedding_vector: [0.12, 0.87, 0.34],
    created_at: new Date('2025-03-01T10:00:00Z'),
    updated_at: new Date('2025-03-01T10:00:00Z'),
};

// ─── Tests: saveOrUpdatePreferences ───────────────────────────────────────────

describe('saveOrUpdatePreferences()', () => {
    beforeEach(() => mockQuery.mockReset());

    it('returns the upserted row on success', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [SAMPLE_ROW], rowCount: 1 });

        const result = await saveOrUpdatePreferences(USER_ID, SAMPLE_PREFERENCES);

        expect(result).toEqual(SAMPLE_ROW);
    });

    it('calls query with correct SQL and parameters', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [SAMPLE_ROW], rowCount: 1 });

        await saveOrUpdatePreferences(USER_ID, SAMPLE_PREFERENCES);

        expect(mockQuery).toHaveBeenCalledTimes(1);
        const [sql, params] = mockQuery.mock.calls[0];

        expect(sql).toContain('INSERT INTO user_preferences');
        expect(sql).toContain('ON CONFLICT (user_id) DO UPDATE SET');
        expect(sql).toContain('RETURNING *');
        expect(params[0]).toBe(USER_ID);
        expect(params[2]).toBe(40);                       // budget
        expect(params[4]).toBe('outdoor');                // location_preference
        expect(params[5]).toBe('family');                 // crowd_type
        expect(params[6]).toEqual([0.12, 0.87, 0.34]);   // embedding_vector
    });

    it('stores null embedding_vector when not provided', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [{ ...SAMPLE_ROW, embedding_vector: null }], rowCount: 1 });

        const { embeddingVector: _, ...prefsNoVector } = SAMPLE_PREFERENCES;
        await saveOrUpdatePreferences(USER_ID, prefsNoVector);

        const [, params] = mockQuery.mock.calls[0];
        expect(params[6]).toBeNull();
    });

    it('uses safe defaults when preferences object is empty', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [SAMPLE_ROW], rowCount: 1 });

        await saveOrUpdatePreferences(USER_ID, {});

        const [, params] = mockQuery.mock.calls[0];
        // genres → '[]', budget → 0, preferred_dates → '[]', location → 'any', crowd → 'any'
        expect(params[1]).toBe('[]');
        expect(params[2]).toBe(0);
        expect(params[3]).toBe('[]');
        expect(params[4]).toBe('any');
        expect(params[5]).toBe('any');
        expect(params[6]).toBeNull();
    });

    it('re-throws database errors', async () => {
        mockQuery.mockRejectedValueOnce(new Error('connection refused'));

        await expect(saveOrUpdatePreferences(USER_ID, SAMPLE_PREFERENCES))
            .rejects.toThrow('connection refused');
    });
});

// ─── Tests: getPreferencesByUser ───────────────────────────────────────────────

describe('getPreferencesByUser()', () => {
    beforeEach(() => mockQuery.mockReset());

    it('returns the row when a record exists', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [SAMPLE_ROW], rowCount: 1 });

        const result = await getPreferencesByUser(USER_ID);

        expect(result).toEqual(SAMPLE_ROW);
    });

    it('returns null when no record exists for the user', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

        const result = await getPreferencesByUser(USER_ID);

        expect(result).toBeNull();
    });

    it('queries by user_id with a parameterised query', async () => {
        mockQuery.mockResolvedValueOnce({ rows: [SAMPLE_ROW], rowCount: 1 });

        await getPreferencesByUser(USER_ID);

        const [sql, params] = mockQuery.mock.calls[0];
        expect(sql).toContain('WHERE  user_id = $1');
        expect(params).toEqual([USER_ID]);
    });

    it('re-throws database errors', async () => {
        mockQuery.mockRejectedValueOnce(new Error('timeout'));

        await expect(getPreferencesByUser(USER_ID))
            .rejects.toThrow('timeout');
    });
});
