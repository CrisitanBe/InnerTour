const db = require('../db');
const { ErrorNegocio, traducirErrorBD } = require('../middleware/errores');
const { recalcularEstado } = require('./estados');
const notif = require('./notificaciones.service');

const POR_PAGINA = 6;
const RE_CORREO = /^[^@ ]+@[^@ ]+[.][^@ ]+$/;
const CERRADOS = { realizado: 'Realizado', cancelado: 'Cancelado' };

function entero(v) {                                   // valida ids que llegan por la URL o el formulario
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new ErrorNegocio('Dato no válido.');
  return n;
}
const escaparLike = (t) => `%${String(t || '').trim().split('!').join('!!').split('%').join('!%').split('_').join('!_')}%`;

const q = {
  reserva: db.prepare(`SELECT r.*, t.estado AS estado_tour, t.embarque_iniciado_en FROM reservas r
    JOIN tours t ON t.id = r.tour_id WHERE r.id = ?`),
  asientoLibre: db.prepare(`SELECT a.id FROM asientos a JOIN tours t ON t.bus_id = a.bus_id
    WHERE t.id = ? AND NOT EXISTS (SELECT 1 FROM reservas r WHERE r.tour_id = t.id AND r.asiento_id = a.id)
    ORDER BY a.numero LIMIT 1`),
  asientoOcupado: db.prepare('SELECT 1 FROM reservas WHERE tour_id = ? AND asiento_id = ?'),
  confirmar: db.prepare('UPDATE reservas SET confirmado = 1, asiento_id = ? WHERE id = ?'),
  desconfirmar: db.prepare('UPDATE reservas SET confirmado = 0, asiento_id = NULL, asistio = 0 WHERE id = ?'),
  mover: db.prepare('UPDATE reservas SET asiento_id = ? WHERE id = ?'),
};

function cargar(reservaId, tourId = null) {
  const r = q.reserva.get(entero(reservaId));
  if (!r) throw new ErrorNegocio('No encontramos a esa persona.', 404);
  if (tourId !== null && r.tour_id !== Number(tourId)) throw new ErrorNegocio('Esa persona no pertenece a este tour.');
  if (CERRADOS[r.estado_tour]) throw new ErrorNegocio(`Este tour está ${CERRADOS[r.estado_tour]} y no se puede modificar.`);
  return r;
}

// Confirma a una persona. Sin asiento indicado usa el primero libre del bus.
const confirmarPersona = db.transaction((reservaId, asientoId = null, tourId = null) => {
  const r = cargar(reservaId, tourId);
  if (r.confirmado) return;
  if (asientoId && q.asientoOcupado.get(r.tour_id, entero(asientoId))) throw new ErrorNegocio('Ese asiento ya está ocupado.');
  const asiento = asientoId ? Number(asientoId) : (q.asientoLibre.get(r.tour_id) || {}).id || null;
  try { q.confirmar.run(asiento, r.id); } catch (e) { throw traducirErrorBD(e); }
  recalcularEstado(r.tour_id);
  notif.evaluarMinimo(r.tour_id);
});

const desconfirmarPersona = db.transaction((reservaId, tourId = null) => {
  const r = cargar(reservaId, tourId);
  q.desconfirmar.run(r.id);
  recalcularEstado(r.tour_id);
  notif.evaluarMinimo(r.tour_id);
});

const moverAsiento = db.transaction((reservaId, asientoId, tourId = null) => {
  const r = cargar(reservaId, tourId);
  if (!r.confirmado) throw new ErrorNegocio('Primero confirma a la persona.');
  if (q.asientoOcupado.get(r.tour_id, entero(asientoId))) throw new ErrorNegocio('Ese asiento ya está ocupado.');
  try { q.mover.run(Number(asientoId), r.id); } catch (e) { throw traducirErrorBD(e); }
});

