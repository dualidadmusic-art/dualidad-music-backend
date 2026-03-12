-- ════════════════════════════════════════════════════════════
--  DUALIDAD MUSIC — Schema SQLite
--  Producción-ready con índices, restricciones y triggers
-- ════════════════════════════════════════════════════════════

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = NORMAL;

-- ─── USUARIOS ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS usuarios (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  nombre        TEXT NOT NULL CHECK(length(trim(nombre)) > 0),
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  rol           TEXT NOT NULL DEFAULT 'alumno'
                  CHECK(rol IN ('admin','profesor','alumno')),
  avatar_url    TEXT,
  bio           TEXT,
  instrumento   TEXT,
  nivel         TEXT CHECK(nivel IN ('principiante','intermedio','avanzado') OR nivel IS NULL),
  activo        INTEGER NOT NULL DEFAULT 1 CHECK(activo IN (0,1)),
  email_verificado INTEGER NOT NULL DEFAULT 0,
  refresh_token TEXT,
  ultimo_acceso TEXT,
  fecha_creacion TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  fecha_actualizacion TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_usuarios_email ON usuarios(email);
CREATE INDEX IF NOT EXISTS idx_usuarios_rol   ON usuarios(rol);

-- ─── PARTITURAS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS partituras (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  titulo          TEXT NOT NULL,
  compositor      TEXT,
  instrumento     TEXT NOT NULL,
  nivel           TEXT NOT NULL CHECK(nivel IN ('principiante','intermedio','avanzado')),
  genero          TEXT NOT NULL,
  descripcion     TEXT,
  archivo_xml     TEXT NOT NULL,
  audio_url       TEXT,
  thumbnail_url   TEXT,
  duracion_seg    INTEGER,
  compases        INTEGER,
  tempo_base      INTEGER DEFAULT 120,
  tonalidad       TEXT,
  compas          TEXT,
  tags            TEXT DEFAULT '[]',
  publicada       INTEGER NOT NULL DEFAULT 0 CHECK(publicada IN (0,1)),
  destacada       INTEGER NOT NULL DEFAULT 0 CHECK(destacada IN (0,1)),
  visitas         INTEGER NOT NULL DEFAULT 0,
  autor_id        TEXT NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  fecha_creacion  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  fecha_actualizacion TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_partituras_autor      ON partituras(autor_id);
CREATE INDEX IF NOT EXISTS idx_partituras_instrumento ON partituras(instrumento);
CREATE INDEX IF NOT EXISTS idx_partituras_nivel       ON partituras(nivel);
CREATE INDEX IF NOT EXISTS idx_partituras_genero      ON partituras(genero);
CREATE INDEX IF NOT EXISTS idx_partituras_publicada   ON partituras(publicada);

-- ─── ASIGNACIONES (Profesor → Alumno) ───────────────────────
CREATE TABLE IF NOT EXISTS asignaciones (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  profesor_id   TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  alumno_id     TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  partitura_id  TEXT NOT NULL REFERENCES partituras(id) ON DELETE CASCADE,
  mensaje       TEXT,
  fecha_limite  TEXT,
  completada    INTEGER NOT NULL DEFAULT 0,
  fecha_creacion TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE(alumno_id, partitura_id)
);

CREATE INDEX IF NOT EXISTS idx_asignaciones_alumno   ON asignaciones(alumno_id);
CREATE INDEX IF NOT EXISTS idx_asignaciones_profesor ON asignaciones(profesor_id);

-- ─── PROGRESO ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS progreso (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  usuario_id      TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  partitura_id    TEXT NOT NULL REFERENCES partituras(id) ON DELETE CASCADE,
  precision_pct   REAL DEFAULT 0 CHECK(precision_pct BETWEEN 0 AND 100),
  tempo_alcanzado INTEGER DEFAULT 0,
  compases_loop   TEXT DEFAULT '[]',
  tiempo_total_seg INTEGER DEFAULT 0,
  sesiones        INTEGER DEFAULT 1,
  completada      INTEGER NOT NULL DEFAULT 0,
  ultima_practica TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  primera_practica TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE(usuario_id, partitura_id)
);

CREATE INDEX IF NOT EXISTS idx_progreso_usuario   ON progreso(usuario_id);
CREATE INDEX IF NOT EXISTS idx_progreso_partitura ON progreso(partitura_id);

-- ─── SESIONES DE PRÁCTICA ───────────────────────────────────
CREATE TABLE IF NOT EXISTS sesiones_practica (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  usuario_id      TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  partitura_id    TEXT NOT NULL REFERENCES partituras(id) ON DELETE CASCADE,
  duracion_seg    INTEGER DEFAULT 0,
  tempo_usado     INTEGER,
  precision_pct   REAL,
  notas_json      TEXT DEFAULT '{}',
  fecha           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_sesiones_usuario ON sesiones_practica(usuario_id);

-- ─── FAVORITOS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS favoritos (
  usuario_id    TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  partitura_id  TEXT NOT NULL REFERENCES partituras(id) ON DELETE CASCADE,
  fecha_creacion TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY(usuario_id, partitura_id)
);

-- ─── RELACIÓN PROFESOR-ALUMNO ────────────────────────────────
CREATE TABLE IF NOT EXISTS profesor_alumno (
  profesor_id   TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  alumno_id     TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  fecha_creacion TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY(profesor_id, alumno_id)
);

-- ─── NOTIFICACIONES ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notificaciones (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  usuario_id  TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo        TEXT NOT NULL CHECK(tipo IN ('asignacion','logro','mensaje','sistema')),
  titulo      TEXT NOT NULL,
  cuerpo      TEXT,
  leida       INTEGER NOT NULL DEFAULT 0,
  link        TEXT,
  fecha       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_notificaciones_usuario ON notificaciones(usuario_id, leida);

-- ─── TRIGGERS: updated_at automático ─────────────────────────
CREATE TRIGGER IF NOT EXISTS trg_usuarios_updated
  AFTER UPDATE ON usuarios
  BEGIN
    UPDATE usuarios SET fecha_actualizacion = strftime('%Y-%m-%dT%H:%M:%SZ','now')
    WHERE id = NEW.id;
  END;

CREATE TRIGGER IF NOT EXISTS trg_partituras_updated
  AFTER UPDATE ON partituras
  BEGIN
    UPDATE partituras SET fecha_actualizacion = strftime('%Y-%m-%dT%H:%M:%SZ','now')
    WHERE id = NEW.id;
  END;

-- ─── TRIGGER: increment visitas ──────────────────────────────
CREATE TRIGGER IF NOT EXISTS trg_progreso_visitas
  AFTER INSERT ON progreso
  BEGIN
    UPDATE partituras SET visitas = visitas + 1 WHERE id = NEW.partitura_id;
  END;
