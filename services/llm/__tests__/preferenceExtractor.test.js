/**
 * preferenceExtractor.test.js
 * Unit tests for the preference extraction service.
 *
 * These tests mock the LLM — Ollama does NOT need to be running.
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ─── Mock llmClient before importing preferenceExtractor ─────────────────────

const mockInvoke = jest.fn();

jest.unstable_mockModule('../llmClient.js', () => ({
    getLLM: async () => ({ invoke: mockInvoke }),
    resetLLM: jest.fn(),
}));

// Dynamic import AFTER mocking
const { extractPreferences, DEFAULT_PREFERENCES } = await import('../preferenceExtractor.js');

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('extractPreferences()', () => {
    beforeEach(() => {
        mockInvoke.mockReset();
    });

    // ── Happy path ──────────────────────────────────────────────────────────────

    it('parses a valid JSON response from the LLM', async () => {
        mockInvoke.mockResolvedValueOnce(JSON.stringify({
            genres: ['jazz', 'blues'],
            budget: 40,
            preferredDates: ['2025-03-15'],
            locationPreference: 'outdoor',
            crowdType: 'family',
        }));

        const result = await extractPreferences('jazz concert outdoors this weekend, budget $40, family friendly');

        expect(result).toEqual({
            genres: ['jazz', 'blues'],
            budget: 40,
            preferredDates: ['2025-03-15'],
            locationPreference: 'outdoor',
            crowdType: 'family',
        });
    });

    it('handles JSON wrapped in markdown code fences', async () => {
        mockInvoke.mockResolvedValueOnce(
            '```json\n{"genres":["edm"],"budget":80,"preferredDates":[],"locationPreference":"downtown","crowdType":"adults"}\n```'
        );

        const result = await extractPreferences('EDM downtown next Friday, $80 budget for adults');
        expect(result.genres).toEqual(['edm']);
        expect(result.budget).toBe(80);
        expect(result.locationPreference).toBe('downtown');
        expect(result.crowdType).toBe('adults');
    });

    // ── Field safety ────────────────────────────────────────────────────────────

    it('strips hallucinated extra fields from LLM response', async () => {
        mockInvoke.mockResolvedValueOnce(JSON.stringify({
            genres: ['rock'],
            budget: 50,
            preferredDates: [],
            locationPreference: 'any',
            crowdType: 'any',
            // hallucinated / extra fields that must be stripped:
            mood: 'energetic',
            popularity: 'high',
            eventType: 'concert',
        }));

        const result = await extractPreferences('rock concert, $50 budget');

        expect(result).not.toHaveProperty('mood');
        expect(result).not.toHaveProperty('popularity');
        expect(result).not.toHaveProperty('eventType');
        expect(Object.keys(result).sort()).toEqual(
            ['budget', 'crowdType', 'genres', 'locationPreference', 'preferredDates']
        );
    });

    // ── Fallback behaviour ──────────────────────────────────────────────────────

    it('returns safe defaults when LLM returns malformed JSON', async () => {
        mockInvoke.mockResolvedValueOnce('Sorry, I cannot help with that.');

        const result = await extractPreferences('show me something interesting');
        expect(result).toEqual({ ...DEFAULT_PREFERENCES });
    });

    it('returns safe defaults when LLM returns empty string', async () => {
        mockInvoke.mockResolvedValueOnce('');

        const result = await extractPreferences('anything');
        expect(result).toEqual({ ...DEFAULT_PREFERENCES });
    });

    it('returns safe defaults for empty user input without calling LLM', async () => {
        const result = await extractPreferences('');
        expect(mockInvoke).not.toHaveBeenCalled();
        expect(result).toEqual({ ...DEFAULT_PREFERENCES });
    });

    it('returns safe defaults for whitespace-only user input', async () => {
        const result = await extractPreferences('   ');
        expect(mockInvoke).not.toHaveBeenCalled();
        expect(result).toEqual({ ...DEFAULT_PREFERENCES });
    });

    it('returns safe defaults when LLM call throws an error', async () => {
        mockInvoke.mockRejectedValueOnce(new Error('Ollama connection refused'));

        const result = await extractPreferences('jazz this weekend');
        expect(result).toEqual({ ...DEFAULT_PREFERENCES });
    });

    // ── Type coercion / defaults ────────────────────────────────────────────────

    it('uses default values for missing optional fields', async () => {
        // LLM returns only genres
        mockInvoke.mockResolvedValueOnce(JSON.stringify({
            genres: ['folk'],
        }));

        const result = await extractPreferences('some folk music');
        expect(result.genres).toEqual(['folk']);
        expect(result.budget).toBe(0);
        expect(result.preferredDates).toEqual([]);
        expect(result.locationPreference).toBe('any');
        expect(result.crowdType).toBe('any');
    });

    it('rejects budget values that are not numbers → uses default 0', async () => {
        mockInvoke.mockResolvedValueOnce(JSON.stringify({
            genres: ['pop'],
            budget: 'fifty dollars',    // invalid type
            preferredDates: [],
            locationPreference: 'any',
            crowdType: 'any',
        }));

        const result = await extractPreferences('pop music, fifty dollar budget');
        // Zod will fail validation → fallback to defaults
        expect(result).toEqual({ ...DEFAULT_PREFERENCES });
    });
});
