// routes/usuarios.js — Gestión de usuarios, perfil, admin
'use strict';

const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { getDB } = require('../config/db');
const { requireAuth, requireAdmin, requireProfesor } = require('../middleware/auth');
const { uploadAvatar, multerErrorHandler } = require('../middleware/upload');

const safe = (u) => { const { password_hash, refresh_token, ...r } = u; return r; };

// ── GET /api/usuarios/perfil ─────────────────────────────────
router.get('/perfil', requireAuth, (req, res) => {
  const db = getDB();
  const user = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'No encontrado' });
  res.json({ data: safe(user) });
});

// ── PATCH /api/usuarios/perfil ───────────────────────────────
router.patch('/perfil', requireAuth, [
  body('nombre').optional().trim().isLength({ min: 2, max: 80 }),
  body('bio').optional().isLength({ max: 500 }),
  body('instrumento').optional().isLength({ max: 100 }),
  body('nivel').optional().isIn(['principiante', 'intermedio', 'avanzado']),
], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ errors: errors.array() });

  const db = getDB();
  const { nombre, bio, instrumento, nivel } = req.body;
  const updates = []; const params = [];

  if (nombre !== undefined)      { updates.push('nombre = ?');      params.push(nombre); }
  if (bio !== undefined)         { updates.push('bio = ?');          params.push(bio); }
  if (instrumento !== undefined) { updates.push('instrumento = ?'); params.push(instrumento); }
  if (nivel !== undefined)       { updates.push('nivel = ?');        params.push(nivel); }

  if (!updates.length) return res.status(422).json({ error: 'Sin cambios' });

  params.push(req.user.id);
  db.prepare(`UPDATE usuarios SET ${updates.join(', ')} WHERE id = ?`).run(...params);

  const updated = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.user.id);
  res.json({ message: 'Perfil actualizado', data: safe(updated) });
});

// ── POST /api/usuarios/perfil/avatar ────────────────────────
router.post('/perfil/avatar', requireAuth, (req, res, next) => {
  uploadAvatar.single('avatar')(req, res, (err) => {
    if (err) return multerErrorHandler(err, req, res, next);
    if (!req.file) return res.status(400).json({ error: 'No se recibió imagen' });

    const db = getDB();
    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    db.prepare('UPDATE usuarios SET avatar_url = ? WHERE id = ?').run(avatarUrl, req.user.id);
    res.json({ message: 'Avatar actualizado', avatar_url: avatarUrl });
  });
});

// ── POST /api/usuarios/cambiar-password ──────────────────────
router.post('/cambiar-password', requireAuth, [
  body('actual').notEmpty(),
  body('nueva').isLength({ min: 8 }).matches(/[A-Z]/).matches(/[0-9]/),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ errors: errors.array() });

  const db = getDB();
  const user = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.user.id);
  const valid = await bcrypt.compare(req.body.actual, user.password_hash);
  if (!valid) return res.status(401).json({ error: 'Contraseña actual incorrecta' });

  const hash = await bcrypt.hash(req.body.nueva, 12);
  db.prepare('UPDATE usuarios SET password_hash = ? WHERE id = ?').run(hash, req.user.id);
  res.json({ message: 'Contraseña actualizada' });
});

// ── GET /api/usuarios/mis-alumnos ── Solo profesores ─────────
router.get('/mis-alumnos', requireAuth, requireProfesor, (req, res) => {
  const db = getDB();
  const alumnos = db.prepare(`
    SELECT u.id, u.nombre, u.email, u.avatar_url, u.instrumento, u.nivel, u.ultimo_acceso,
           COUNT(DISTINCT prog.partitura_id) as partituras_practicadas,
           COUNT(DISTINCT asig.partitura_id) as partituras_asignadas,
           ROUND(AVG(prog.precision_pct), 1) as precision_promedio
    FROM profesor_alumno pa
    JOIN usuarios u ON u.id = pa.alumno_id
    LEFT JOIN progreso prog ON prog.usuario_id = u.id
    LEFT JOIN asignaciones asig ON asig.alumno_id = u.id AND asig.profesor_id = pa.profesor_id
    WHERE pa.profesor_id = ?
    GROUP BY u.id
    ORDER BY u.nombre
  `).all(req.user.id);
  res.json({ data: alumnos });
});

// ── POST /api/usuarios/asignar-alumno ── Vincula alumno ──────
router.post('/asignar-alumno', requireAuth, requireProfesor, (req, res) => {
  const { alumno_email } = req.body;
  if (!alumno_email) return res.status(422).json({ error: 'Email requerido' });

  const db = getDB();
  const alumno = db.prepare(`SELECT id, nombre, rol FROM usuarios WHERE email = ? AND activo = 1`).get(alumno_email);
  if (!alumno) return res.status(404).json({ error: 'Alumno no encontrado' });
  if (alumno.rol !== 'alumno') return res.status(400).json({ error: 'El usuario no es alumno' });

  db.prepare('INSERT OR IGNORE INTO profesor_alumno (profesor_id, alumno_id) VALUES (?, ?)').run(req.user.id, alumno.id);
  res.json({ message: `${alumno.nombre} añadido a tu lista`, alumno_id: alumno.id, nombre: alumno.nombre });
});

