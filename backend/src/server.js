const env = require('./config/env');
const { createApp } = require('./app');
const { seedDatabase } = require('./db/seed');
const db = require('./db');

async function startServer() {
  await seedDatabase();
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`Backend server running on port ${env.port} (${env.nodeEnv})`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; closing server.`);
    server.close(async (error) => {
      if (error) {
        console.error('Failed to close HTTP server:', error);
        process.exitCode = 1;
      }
      try {
        await db.closeDb();
      } catch (closeError) {
        console.error('Failed to close database connections:', closeError);
        process.exitCode = 1;
      }
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
