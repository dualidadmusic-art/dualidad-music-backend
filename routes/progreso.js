// routes/progreso.js — Progreso del alumno y sesiones de práctica
'use strict';

const router = require('express').Router();
const { getDB } = require('../config/db');
const { requireAuth } = require('../middleware/auth');

// ── GET /api/progreso/resumen ── Dashboard del alumno ─────────
router.get('/resumen', requireAuth, (req, res) => {
  const db = getDB();
  const userId = req.query.usuario_id || req.user.id;

  // Solo admin/profesor puede ver progreso de otro usuario
  if (userId !== req.user.id && !['admin', 'profesor'].includes(req.user.rol)) {
    return res.status(403).json({ error: 'Sin permiso' });
  }

  const stats = db.prepare(`
    SELECT
      COUNT(*) as partituras_practicadas,
      ROUND(AVG(precision_pct), 1) as precision_promedio,
      SUM(sesiones) as total_sesiones,
      SUM(tiempo_total_seg) as tiempo_total_seg,
      COUNT(CASE WHEN completada = 1 THEN 1 END) as completadas
    FROM progreso WHERE usuario_id = ?
  `).get(userId);

  const recientes = db.prepare(`
    SELECT p.id, p.titulo, p.instrumento, p.nivel, p.compositor,
           prog.precision_pct, prog.tempo_alcanzado, prog.sesiones,
           prog.ultima_practica, prog.completada
    FROM progreso prog
    JOIN partituras p ON p.id = prog.partitura_id
    WHERE prog.usuario_id = ?
    ORDER BY prog.ultima_practica DESC
    LIMIT 5
  `).all(userId);

  const asignadas = db.prepare(`
    SELECT p.id, p.titulo, p.instrumento, p.nivel,
           a.mensaje, a.fecha_limite, a.completada as asig_completada,
           u.nombre as profesor_nombre,
           COALESCE(prog.precision_pct, 0) as precision_pct
    FROM asignaciones a
    JOIN partituras p ON p.id = a.partitura_id
    JOIN usuarios u ON u.id = a.profesor_id
    LEFT JOIN progreso prog ON prog.partitura_id = a.partitura_id AND prog.usuario_id = a.alumno_id
    WHERE a.alumno_id = ?
    ORDER BY a.fecha_creacion DESC
  `).all(userId);

  res.json({ stats, recientes, asignadas });
});

// ── GET /api/progreso/:partituraId ──────────────────────────
router.get('/:partituraId', requireAuth, (req, res) => {
  const db = getDB();
  const userId = req.query.usuario_id || req.user.id;

  const row = db.prepare(`
    SELECT * FROM progreso WHERE usuario_id = ? AND partitura_id = ?
  `).get(userId, req.params.partituraId);

  res.json({ data: row || null });
});

// ── POST /api/progreso/:partituraId ── Guarda/actualiza progreso
router.post('/:partituraId', requireAuth, (req, res) => {
  try {
    const db = getDB();
    const { precision_pct, tempo_alcanzado, compases_loop, duracion_seg } = req.body;

    // Upsert progreso
    db.prepare(`
      INSERT INTO progreso (usuario_id, partitura_id, precision_pct, tempo_alcanzado, compases_loop, tiempo_total_seg, sesiones)
      VALUES (@uid, @pid, @prec, @tempo, @loop, @dur, 1)
      ON CONFLICT(usuario_id, partitura_id) DO UPDATE SET
        precision_pct    = MAX(precision_pct, excluded.precision_pct),
        tempo_alcanzado  = MAX(tempo_alcanzado, excluded.tempo_alcanzado),
        compases_loop    = excluded.compases_loop,
        tiempo_total_seg = tiempo_total_seg + excluded.tiempo_total_seg,
        sesiones         = sesiones + 1,
        ultima_practica  = strftime('%Y-%m-%dT%H:%M:%SZ','now'),
        completada       = CASE WHEN excluded.precision_pct >= 90 THEN 1 ELSE completada END
    `).run({
      uid: req.user.id,
      pid: req.params.partituraId,
      prec: parseFloat(precision_pct) || 0,
      tempo: parseInt(tempo_alcanzado) || 0,
      loop: compases_loop || '[]',
      dur: parseInt(duracion_seg) || 0,
    });

    // Registra sesión individual
    db.prepare(`
      INSERT INTO sesiones_practica (usuario_id, partitura_id, duracion_seg, tempo_usado, precision_pct)
      VALUES (?, ?, ?, ?, ?)
    `).run(req.user.id, req.params.partituraId,
           parseInt(duracion_seg) || 0,
           parseInt(tempo_alcanzado) || 0,
           parseFloat(precision_pct) || 0);

    const updated = db.prepare('SELECT * FROM progreso WHERE usuario_id = ? AND partitura_id = ?')
      .get(req.user.id, req.params.partituraId);

    res.json({ message: 'Progreso guardado', data: updated });
  } catch (err) {
    console.error('[progreso/save]', err);
    res.status(500).json({ error: 'Error al guardar progreso' });
  }
});

// ── GET /api/progreso/sesiones/:partituraId ──────────────────
router.get('/sesiones/:partituraId', requireAuth, (req, res) => {
  const db = getDB();
  const rows = db.prepare(`
    SELECT * FROM sesiones_practica
    WHERE usuario_id = ? AND partitura_id = ?
    ORDER BY fecha DESC LIMIT 30
  `).all(req.user.id, req.params.partituraId);
  res.json({ data: rows });
});

module.exports = router;
