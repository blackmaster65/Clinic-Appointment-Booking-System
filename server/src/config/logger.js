// Application-wide logger. Writes readable, colorized logs to the
// console in development, and structured JSON lines to files
// (logs/combined.log, logs/error.log) so logs survive a restart and
// can be tailed/grepped like any real production service.
const path = require('path');
const winston = require('winston');

const { combine, timestamp, printf, colorize, json, errors } = winston.format;

const consoleFormat = combine(
  colorize(),
  timestamp({ format: 'HH:mm:ss' }),
  errors({ stack: true }),
  printf(({ level, message, timestamp: ts, stack }) => {
    return `[${ts}] ${level}: ${stack || message}`;
  })
);

const logsDir = path.join(__dirname, '..', '..', 'logs');

const logger = winston.createLogger({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  format: combine(timestamp(), errors({ stack: true }), json()),
  transports: [
    new winston.transports.File({ filename: path.join(logsDir, 'error.log'), level: 'error' }),
    new winston.transports.File({ filename: path.join(logsDir, 'combined.log') }),
  ],
});

// Also log to the console (human-readable) unless running tests.
if (process.env.NODE_ENV !== 'test') {
  logger.add(new winston.transports.Console({ format: consoleFormat }));
}

module.exports = logger;
