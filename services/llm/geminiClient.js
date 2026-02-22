/**
 * services/llm/geminiClient.js
 * Google Gemini API Client factory using centralized api key config.
 */
import { GoogleGenerativeAI } from '@google/generative-ai';

let _geminiInstance = null;

export function getGemini() {
    if (_geminiInstance) return _geminiInstance;

    // Fallback to process.env if config doesn't have it directly.
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error('[geminiClient] GEMINI_API_KEY is not set in environment variables.');
    }

    _geminiInstance = new GoogleGenerativeAI(apiKey);
    return _geminiInstance;
}

export function resetGemini() {
    _geminiInstance = null;
}
