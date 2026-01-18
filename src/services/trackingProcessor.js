/**
 * Tracking processor service
 * Orchestrates the tracking scraping and database operations
 */

const logger = require('../utils/logger');
const { validateTrackingId } = require('../utils/validator');
const database = require('./database');
const trackingScraper = require('./trackingScraper');
const config = require('../../config');

/**
 * Processes a single order's tracking information
 * @param {Object} order - The order object
 * @returns {Promise<Object>} Processing result
 */
async function processOrderTracking(order) {
    // Handle different order table structures
    const orderId = order.order_id || order.id || order.orderId || 'unknown';
    const result = {
        orderId: orderId,
        trackingId: order.tracking_id,
        success: false,
        error: null,
        data: null,
    };
    
    try {
        // Check if tracking_id exists
        if (!order.tracking_id) {
            result.error = 'No tracking ID found for this order';
            logger.warn(`Order ${result.orderId} has no tracking ID`);
            return result;
        }
        
        // Validate tracking ID
        const validation = validateTrackingId(order.tracking_id);
        if (!validation.valid) {
            result.error = validation.error;
            logger.warn(`Invalid tracking ID for order ${result.orderId}: ${validation.error}`);
            
            // Save error to database
            const orderUuid = order.id || null; // Only use if it's a UUID
            await database.saveTrackingError(
                order.tracking_id,
                validation.error,
                orderUuid
            );
            
            return result;
        }
        
        const validTrackingId = validation.trackingId;
        result.trackingId = validTrackingId;
        
        // Scrape tracking information
        logger.info(`Processing tracking for order ${result.orderId} (${validTrackingId})`);
        const trackingData = await trackingScraper.scrapeTrackingInfo(validTrackingId);
        
        // Save to database
        const orderUuid = order.id || null; // Only use if it's a UUID
        const savedData = await database.saveTrackingData(
            validTrackingId,
            trackingData,
            orderUuid
        );
        
        result.success = true;
        result.data = savedData;
        
        logger.info(`Successfully processed tracking for order ${result.orderId}`);
        
        return result;
        
    } catch (error) {
        result.error = error.message || 'Unknown error occurred';
        logger.error(`Error processing order ${result.orderId}:`, error);
        
        // Save error to database
        if (order.tracking_id) {
            try {
                const orderUuid = order.id || null; // Only use if it's a UUID
                await database.saveTrackingError(
                    order.tracking_id,
                    result.error,
                    orderUuid
                );
            } catch (dbError) {
                logger.error('Failed to save error to database:', dbError);
            }
        }
        
        return result;
    }
}

/**
 * Processes multiple orders' tracking information
 * @param {Array<Object>} orders - Array of order objects
 * @param {Object} options - Processing options
 * @param {number} options.concurrency - Number of concurrent requests (default: 3)
 * @returns {Promise<Object>} Processing summary
 */
async function processOrdersTracking(orders, options = {}) {
    const {
        concurrency = 3, // Process 3 orders at a time to avoid overwhelming the server
    } = options;
    
    const results = {
        total: orders.length,
        successful: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        results: [],
    };
    
    logger.info(`Starting to process ${orders.length} orders (concurrency: ${concurrency})`);
    
    // Process orders in batches
    for (let i = 0; i < orders.length; i += concurrency) {
        const batch = orders.slice(i, i + concurrency);
        
        logger.info(`Processing batch ${Math.floor(i / concurrency) + 1} (${batch.length} orders)`);
        
        const batchPromises = batch.map(order => processOrderTracking(order));
        const batchResults = await Promise.allSettled(batchPromises);
        
        batchResults.forEach((settled, index) => {
            if (settled.status === 'fulfilled') {
                const result = settled.value;
                results.results.push(result);
                
                if (result.success) {
                    results.successful++;
                } else if (result.error === 'No tracking ID found for this order') {
                    results.skipped++;
                } else {
                    results.failed++;
                    results.errors.push({
                        orderId: result.orderId,
                        trackingId: result.trackingId,
                        error: result.error,
                    });
                }
            } else {
                results.failed++;
                const order = batch[index];
                results.errors.push({
                    orderId: order?.order_id || order?.id || 'unknown',
                    trackingId: order?.tracking_id || 'unknown',
                    error: settled.reason?.message || 'Promise rejected',
                });
                logger.error(`Promise rejected for order:`, settled.reason);
            }
        });
        
        // Add a small delay between batches to be respectful to the server
        if (i + concurrency < orders.length) {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    
    logger.info(`Processing complete: ${results.successful} successful, ${results.failed} failed, ${results.skipped} skipped`);
    
    return results;
}

/**
 * Runs the complete tracking process
 * Fetches all orders and processes their tracking information
 * @returns {Promise<Object>} Processing summary
 */
async function runTrackingProcess() {
    const startTime = Date.now();
    logger.info('=== Starting tracking process ===');
    
    try {
        // Fetch all orders with tracking IDs
        const orders = await database.fetchOrdersWithTrackingIds();
        
        if (orders.length === 0) {
            logger.warn('No orders with tracking IDs found');
            return {
                total: 0,
                successful: 0,
                failed: 0,
                skipped: 0,
                errors: [],
                results: [],
                duration: Date.now() - startTime,
            };
        }
        
        // Process all orders
        const results = await processOrdersTracking(orders, {
            concurrency: 3, // Adjust based on server capacity
        });
        
        results.duration = Date.now() - startTime;
        logger.info(`=== Tracking process completed in ${results.duration}ms ===`);
        
        return results;
        
    } catch (error) {
        logger.error('Fatal error in tracking process:', error);
        throw error;
    }
}

module.exports = {
    processOrderTracking,
    processOrdersTracking,
    runTrackingProcess,
};

