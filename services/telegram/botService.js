/**
 * services/telegram/botService.js
 *
 * Telegram bot — forwards user messages to the chat pipeline and returns
 * formatted event recommendations.
 *
 * Modes:
 *  - Polling  (default, dev): TELEGRAM_WEBHOOK_URL is empty
 *  - Webhook  (production):   TELEGRAM_WEBHOOK_URL = https://yourdomain.com/bot
 *
 * Session tracking: Telegram chat.id → internal UUID via sessionManager.
 */

import TelegramBot from 'node-telegram-bot-api';
import { getOrCreateSession } from './sessionManager.js';
import { handleChat } from '../../controllers/chatController.js';
import { config } from '../../config/index.js';
import logger from '../../utils/logger.js';

// ─── Config ───────────────────────────────────────────────────────────────────

const BOT_TOKEN = config.telegram.botToken;
const WEBHOOK_URL = process.env.TELEGRAM_WEBHOOK_URL?.trim();

// ─── Singleton guard ──────────────────────────────────────────────────────────
// Prevents a second polling connection when node --watch does a hot-reload
// or when startBot() is accidentally called twice in the same process.
let _botInstance = null;

// ─── Message Formatter ────────────────────────────────────────────────────────

/**
 * Format a single event recommendation as a Telegram Markdown card.
 * @param {Object} event
 * @param {number} index  - 1-based position in the list
 * @returns {string}
 */
