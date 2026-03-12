// config/db.js — Singleton de conexión SQLite con WAL y FK activados
'use strict';

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

let _db = null;

function getDB() {
  if (_db) return _db;

  const dbPath = process.env.DB_PATH || './database/dualidad.db';
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

  _db = new Database(dbPath);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  _db.pragma('synchronous = NORMAL');
  _db.pragma('busy_timeout = 5000');

  // Graceful shutdown
  process.on('exit', () => { if (_db) _db.close(); });
  process.on('SIGINT', () => { if (_db) { _db.close(); process.exit(0); } });

  return _db;
}

module.exports = { getDB };
