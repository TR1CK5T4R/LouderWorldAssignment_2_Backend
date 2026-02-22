/**
 * services/embeddings/index.js
 * Barrel export for the embeddings service.
 *
 * Usage:
 *   import { generateEventEmbedding } from './services/embeddings/index.js';
 */

export { generateEventEmbedding, resetEmbeddingClient } from './embeddings.js';

// ─── Demo (run directly: `node services/embeddings/index.js`) ─────────────────

if (process.argv[1].endsWith('services/embeddings/index.js')) {
    const { generateEventEmbedding } = await import('./embeddings.js');

    const sampleTexts = [
        'Jazz Night outdoors live music concert blues',
        'EDM Festival downtown dance electronic music adults',
        'Acoustic Folk Afternoon family friendly park free entry',
    ];

    console.log('\n── Embedding Demo ──────────────────────────────────────────');

    for (const text of sampleTexts) {
        console.log(`\nInput: "${text}"`);
        const vector = await generateEventEmbedding(text);
        console.log(`Vector length: ${vector.length}`);
        console.log(`First 6 dims:  [${vector.slice(0, 6).map(v => v.toFixed(4)).join(', ')}]`);
    }
}
