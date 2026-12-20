const fs = require('fs');
const path = require('path');
const config = require('../config');

let globalDbInstance = null;

function setDatabaseInstance(db) {
  globalDbInstance = db;
}

/**
 * Pure-JS/WASM SQLite adapter (used on Vercel Serverless where native sqlite3 GLIBC fails).
 */
async function initSqlJsDatabase(targetPath = '/tmp/quiz_system.db') {
  if (globalDbInstance) return globalDbInstance;

  const initSqlJs = require('sql.js');
  const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
  const SQL = await initSqlJs({ locateFile: () => wasmPath });

  const dbDir = path.dirname(targetPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  let rawBytes = null;
  if (fs.existsSync(targetPath)) {
    try {
      rawBytes = fs.readFileSync(targetPath);
    } catch {}
  }

  const sqlDb = rawBytes ? new SQL.Database(rawBytes) : new SQL.Database();
  sqlDb.run('PRAGMA foreign_keys = ON;');

  let suppressPersist = false;
  const persist = () => {
    if (suppressPersist) return;
    try {
      const data = sqlDb.export();
      fs.writeFileSync(targetPath, Buffer.from(data));
    } catch (e) {
      console.error('[Database/sql.js] Persist warning:', e.message);
    }
  };

  const adapter = {
    setPersistEnabled(enabled) {
      suppressPersist = !enabled;
      if (enabled) persist();
    },
    run(sql, params = [], cb) {
      if (typeof params === 'function') {
        cb = params;
        params = [];
      }
      try {
        sqlDb.run(sql, params);
        const changes = sqlDb.getRowsModified();
        let lastID = 0;
        try {
          const res = sqlDb.exec('SELECT last_insert_rowid() AS id');
          lastID = res?.[0]?.values?.[0]?.[0] || 0;
        } catch {}
        if (!/^\s*PRAGMA\b/i.test(sql)) persist();
        if (cb) cb.call({ lastID, changes }, null);
      } catch (err) {
        if (cb) cb.call({ lastID: 0, changes: 0 }, err);
      }
    },
    get(sql, params = [], cb) {
      if (typeof params === 'function') {
        cb = params;
        params = [];
      }
      try {
        const stmt = sqlDb.prepare(sql);
        if (Array.isArray(params) && params.length > 0) stmt.bind(params);
        const row = stmt.step() ? stmt.getAsObject() : null;
        stmt.free();
        if (cb) cb(null, row);
      } catch (err) {
        if (cb) cb(err);
      }
    },
    all(sql, params = [], cb) {
      if (typeof params === 'function') {
        cb = params;
        params = [];
      }
      try {
        const stmt = sqlDb.prepare(sql);
        if (Array.isArray(params) && params.length > 0) stmt.bind(params);
        const rows = [];
        while (stmt.step()) {
          rows.push(stmt.getAsObject());
        }
        stmt.free();
        if (cb) cb(null, rows);
      } catch (err) {
        if (cb) cb(err);
      }
    },
    close(cb) {
      try {
        persist();
        sqlDb.close();
        if (cb) cb(null);
      } catch (err) {
        if (cb) cb(err);
      }
    }
  };

  globalDbInstance = adapter;
  return adapter;
}

function getDatabase(customPath = null) {
  if (globalDbInstance && !customPath) {
    return globalDbInstance;
  }

  const sqlite3 = require('sqlite3').verbose();
  const targetPath = customPath || config.db.path;
  const dbDir = path.dirname(targetPath);

  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const db = new sqlite3.Database(targetPath, (err) => {
    if (err) {
      console.error(`[Database] Failed to open SQLite connection at ${targetPath}:`, err.message);
    } else {
      db.run('PRAGMA journal_mode = WAL;');
      db.run('PRAGMA synchronous = NORMAL;');
      db.run('PRAGMA foreign_keys = ON;');
    }
  });

  if (!customPath) {
    globalDbInstance = db;
  }

  return db;
}

function dbRun(sql, params = [], db = null) {
  const activeDb = db || getDatabase();
  return new Promise((resolve, reject) => {
    activeDb.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function dbGet(sql, params = [], db = null) {
  const activeDb = db || getDatabase();
  return new Promise((resolve, reject) => {
    activeDb.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row || null);
    });
  });
}

function dbAll(sql, params = [], db = null) {
  const activeDb = db || getDatabase();
  return new Promise((resolve, reject) => {
    activeDb.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function closeDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalDbInstance) {
      return resolve();
    }
    globalDbInstance.close((err) => {
      if (err) {
        console.error('[Database] Error closing SQLite database:', err.message);
        reject(err);
      } else {
        globalDbInstance = null;
        resolve();
      }
    });
  });
}

/**
 * Translate SQLite SQL syntax & placeholders to PostgreSQL cleanly.
 */
