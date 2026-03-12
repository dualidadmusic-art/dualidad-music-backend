// middleware/auth.js — Verificación JWT y control de acceso por rol
'use strict';

const jwt = require('jsonwebtoken');
const { getDB } = require('../config/db');

// ── Verifica JWT ────────────────────────────────────────────
function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token requerido' });
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload; // { id, email, rol, nombre }
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expirado', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ error: 'Token inválido' });
  }
}

// ── Verifica que el usuario esté activo en DB ───────────────
function requireActiveUser(req, res, next) {
  const db = getDB();
  const user = db.prepare('SELECT activo FROM usuarios WHERE id = ?').get(req.user.id);
  if (!user || !user.activo) {
    return res.status(403).json({ error: 'Cuenta desactivada' });
  }
  next();
}

// ── Factory de middleware para roles ────────────────────────
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.rol)) {
      return res.status(403).json({
        error: 'Acceso denegado',
        required: roles,
        current: req.user?.rol,
      });
    }
    next();
  };
}

// Shortcuts
const requireAdmin   = requireRole('admin');
const requireProfesor = requireRole('admin', 'profesor');
const requireAlumno  = requireRole('admin', 'profesor', 'alumno');

// ── Genera tokens ────────────────────────────────────────────
function signAccessToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, rol: user.rol, nombre: user.nombre },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    { id: user.id, type: 'refresh' },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }
  );
}

module.exports = {
  requireAuth,
  requireActiveUser,
  requireRole,
  requireAdmin,
  requireProfesor,
  requireAlumno,
  signAccessToken,
  signRefreshToken,
};
