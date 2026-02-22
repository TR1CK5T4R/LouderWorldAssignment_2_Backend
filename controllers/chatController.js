/**
 * controllers/chatController.js
 *
 * PURE HTTP adapter — no business logic, no validation, no timeout setup.
 *
 * Responsibilities:
 *  1. Read validated + sanitized fields from req.body (set by middleware)
 *  2. Delegate to ChatService with req.signal (set by timeout middleware)
 *  3. Return the result as JSON
 *
 * Validation  → middleware/validate.js  (runs before this handler)
 * Timeout     → middleware/timeout.js   (sets req.signal)
 * Sanitization → middleware/sanitize.js (runs globally)
 * Error handling → middleware/errorHandler.js (runs after next(err))
 */
import { chatService } from '../services/chat/ChatService.js';
import logger from '../utils/logger.js';

export async function handleChat(req, res, next) {
    try {
        const { userId, message } = req.body;
        const log = logger.withRequest(req);

        log.info('Chat request received', { userId });

        const result = await chatService.processChatMessage(
            userId,
            message,
            req.signal  // provided by timeout middleware
        );

        log.info('Chat request completed', {
            userId,
            recommendationCount: result.recommendations?.length ?? 0,
        });

        return res.status(200).json(result);
    } catch (err) {
        next(err);
    }
}
