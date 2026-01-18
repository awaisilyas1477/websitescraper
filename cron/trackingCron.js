/**
 * Tracking Cron Job
 * Handles scheduled tracking scraping every 5 hours
 */

const cron = require("node-cron");
const config = require("../config");
const logger = require("../src/utils/logger");
const database = require("../src/services/database");
const trackingProcessor = require("../src/services/trackingProcessor");

let cronJob = null;
let isRunning = false;

/**
 * Tracking job function
 * Fetches orders from database, scrapes tracking info, and updates database
 */
async function runTrackingJob() {
  if (isRunning) {
    logger.warn(
      "Previous tracking job is still running, skipping this execution"
    );
    return;
  }

  isRunning = true;
  const startTime = new Date();
  logger.info("=== Cron Job Started ===");
  logger.info(`Time: ${startTime.toISOString()}`);

  try {
    // Step 1: Fetch orders with tracking IDs from database
    logger.info("Fetching orders from database...");
    const orders = await database.fetchOrdersWithTrackingIds();
    logger.info(`Found ${orders.length} orders with tracking IDs`);
    
    if (orders.length === 0) {
      logger.warn("No orders found with tracking IDs");
      return {
        total: 0,
        successful: 0,
        failed: 0,
        skipped: 0,
      };
    }

    // Step 2: Process each order - scrape tracking info and update database
    logger.info("Processing orders...");
    const results = await trackingProcessor.processOrdersTracking(orders, {
      concurrency: 3, // Process 3 orders at a time
    });

    // Step 3: Log results
    logger.info("=== Cron Job Completed ===");
    logger.info(
      `Summary: ${results.successful} successful, ${results.failed} failed, ${results.skipped} skipped`
    );

    return results;
  } catch (error) {
    logger.error("Error in cron job:", error);
    throw error;
  } finally {
    isRunning = false;
  }
}

/**
 * Starts the cron job scheduler
 */
function startCron() {
  if (cronJob) {
    logger.warn("Cron job is already running");
    return;
  }

  const schedule = config.cron.schedule || "0 */5 * * *"; // Every 5 hours
  const timezone = config.cron.timezone || "UTC";

  logger.info(
    `Starting cron job with schedule: ${schedule} (timezone: ${timezone})`
  );

  cronJob = cron.schedule(schedule, runTrackingJob, {
    scheduled: true,
    timezone: timezone,
  });

  logger.info("Cron job started successfully");
}

module.exports = startCron;
