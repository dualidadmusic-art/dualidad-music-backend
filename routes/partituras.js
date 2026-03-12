// routes/partituras.js — CRUD completo de partituras + subida MusicXML
'use strict';

const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const { getDB } = require('../config/db');
const { requireAuth, requireProfesor, requireAdmin } = require('../middleware/auth');
const { uploadPartitura, multerErrorHandler, UPLOAD_PATH } = require('../middleware/upload');

// ── Helpers ──────────────────────────────────────────────────
function buildFilters(query) {
  const where = ['p.publicada = 1'];
  const params = [];

  if (query.instrumento) { where.push('p.instrumento = ?'); params.push(query.instrumento); }
  if (query.nivel)       { where.push('p.nivel = ?');       params.push(query.nivel); }
  if (query.genero)      { where.push('p.genero = ?');       params.push(query.genero); }
  if (query.q) {
    where.push('(p.titulo LIKE ? OR p.compositor LIKE ? OR p.descripcion LIKE ?)');
    const like = `%${query.q}%`;
    params.push(like, like, like);
  }

  return { where: where.join(' AND '), params };
}

// ── GET /api/partituras ── Biblioteca pública ─────────────────
router.get('/', requireAuth, (req, res) => {
  try {
    const db = getDB();
    const page  = Math.max(1, parseInt(req.query.page  || 1));
    const limit = Math.min(50, parseInt(req.query.limit || 20));
    const offset = (page - 1) * limit;
    const sort  = ['fecha_creacion','titulo','visitas'].includes(req.query.sort)
      ? req.query.sort : 'fecha_creacion';
    const order = req.query.order === 'asc' ? 'ASC' : 'DESC';

    const { where, params } = buildFilters(req.query);

    const total = db.prepare(`
      SELECT COUNT(*) as n FROM partituras p WHERE ${where}
    `).get(...params).n;

    const rows = db.prepare(`
      SELECT p.*,
             u.nombre as autor_nombre,
             u.avatar_url as autor_avatar,
             CASE WHEN f.partitura_id IS NOT NULL THEN 1 ELSE 0 END as es_favorita
      FROM partituras p
      LEFT JOIN usuarios u ON u.id = p.autor_id
      LEFT JOIN favoritos f ON f.partitura_id = p.id AND f.usuario_id = ?
      WHERE ${where}
      ORDER BY p.${sort} ${order}
      LIMIT ? OFFSET ?
    `).all(req.user.id, ...params, limit, offset);

    res.json({
      data: rows,
      meta: { total, page, limit, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error('[partituras/list]', err);
    res.status(500).json({ error: 'Error al obtener partituras' });
  }
});

// ── GET /api/partituras/destacadas ──────────────────────────
router.get('/destacadas', requireAuth, (req, res) => {
  const db = getDB();
  const rows = db.prepare(`
    SELECT p.*, u.nombre as autor_nombre
    FROM partituras p
    LEFT JOIN usuarios u ON u.id = p.autor_id
    WHERE p.publicada = 1 AND p.destacada = 1
    ORDER BY p.visitas DESC
    LIMIT 6
  `).all();
  res.json({ data: rows });
});

// ── GET /api/partituras/filtros ── valores únicos para dropdowns
router.get('/filtros', requireAuth, (req, res) => {
  const db = getDB();
  const instrumentos = db.prepare(`SELECT DISTINCT instrumento FROM partituras WHERE publicada=1 ORDER BY instrumento`).all().map(r => r.instrumento);
  const niveles = ['principiante', 'intermedio', 'avanzado'];
  const generos = db.prepare(`SELECT DISTINCT genero FROM partituras WHERE publicada=1 ORDER BY genero`).all().map(r => r.genero);
  res.json({ instrumentos, niveles, generos });
});

// ── GET /api/partituras/mis-partituras ── Solo profesor/admin
router.get('/mis-partituras', requireAuth, requireProfesor, (req, res) => {
  const db = getDB();
  const rows = db.prepare(`
    SELECT p.*, 
           COUNT(DISTINCT prog.usuario_id) as total_estudiantes,
           COUNT(DISTINCT asig.alumno_id) as total_asignadas
    FROM partituras p
    LEFT JOIN progreso prog ON prog.partitura_id = p.id
    LEFT JOIN asignaciones asig ON asig.partitura_id = p.id
    WHERE p.autor_id = ?
    GROUP BY p.id
    ORDER BY p.fecha_creacion DESC
  `).all(req.user.id);
  res.json({ data: rows });
});

// ── GET /api/partituras/:id ──────────────────────────────────
router.get('/:id', requireAuth, (req, res) => {
  const db = getDB();
  const row = db.prepare(`
    SELECT p.*, u.nombre as autor_nombre, u.avatar_url as autor_avatar,
           CASE WHEN f.partitura_id IS NOT NULL THEN 1 ELSE 0 END as es_favorita
    FROM partituras p
    LEFT JOIN usuarios u ON u.id = p.autor_id
    LEFT JOIN favoritos f ON f.partitura_id = p.id AND f.usuario_id = ?
    WHERE p.id = ? AND (p.publicada = 1 OR p.autor_id = ? OR ? = 'admin')
  `).get(req.user.id, req.params.id, req.user.id, req.user.rol);

  if (!row) return res.status(404).json({ error: 'Partitura no encontrada' });
  res.json({ data: row });
});

// ── GET /api/partituras/:id/xml ── Sirve el archivo MusicXML
router.get('/:id/xml', requireAuth, (req, res) => {
  const db = getDB();
  const row = db.prepare(`SELECT archivo_xml, publicada, autor_id FROM partituras WHERE id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'No encontrada' });
  if (!row.publicada && row.autor_id !== req.user.id && req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'Sin acceso' });
  }

  const filePath = path.join(UPLOAD_PATH, 'musicxml', row.archivo_xml);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Archivo XML no encontrado en el servidor' });
  }

  res.setHeader('Content-Type', 'application/xml');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(path.resolve(filePath));
});

// ── POST /api/partituras ── Solo profesor/admin ──────────────
router.post('/', requireAuth, requireProfesor, (req, res, next) => {
  uploadPartitura(req, res, (err) => {
    if (err) return multerErrorHandler(err, req, res, next);

    try {
      const { titulo, compositor, instrumento, nivel, genero, descripcion,
              tempo_base, tonalidad, compas, compases, tags } = req.body;

      if (!titulo || !instrumento || !nivel || !genero) {
        return res.status(422).json({ error: 'Campos obligatorios: titulo, instrumento, nivel, genero' });
      }
      if (!req.files?.archivo_xml) {
        return res.status(422).json({ error: 'El archivo MusicXML es obligatorio' });
      }

      const db = getDB();
      const archivo_xml = req.files.archivo_xml[0].filename;
      const audio_url   = req.files?.audio ? req.files.audio[0].filename : null;

      const result = db.prepare(`
        INSERT INTO partituras
          (titulo,compositor,instrumento,nivel,genero,descripcion,archivo_xml,audio_url,
           tempo_base,tonalidad,compas,compases,tags,publicada,autor_id)
        VALUES
          (@titulo,@compositor,@instrumento,@nivel,@genero,@descripcion,@archivo_xml,@audio_url,
           @tempo_base,@tonalidad,@compas,@compases,@tags,@publicada,@autor_id)
      `).run({
        titulo, compositor: compositor || null, instrumento, nivel, genero,
        descripcion: descripcion || null, archivo_xml, audio_url,
        tempo_base: parseInt(tempo_base) || 120, tonalidad: tonalidad || null,
        compas: compas || null, compases: parseInt(compases) || null,
        tags: tags || '[]', publicada: req.body.publicada === 'true' ? 1 : 0,
        autor_id: req.user.id,
      });

      const partitura = db.prepare('SELECT * FROM partituras WHERE rowid = ?').get(result.lastInsertRowid);
      res.status(201).json({ message: 'Partitura creada', data: partitura });

    } catch (err) {
      console.error('[partituras/create]', err);
      res.status(500).json({ error: 'Error al crear partitura' });
    }
  });
});

// ── PATCH /api/partituras/:id ────────────────────────────────
router.patch('/:id', requireAuth, requireProfesor, (req, res) => {
  try {
    const db = getDB();
    const existing = db.prepare('SELECT * FROM partituras WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'No encontrada' });
    if (existing.autor_id !== req.user.id && req.user.rol !== 'admin') {
      return res.status(403).json({ error: 'Sin permiso para editar esta partitura' });
    }

    const fields = ['titulo','compositor','instrumento','nivel','genero','descripcion',
                    'tempo_base','tonalidad','compas','compases','tags','publicada','destacada'];
    const updates = [];
    const params = [];

    for (const f of fields) {
      if (req.body[f] !== undefined) {
        updates.push(`${f} = ?`);
        params.push(f === 'publicada' || f === 'destacada'
          ? (req.body[f] === 'true' || req.body[f] === true ? 1 : 0)
          : req.body[f]);
      }
    }

    if (!updates.length) return res.status(422).json({ error: 'Sin campos para actualizar' });

    params.push(req.params.id);
    db.prepare(`UPDATE partituras SET ${updates.join(', ')} WHERE id = ?`).run(...params);

    const updated = db.prepare('SELECT * FROM partituras WHERE id = ?').get(req.params.id);
    res.json({ message: 'Partitura actualizada', data: updated });
  } catch (err) {
    console.error('[partituras/update]', err);
    res.status(500).json({ error: 'Error al actualizar' });
  }
});

// ── DELETE /api/partituras/:id ───────────────────────────────
router.delete('/:id', requireAuth, requireProfesor, (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT * FROM partituras WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'No encontrada' });
  if (row.autor_id !== req.user.id && req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'Sin permiso' });
  }

  // Elimina archivos físicos
  const xmlPath   = path.join(UPLOAD_PATH, 'musicxml', row.archivo_xml);
  const audioPath = row.audio_url ? path.join(UPLOAD_PATH, 'audio', row.audio_url) : null;
  if (fs.existsSync(xmlPath))  fs.unlinkSync(xmlPath);
  if (audioPath && fs.existsSync(audioPath)) fs.unlinkSync(audioPath);

  db.prepare('DELETE FROM partituras WHERE id = ?').run(req.params.id);
  res.json({ message: 'Partitura eliminada' });
});

// ── POST /api/partituras/:id/favorito ────────────────────────
router.post('/:id/favorito', requireAuth, (req, res) => {
  const db = getDB();
  const existing = db.prepare('SELECT * FROM favoritos WHERE usuario_id = ? AND partitura_id = ?')
    .get(req.user.id, req.params.id);

  if (existing) {
    db.prepare('DELETE FROM favoritos WHERE usuario_id = ? AND partitura_id = ?')
      .run(req.user.id, req.params.id);
    res.json({ favorita: false });
  } else {
    db.prepare('INSERT INTO favoritos (usuario_id, partitura_id) VALUES (?, ?)')
      .run(req.user.id, req.params.id);
    res.json({ favorita: true });
  }
});

module.exports = router;
