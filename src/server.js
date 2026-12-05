const path = require('path');
// Load .env from the repo root, backend/, or cwd (whichever exists)
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../backend/.env') });
require('dotenv').config();
const app = require('./app');
const { connectMongo } = require('./config/mongo');

const PORT = process.env.PORT || 4000;

// Prevent async route errors from killing the process
process.on('unhandledRejection', (e) => {
  console.error('[unhandledRejection]', e && e.message);
});

(async () => {
  try {
    await connectMongo();
  } catch (e) {
    console.error('[Server] Failed to connect to MongoDB. Server will not start.');
    process.exit(1);
  }
  app.listen(PORT, () => {
    console.log(`Backend server listening on http://localhost:${PORT}`);
  });
})();
