const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const logger = require('./config/logger');
const { apiLimiter } = require('./middleware/rateLimiter');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const doctorRoutes = require('./routes/doctorRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');

const app = express();

// --- Security & parsing ---------------------------------------------
app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true, // allow the httpOnly refresh-token cookie
  })
);
app.use(express.json());
app.use(cookieParser());

// --- Logging ----------------------------------------------------------
// morgan handles per-request access logs; it's piped into our winston
// logger so everything ends up in the same log files.
app.use(
  morgan('combined', {
    stream: { write: (message) => logger.info(message.trim()) },
  })
)

app.use('/api', apiLimiter);

// --- Health check ------------------------------------------------------
app.get('/api/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// --- Routes -------------------------------------------------------------
app.use('/api/auth', authRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/appointments', appointmentRoutes);

// --- 404 + error handling (must be last) --------------------------------
app.use(notFound);
app.use(errorHandler);

module.exports = app;
