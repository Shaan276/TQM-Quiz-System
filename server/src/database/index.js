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

module.exports = {
  getDatabase,
  setDatabaseInstance,
  initSqlJsDatabase,
  closeDatabase,
  dbRun,
  dbGet,
  dbAll
};
