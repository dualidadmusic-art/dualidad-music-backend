// server.js — Entry point de Dualidad Music Backend
'use strict';

require('dotenv').config();

const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const compression = require('compression');
const morgan      = require('morgan');
const rateLimit   = require('express-rate-limit');
const path        = require('path');
const fs          = require('fs');

// ── Inicializa DB si no existe ────────────────────────────────
const { initDatabase } = require('./database/init');
if (!fs.existsSync(process.env.DB_PATH || './database/dualidad.db')) {
  initDatabase();
}

const app  = express();
const PORT = process.env.PORT || 3001;

// ════════════════════════════════════════════════════════════
//  MIDDLEWARES GLOBALES
// ════════════════════════════════════════════════════════════

// Seguridad
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // para servir archivos estáticos
  contentSecurityPolicy: false,                           // el frontend lo maneja
}));

// CORS
app.use(cors({
  origin: (origin, cb) => {
    const allowed = (process.env.FRONTEND_URL || 'http://localhost:5500').split(',');
    // Permite sin origin (Postman, curl, mismo servidor) o dominio permitido
    if (!origin || allowed.some(o => origin.startsWith(o.trim()))) {
      return cb(null, true);
    }
    cb(new Error('CORS: origen no permitido'));
  },
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
}));

// Compresión GZIP
app.use(compression());

// Logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Body parsing
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Rate limiting global
app.use('/api/', rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max:      parseInt(process.env.RATE_LIMIT_MAX       || '200'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones. Intenta de nuevo en unos minutos.' },
}));

// Rate limiting estricto para auth
app.use('/api/auth/login',    rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { error: 'Demasiados intentos de login' } }));
app.use('/api/auth/registro', rateLimit({ windowMs: 60 * 60 * 1000, max: 5,  message: { error: 'Demasiados registros desde esta IP' } }));

// Archivos estáticos (uploads)
const UPLOAD_PATH = process.env.UPLOAD_PATH || './uploads';
app.use('/uploads', express.static(path.resolve(UPLOAD_PATH), {
  maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0,
  etag: true,
}));

// ════════════════════════════════════════════════════════════
//  RUTAS API
// ════════════════════════════════════════════════════════════
app.use('/api/auth',       require('./routes/auth'));
app.use('/api/partituras', require('./routes/partituras'));
app.use('/api/progreso',   require('./routes/progreso'));
app.use('/api/usuarios',   require('./routes/usuarios'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    env: process.env.NODE_ENV,
    timestamp: new Date().toISOString(),
    version: require('./package.json').version,
  });
});

// ════════════════════════════════════════════════════════════
//  FRONTEND (en producción sirve los HTML estáticos)
// ════════════════════════════════════════════════════════════
if (process.env.NODE_ENV === 'production') {
  const FRONTEND_DIR = path.resolve('./public');
  if (fs.existsSync(FRONTEND_DIR)) {
    app.use(express.static(FRONTEND_DIR));
    app.get('*', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));
  }
}

// ════════════════════════════════════════════════════════════
//  ERROR HANDLERS
// ════════════════════════════════════════════════════════════

// 404
app.use((req, res) => {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.path}` });
});

// Error global
app.use((err, req, res, _next) => {
  const status = err.status || 500;
  console.error(`[ERROR ${status}]`, err.message);
  if (process.env.NODE_ENV !== 'production') console.error(err.stack);
  res.status(status).json({
    error: status === 500 ? 'Error interno del servidor' : err.message,
    ...(process.env.NODE_ENV !== 'production' && { detail: err.stack }),
  });
});

// ════════════════════════════════════════════════════════════
//  ARRANQUE
// ════════════════════════════════════════════════════════════
app.listen(PORT, () => {
  console.log(`\n🎵 Dualidad Music API`);
  console.log(`   ➤  http://localhost:${PORT}`);
  console.log(`   ➤  ENV: ${process.env.NODE_ENV}`);
  console.log(`   ➤  DB:  ${path.resolve(process.env.DB_PATH || './database/dualidad.db')}\n`);
});

module.exports = app;
