/**
 * routes/notifications.js
 *
 * GET   /api/notifications        — list unread notifications (query: userId)
 * PATCH /api/notifications/:id/read — mark a notification as read
 */
import { Router } from 'express';
import { listNotifications, markRead, markAllReadController } from '../controllers/notificationController.js';
import { validate, z } from '../middleware/validate.js';

const router = Router();

const listSchema = z.object({
    userId: z.string().trim().min(1, '`userId` query param is required.'),
});

const idSchema = z.object({
    id: z.string().min(1),
});

const readAllSchema = z.object({
    userId: z.string().trim().min(1, '`userId` body param is required.'),
});

router.get('/', validate(listSchema, 'query'), listNotifications);
router.patch('/read-all', validate(readAllSchema, 'body'), markAllReadController);
router.patch('/:id/read', validate(idSchema, 'params'), markRead);

export default router;
