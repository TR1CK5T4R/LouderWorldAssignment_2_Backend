/**
 * preferenceExtractor.js
 * Extracts structured user event preferences from free-form chat input.
 *
 * Uses Google Gemini API with a strict system prompt to produce a validated JSON 
 * preferences object. Falls back to safe defaults if the model returns malformed output.
 */

import { z } from 'zod';
// import { getGemini } from './geminiClient.js';
import { getHuggingFaceClient } from './huggingFaceClient.js';

// ─── Zod Schema ──────────────────────────────────────────────────────────────

const PreferencesSchema = z.object({
    genres: z.array(z.string()).default([]),
    budget: z.number().nonnegative().default(0),
    preferredDates: z.array(z.string()).default([]),
    locationPreference: z.string().default('any'),
    crowdType: z.string().default('any'),
});

// ─── Safe Default ─────────────────────────────────────────────────────────────

export const DEFAULT_PREFERENCES = Object.freeze({
    genres: [],
    budget: 0,
    preferredDates: [],
    locationPreference: 'any',
    crowdType: 'any',
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractJsonString(raw) {
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) return fenceMatch[1].trim();

    const braceStart = raw.indexOf('{');
    const braceEnd = raw.lastIndexOf('}');
    if (braceStart !== -1 && braceEnd !== -1 && braceEnd > braceStart) {
        return raw.slice(braceStart, braceEnd + 1);
    }
    return raw.trim();
}

function parseAndValidate(raw) {
    try {
        const jsonString = extractJsonString(raw);
        const parsed = JSON.parse(jsonString);
        return PreferencesSchema.parse(parsed);
    } catch (err) {
        console.warn('[preferenceExtractor] Parse/validation failed, using defaults.', err.message);
        return { ...DEFAULT_PREFERENCES };
    }
}

// ─── Main Export ──────────────────────────────────────────────────────────────

export async function extractPreferences(userMessage, signal) {
    if (!userMessage || typeof userMessage !== 'string' || !userMessage.trim()) {
        console.warn('[preferenceExtractor] Empty or invalid input — returning defaults.');
        return { ...DEFAULT_PREFERENCES };
    }

    try {
        /* ==== GEMINI IMPLEMENTATION (COMMENTED OUT) ====
        const gemini = getGemini();
        // Apply low temperature and JSON mimeType to enforce valid output structure
        const model = gemini.getGenerativeModel({
            model: 'gemini-2.5-flash',
            generationConfig: {
                temperature: 0.2,
                responseMimeType: "application/json"
            }
        });
        */

        const systemPrompt = `You are a strict JSON extraction assistant for an event recommendation engine.
Extract the following preferences from the user's message.
Return STRICT JSON ONLY. Do not wrap in markdown fences or add explanatory text.
If a preference is not mentioned, use default values ("any" for strings, 0 for budget).

Schema:
{
  "genres": ["string"], // e.g. ["rock", "jazz"]
  "budget": number, // max price, 0 if not mentioned
  "preferredDates": ["string"], // e.g. ["weekend", "friday", "YYYY-MM-DD"]
  "locationPreference": "string", // e.g. "downtown", "any"
  "crowdType": "string" // e.g. "family", "adults", "any"
}`;

        // Some abstractions don't natively map AbortController to Gemini, so we ensure the backend catches it gracefully upstream
        // Check signal manually before making the call just in case
        if (signal?.aborted) {
            throw new Error('AbortError');
        }

        /* ==== GEMINI IMPLEMENTATION (COMMENTED OUT) ====
        const result = await model.generateContent({
            contents: [{ role: 'user', parts: [{ text: userMessage.trim() }] }],
            systemInstruction: systemPrompt,
        });

        const raw = result.response.text();
        */

        // ==== HUGGING FACE IMPLEMENTATION ====
        const hf = getHuggingFaceClient();
        const result = await hf.chatCompletion({
            model: 'meta-llama/Llama-3.3-70B-Instruct',
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userMessage.trim() }
            ],
            temperature: 0.2,
            max_tokens: 500,
            response_format: { type: "json_object" }
        });

        const raw = result.choices[0].message.content;

        console.log('[preferenceExtractor] Raw LLM response:', raw);

        return parseAndValidate(raw);
    } catch (err) {
        console.error('[preferenceExtractor] LLM invocation error, returning defaults.', err.message);
        return { ...DEFAULT_PREFERENCES };
    }
}
