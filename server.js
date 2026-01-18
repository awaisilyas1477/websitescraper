/**
 * Express Server with Cron Jobs
 * Main entry point for the automated tracking system
 */

const express = require('express');
const config = require('./config');
const logger = require('./src/utils/logger');
const trackingCron = require('./cron/trackingCron');

const app = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check route
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

// Root route
app.get('/', (req, res) => {
    res.json({
        message: 'Pakistan Post Automated Tracking System',
        version: '2.0.0'
    });
});

// ============================================
// SERVER STARTUP
// ============================================
let server = null;

async function startServer() {
    try {
        logger.info('=== Pakistan Post Automated Tracking System ===');
        
        // Validate configuration
        if (!config.supabase.url) {
            throw new Error('Supabase URL is missing. Please check your .env file.');
        }
        
        // Start Express server
        const PORT = config.app.port || 3000;
        server = app.listen(PORT, () => {
            logger.info(`Server is running on port ${PORT}`);
            logger.info(`Health check: http://localhost:${PORT}/health`);
            
            // Start cron job only after server is fully configured and running
            logger.info('Server is ready, starting cron job...');
            trackingCron();
        });
        
    } catch (error) {
        logger.error('Failed to start server:', error);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM received, shutting down...');
    if (server) server.close(() => process.exit(0));
});

process.on('SIGINT', () => {
    logger.info('SIGINT received, shutting down...');
    if (server) server.close(() => process.exit(0));
});

// Start the server
startServer();

module.exports = app;
