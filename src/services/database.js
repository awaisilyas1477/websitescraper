/**
 * Supabase database service
 * Handles all database operations
 */

const { createClient } = require("@supabase/supabase-js");
const config = require("../../config");
const logger = require("../utils/logger");
// Initialize Supabase client with service role key for backend operations
// IMPORTANT: Use service_role key for backend operations, not anon key
// let supabaseKey = config.supabase.serviceRoleKey || config.supabase.anonKey;
let supabaseKey = config.supabase.anonKey;

// a 
// Validate that we have a key
if (!supabaseKey || supabaseKey.trim() === "") {
  throw new Error(
    "Supabase API key is missing. Please set SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY in your .env file."
  );
}

// if (!config.supabase.serviceRoleKey) {
//     logger.warn('⚠️  WARNING: SUPABASE_SERVICE_ROLE_KEY not set. Using anon key.');
//     logger.warn('⚠️  For backend operations, you should use the service_role key from Supabase Project Settings → API');
// }

// Validate Supabase URL
if (!config.supabase.url || config.supabase.url.trim() === "") {
  throw new Error(
    "Supabase URL is missing. Please set SUPABASE_URL in your .env file."
  );
}

const supabase = createClient(config.supabase.url, supabaseKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

/**
 * Fetches all orders from Supabase
 * Handles different table structures flexibly
 * @returns {Promise<Array>} Array of orders
 */
async function fetchAllOrders() {
  try {
    logger.info("Fetching all orders from Supabase...");

    let query = supabase.from("orders").select("*");

    // Try to order by created_at, fallback to id
    try {
      query = query.order("created_at", { ascending: false });
    } catch {
      try {
        query = query.order("id", { ascending: false });
      } catch {
        // No ordering if neither column exists
      }
    }

    const { data, error } = await query;

    if (error) {
      throw error;
    }

    logger.info(`Fetched ${data?.length || 0} orders from database`);
    return data || [];
  } catch (error) {
    logger.error("Error fetching orders:", error);
    throw error;
  }
}

/**
 * Fetches orders that have tracking IDs
 * Handles different table structures flexibly
 * @returns {Promise<Array>} Array of orders with tracking IDs
 */
async function fetchOrdersWithTrackingIds() {
  try {
    logger.info("Fetching orders with tracking IDs...");

    let query = supabase.from("orders").select("*");
    query = query.not("tracking_id", "is", null).neq("tracking_id", "");

    // Try to order by updated_at if it exists
    try {
      query = query.order("updated_at", { ascending: false });
    } catch (orderError) {
      // If updated_at doesn't exist, try created_at or id
      try {
        query = query.order("created_at", { ascending: false });
      } catch {
        query = query.order("id", { ascending: false });
      }
    }

    const { data, error } = await query;

    if (error) {
      console.log("Error while Fetching orders with tracking IDs:", error);
      throw error;
    }

    console.log("data of fetching orders with tracking IDs:", data);

    // Additional filtering in code to ensure we only get valid 12-character alphanumeric tracking IDs
    const validOrders = (data || []).filter(
      (order) =>
        order.tracking_id &&
        order.tracking_id.trim() !== "" &&
        /^[A-Za-z0-9]{12}$/.test(order.tracking_id.trim())
    );

    logger.info(`Found ${validOrders.length} orders with valid tracking IDs`);
    return validOrders;
  } catch (error) {
    logger.error("Error fetching orders with tracking IDs:", error);
    throw error;
  }
}

/**
 * Saves or updates tracking data in Supabase
 * @param {string} trackingId - The tracking ID
 * @param {Object} trackingData - The scraped tracking data
 * @param {string} orderId - Optional order ID (UUID)
 * @returns {Promise<Object>} The saved/updated tracking data
 */
async function saveTrackingData(trackingId, trackingData, orderId = null) {
  try {
    logger.debug(`Saving tracking data for tracking ID: ${trackingId}`);

    const trackingRecord = {
      tracking_id: trackingId,
      order_id: orderId,
      shipment_status: trackingData.shipment_status || null,
      customer_name: trackingData.customer_name || null,
      origin: trackingData.origin || null,
      destination: trackingData.destination || null,
      booking_date: trackingData.booking_date || null,
      delivery_date: trackingData.delivery_date || null,
      remarks: trackingData.remarks || null,
      article_id: trackingData.article_id || trackingId,
      weight: trackingData.weight || null,
      service_type: trackingData.service_type || null,
      raw_data: trackingData, // Store all data as JSONB
      last_scraped_at: new Date().toISOString(),
      scrape_status: "success",
      error_message: null,
    };

    // Use upsert to insert or update
    const { data, error } = await supabase
      .from("tracking_data")
      .upsert(trackingRecord, {
        onConflict: "tracking_id",
        ignoreDuplicates: false,
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    logger.info(`Successfully saved tracking data for ${trackingId}`);
    return data;
  } catch (error) {
    logger.error(`Error saving tracking data for ${trackingId}:`, error);
    throw error;
  }
}

/**
 * Saves failed tracking attempt
 * @param {string} trackingId - The tracking ID
 * @param {string} errorMessage - Error message
 * @param {string} orderId - Optional order ID
 * @returns {Promise<Object>} The saved error record
 */
async function saveTrackingError(trackingId, errorMessage, orderId = null) {
  try {
    logger.debug(`Saving tracking error for tracking ID: ${trackingId}`);

    const errorRecord = {
      tracking_id: trackingId,
      order_id: orderId,
      last_scraped_at: new Date().toISOString(),
      scrape_status: "failed",
      error_message: errorMessage,
    };

    const { data, error } = await supabase
      .from("tracking_data")
      .upsert(errorRecord, {
        onConflict: "tracking_id",
        ignoreDuplicates: false,
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    return data;
  } catch (error) {
    logger.error(`Error saving tracking error for ${trackingId}:`, error);
    throw error;
  }
}

/**
 * Gets tracking data for a specific tracking ID
 * @param {string} trackingId - The tracking ID
 * @returns {Promise<Object|null>} Tracking data or null
 */
async function getTrackingData(trackingId) {
  try {
    const { data, error } = await supabase
      .from("tracking_data")
      .select("*")
      .eq("tracking_id", trackingId)
      .single();

    if (error && error.code !== "PGRST116") {
      // PGRST116 = not found
      throw error;
    }

    return data;
  } catch (error) {
    logger.error(`Error fetching tracking data for ${trackingId}:`, error);
    throw error;
  }
}

/**
 * Gets orders with their tracking data
 * @returns {Promise<Array>} Orders with tracking information
 */
async function getOrdersWithTracking() {
  try {
    const { data, error } = await supabase
      .from("orders_with_tracking")
      .select("*")
      .order("order_created_at", { ascending: false });

    if (error) {
      throw error;
    }

    return data || [];
  } catch (error) {
    logger.error("Error fetching orders with tracking:", error);
    throw error;
  }
}

module.exports = {
  supabase,
  fetchAllOrders,
  fetchOrdersWithTrackingIds,
  saveTrackingData,
  saveTrackingError,
  getTrackingData,
  getOrdersWithTracking,
};
