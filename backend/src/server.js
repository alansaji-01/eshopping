const env = require('./config/env');
const { createApp } = require('./app');
const { seedDatabase } = require('./db/seed');

async function startServer() {
  await seedDatabase();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`Backend server running on port ${env.port} (${env.nodeEnv})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
