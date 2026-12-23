
require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');

const { testConnection, initSchema, pool } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { getRateApiConfig, syncLiveRatesFromApi } = require('./services/ratesService');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');

// Persistent image storage configuration
const { ensureUploadDir } = require('./config/storage');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}));

app.use(cookieParser());

app.use(express.json({
  limit: '5mb',
  verify(req, _res, buf) {
    req.rawBody = buf;
  }
}));

app.use(express.urlencoded({
  extended: true,
  limit: '5mb'
}));

// Ensure upload directory exists before serving uploaded images
const uploadDir = ensureUploadDir();

// Static assets
app.use('/uploads', express.static(uploadDir));
app.use('/images', express.static(path.resolve(process.cwd(), 'public/images')));
app.use('/videos', express.static(path.resolve(process.cwd(), 'public/videos')));
app.use('/shared', express.static(path.resolve(process.cwd(), 'public/shared')));
app.use('/admin', express.static(path.resolve(process.cwd(), 'public/admin')));

// API Routes
app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

// Admin SPA Route
app.get(['/admin', '/admin/*'], (req, res) => {
  res.sendFile(path.resolve(process.cwd(), 'public/admin/index.html'));
});

// Storefront Root
app.get('/', (req, res) => {
  res.sendFile(path.resolve(process.cwd(), 'index.html'));
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);

  res.status(err.status || err.statusCode || 500).json({
    error: err.message || 'Internal server error'
  });
});

async function startServer() {
  try {
    // Verify MySQL connection
    await testConnection();
    await initSchema();
    await seedDatabase();

    const server = app.listen(PORT, () => {
      console.log(`Shree Devi Jewellers server running at http://localhost:${PORT}`);
      console.log(`Admin Dashboard available at http://localhost:${PORT}/admin`);
      console.log(`Image storage directory: ${uploadDir}`);

      if (process.env.RATE_API_ENABLED !== 'false') {
        const intervalMs = Math.max(
          60000,
          Number(process.env.RATE_API_INTERVAL_MS) || 300000
        );

        const runSync = async () => {
          try {
            const cfg = await getRateApiConfig();

            if (cfg.api_enabled && cfg.auto_sync) {
              await syncLiveRatesFromApi('Auto Sync');
            }
          } catch (e) {
            console.warn('Background rate sync skipped:', e.message);
          }
        };

        setTimeout(runSync, 4000);
        setInterval(runSync, intervalMs);
      }
    });

    const shutdown = async () => {
      server.close(async () => {
        try {
          await pool.end();
        } catch (_) { }

        process.exit(0);
      });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

  } catch (err) {
    console.error(
      'Failed to connect to Hostinger MySQL database cleanly:',
      err.message
    );

    process.exit(1);
  }
}

startServer();
