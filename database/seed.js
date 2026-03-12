// database/seed.js — Datos de ejemplo para desarrollo
'use strict';

require('dotenv').config();
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || './database/dualidad.db';

async function seed() {
  const db = new Database(DB_PATH);
  db.pragma('foreign_keys = ON');

  console.log('🌱 Iniciando seed de datos...');

  // ── USUARIOS ──────────────────────────────────────────────
  const hash = (pwd) => bcrypt.hashSync(pwd, 12);

  const usuarios = [
    {
      id: 'admin-001',
      nombre: 'Admin Dualidad',
      email: 'admin@dualidadmusic.com',
      password_hash: hash('Admin1234!'),
      rol: 'admin',
      activo: 1,
      email_verificado: 1,
    },
    {
      id: 'prof-001',
      nombre: 'Carlos Mendoza',
      email: 'carlos@dualidadmusic.com',
      password_hash: hash('Profesor1234!'),
      rol: 'profesor',
      instrumento: 'Piano',
      bio: 'Pianista y compositor con 15 años de experiencia docente.',
      activo: 1,
      email_verificado: 1,
    },
    {
      id: 'prof-002',
      nombre: 'María García',
      email: 'maria@dualidadmusic.com',
      password_hash: hash('Profesor1234!'),
      rol: 'profesor',
      instrumento: 'Guitarra',
      bio: 'Guitarrista clásica y maestra de música.',
      activo: 1,
      email_verificado: 1,
    },
    {
      id: 'alumno-001',
      nombre: 'Sofía Ramírez',
      email: 'sofia@ejemplo.com',
      password_hash: hash('Alumno1234!'),
      rol: 'alumno',
      instrumento: 'Piano',
      nivel: 'principiante',
      activo: 1,
      email_verificado: 1,
    },
    {
      id: 'alumno-002',
      nombre: 'Diego Torres',
      email: 'diego@ejemplo.com',
      password_hash: hash('Alumno1234!'),
      rol: 'alumno',
      instrumento: 'Guitarra',
      nivel: 'intermedio',
      activo: 1,
      email_verificado: 1,
    },
  ];

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO usuarios
      (id, nombre, email, password_hash, rol, instrumento, nivel, bio, activo, email_verificado)
    VALUES
      (@id,@nombre,@email,@password_hash,@rol,@instrumento,@nivel,@bio,@activo,@email_verificado)
  `);

  for (const u of usuarios) insertUser.run({
    instrumento: null, nivel: null, bio: null, ...u
  });
  console.log(`   ✓ ${usuarios.length} usuarios creados`);

  // ── PARTITURAS (demo sin archivo XML real) ─────────────────
  const partituras = [
    {
      id: 'part-001',
      titulo: 'Für Elise',
      compositor: 'Ludwig van Beethoven',
      instrumento: 'Piano',
      nivel: 'principiante',
      genero: 'Clásico',
      descripcion: 'Una de las piezas más reconocidas del repertorio pianístico.',
      archivo_xml: 'fur-elise.xml',
      tempo_base: 60,
      tonalidad: 'La menor',
      compas: '3/8',
      compases: 61,
      publicada: 1,
      destacada: 1,
      autor_id: 'prof-001',
    },
    {
      id: 'part-002',
      titulo: 'Moonlight Sonata (1er Mov.)',
      compositor: 'Ludwig van Beethoven',
      instrumento: 'Piano',
      nivel: 'intermedio',
      genero: 'Clásico',
      descripcion: 'El famoso primer movimiento de la Sonata Claro de Luna.',
      archivo_xml: 'moonlight-sonata.xml',
      tempo_base: 54,
      tonalidad: 'Do# menor',
      compas: 'C',
      compases: 69,
      publicada: 1,
      destacada: 1,
      autor_id: 'prof-001',
    },
    {
      id: 'part-003',
      titulo: 'Oda a la Alegría',
      compositor: 'Ludwig van Beethoven',
      instrumento: 'Piano',
      nivel: 'principiante',
      genero: 'Clásico',
      descripcion: 'El famoso tema de la Novena Sinfonía adaptado para piano.',
      archivo_xml: 'oda-alegria.xml',
      tempo_base: 108,
      tonalidad: 'Re mayor',
      compas: '4/4',
      compases: 24,
      publicada: 1,
      destacada: 0,
      autor_id: 'prof-001',
    },
    {
      id: 'part-004',
      titulo: 'Romanza de Guitarra',
      compositor: 'Anónimo',
      instrumento: 'Guitarra',
      nivel: 'principiante',
      genero: 'Romántico',
      descripcion: 'Clásica pieza romántica para guitarra acústica.',
      archivo_xml: 'romanza-guitarra.xml',
      tempo_base: 76,
      tonalidad: 'Mi menor',
      compas: '3/4',
      compases: 32,
      publicada: 1,
      destacada: 1,
      autor_id: 'prof-002',
    },
    {
      id: 'part-005',
      titulo: 'Greensleeves',
      compositor: 'Tradicional inglés',
      instrumento: 'Guitarra',
      nivel: 'principiante',
      genero: 'Folk',
      descripcion: 'Tradicional canción inglesa del siglo XVI.',
      archivo_xml: 'greensleeves.xml',
      tempo_base: 84,
      tonalidad: 'La menor',
      compas: '3/4',
      compases: 16,
      publicada: 1,
      destacada: 0,
      autor_id: 'prof-002',
    },
    {
      id: 'part-006',
      titulo: 'Gymnopédie No. 1',
      compositor: 'Erik Satie',
      instrumento: 'Piano',
      nivel: 'intermedio',
      genero: 'Clásico',
      descripcion: 'La más famosa de las tres Gymnopédies de Satie.',
      archivo_xml: 'gymnopedie.xml',
      tempo_base: 76,
      tonalidad: 'Re mayor',
      compas: '3/4',
      compases: 68,
      publicada: 1,
      destacada: 1,
      autor_id: 'prof-001',
    },
  ];

  const insertPartitura = db.prepare(`
    INSERT OR IGNORE INTO partituras
      (id,titulo,compositor,instrumento,nivel,genero,descripcion,archivo_xml,tempo_base,
       tonalidad,compas,compases,publicada,destacada,autor_id)
    VALUES
      (@id,@titulo,@compositor,@instrumento,@nivel,@genero,@descripcion,@archivo_xml,
       @tempo_base,@tonalidad,@compas,@compases,@publicada,@destacada,@autor_id)
  `);

  for (const p of partituras) insertPartitura.run(p);
  console.log(`   ✓ ${partituras.length} partituras creadas`);

  // ── RELACIONES PROFESOR-ALUMNO ─────────────────────────────
  const relaciones = [
    { profesor_id: 'prof-001', alumno_id: 'alumno-001' },
    { profesor_id: 'prof-001', alumno_id: 'alumno-002' },
    { profesor_id: 'prof-002', alumno_id: 'alumno-002' },
  ];
  const insertRel = db.prepare(`INSERT OR IGNORE INTO profesor_alumno (profesor_id,alumno_id) VALUES (@profesor_id,@alumno_id)`);
  for (const r of relaciones) insertRel.run(r);

  // ── ASIGNACIONES ──────────────────────────────────────────
  const asignaciones = [
    { id: 'asig-001', profesor_id: 'prof-001', alumno_id: 'alumno-001', partitura_id: 'part-001', mensaje: 'Practica este tema 15 minutos al día' },
    { id: 'asig-002', profesor_id: 'prof-001', alumno_id: 'alumno-001', partitura_id: 'part-003', mensaje: 'Para la próxima clase' },
    { id: 'asig-003', profesor_id: 'prof-002', alumno_id: 'alumno-002', partitura_id: 'part-004', mensaje: 'Empieza despacio, 50% del tempo' },
  ];
  const insertAsig = db.prepare(`INSERT OR IGNORE INTO asignaciones (id,profesor_id,alumno_id,partitura_id,mensaje) VALUES (@id,@profesor_id,@alumno_id,@partitura_id,@mensaje)`);
  for (const a of asignaciones) insertAsig.run(a);
  console.log(`   ✓ ${asignaciones.length} asignaciones creadas`);

  // ── PROGRESO ───────────────────────────────────────────────
  const progresos = [
    { id: 'prog-001', usuario_id: 'alumno-001', partitura_id: 'part-001', precision_pct: 72, tempo_alcanzado: 48, sesiones: 5, tiempo_total_seg: 1800 },
    { id: 'prog-002', usuario_id: 'alumno-001', partitura_id: 'part-003', precision_pct: 85, tempo_alcanzado: 100, sesiones: 3, tiempo_total_seg: 900 },
    { id: 'prog-003', usuario_id: 'alumno-002', partitura_id: 'part-004', precision_pct: 60, tempo_alcanzado: 65, sesiones: 2, tiempo_total_seg: 600 },
  ];
  const insertProg = db.prepare(`INSERT OR IGNORE INTO progreso (id,usuario_id,partitura_id,precision_pct,tempo_alcanzado,sesiones,tiempo_total_seg) VALUES (@id,@usuario_id,@partitura_id,@precision_pct,@tempo_alcanzado,@sesiones,@tiempo_total_seg)`);
  for (const p of progresos) insertProg.run(p);
  console.log(`   ✓ ${progresos.length} registros de progreso creados`);

  db.close();
  console.log('\n✅ Seed completado. Credenciales de prueba:');
  console.log('   Admin:    admin@dualidadmusic.com  /  Admin1234!');
  console.log('   Profesor: carlos@dualidadmusic.com /  Profesor1234!');
  console.log('   Alumno:   sofia@ejemplo.com        /  Alumno1234!');
}

seed().catch(console.error);
