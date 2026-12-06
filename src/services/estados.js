const db = require('../db');
const notif = require('./notificaciones.service');

const resumen = (tourId) => db.prepare('SELECT * FROM v_tour_resumen WHERE tour_id = ?').get(tourId);

// Recalcula Por confirmar / Programado. No toca tours cancelados ni realizados.
function recalcularEstado(tourId) {
  const t = db.prepare('SELECT estado FROM tours WHERE id = ?').get(tourId);
  if (!t || t.estado === 'cancelado' || t.estado === 'realizado') return t ? t.estado : null;
  const r = resumen(tourId);
  const nuevo = r.confirmados >= r.minimo_requerido ? 'programado' : 'por_confirmar';
  if (nuevo !== t.estado) {
    db.prepare('UPDATE tours SET estado = ? WHERE id = ?').run(nuevo, tourId);
    notif.avisarCambioEstado(tourId, nuevo);
  }
  return nuevo;
}

module.exports = { resumen, recalcularEstado };