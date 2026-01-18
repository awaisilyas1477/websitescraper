/**
 * API Routes
 * Handles all API endpoints
 */

const express = require('express');
const router = express.Router();
const logger = require('../src/utils/logger');
const trackingCron = require('../cron/trackingCron');
const trackingProcessor = require('../src/services/trackingProcessor');
const database = require('../src/services/database');
const trackingScraper = require('../src/services/trackingScraper');
const { validateTrackingId } = require('../src/utils/validator');

/**
 * GET /api/status
 * Get system status and cron job information
 */
router.get('/status', async (req, res) => {
    try {
        const cronStatus = trackingCron.getStatus();
        
        res.json({
            status: 'ok',
            cron: cronStatus,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        logger.error('Error getting status:', error);
        res.status(500).json({
            error: {
                message: 'Failed to get status',
                details: error.message
            }
        });
    }
});

/**
 * POST /api/tracking/run
 * Manually trigger the tracking process
 */
router.post('/tracking/run', async (req, res) => {
    try {
        logger.info('Manual tracking trigger requested');
        const results = await trackingCron.runNow();
        
        res.json({
            success: true,
            message: 'Tracking process completed',
            results: results
        });
    } catch (error) {
        logger.error('Error running tracking process:', error);
        res.status(500).json({
            error: {
                message: 'Failed to run tracking process',
                details: error.message
            }
        });
    }
});

/**
 * GET /api/tracking/status
 * Get tracking cron job status
 */
router.get('/tracking/status', (req, res) => {
    try {
        const status = trackingCron.getStatus();
        res.json({
            success: true,
            status: status
        });
    } catch (error) {
        logger.error('Error getting tracking status:', error);
        res.status(500).json({
            error: {
                message: 'Failed to get tracking status',
                details: error.message
            }
        });
    }
});

/**
 * POST /api/tracking/scrape
 * Scrape a single tracking ID
 */
router.post('/tracking/scrape', async (req, res) => {
    try {
        const { trackingId } = req.body;
        
        if (!trackingId) {
            return res.status(400).json({
                error: {
                    message: 'trackingId is required'
                }
            });
        }
        
        // Validate tracking ID
        const validation = validateTrackingId(trackingId);
        if (!validation.valid) {
            return res.status(400).json({
                error: {
                    message: 'Invalid tracking ID',
                    details: validation.error
                }
            });
        }
        
        logger.info(`Manual scrape requested for: ${trackingId}`);
        const trackingData = await trackingScraper.scrapeTrackingInfo(validation.trackingId);
        
        res.json({
            success: true,
            trackingId: validation.trackingId,
            data: trackingData
        });
    } catch (error) {
        logger.error('Error scraping tracking:', error);
        res.status(500).json({
            error: {
                message: 'Failed to scrape tracking information',
                details: error.message
            }
        });
    }
});

/**
 * GET /api/orders
 * Get all orders with tracking IDs
 */
router.get('/orders', async (req, res) => {
    try {
        const orders = await database.fetchOrdersWithTrackingIds();
        
        res.json({
            success: true,
            count: orders.length,
            orders: orders
        });
    } catch (error) {
        logger.error('Error fetching orders:', error);
        res.status(500).json({
            error: {
                message: 'Failed to fetch orders',
                details: error.message
            }
        });
    }
});

/**
 * GET /api/tracking/:trackingId
 * Get tracking data for a specific tracking ID
 */
router.get('/tracking/:trackingId', async (req, res) => {
    try {
        const { trackingId } = req.params;
        
        // Validate tracking ID
        const validation = validateTrackingId(trackingId);
        if (!validation.valid) {
            return res.status(400).json({
                error: {
                    message: 'Invalid tracking ID',
                    details: validation.error
                }
            });
        }
        
        const trackingData = await database.getTrackingData(validation.trackingId);
        
        if (!trackingData) {
            return res.status(404).json({
                error: {
                    message: 'Tracking data not found'
                }
            });
        }
        
        res.json({
            success: true,
            data: trackingData
        });
    } catch (error) {
        logger.error('Error fetching tracking data:', error);
        res.status(500).json({
            error: {
                message: 'Failed to fetch tracking data',
                details: error.message
            }
        });
    }
});

/**
 * GET /api/tracking
 * Get all tracking data
 */
router.get('/tracking', async (req, res) => {
    try {
        const ordersWithTracking = await database.getOrdersWithTracking();
        
        res.json({
            success: true,
            count: ordersWithTracking.length,
            data: ordersWithTracking
        });
    } catch (error) {
        logger.error('Error fetching tracking data:', error);
        res.status(500).json({
            error: {
                message: 'Failed to fetch tracking data',
                details: error.message
            }
        });
    }
});

/**
 * POST /api/tracking/process-order
 * Process a single order's tracking
 */
router.post('/tracking/process-order', async (req, res) => {
    try {
        const { orderId } = req.body;
        
        if (!orderId) {
            return res.status(400).json({
                error: {
                    message: 'orderId is required'
                }
            });
        }
        
        // Fetch the order
        const allOrders = await database.fetchAllOrders();
        const order = allOrders.find(o => 
            o.id === orderId || 
            o.order_id === orderId || 
            o.orderId === orderId
        );
        
        if (!order) {
            return res.status(404).json({
                error: {
                    message: 'Order not found'
                }
            });
        }
        
        const result = await trackingProcessor.processOrderTracking(order);
        
        res.json({
            success: result.success,
            result: result
        });
    } catch (error) {
        logger.error('Error processing order:', error);
        res.status(500).json({
            error: {
                message: 'Failed to process order',
                details: error.message
            }
        });
    }
});

module.exports = router;
