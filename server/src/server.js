require('dotenv').config();
const app = require('./app');
const logger = require('./config/logger');

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  logger.info(`Clinic booking API listening on http://localhost:${PORT}`);
});

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled promise rejection: ${reason}`);
});