// ── POST /api/usuarios/asignaciones ── Asigna partitura ──────
router.post('/asignaciones', requireAuth, requireProfesor, (req, res) => {
  const { alumno_id, partitura_id, mensaje, fecha_limite } = req.body;
  if (!alumno_id || !partitura_id) return res.status(422).json({ error: 'alumno_id y partitura_id son requeridos' });

  const db = getDB();
  try {
    db.prepare(`
      INSERT OR REPLACE INTO asignaciones (profesor_id, alumno_id, partitura_id, mensaje, fecha_limite)
      VALUES (?, ?, ?, ?, ?)
    `).run(req.user.id, alumno_id, partitura_id, mensaje || null, fecha_limite || null);

    // Notificación al alumno
    const partitura = db.prepare('SELECT titulo FROM partituras WHERE id = ?').get(partitura_id);
    const profesor = db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(req.user.id);
    db.prepare(`
      INSERT INTO notificaciones (usuario_id, tipo, titulo, cuerpo, link)
      VALUES (?, 'asignacion', ?, ?, ?)
    `).run(alumno_id,
      `Nueva asignación: ${partitura?.titulo}`,
      `${profesor?.nombre} te ha asignado una partitura${mensaje ? ': ' + mensaje : ''}`,
      `/partituras/${partitura_id}`
    );

    res.json({ message: 'Partitura asignada correctamente' });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Esta partitura ya está asignada a este alumno' });
    }
    throw err;
  }
});

// ═══════════════════════════════════════════════════════════
//  RUTAS DE ADMIN
// ═══════════════════════════════════════════════════════════

// ── GET /api/usuarios (admin) ────────────────────────────────
router.get('/', requireAuth, requireAdmin, (req, res) => {
  const db = getDB();
  const { rol, q, page = 1, limit = 20 } = req.query;
  const offset = (parseInt(page) - 1) * parseInt(limit);

  const where = ['1=1'];
  const params = [];
  if (rol) { where.push('rol = ?'); params.push(rol); }
  if (q)   { where.push('(nombre LIKE ? OR email LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }

  const total = db.prepare(`SELECT COUNT(*) as n FROM usuarios WHERE ${where.join(' AND ')}`).get(...params).n;
  const rows  = db.prepare(`
    SELECT id, nombre, email, rol, instrumento, nivel, activo, ultimo_acceso, fecha_creacion
    FROM usuarios WHERE ${where.join(' AND ')}
    ORDER BY fecha_creacion DESC LIMIT ? OFFSET ?
  `).all(...params, parseInt(limit), offset);

  res.json({ data: rows, meta: { total, page: parseInt(page), limit: parseInt(limit) } });
});

// ── PATCH /api/usuarios/:id/estado (admin) ───────────────────
router.patch('/:id/estado', requireAuth, requireAdmin, (req, res) => {
  const { activo } = req.body;
  if (activo === undefined) return res.status(422).json({ error: 'Campo activo requerido' });
  const db = getDB();
  db.prepare('UPDATE usuarios SET activo = ? WHERE id = ?').run(activo ? 1 : 0, req.params.id);
  res.json({ message: `Usuario ${activo ? 'activado' : 'desactivado'}` });
});

// ── PATCH /api/usuarios/:id/rol (admin) ─────────────────────
router.patch('/:id/rol', requireAuth, requireAdmin, (req, res) => {
  const { rol } = req.body;
  if (!['admin', 'profesor', 'alumno'].includes(rol)) return res.status(422).json({ error: 'Rol inválido' });
  const db = getDB();
  db.prepare('UPDATE usuarios SET rol = ? WHERE id = ?').run(rol, req.params.id);
  res.json({ message: 'Rol actualizado' });
});

// ── GET /api/usuarios/stats (admin) ─────────────────────────
router.get('/admin/stats', requireAuth, requireAdmin, (req, res) => {
  const db = getDB();
  const usuarios = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN rol='alumno' THEN 1 ELSE 0 END) as alumnos,
      SUM(CASE WHEN rol='profesor' THEN 1 ELSE 0 END) as profesores,
      SUM(CASE WHEN activo=0 THEN 1 ELSE 0 END) as inactivos
    FROM usuarios
  `).get();
  const partituras = db.prepare(`
    SELECT COUNT(*) as total, SUM(publicada) as publicadas FROM partituras
  `).get();
  const sesiones_hoy = db.prepare(`
    SELECT COUNT(*) as n FROM sesiones_practica
    WHERE fecha >= date('now')
  `).get().n;

  res.json({ usuarios, partituras, sesiones_hoy });
});

// ── GET /api/usuarios/notificaciones ────────────────────────
router.get('/notificaciones/mis', requireAuth, (req, res) => {
  const db = getDB();
  const rows = db.prepare(`
    SELECT * FROM notificaciones WHERE usuario_id = ?
    ORDER BY fecha DESC LIMIT 20
  `).all(req.user.id);
  const sin_leer = rows.filter(r => !r.leida).length;
  res.json({ data: rows, sin_leer });
});

router.patch('/notificaciones/:id/leer', requireAuth, (req, res) => {
  const db = getDB();
  db.prepare('UPDATE notificaciones SET leida = 1 WHERE id = ? AND usuario_id = ?')
    .run(req.params.id, req.user.id);
  res.json({ ok: true });
});

module.exports = router;
