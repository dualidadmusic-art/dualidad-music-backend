// database/init.js — Inicializa la base de datos SQLite
'use strict';

require('dotenv').config();
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || './database/dualidad.db';
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

function initDatabase() {
  const dbDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

  const db = new Database(DB_PATH, { verbose: process.env.NODE_ENV === 'development' ? null : null });

  // Aplica el schema
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);

  console.log('✅ Base de datos inicializada correctamente');
  console.log(`📁 Ubicación: ${path.resolve(DB_PATH)}`);

  db.close();
}

if (require.main === module) initDatabase();
module.exports = { initDatabase };
