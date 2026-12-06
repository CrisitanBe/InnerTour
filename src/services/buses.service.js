const db = require('../db');

// Un asiento por fila, con la persona que lo ocupa en ese tour (si hay)
const mapa = (tourId, busId) => db.prepare(`SELECT a.id, a.numero, r.id AS reserva_id, p.nombre, p.correo
  FROM asientos a
  LEFT JOIN reservas r ON r.asiento_id = a.id AND r.tour_id = ?
  LEFT JOIN pasajeros p ON p.id = r.pasajero_id
  WHERE a.bus_id = ? ORDER BY a.numero`).all(tourId, busId);

const sinAsiento = (tourId) => db.prepare(
  'SELECT COUNT(*) AS n FROM reservas WHERE tour_id = ? AND confirmado = 1 AND asiento_id IS NULL').get(tourId).n;

module.exports = { mapa, sinAsiento };