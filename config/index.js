/**
 * config/index.js
 * Single source of truth for all runtime configuration.
 * Reads from process.env (with typed defaults) and exports
 * a frozen config object — no module ever reads process.env directly.
 */
import 'dotenv/config';

const required = (key) => {
    const val = process.env[key];
    if (!val || !val.trim()) {
        throw new Error(`[config] Missing required environment variable: ${key}`);
    }
    return val.trim();
};

const optional = (key, fallback) => process.env[key]?.trim() || fallback;
const int = (key, fallback) => parseInt(process.env[key] ?? fallback, 10);
const float = (key, fallback) => parseFloat(process.env[key] ?? fallback);
const bool = (key, fallback) => {
    const v = process.env[key];
    if (v === undefined) return fallback;
    return v.toLowerCase() !== 'false' && v !== '0';
};

export const config = Object.freeze({
    env: optional('NODE_ENV', 'development'),
    isProduction: optional('NODE_ENV', 'development') === 'production',
    isDevelopment: optional('NODE_ENV', 'development') === 'development',
    isTest: optional('NODE_ENV', 'development') === 'test',

    server: Object.freeze({
        port: int('PORT', 3000),
        corsOrigin: optional('CORS_ORIGIN', '*'),
        /** Milliseconds before a chat request is auto-aborted */
        chatTimeoutMs: int('CHAT_TIMEOUT_MS', 20_000),
        /** Rate limit: max requests per window per IP */
        rateLimit: Object.freeze({
            windowMs: int('RATE_LIMIT_WINDOW_MS', 60_000),
            max: int('RATE_LIMIT_MAX', 5),
        }),
    }),

    db: Object.freeze({
        mongoUri: optional('MONGODB_URI', ''),
        postgresUrl: optional('DATABASE_URL', ''),
    }),

    llm: Object.freeze({
        provider: optional('LLM_PROVIDER', 'ollama').toLowerCase(),
        model: optional('LLM_MODEL', 'mistral'),
        temperature: float('LLM_TEMPERATURE', 0),
        ollamaUrl: optional('OLLAMA_BASE_URL', 'http://localhost:11434'),
        huggingfaceToken: optional('HUGGINGFACE_API_TOKEN', ''),
    }),

    notifications: Object.freeze({
        similarityThreshold: float('NOTIFICATION_SIMILARITY_THRESHOLD', 0.6),
    }),

    telegram: Object.freeze({
        botToken: optional('TELEGRAM_BOT_TOKEN', ''),
    }),
});
