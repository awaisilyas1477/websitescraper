/**
 * Validation utilities
 */

const config = require('../../config');

/**
 * Validates that the tracking ID is exactly the required length (12 alphanumeric characters)
 * @param {string} trackingId - The tracking ID to validate
 * @returns {Object} { valid: boolean, error?: string, trackingId?: string }
 */
function validateTrackingId(trackingId) {
    if (!trackingId || typeof trackingId !== 'string') {
        return {
            valid: false,
            error: 'Tracking ID must be a string'
        };
    }
    
    // Remove any whitespace
    const trimmed = trackingId.trim();
    
    // Check if it's exactly the required length (12 alphanumeric characters)
    const expectedLength = config.tracking.trackingIdLength;
    const regex = new RegExp(`^[A-Za-z0-9]{${expectedLength}}$`);
    
    if (!regex.test(trimmed)) {
        return {
            valid: false,
            error: `Tracking ID must be exactly ${expectedLength} alphanumeric characters. Received: "${trimmed}" (${trimmed.length} characters)`
        };
    }
    
    return {
        valid: true,
        trackingId: trimmed
    };
}

/**
 * Validates multiple tracking IDs
 * @param {string[]} trackingIds - Array of tracking IDs to validate
 * @returns {Object} { valid: string[], invalid: Array<{id: string, error: string}> }
 */
function validateTrackingIds(trackingIds) {
    const valid = [];
    const invalid = [];
    
    trackingIds.forEach(id => {
        const result = validateTrackingId(id);
        if (result.valid) {
            valid.push(result.trackingId);
        } else {
            invalid.push({ id, error: result.error });
        }
    });
    
    return { valid, invalid };
}

module.exports = {
    validateTrackingId,
    validateTrackingIds,
};

