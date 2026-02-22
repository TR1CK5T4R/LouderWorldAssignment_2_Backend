/**
 * index.js
 * Barrel export for the LLM service.
 *
 * Usage:
 *   import { extractPreferences, getRecommendations, getLLM } from './services/llm/index.js';
 */

export { extractPreferences, DEFAULT_PREFERENCES } from './preferenceExtractor.js';
export { getRecommendations } from './recommendationEngine.js';
export { getGemini, resetGemini } from './geminiClient.js';

// ─── Demo (run directly: `node services/llm/index.js`) ───────────────────────

if (process.argv[1].endsWith('services/llm/index.js')) {
    const { extractPreferences } = await import('./preferenceExtractor.js');
    const { getRecommendations } = await import('./recommendationEngine.js');

    const sampleMessages = [
        "I'm looking for a jazz or blues concert this weekend, ideally outdoors, budget around $40. Family-friendly please.",
        "Any EDM events near downtown next Friday? I can spend up to $80, mostly for young adults.",
        "I want something chill and cheap, maybe folk or acoustic. No preference on date.",
    ];

    for (const msg of sampleMessages) {
        console.log('\n─────────────────────────────────────');
        console.log('Input:', msg);

        const prefs = await extractPreferences(msg);
        console.log('Extracted Preferences:');
        console.log(JSON.stringify(prefs, null, 2));

        const recs = await getRecommendations(prefs);
        console.log('Recommendations:');
        console.log(JSON.stringify(recs, null, 2));
    }
}