function formatEventCard(event, index) {
    const date = event.date
        ? new Date(event.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
        : 'TBD';
    const price = event.price > 0 ? `$${event.price}` : 'Free';
    const link = event.sourceUrl ? `[View event](${event.sourceUrl})` : '';
    const score = event.similarityScore
        ? ` _(${Math.round(event.similarityScore * 100)}% match)_`
        : '';

    return [
        `*${index}. ${escapeMarkdown(event.title)}*${score}`,
        `📅 ${date}  |  💰 ${price}`,
        `📍 ${escapeMarkdown(event.location || 'Sydney')}`,
        link,
    ].filter(Boolean).join('\n');
}

/**
 * Escape Telegram MarkdownV1 special characters in text.
 * @param {string} text
 * @returns {string}
 */
function escapeMarkdown(text) {
    return String(text ?? '').replace(/[_*[\]()~`>#+=|{}.!-]/g, '\\$&');
}

/**
 * Build the full Telegram response from a chat API result.
 * @param {string} aiMessage
 * @param {Array}  recommendations
 * @returns {string}
 */
function buildTelegramResponse(aiMessage, recommendations) {
    const lines = [`🎵 ${aiMessage}`];

    if (recommendations.length > 0) {
        lines.push('');
        lines.push('*🎟️ Top Events for You:*');
        lines.push('');
        recommendations.forEach((event, i) => {
            lines.push(formatEventCard(event, i + 1));
            lines.push('');
        });
    }

    return lines.join('\n');
}

// ─── Bot Commands ─────────────────────────────────────────────────────────────

const WELCOME_MESSAGE = `
👋 *Welcome to LouderWorld!*

I'm your personal event recommendation assistant for Sydney.

Just tell me what kind of events you're looking for — music genre, budget, vibe — and I'll find the best matches for you!

*Examples:*
• "Jazz or blues concert this weekend, $40 budget, family friendly"
• "Electronic music festival outdoors, under $80"
• "Free classical music event next month"

Type anything to get started 🎶
`.trim();

const HELP_MESSAGE = `
ℹ️ *How to use LouderWorld Bot:*

Simply describe the events you're interested in:
• Music genres (jazz, blues, EDM, folk...)
• Budget: "under $50" or "$30"
• Crowd type: "family friendly", "adults only"
• Timing: "this weekend", "next month"

I'll extract your preferences, save them, and find the best matching events in Sydney!

_Your preferences are saved — future recommendations improve over time_ 🎯
`.trim();

// ─── Main: startBot ───────────────────────────────────────────────────────────

/**
 * Initialise and start the Telegram bot.
 * Returns the bot instance (useful for graceful shutdown / testing).
 *
 * @returns {TelegramBot}
 */
export function startBot() {
    if (_botInstance) {
        logger.warn('[bot] startBot() called again — returning existing instance (singleton guard)');
        return _botInstance;
    }

    if (!BOT_TOKEN || BOT_TOKEN === 'your_bot_token_here') {
        throw new Error(
            '[bot] TELEGRAM_BOT_TOKEN is not set. ' +
            'Get a token from @BotFather and add it to your .env file.'
        );
    }

    // Polling vs webhook
    const useWebhook = Boolean(WEBHOOK_URL);
    const bot = new TelegramBot(BOT_TOKEN, {
        polling: !useWebhook ? { interval: 2000, params: { timeout: 10 } } : false,
        webHook: useWebhook ? { port: config.server.port } : false,
    });

    _botInstance = bot;

    if (useWebhook) {
        bot.setWebHook(`${WEBHOOK_URL}/bot${BOT_TOKEN}`);
        logger.info('[bot] Webhook mode active', { url: WEBHOOK_URL });
    } else {
        logger.info('[bot] Polling mode active — waiting for messages');
    }

    // ── /start ─────────────────────────────────────────────────────────────────
    bot.onText(/\/start/, async (msg) => {
        await bot.sendMessage(msg.chat.id, WELCOME_MESSAGE, { parse_mode: 'Markdown' });
    });

    // ── /help ──────────────────────────────────────────────────────────────────
    bot.onText(/\/help/, async (msg) => {
        await bot.sendMessage(msg.chat.id, HELP_MESSAGE, { parse_mode: 'Markdown' });
    });

    // ── Text messages ──────────────────────────────────────────────────────────
    bot.on('message', async (msg) => {
        // Ignore commands (handled above)
        if (!msg.text || msg.text.startsWith('/')) return;

        const chatId = msg.chat.id;

        try {
            // 1. Show "typing" indicator
            await bot.sendChatAction(chatId, 'typing');

            // 2. Resolve internal userId from Telegram session
            const userId = await getOrCreateSession(chatId, {
                username: msg.from?.username,
                first_name: msg.from?.first_name,
            });

            // 3. Call the chat pipeline (in-process, no HTTP)
            const mockReq = {
                body: { userId, message: msg.text },
            };

            let chatResult;
            await new Promise((resolve, reject) => {
                const mockRes = {
                    status: (code) => ({
                        json: (body) => {
                            if (code >= 400) reject(new Error(body.error || `HTTP ${code}`));
                            else { chatResult = body; resolve(); }
                        },
                    }),
                };
                handleChat(mockReq, mockRes, reject);
            });

            // 4. Format and send the Telegram response
            const reply = buildTelegramResponse(
                chatResult.message,
                chatResult.recommendations ?? []
            );

            await bot.sendMessage(chatId, reply, {
                parse_mode: 'Markdown',
                disable_web_page_preview: true,
            });

        } catch (err) {
            console.error(`[bot] Error handling message from chat ${chatId}:`, err.message);
            await bot.sendMessage(
                chatId,
                "😔 Sorry, something went wrong. Please try again in a moment.",
            ).catch(() => { }); // suppress send error
        }
    });

    // ── Global polling error handler ───────────────────────────────────────────
    bot.on('polling_error', (err) => {
        // 409 means another instance is polling — log as warn, not error
        const level = err.message?.includes('409') ? 'warn' : 'error';
        logger[level]('[bot] Polling error', { message: err.message });
    });

    return bot;
}

/** Stop the bot and clear the singleton (used in graceful shutdown / tests). */
export function stopBot() {
    if (_botInstance) {
        _botInstance.stopPolling();
        _botInstance = null;
        logger.info('[bot] Polling stopped');
    }
}