function translateSqlToPostgres(sql, params = []) {
  let out = String(sql || '').trim();

  // Handle PRAGMA table_info(tbl)
  const pragmaTable = out.match(/^PRAGMA\s+table_info\s*\(\s*['"]?([a-zA-Z0-9_]+)['"]?\s*\)\s*;?$/i);
  if (pragmaTable) {
    return {
      mode: 'QUERY',
      sql: `SELECT column_name AS name, data_type AS type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
      params: [pragmaTable[1].toLowerCase()]
    };
  }

  // Other PRAGMA statements are no-ops in PostgreSQL
  if (/^PRAGMA\b/i.test(out)) {
    return { mode: 'NOOP', sql: '', params: [] };
  }

  // sqlite_master table check
  out = out.replace(
    /SELECT\s+name\s+FROM\s+sqlite_master\s+WHERE\s+type\s*=\s*'table'\s+AND\s+name\s*=\s*'([^']+)'/gi,
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '$1'"
  );
  out = out.replace(
    /SELECT\s+name\s+FROM\s+sqlite_master\s+WHERE\s+type\s*=\s*'table'\s+AND\s+name\s*=\s*\?/gi,
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ?"
  );

  // DATETIME('now', '+2 days', '+3 hours', ...) and DATETIME('now') MUST run before DATETIME -> TIMESTAMP
  out = out.replace(/DATETIME\s*\(\s*'now'\s*((?:,\s*'[+-]?\d+\s+(?:day|days|hour|hours|minute|minutes|second|seconds|month|months|year|years)'\s*)+)\)/gi, (_m, mods) => {
    const parts = [];
    const re = /'([+-]?\d+\s+(?:day|days|hour|hours|minute|minutes|second|seconds|month|months|year|years))'/gi;
    let mm;
    while ((mm = re.exec(mods)) !== null) {
      parts.push(`INTERVAL '${mm[1]}'`);
    }
    return parts.length ? `(NOW() + ${parts.join(' + ')})` : 'NOW()';
  });
  out = out.replace(/DATETIME\s*\(\s*'now'\s*\)/gi, 'NOW()');
  out = out.replace(/DATE\s*\(\s*'now'\s*\)/gi, 'CURRENT_DATE');

  // DDL translations
  out = out.replace(/\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b/gi, 'SERIAL PRIMARY KEY');
  out = out.replace(/\bDATETIME\b(?!\s*\()/gi, 'TIMESTAMP');
  out = out.replace(/\bCOLLATE\s+NOCASE\b/gi, '');
  out = out.replace(/ALTER\s+TABLE\s+([a-zA-Z0-9_]+)\s+ADD\s+COLUMN\s+(?!IF\s+NOT\s+EXISTS)/gi, 'ALTER TABLE $1 ADD COLUMN IF NOT EXISTS ');
  out = out.replace(/DROP\s+TABLE\s+(?!IF\s+EXISTS\s+)([a-zA-Z0-9_]+)\s*;?/gi, 'DROP TABLE IF EXISTS $1 CASCADE;');

  // INSERT OR IGNORE / INSERT OR REPLACE
  const isInsertOrIgnore = /^\s*INSERT\s+OR\s+(IGNORE|REPLACE)\s+INTO\b/i.test(out);
  if (isInsertOrIgnore) {
    out = out.replace(/^\s*INSERT\s+OR\s+(?:IGNORE|REPLACE)\s+INTO\b/i, 'INSERT INTO');
    if (!/\bON\s+CONFLICT\b/i.test(out)) {
      out = out.replace(/;\s*$/, '') + ' ON CONFLICT DO NOTHING';
    }
  }

  // Convert ? placeholders outside single-quoted string literals to $1, $2, ...
  let idx = 0;
  let inSingleQuote = false;
  let converted = '';
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (ch === "'") {
      if (inSingleQuote && out[i + 1] === "'") {
        converted += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      converted += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx++;
      converted += `$${idx}`;
    } else {
      converted += ch;
    }
  }

  return { mode: 'QUERY', sql: converted, params };
}

/**
 * PostgreSQL adapter (used when DATABASE_URL or POSTGRES_URL is set).
 */
async function initPostgresDatabase(connectionString) {
  if (globalDbInstance && globalDbInstance.isPostgres) return globalDbInstance;

  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString,
    ssl: /localhost|127\.0\.0\.1/.test(connectionString) ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 60000,
    connectionTimeoutMillis: 15000,
    keepAlive: true
  });

  // Verify connectivity immediately
  await pool.query('SELECT 1');

  const adapter = {
    isPostgres: true,
    pool,
    setPersistEnabled() {},
    run(sql, params = [], cb) {
      if (typeof params === 'function') {
        cb = params;
        params = [];
      }
      const t = translateSqlToPostgres(sql, params);
      if (t.mode === 'NOOP') {
        if (cb) cb.call({ lastID: 0, changes: 0 }, null);
        return;
      }
      pool.query(t.sql, t.params)
        .then((res) => {
          const lastID = res.rows?.[0]?.id || 0;
          if (cb) cb.call({ lastID, changes: res.rowCount || 0 }, null);
        })
        .catch((err) => {
          if (cb) cb.call({ lastID: 0, changes: 0 }, err);
        });
    },
    get(sql, params = [], cb) {
      if (typeof params === 'function') {
        cb = params;
        params = [];
      }
      const t = translateSqlToPostgres(sql, params);
      if (t.mode === 'NOOP') {
        if (cb) cb(null, null);
        return;
      }
      pool.query(t.sql, t.params)
        .then((res) => {
          if (cb) cb(null, res.rows?.[0] || null);
        })
        .catch((err) => {
          if (cb) cb(err);
        });
    },
    all(sql, params = [], cb) {
      if (typeof params === 'function') {
        cb = params;
        params = [];
      }
      const t = translateSqlToPostgres(sql, params);
      if (t.mode === 'NOOP') {
        if (cb) cb(null, []);
        return;
      }
      pool.query(t.sql, t.params)
        .then((res) => {
          if (cb) cb(null, res.rows || []);
        })
        .catch((err) => {
          if (cb) cb(err);
        });
    },
    close(cb) {
      pool.end()
        .then(() => { if (cb) cb(null); })
        .catch((err) => { if (cb) cb(err); });
    }
  };

  globalDbInstance = adapter;
  return adapter;
}

module.exports = {
  getDatabase,
  setDatabaseInstance,
  initSqlJsDatabase,
  initPostgresDatabase,
  closeDatabase,
  dbRun,
  dbGet,
  dbAll
};
