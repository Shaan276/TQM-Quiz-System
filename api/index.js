const { initSqlJsDatabase, initPostgresDatabase, dbGet } = require('../server/src/database');
const { createApp } = require('../server/src/server');
const { runMigrations } = require('../server/src/database/migrations');
const { seedDemoAccounts } = require('../server/src/database/seeds');

let appInstance = null;
let initPromise = null;

// Bump whenever a new migration or mandatory seed block is added
const EXPECTED_SCHEMA_VERSION = 27;
const EXPECTED_SEED_SENTINEL_ID = 'att-amru-desc-eval-1';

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

      // Fast path on already-migrated Postgres instances to eliminate ~8-10s cold starts
      let needsMigrations = true;
      let needsSeeds = true;
      if (pgUrl) {
        try {
          const verRow = await dbGet(`SELECT MAX(version) AS max_ver FROM schema_migrations`, [], db);
          if (Number(verRow?.max_ver || 0) >= EXPECTED_SCHEMA_VERSION) {
            needsMigrations = false;
            const seedRow = await dbGet(`SELECT id FROM quiz_attempts WHERE id = ?`, [EXPECTED_SEED_SENTINEL_ID], db);
            if (seedRow?.id) needsSeeds = false;
          }
        } catch {
          needsMigrations = true;
          needsSeeds = true;
        }
      }

      if (needsMigrations) await runMigrations(db);
      if (needsSeeds) await seedDemoAccounts(db);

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
