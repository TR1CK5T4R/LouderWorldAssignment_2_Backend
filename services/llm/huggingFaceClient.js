/**
 * huggingFaceClient.js
 *
 * Factory for initializing and retrieving the Hugging Face Inference client.
 * Serves as the central point for Hugging Face configuration.
 */

import { HfInference } from '@huggingface/inference';

let hfClient = null;

/**
 * Get or initialize the Hugging Face Inference client.
 * @returns {HfInference}
 * @throws {Error} if HUGGINGFACE_API_KEY is missing
 */
export function getHuggingFaceClient() {
    if (hfClient) return hfClient;

    const apiKey = process.env.HUGGINGFACE_API_KEY;
    if (!apiKey) {
        throw new Error('[huggingFaceClient] HUGGINGFACE_API_KEY is not set in environment variables.');
    }

    hfClient = new HfInference(apiKey);
    return hfClient;
}
