const db = require('../db');
const { ErrorNegocio, traducirErrorBD } = require('../middleware/errores');
const { recalcularEstado } = require('./estados');
const notif = require('./notificaciones.service');
const { hoyISO, esFecha } = require('../formato');

const RE_HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const ESTADOS = { por_confirmar: 'Por confirmar', programado: 'Programado', realizado: 'Realizado', cancelado: 'Cancelado' };

const SQL_LISTA = `SELECT t.*,
       (SELECT group_concat(b.nombre, ', ') FROM tour_buses tb JOIN buses b ON b.id = tb.bus_id WHERE tb.tour_id = t.id) AS bus_nombre,
       (SELECT COALESCE(SUM(b.capacidad), 0) FROM tour_buses tb JOIN buses b ON b.id = tb.bus_id WHERE tb.tour_id = t.id) AS bus_capacidad,
       r.inscritos, r.confirmados, r.sin_confirmar, r.cupos_disponibles, r.faltan, r.asistieron
  FROM tours t JOIN v_tour_resumen r ON r.tour_id = t.id`;

function listarPorFecha(fecha, ruta = '') {
  return db.prepare(`${SQL_LISTA} WHERE t.fecha = ? AND (? = '' OR t.ruta = ?) ORDER BY t.hora_inicio`).all(fecha, ruta, ruta);
}

function listarTodos(ruta = '') {
  return db.prepare(`${SQL_LISTA} WHERE (? = '' OR t.ruta = ?) ORDER BY t.fecha DESC, t.hora_inicio`).all(ruta, ruta);
}
const rutas = () => db.prepare('SELECT DISTINCT ruta FROM tours ORDER BY ruta').all().map((r) => r.ruta);
const buses = () => db.prepare('SELECT * FROM buses ORDER BY nombre').all();
const busesTour = (tourId) => db.prepare(`SELECT b.* FROM tour_buses tb JOIN buses b ON b.id = tb.bus_id
  WHERE tb.tour_id = ? ORDER BY b.nombre`).all(tourId);
const obtener = (id) => db.prepare(`${SQL_LISTA} WHERE t.id = ?`).get(id);
const paraSelector = () => db.prepare('SELECT id, nombre, fecha FROM tours ORDER BY fecha DESC, hora_inicio LIMIT 100').all();

function obtenerOError(id) {
  const t = obtener(id);
  if (!t) throw new ErrorNegocio('No encontramos ese tour.', 404);
  return t;
}

function tourPorDefecto() {
  const t = db.prepare('SELECT id FROM tours WHERE fecha >= ? ORDER BY fecha, hora_inicio LIMIT 1').get(hoyISO())
    || db.prepare('SELECT id FROM tours ORDER BY fecha DESC, hora_inicio DESC LIMIT 1').get();
  return t ? t.id : null;
}

function kpis(tours) {
  const activos = tours.filter((t) => t.estado !== 'cancelado');
  const porConfirmar = tours.find((t) => t.estado === 'por_confirmar');
  return {
    total: tours.length,
    confirmados: activos.reduce((s, t) => s + t.confirmados, 0),
    cupos: activos.reduce((s, t) => s + t.cupos_totales, 0),
    porConfirmar: tours.filter((t) => t.estado === 'por_confirmar').length,
    primeroPorConfirmar: porConfirmar ? porConfirmar.id : null,
  };
}
const proximo = (tours) => tours.find((t) => t.estado === 'programado' || t.estado === 'por_confirmar') || null;

