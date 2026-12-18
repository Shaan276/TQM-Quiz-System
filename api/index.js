const { initSqlJsDatabase, initPostgresDatabase } = require('../server/src/database');
const { createApp } = require('../server/src/server');
const { runMigrations } = require('../server/src/database/migrations');
const { seedDemoAccounts } = require('../server/src/database/seeds');

let appInstance = null;
let initPromise = null;

async function getInitializedApp() {
  if (appInstance) return appInstance;
  if (!initPromise) {
    initPromise = (async () => {
      const pgUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
      const db = pgUrl
        ? await initPostgresDatabase(pgUrl)
        : await initSqlJsDatabase('/tmp/quiz_system.db');
      db.setPersistEnabled(false);
      const app = createApp(db);
      await runMigrations(db);
      await seedDemoAccounts(db);
      db.setPersistEnabled(true);
      appInstance = app;
      return app;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

module.exports = async (req, res) => {
  try {
    const app = await getInitializedApp();
    return app(req, res);
  } catch (err) {
    console.error('[Vercel API] Initialization error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'ERR_SERVER_INIT', message: err.message || 'Server initialization failed' }
    });
  }
};
