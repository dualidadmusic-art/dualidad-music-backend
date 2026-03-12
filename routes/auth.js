// routes/auth.js — Registro, Login, Refresh, Logout
'use strict';

const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/db');
const { requireAuth, signAccessToken, signRefreshToken } = require('../middleware/auth');
const jwt = require('jsonwebtoken');

// ── Helpers ──────────────────────────────────────────────────
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ errors: errors.array() });
  next();
};

function safeUser(u) {
  const { password_hash, refresh_token, ...safe } = u;
  return safe;
}

// ── POST /api/auth/registro ──────────────────────────────────
router.post('/registro', [
  body('nombre').trim().isLength({ min: 2, max: 80 }).withMessage('Nombre inválido'),
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  body('password')
    .isLength({ min: 8 }).withMessage('La contraseña debe tener al menos 8 caracteres')
    .matches(/[A-Z]/).withMessage('Debe incluir al menos una mayúscula')
    .matches(/[0-9]/).withMessage('Debe incluir al menos un número'),
  body('rol').optional().isIn(['alumno', 'profesor']).withMessage('Rol inválido'),
], validate, async (req, res) => {
  try {
    const { nombre, email, password, rol = 'alumno', instrumento, nivel } = req.body;
    const db = getDB();

    const existing = db.prepare('SELECT id FROM usuarios WHERE email = ?').get(email);
    if (existing) return res.status(409).json({ error: 'El email ya está registrado' });

    const password_hash = await bcrypt.hash(password, 12);
    const insert = db.prepare(`
      INSERT INTO usuarios (nombre, email, password_hash, rol, instrumento, nivel)
      VALUES (@nombre, @email, @password_hash, @rol, @instrumento, @nivel)
    `);
    const result = insert.run({ nombre, email, password_hash, rol, instrumento: instrumento || null, nivel: nivel || null });

    const user = db.prepare('SELECT * FROM usuarios WHERE rowid = ?').get(result.lastInsertRowid);
    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);

    db.prepare('UPDATE usuarios SET refresh_token = ? WHERE id = ?').run(refreshToken, user.id);

    res.status(201).json({
      message: 'Cuenta creada exitosamente',
      user: safeUser(user),
      accessToken,
      refreshToken,
    });
  } catch (err) {
    console.error('[auth/registro]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── POST /api/auth/login ─────────────────────────────────────
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
], validate, async (req, res) => {
  try {
    const { email, password } = req.body;
    const db = getDB();

    const user = db.prepare('SELECT * FROM usuarios WHERE email = ?').get(email);
    if (!user) return res.status(401).json({ error: 'Credenciales incorrectas' });
    if (!user.activo) return res.status(403).json({ error: 'Cuenta desactivada. Contacta al administrador.' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Credenciales incorrectas' });

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);

    db.prepare('UPDATE usuarios SET refresh_token = ?, ultimo_acceso = strftime(\'%Y-%m-%dT%H:%M:%SZ\',\'now\') WHERE id = ?')
      .run(refreshToken, user.id);

    res.json({
      message: 'Sesión iniciada',
      user: safeUser(user),
      accessToken,
      refreshToken,
    });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ── POST /api/auth/refresh ───────────────────────────────────
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(401).json({ error: 'Refresh token requerido' });

    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'Refresh token inválido o expirado' });
    }

    const db = getDB();
    const user = db.prepare('SELECT * FROM usuarios WHERE id = ? AND refresh_token = ?')
      .get(payload.id, refreshToken);

    if (!user || !user.activo) return res.status(401).json({ error: 'Token no válido' });

    const newAccess = signAccessToken(user);
    const newRefresh = signRefreshToken(user);
    db.prepare('UPDATE usuarios SET refresh_token = ? WHERE id = ?').run(newRefresh, user.id);

    res.json({ accessToken: newAccess, refreshToken: newRefresh });
  } catch (err) {
    console.error('[auth/refresh]', err);
    res.status(500).json({ error: 'Error interno' });
  }
});

// ── POST /api/auth/logout ────────────────────────────────────
router.post('/logout', requireAuth, (req, res) => {
  const db = getDB();
  db.prepare('UPDATE usuarios SET refresh_token = NULL WHERE id = ?').run(req.user.id);
  res.json({ message: 'Sesión cerrada' });
});

// ── GET /api/auth/me ─────────────────────────────────────────
router.get('/me', requireAuth, (req, res) => {
  const db = getDB();
  const user = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
  res.json({ user: safeUser(user) });
});

module.exports = router;