function validar(d, creando) {
  const enviados = d.bus_ids === undefined ? [d.bus_id] : (Array.isArray(d.bus_ids) ? d.bus_ids : [d.bus_ids]);
  const ids = enviados.map(Number);
  if (!ids.length || ids.some((id) => !Number.isInteger(id) || id < 1) || new Set(ids).size !== ids.length)
    throw new ErrorNegocio('Selecciona uno o más buses válidos.');
  const seleccionados = db.prepare(`SELECT id, nombre, capacidad FROM buses WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  if (seleccionados.length !== ids.length) throw new ErrorNegocio('Selecciona uno o más buses válidos.');
  const ordenados = ids.map((id) => seleccionados.find((bus) => bus.id === id));
  const t = {
    nombre: String(d.nombre || '').trim(), ruta: String(d.ruta || '').trim(),
    fecha: String(d.fecha || ''), hora_inicio: String(d.hora_inicio || ''), hora_fin: String(d.hora_fin || ''),
    bus_ids: ids, bus_id: ids[0], bus_capacidad: ordenados.reduce((suma, bus) => suma + bus.capacidad, 0),
    cupos_totales: Number(d.cupos_totales), minimo_requerido: Number(d.minimo_requerido),
  };
  if (t.nombre.length < 3 || t.nombre.length > 80) throw new ErrorNegocio('Escribe un nombre de 3 a 80 caracteres.');
  if (t.ruta.length < 2 || t.ruta.length > 60) throw new ErrorNegocio('Escribe la ruta (de 2 a 60 caracteres).');
  if (!esFecha(t.fecha)) throw new ErrorNegocio('Elige una fecha válida.');
  if (creando && t.fecha < hoyISO()) throw new ErrorNegocio('La fecha no puede ser anterior a hoy.');
  if (!RE_HORA.test(t.hora_inicio) || !RE_HORA.test(t.hora_fin)) throw new ErrorNegocio('Escribe las horas con el formato HH:MM.');
  if (t.hora_fin <= t.hora_inicio) throw new ErrorNegocio('La hora de término debe ser posterior a la de inicio.');
  if (!Number.isInteger(t.cupos_totales) || t.cupos_totales < 1 || t.cupos_totales > t.bus_capacidad)
    throw new ErrorNegocio(`Los cupos totales deben estar entre 1 y ${t.bus_capacidad} (capacidad total de los buses seleccionados).`);
  if (!Number.isInteger(t.minimo_requerido) || t.minimo_requerido < 1 || t.minimo_requerido > t.cupos_totales)
    throw new ErrorNegocio('El mínimo requerido debe estar entre 1 y los cupos totales.');
  return t;
}

function crear(d) {
  const t = validar(d, true);
  const crearTransaccion = db.transaction(() => {
    const id = Number(db.prepare(`INSERT INTO tours (nombre, ruta, fecha, hora_inicio, hora_fin, bus_id, cupos_totales, minimo_requerido)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(t.nombre, t.ruta, t.fecha, t.hora_inicio, t.hora_fin, t.bus_id, t.cupos_totales, t.minimo_requerido).lastInsertRowid);
    const vincular = db.prepare('INSERT INTO tour_buses (tour_id, bus_id) VALUES (?, ?)');
    t.bus_ids.forEach((busId) => vincular.run(id, busId));
    db.prepare('UPDATE tours SET cupos_totales = cupos_totales WHERE id = ?').run(id);
    return id;
  });
  try {
    const id = crearTransaccion();
    notif.crear({ categoria: 'operacion', tipo: 'tour_creado', titulo: 'Tour creado', tourId: id,
      mensaje: `Se creó el tour ${t.nombre} (${t.ruta}) para el ${t.fecha} de ${t.hora_inicio} a ${t.hora_fin}.` });
    return id;
  } catch (e) { throw traducirErrorBD(e); }
}

