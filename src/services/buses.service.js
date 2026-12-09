const db = require('../db');
const { ErrorNegocio, traducirErrorBD } = require('../middleware/errores');

const listar = () => db.prepare('SELECT * FROM buses ORDER BY nombre').all();

const crearTransaccion = db.transaction((nombre, capacidad) => {
  const id = Number(db.prepare('INSERT INTO buses (nombre, capacidad) VALUES (?, ?)').run(nombre, capacidad).lastInsertRowid);
  const asiento = db.prepare('INSERT INTO asientos (bus_id, numero) VALUES (?, ?)');
  for (let numero = 1; numero <= capacidad; numero += 1) asiento.run(id, numero);
  return id;
});

function crear(datos) {
  const nombre = String(datos.nombre || '').trim();
  const capacidad = Number(datos.capacidad);
  if (nombre.length < 3 || nombre.length > 40) throw new ErrorNegocio('El nombre del bus debe tener entre 3 y 40 caracteres.');
  if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 60)
    throw new ErrorNegocio('La capacidad debe estar entre 1 y 60 asientos.');
  try { return crearTransaccion(nombre, capacidad); } catch (e) { throw traducirErrorBD(e); }
}

// Un asiento por fila, con la persona que lo ocupa en ese tour (si hay)
const mapa = (tourId, busId) => db.prepare(`SELECT a.id, a.numero, r.id AS reserva_id, p.nombre, p.correo
  FROM asientos a
  LEFT JOIN reservas r ON r.asiento_id = a.id AND r.tour_id = ?
  LEFT JOIN pasajeros p ON p.id = r.pasajero_id
  WHERE a.bus_id = ? ORDER BY a.numero`).all(tourId, busId);

const sinAsiento = (tourId) => db.prepare(
  'SELECT COUNT(*) AS n FROM reservas WHERE tour_id = ? AND confirmado = 1 AND asiento_id IS NULL').get(tourId).n;

module.exports = { listar, crear, mapa, sinAsiento };