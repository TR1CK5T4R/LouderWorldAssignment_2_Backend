/**
 * middleware/sanitize.js
 *
 * Sanitizes string fields on req.body to prevent XSS / injection.
 * Strips HTML tags and control characters from all string values (recursive).
 *
 * Applied globally before routes — no action needed per-controller.
 *
 * Note: This is a server-side defence-in-depth measure. It does NOT replace
 * output encoding in views or parameterised queries in the DB layer.
 */

const HTML_TAG_RE = /<[^>]*>/g;
const CONTROL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const NULL_BYTE_RE = /\0/g;

/**
 * Recursively sanitize all string values in an object.
 * @param {unknown} value
 * @returns {unknown}
 */
function sanitizeValue(value) {
    if (typeof value === 'string') {
        return value
            .replace(NULL_BYTE_RE, '')
            .replace(CONTROL_RE, '')
            .replace(HTML_TAG_RE, '')
            .trim();
    }
    if (Array.isArray(value)) {
        return value.map(sanitizeValue);
    }
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value).map(([k, v]) => [k, sanitizeValue(v)])
        );
    }
    return value;
}

export const sanitize = () => (req, _res, next) => {
    if (req.body && typeof req.body === 'object') {
        req.body = sanitizeValue(req.body);
    }
    next();
};