function actualizar(id, d) {
  const antes = obtenerOError(id);
  if (antes.estado === 'realizado' || antes.estado === 'cancelado')
    throw new ErrorNegocio(`Este tour está ${ESTADOS[antes.estado]} y no se puede modificar.`);
  const t = validar(d, false);
  const busesAntes = busesTour(id).map((b) => b.id);
  const remover = busesAntes.filter((busId) => !t.bus_ids.includes(busId));
  const agregar = t.bus_ids.filter((busId) => !busesAntes.includes(busId));
  const actualizarTransaccion = db.transaction(() => {
    const quitar = db.prepare('DELETE FROM tour_buses WHERE tour_id = ? AND bus_id = ?');
    remover.forEach((busId) => quitar.run(id, busId));
    db.prepare(`UPDATE tours SET nombre = ?, ruta = ?, fecha = ?, hora_inicio = ?, hora_fin = ?, bus_id = ?
      WHERE id = ?`).run(t.nombre, t.ruta, t.fecha, t.hora_inicio, t.hora_fin, t.bus_id, id);
    const vincular = db.prepare('INSERT INTO tour_buses (tour_id, bus_id) VALUES (?, ?)');
    agregar.forEach((busId) => vincular.run(id, busId));
    db.prepare('UPDATE tours SET cupos_totales = ?, minimo_requerido = ? WHERE id = ?')
      .run(t.cupos_totales, t.minimo_requerido, id);
  });
  try {
    actualizarTransaccion();
  } catch (e) { throw traducirErrorBD(e); }
  if (remover.length || agregar.length) {
    const nombres = t.bus_ids.map((busId) => db.prepare('SELECT nombre FROM buses WHERE id = ?').get(busId).nombre).join(', ');
    const r = obtener(id);
    notif.crear({ categoria: 'operacion', tipo: 'bus_asignado', titulo: 'Bus asignado', tourId: id,
      mensaje: `${nombres} vinculados a ${t.nombre}. ${r.confirmados} confirmados · ${r.cupos_disponibles} cupos disponibles.` });
  }
  recalcularEstado(id);
  notif.evaluarMinimo(id);
}

function cambiarEstado(id, estado) {
  try { db.prepare('UPDATE tours SET estado = ? WHERE id = ?').run(estado, id); } catch (e) { throw traducirErrorBD(e); }
  notif.avisarCambioEstado(id, estado);
}

function cancelar(id) {
  const t = obtenerOError(id);
  if (t.estado === 'realizado') throw new ErrorNegocio('Este tour está Realizado y no se puede cancelar.');
  if (t.confirmados > 0) throw new ErrorNegocio('No se puede cancelar un tour que tiene personas confirmadas.');
  cambiarEstado(id, 'cancelado');
}

function reactivar(id) {
  const t = obtenerOError(id);
  if (t.estado !== 'cancelado') throw new ErrorNegocio('Solo se pueden reactivar tours Cancelados.');
  db.prepare("UPDATE tours SET estado = 'por_confirmar' WHERE id = ?").run(id);
  recalcularEstado(id);
}

function marcarRealizado(id) {
  const t = obtenerOError(id);
  if (t.estado === 'realizado' || t.estado === 'cancelado') throw new ErrorNegocio(`Este tour está ${ESTADOS[t.estado]}.`);
  if (t.fecha > hoyISO()) throw new ErrorNegocio('Solo se puede marcar como realizado desde la fecha del tour.');
  cambiarEstado(id, 'realizado');
}

function eliminar(id) {
  const t = obtenerOError(id);
  if (t.estado === 'realizado')
    throw new ErrorNegocio(`Este tour está ${ESTADOS[t.estado]} y no se puede eliminar.`);
  if (t.estado !== 'cancelado' && t.confirmados > 0)
    throw new ErrorNegocio('Este tour tiene confirmados. Cancélalo primero antes de eliminarlo.');
  const borrarTour = db.transaction(() => {
    db.prepare('DELETE FROM reservas WHERE tour_id = ?').run(id);
    db.prepare('DELETE FROM tour_buses WHERE tour_id = ?').run(id);
    db.prepare('DELETE FROM tours WHERE id = ?').run(id);
  });
  try {
    borrarTour();
    notif.crear({ categoria: 'operacion', tipo: 'tour_eliminado', titulo: 'Tour eliminado',
      mensaje: `Se eliminó el tour ${t.nombre} (${t.ruta}) del ${t.fecha}.` });
  } catch (e) { throw traducirErrorBD(e); }
}

function iniciarEmbarque(id) {
  const t = obtenerOError(id);
  if (t.estado === 'realizado' || t.estado === 'cancelado') throw new ErrorNegocio(`Este tour está ${ESTADOS[t.estado]}.`);
  db.prepare("UPDATE tours SET embarque_iniciado_en = datetime('now') WHERE id = ? AND embarque_iniciado_en IS NULL").run(id);
}

module.exports = { ESTADOS, listarPorFecha, listarTodos, rutas, buses, obtener, obtenerOError, paraSelector, tourPorDefecto,
  busesTour, kpis, proximo, validar, crear, actualizar, cancelar, reactivar, marcarRealizado, eliminar, iniciarEmbarque };