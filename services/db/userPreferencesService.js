/**
 * services/db/userPreferencesService.js
 * Persists and retrieves user event preferences in PostgreSQL.
 *
 * Functions:
 *  - saveOrUpdatePreferences(userId, preferences)  → upserted row
 *  - getPreferencesByUser(userId)                  → row | null
 */

import { query } from '../../db/client.js';

// ─── Types (JSDoc) ───────────────────────────────────────────────────────────

/**
 * @typedef {Object} UserPreferences
 * @property {string}   id                  - UUID primary key
 * @property {string}   user_id             - UUID of the owning user
 * @property {string[]} genres              - Music/event genres
 * @property {number}   budget              - Max spend (integer)
 * @property {string[]} preferred_dates     - ISO 8601 date strings
 * @property {string}   location_preference - Location/area preference
 * @property {string}   crowd_type          - Target audience type
 * @property {number[]|null} embedding_vector - Float embedding array (optional)
 * @property {Date}     created_at
 * @property {Date}     updated_at
 */

// ─── saveOrUpdatePreferences ─────────────────────────────────────────────────

/**
 * UPSERT user preferences for a given user.
 * If a record already exists for `userId`, it is updated in place.
 * The `updated_at` column is refreshed automatically by the DB trigger.
 *
 * @param {string} userId - UUID of the user
 * @param {{
 *   genres?:            string[],
 *   budget?:            number,
 *   preferredDates?:    string[],
 *   locationPreference?:string,
 *   crowdType?:         string,
 *   embeddingVector?:   number[] | null,
 * }} preferences - Preference fields to save (camelCase, mirrors preferenceExtractor output)
 *
 * @returns {Promise<UserPreferences>} The full saved/updated row (snake_case columns)
 * @throws  Will re-throw any database errors
 */
export async function saveOrUpdatePreferences(userId, preferences = {}) {
    const {
        genres = [],
        budget = 0,
        preferredDates = [],
        locationPreference = 'any',
        crowdType = 'any',
        embeddingVector = null,
    } = preferences;

    const sql = `
    INSERT INTO user_preferences
      (user_id, genres, budget, preferred_dates, location_preference, crowd_type, embedding_vector)
    VALUES
      ($1, $2::jsonb, $3, $4::jsonb, $5, $6, $7)
    ON CONFLICT (user_id) DO UPDATE SET
      genres              = EXCLUDED.genres,
      budget              = EXCLUDED.budget,
      preferred_dates     = EXCLUDED.preferred_dates,
      location_preference = EXCLUDED.location_preference,
      crowd_type          = EXCLUDED.crowd_type,
      embedding_vector    = EXCLUDED.embedding_vector
      -- updated_at is handled automatically by the trg_user_preferences_updated_at trigger
    RETURNING *;
  `;

    const params = [
        userId,
        JSON.stringify(genres),
        budget,
        JSON.stringify(preferredDates),
        locationPreference,
        crowdType,
        embeddingVector,          // null → stored as NULL; array → stored as FLOAT8[]
    ];

    const result = await query(sql, params);
    return result.rows[0];
}

// ─── getPreferencesByUser ─────────────────────────────────────────────────────

/**
 * Retrieve the stored preferences record for a user.
 *
 * @param {string} userId - UUID of the user
 * @returns {Promise<UserPreferences | null>} The row, or null if none exists
 * @throws  Will re-throw any database errors
 */
export async function getPreferencesByUser(userId) {
    const sql = `
    SELECT *
    FROM   user_preferences
    WHERE  user_id = $1
    LIMIT  1;
  `;

    const result = await query(sql, [userId]);
    return result.rows.length > 0 ? result.rows[0] : null;
}
