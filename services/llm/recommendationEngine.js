/**
 * recommendationEngine.js
 * Generates event/activity recommendations from extracted user preferences using Gemini.
 */

import { z } from 'zod';
import { getGemini } from './geminiClient.js';

// ─── Zod Schema ──────────────────────────────────────────────────────────────

const RecommendationItemSchema = z.object({
    name: z.string(),
    genre: z.string(),
    estimatedCost: z.number().nonnegative(),
    date: z.string(),
    location: z.string(),
    crowdType: z.string(),
});

const RecommendationsSchema = z.array(RecommendationItemSchema);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractJsonArray(raw) {
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) return fenceMatch[1].trim();

    const arrStart = raw.indexOf('[');
    const arrEnd = raw.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd !== -1 && arrEnd > arrStart) {
        return raw.slice(arrStart, arrEnd + 1);
    }

    return raw.trim();
}

function parseRecommendations(raw) {
    try {
        const jsonString = extractJsonArray(raw);
        const parsed = JSON.parse(jsonString);
        return RecommendationsSchema.parse(parsed);
    } catch (err) {
        console.warn('[recommendationEngine] Parse/validation failed, returning empty list.', err.message);
        return [];
    }
}

// ─── Main Export ──────────────────────────────────────────────────────────────

export async function getRecommendations(preferences) {
    try {
        const gemini = getGemini();
        const model = gemini.getGenerativeModel({
            model: 'gemini-2.5-flash',
            generationConfig: {
                temperature: 0.4,
                responseMimeType: "application/json"
            }
        });

        const systemPrompt = `You are an event recommendation assistant. Based on the user preferences below, suggest up to 5 relevant events or activities.

RULES:
1. Output ONLY a JSON array — no explanation, no markdown, no code fences.
2. Each item in the array must have exactly these keys: name, genre, estimatedCost, date, location, crowdType.
3. estimatedCost must be a number.
4. date must be a string in YYYY-MM-DD format or "TBD".
5. Do NOT add extra keys.
6. If no relevant recommendations can be made, return an empty array: []`;

        const userMessage = `User Preferences:
- Genres: ${preferences.genres?.join(', ') || 'any'}
- Budget: ${preferences.budget ?? 0}
- Preferred Dates: ${preferences.preferredDates?.join(', ') || 'flexible'}
- Location Preference: ${preferences.locationPreference || 'any'}
- Crowd Type: ${preferences.crowdType || 'any'}`;

        const result = await model.generateContent({
            contents: [{ role: 'user', parts: [{ text: userMessage }] }],
            systemInstruction: systemPrompt,
        });

        const raw = result.response.text();
        console.log('[recommendationEngine] Raw LLM response:', raw);

        return parseRecommendations(raw);
    } catch (err) {
        console.error('[recommendationEngine] Gemini invocation error, returning empty list.', err.message);
        return [];
    }
}
