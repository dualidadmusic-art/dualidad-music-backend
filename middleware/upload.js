// middleware/upload.js — Configuración de Multer para subida de archivos
'use strict';

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const UPLOAD_PATH = process.env.UPLOAD_PATH || './uploads';
const MAX_MB = parseInt(process.env.MAX_FILE_SIZE_MB || '20', 10);

// Asegura que existan los directorios
['musicxml', 'audio', 'avatars'].forEach(dir => {
  const p = path.join(UPLOAD_PATH, dir);
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
});

// ── Storage engines ──────────────────────────────────────────
function makeStorage(subdir) {
  return multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, path.join(UPLOAD_PATH, subdir));
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${uuidv4()}${ext}`);
    },
  });
}

// ── Filtros MIME ─────────────────────────────────────────────
function xmlFilter(req, file, cb) {
  const allowed = [
    'application/xml',
    'text/xml',
    'application/vnd.recordare.musicxml+xml',
    'application/octet-stream', // algunos sistemas lo envían así
  ];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(file.mimetype) || ext === '.xml' || ext === '.musicxml') {
    cb(null, true);
  } else {
    cb(new Error('Solo se permiten archivos MusicXML (.xml, .musicxml)'));
  }
}

function audioFilter(req, file, cb) {
  const allowed = ['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/x-wav'];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Solo se permiten archivos de audio (mp3, ogg, wav)'));
  }
}

function imageFilter(req, file, cb) {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Solo se permiten imágenes (jpg, png, webp)'));
  }
}

// ── Instancias de Multer ─────────────────────────────────────
const uploadXML = multer({
  storage: makeStorage('musicxml'),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
  fileFilter: xmlFilter,
});

const uploadAudio = multer({
  storage: makeStorage('audio'),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
  fileFilter: audioFilter,
});

const uploadAvatar = multer({
  storage: makeStorage('avatars'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFilter,
});

// ── Middleware combinado para partituras ─────────────────────
const uploadPartitura = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const subdir = file.fieldname === 'archivo_xml' ? 'musicxml' : 'audio';
      cb(null, path.join(UPLOAD_PATH, subdir));
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${uuidv4()}${ext}`);
    },
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'archivo_xml') return xmlFilter(req, file, cb);
    if (file.fieldname === 'audio') return audioFilter(req, file, cb);
    cb(new Error('Campo de archivo no reconocido'));
  },
}).fields([
  { name: 'archivo_xml', maxCount: 1 },
  { name: 'audio', maxCount: 1 },
]);

// ── Error handler para multer ────────────────────────────────
function multerErrorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: `El archivo excede el límite de ${MAX_MB}MB` });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) return res.status(400).json({ error: err.message });
  next();
}

module.exports = {
  uploadXML,
  uploadAudio,
  uploadAvatar,
  uploadPartitura,
  multerErrorHandler,
  UPLOAD_PATH,
};
