/**
 * Scheduler service
 * Manages the cron job for automated tracking
 */

const cron = require('node-cron');
const config = require('../../config');
const logger = require('../utils/logger');
const trackingProcessor = require('./trackingProcessor');

let cronJob = null;
let isRunning = false;

/**
 * Starts the cron job scheduler
 */
function startScheduler() {
    if (cronJob) {
        logger.warn('Scheduler is already running');
        return;
    }
    
    const schedule = config.cron.schedule;
    const timezone = config.cron.timezone;
    
    logger.info(`Starting scheduler with schedule: ${schedule} (timezone: ${timezone})`);
    
    cronJob = cron.schedule(schedule, async () => {
        if (isRunning) {
            logger.warn('Previous tracking process is still running, skipping this execution');
            return;
        }
        
        isRunning = true;
        logger.info('=== Cron job triggered ===');
        
        try {
            const results = await trackingProcessor.runTrackingProcess();
            
            logger.info('=== Cron job completed ===');
            logger.info(`Summary: ${results.successful} successful, ${results.failed} failed, ${results.skipped} skipped`);
            
        } catch (error) {
            logger.error('Error in cron job execution:', error);
        } finally {
            isRunning = false;
        }
    }, {
        scheduled: true,
        timezone: timezone,
    });
    
    logger.info('Scheduler started successfully');
}

/**
 * Stops the cron job scheduler
 */
function stopScheduler() {
    if (cronJob) {
        cronJob.stop();
        cronJob = null;
        logger.info('Scheduler stopped');
    } else {
        logger.warn('Scheduler is not running');
    }
}

/**
 * Runs the tracking process immediately (manual trigger)
 * @returns {Promise<Object>} Processing results
 */
async function runNow() {
    if (isRunning) {
        throw new Error('Tracking process is already running');
    }
    
    isRunning = true;
    logger.info('=== Manual tracking process triggered ===');
    
    try {
        const results = await trackingProcessor.runTrackingProcess();
        return results;
    } finally {
        isRunning = false;
    }
}

/**
 * Gets the scheduler status
 * @returns {Object} Scheduler status
 */
function getStatus() {
    return {
        isRunning: isRunning,
        isScheduled: cronJob !== null,
        schedule: config.cron.schedule,
        timezone: config.cron.timezone,
    };
}

module.exports = {
    startScheduler,
    stopScheduler,
    runNow,
    getStatus,
};