const asignarAutomatico = db.transaction((tourId) => {
  const t = db.prepare('SELECT estado FROM tours WHERE id = ?').get(entero(tourId));
  if (!t) throw new ErrorNegocio('No encontramos ese tour.', 404);
  if (CERRADOS[t.estado]) throw new ErrorNegocio(`Este tour está ${CERRADOS[t.estado]} y no se puede modificar.`);
  const pendientes = db.prepare('SELECT id FROM reservas WHERE tour_id = ? AND confirmado = 1 AND asiento_id IS NULL ORDER BY id').all(tourId);
  let n = 0;
  for (const p of pendientes) {
    const libre = q.asientoLibre.get(tourId);
    if (!libre) break;
    q.mover.run(libre.id, p.id);
    n += 1;
  }
  return n;
});

// ---- Consultas para pantallas ----
function sinConfirmar(tourId, texto = '') {
  const like = escaparLike(texto);
  return db.prepare(`SELECT r.id AS reserva_id, p.nombre, p.correo FROM reservas r JOIN pasajeros p ON p.id = r.pasajero_id
    WHERE r.tour_id = ? AND r.confirmado = 0 AND (p.nombre LIKE ? ESCAPE '!' OR p.correo LIKE ? ESCAPE '!')
    ORDER BY p.nombre LIMIT 20`).all(tourId, like, like);
}

const paraMover = (reservaId, tourId) => db.prepare(`SELECT r.id, p.nombre FROM reservas r JOIN pasajeros p ON p.id = r.pasajero_id
  WHERE r.id = ? AND r.tour_id = ? AND r.confirmado = 1`).get(reservaId, tourId) || null;

