/**
 * Simple logger utility
 * In production, consider using winston or pino
 */

const config = require('../../config');

const colors = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    red: '\x1b[31m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    magenta: '\x1b[35m',
    cyan: '\x1b[36m',
};

const logLevels = {
    error: 0,
    warn: 1,
    info: 2,
    debug: 3,
};

const currentLogLevel = logLevels[config.app.logLevel] || logLevels.info;

function formatTimestamp() {
    return new Date().toISOString();
}

function log(level, message, ...args) {
    const levelNum = logLevels[level] || logLevels.info;
    
    if (levelNum > currentLogLevel) {
        return;
    }
    
    const timestamp = formatTimestamp();
    const color = {
        error: colors.red,
        warn: colors.yellow,
        info: colors.green,
        debug: colors.cyan,
    }[level] || colors.reset;
    
    const prefix = `${color}[${timestamp}] [${level.toUpperCase()}]${colors.reset}`;
    
    if (level === 'error' && args.length > 0 && args[0] instanceof Error) {
        console.error(prefix, message, ...args);
        if (args[0].stack) {
            console.error(args[0].stack);
        }
    } else {
        console.log(prefix, message, ...args);
    }
}

module.exports = {
    error: (message, ...args) => log('error', message, ...args),
    warn: (message, ...args) => log('warn', message, ...args),
    info: (message, ...args) => log('info', message, ...args),
    debug: (message, ...args) => log('debug', message, ...args),
};

