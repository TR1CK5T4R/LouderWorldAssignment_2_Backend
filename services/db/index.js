/**
 * services/db/index.js
 * Barrel export for the database service layer.
 *
 * Usage:
 *   import { saveOrUpdatePreferences, getPreferencesByUser } from './services/db/index.js';
 */

export {
    saveOrUpdatePreferences,
    getPreferencesByUser,
} from './userPreferencesService.js';