function listarPersonas(tourId, filtro, texto, pagina) {
  const cond = [];
  const params = [tourId];
  if (filtro === 'confirmados') cond.push('r.confirmado = 1');
  if (filtro === 'sin_confirmar') cond.push('r.confirmado = 0');
  if (texto) {
    const like = escaparLike(texto);
    cond.push("(p.nombre LIKE ? ESCAPE '!' OR p.correo LIKE ? ESCAPE '!')");
    params.push(like, like);
  }
  const donde = cond.length ? ' AND ' + cond.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM reservas r JOIN pasajeros p ON p.id = r.pasajero_id WHERE r.tour_id = ?${donde}`).get(...params).n;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const actual = Math.min(Math.max(1, Number(pagina) || 1), paginas);
  const filas = db.prepare(`SELECT r.id, r.confirmado, p.nombre, p.correo FROM reservas r JOIN pasajeros p ON p.id = r.pasajero_id
    WHERE r.tour_id = ?${donde} ORDER BY p.nombre LIMIT ? OFFSET ?`).all(...params, POR_PAGINA, (actual - 1) * POR_PAGINA);
  return { total, filas, paginas, actual, desde: total ? (actual - 1) * POR_PAGINA + 1 : 0, hasta: (actual - 1) * POR_PAGINA + filas.length };
}

const detalle = (reservaId, tourId) => db.prepare(`SELECT r.id, r.confirmado, r.asiento_id, p.nombre, p.correo, p.telefono, a.numero AS asiento
  FROM reservas r JOIN pasajeros p ON p.id = r.pasajero_id LEFT JOIN asientos a ON a.id = r.asiento_id
  WHERE r.id = ? AND r.tour_id = ?`).get(reservaId, tourId) || null;

// ---- Datos de la persona ----
function validarPersona(d) {
  const p = {
    nombre: String(d.nombre || '').trim(),
    correo: String(d.correo || '').trim().toLowerCase().split(' ').join(''),
    telefono: String(d.telefono || '').trim(),
  };
  if (p.nombre.length < 2 || p.nombre.length > 100) throw new ErrorNegocio('El nombre debe tener entre 2 y 100 caracteres.');
  if (!RE_CORREO.test(p.correo)) throw new ErrorNegocio('El correo no es válido.');
  if (p.telefono && (p.telefono.length < 8 || p.telefono.length > 20)) throw new ErrorNegocio('El teléfono debe tener entre 8 y 20 caracteres.');
  return { ...p, telefono: p.telefono || null };
}

function actualizarDatos(reservaId, d, tourId) {
  const r = q.reserva.get(entero(reservaId));
  if (!r || r.tour_id !== Number(tourId)) throw new ErrorNegocio('No encontramos a esa persona.', 404);
  const p = validarPersona(d);
  try {
    db.prepare('UPDATE pasajeros SET nombre = ?, correo = ?, telefono = ? WHERE id = ?').run(p.nombre, p.correo, p.telefono, r.pasajero_id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) throw new ErrorNegocio('Ese correo ya está registrado para otra persona.');
    throw e;
  }
}

// Elimina a la persona del sistema (derecho de supresión): se borran sus reservas en todos los tours
const eliminarPersona = db.transaction((reservaId, tourId) => {
  const r = q.reserva.get(entero(reservaId));
  if (!r || r.tour_id !== Number(tourId)) throw new ErrorNegocio('No encontramos a esa persona.', 404);
  const tours = db.prepare('SELECT tour_id FROM reservas WHERE pasajero_id = ?').all(r.pasajero_id).map((x) => x.tour_id);
  db.prepare('DELETE FROM pasajeros WHERE id = ?').run(r.pasajero_id);
  tours.forEach((id) => { recalcularEstado(id); notif.evaluarMinimo(id); });
});

const agregarPersona = db.transaction((tourId, d) => {
  const t = db.prepare('SELECT estado FROM tours WHERE id = ?').get(entero(tourId));
  if (!t) throw new ErrorNegocio('No encontramos ese tour.', 404);
  if (CERRADOS[t.estado]) throw new ErrorNegocio(`Este tour está ${CERRADOS[t.estado]} y no se puede modificar.`);
  const p = validarPersona(d);
  const pid = db.prepare(`INSERT INTO pasajeros (nombre, correo, telefono) VALUES (?, ?, ?)
    ON CONFLICT(correo) DO UPDATE SET nombre = excluded.nombre, telefono = COALESCE(excluded.telefono, telefono)
    RETURNING id`).get(p.nombre, p.correo, p.telefono).id;
  db.prepare('INSERT OR IGNORE INTO reservas (tour_id, pasajero_id) VALUES (?, ?)').run(tourId, pid);
  return db.prepare('SELECT id FROM reservas WHERE tour_id = ? AND pasajero_id = ?').get(tourId, pid).id;
});

// ---- Asistencia (Fase 6) ----
function listarEmbarque(tourId, texto = '') {
  const like = escaparLike(texto);
  return db.prepare(`SELECT r.id, r.asistio, p.nombre, a.numero AS asiento FROM reservas r
    JOIN pasajeros p ON p.id = r.pasajero_id LEFT JOIN asientos a ON a.id = r.asiento_id
    WHERE r.tour_id = ? AND r.confirmado = 1 AND p.nombre LIKE ? ESCAPE '!' ORDER BY p.nombre`).all(tourId, like);
}

function marcarAsistencia(reservaId, tourId, valor) {
  const r = cargar(reservaId, tourId);
  if (!r.embarque_iniciado_en) throw new ErrorNegocio('Primero inicia el embarque.');
  if (!r.confirmado) throw new ErrorNegocio('Solo los confirmados pueden marcar asistencia.');
  db.prepare('UPDATE reservas SET asistio = ? WHERE id = ?').run(valor ? 1 : 0, r.id);
}

module.exports = { entero, confirmarPersona, desconfirmarPersona, moverAsiento, asignarAutomatico, sinConfirmar, paraMover,
  listarPersonas, detalle, validarPersona, actualizarDatos, eliminarPersona, agregarPersona, listarEmbarque, marcarAsistencia };