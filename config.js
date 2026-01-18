/**
 * Configuration file for the tracking system
 * Loads environment variables and provides configuration
 */

require("dotenv").config();

module.exports = {
  // Supabase configuration
  supabase: {
    url: process.env.SUPABASE_URL || "https://grksptxhbdlbdrlabaew.supabase.co",
    // IMPORTANT: Set these in your .env file - do not hardcode keys
    anonKey: process.env.SUPABASE_ANON_KEY || "",
    // serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "", // Use service role key for backend operations (get from Supabase Project Settings → API)
  },

  // Tracking system configuration
  tracking: {
    // Pakistan Post tracking URL
    baseUrl: process.env.TRACKING_BASE_URL || "https://ep.gov.pk",
    trackUrl: process.env.TRACKING_TRACK_URL || "https://ep.gov.pk/track.asp",
    apiUrl:
      process.env.TRACKING_API_URL ||
      "https://ep.gov.pk/emtts/EPTrack_Live.aspx",

    // Tracking ID validation
    trackingIdLength: 12,

    // Request configuration
    timeout: 30000, // 30 seconds
    retryAttempts: 3,
    retryDelay: 5000, // 5 seconds
  },

  // Cron job configuration
  cron: {
    // Run every 5 hours || '0 */5 * * *'
    schedule: process.env.CRON_SCHEDULE || "0 */5 * * *", // Every 5 hoours
    // schedule: "*/1 * * * *", // Every 2 minutes
    // Alternative: '0 0,5,10,15,20 * * *' (at 00:00, 05:00, 10:00, 15:00, 20:00)
    timezone: process.env.CRON_TIMEZONE || "UTC",
  },

  // Application configuration
  app: {
    port: process.env.PORT || 3000,
    nodeEnv: process.env.NODE_ENV || "development",
    logLevel: process.env.LOG_LEVEL || "info",
  },

  // Rate limiting (optional)
  rateLimit: {
    enabled: process.env.RATE_LIMIT_ENABLED === "true",
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "100"),
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "60000"), // 1 minute
  },
};
