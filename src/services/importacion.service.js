const crypto = require('crypto');
const db = require('../db');
const { ErrorNegocio, traducirErrorBD } = require('../middleware/errores');
const { validar, buses } = require('./tours.service');
const { confirmarPersona } = require('./reservas.service');
const { recalcularEstado } = require('./estados');
const notif = require('./notificaciones.service');
const { hoyISO } = require('../formato');

const memoria = new Map();
const VIDA = 60 * 60 * 1000;

function limpiar() {
  const ahora = Date.now();
  for (const [id, i] of memoria) if (i.vence < ahora) memoria.delete(id);
}

function iniciar(nombreArchivo, personas) {
  limpiar();
  const bus = buses()[0];
  const id = crypto.randomBytes(8).toString('hex');
  memoria.set(id, {
    vence: Date.now() + VIDA,
    nombreArchivo: String(nombreArchivo).slice(0, 80),
    personas,
    config: {
      nombre: String(nombreArchivo).split('.')[0].slice(0, 80),
      ruta: '',
      fecha: hoyISO(),
      hora_inicio: '09:30',
      hora_fin: '11:30',
      bus_id: bus ? bus.id : '',
      cupos_totales: bus ? bus.capacidad : 32,
      minimo_requerido: 20,
    },
  });
  return id;
}

function obtener(id) {
  limpiar();
  const i = memoria.get(String(id));
  if (!i) throw new ErrorNegocio('La importación venció. Sube el archivo de nuevo.', 404);
  i.vence = Date.now() + VIDA;
  return i;
}

function guardarConfig(id, d) {
  const i = obtener(id);
  i.config = {
    nombre: String(d.nombre || '').slice(0, 80),
    ruta: String(d.ruta || '').slice(0, 60),
    fecha: String(d.fecha || ''),
    hora_inicio: String(d.hora_inicio || ''),
    hora_fin: String(d.hora_fin || ''),
    bus_id: String(d.bus_id || ''),
    cupos_totales: String(d.cupos_totales || ''),
    minimo_requerido: String(d.minimo_requerido || ''),
  };
}

function alternar(id, fila) {
  const p = obtener(id).personas.find((x) => x.fila === Number(fila));
  if (!p) throw new ErrorNegocio('No encontramos a esa persona en el archivo.', 404);
  p.confirmado = !p.confirmado;
}

function resumen(i) {
  const confirmados = i.personas.filter((p) => p.confirmado).length;
  const cupos = Number(i.config.cupos_totales) || 0;
  const minimo = Number(i.config.minimo_requerido) || 1;
  return {
    total: i.personas.length,
    confirmados,
    sinConfirmar: i.personas.length - confirmados,
    cupos,
    minimo,
    disponibles: Math.max(0, cupos - confirmados),
    faltan: Math.max(0, minimo - confirmados),
  };
}

const cancelar = (id) => memoria.delete(String(id));

const crearTransaccion = db.transaction((t, personas, archivo) => {
  const tourId = db.prepare(`INSERT INTO tours (nombre, ruta, fecha, hora_inicio, hora_fin, bus_id, cupos_totales, minimo_requerido)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(t.nombre, t.ruta, t.fecha, t.hora_inicio, t.hora_fin, t.bus_id, t.cupos_totales, t.minimo_requerido).lastInsertRowid;
  db.prepare('INSERT INTO tour_buses (tour_id, bus_id) VALUES (?, ?)').run(tourId, t.bus_id);
  db.prepare('UPDATE tours SET cupos_totales = cupos_totales WHERE id = ?').run(tourId);
  const upsert = db.prepare(`INSERT INTO pasajeros (nombre, correo, telefono) VALUES (?, ?, ?)
    ON CONFLICT(correo) DO UPDATE SET nombre = excluded.nombre, telefono = COALESCE(excluded.telefono, telefono)
    RETURNING id`);
  const nueva = db.prepare('INSERT INTO reservas (tour_id, pasajero_id) VALUES (?, ?)');
  for (const p of personas) {
    const pid = upsert.get(p.nombre, p.correo, p.telefono).id;
    const rid = nueva.run(tourId, pid).lastInsertRowid;
    if (p.confirmado) confirmarPersona(Number(rid), null, Number(tourId));
  }
  recalcularEstado(Number(tourId));
  notif.crear({
    categoria: 'sistema',
    tipo: 'importacion_validada',
    titulo: 'Importación validada',
    tourId: Number(tourId),
    mensaje: `${archivo} · ${personas.length} personas válidas y sin duplicados.`,
  });
  return Number(tourId);
});

function crear(id) {
  const i = obtener(id);
  const t = validar(i.config, true);
  const conf = i.personas.filter((p) => p.confirmado).length;
  if (conf > t.cupos_totales) throw new ErrorNegocio(`El Excel tiene ${conf} confirmados y el tour solo tiene ${t.cupos_totales} cupos totales.`);
  let tourId;
  try { tourId = crearTransaccion(t, i.personas, i.nombreArchivo); }
  catch (e) { throw traducirErrorBD(e); }
  memoria.delete(String(id));
  return tourId;
}

module.exports = { iniciar, obtener, guardarConfig, alternar, resumen, cancelar, crear };
