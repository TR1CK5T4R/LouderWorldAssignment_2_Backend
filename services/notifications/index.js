/**
 * services/notifications/index.js
 * Barrel export for the notification service.
 *
 * Usage:
 *   import { notifyMatchingUsers, getUnreadNotifications, markNotificationRead }
 *     from './services/notifications/index.js';
 */

export {
    notifyMatchingUsers,
    getUnreadNotifications,
    markNotificationRead,
} from './notificationService.js';
