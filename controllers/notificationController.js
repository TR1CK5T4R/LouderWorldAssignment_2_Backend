/**
 * controllers/notificationController.js
 *
 * HTTP adapter for notification-related endpoints.
 * All business logic lives in notificationService.
 */
import {
    getUnreadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
} from '../services/notifications/notificationService.js';
import { NotFoundError } from '../utils/errors.js';
import logger from '../utils/logger.js';

/** GET /api/notifications — fetch unread notifications for `req.query.userId` */
export async function listNotifications(req, res, next) {
    try {
        const { userId } = req.query;
        const log = logger.withRequest(req);

        log.info('Fetching notifications', { userId });
        const notifications = await getUnreadNotifications(userId);

        return res.status(200).json({ notifications });
    } catch (err) {
        next(err);
    }
}

/** PATCH /api/notifications/:id/read — mark a single notification as read */
export async function markRead(req, res, next) {
    try {
        const { id } = req.params;
        const updated = await markNotificationRead(id);

        if (!updated) throw new NotFoundError(`Notification ${id} not found.`);

        return res.status(200).json({ success: true });
    } catch (err) {
        next(err);
    }
}

/** PATCH /api/notifications/read-all — mark all notifications as read for a user */
export async function markAllReadController(req, res, next) {
    try {
        const { userId } = req.body; // Expect userId in PATCH body since it affects multiple resources
        const updatedCount = await markAllNotificationsRead(userId);

        return res.status(200).json({ success: true, count: updatedCount });
    } catch (err) {
        next(err);
    }
}
