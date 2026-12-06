const cron = require('node-cron');
const db = require('../db');
const config = require('../config');
const { hoyISO } = require('../formato');

function crear({ categoria, tipo, titulo, mensaje, tourId = null, clave = null }) {
  db.prepare('INSERT OR IGNORE INTO notificaciones (categoria, tipo, titulo, mensaje, tour_id, clave_unica) VALUES (?, ?, ?, ?, ?, ?)')
    .run(categoria, tipo, titulo, mensaje, tourId, clave);
}

function avisarCambioEstado(tourId, estado) {
  const t = db.prepare('SELECT nombre FROM tours WHERE id = ?').get(tourId);
  const r = db.prepare('SELECT * FROM v_tour_resumen WHERE tour_id = ?').get(tourId);
  const texto = {
    programado: 'quedó Programado', por_confirmar: 'volvió a Por confirmar',
    cancelado: 'fue Cancelado', realizado: 'fue marcado como Realizado',
  }[estado];
  crear({ categoria: 'operacion', tipo: 'estado_actualizado', titulo: 'Estado actualizado',
    mensaje: `${t.nombre} ${texto} con ${r.confirmados} de ${r.cupos_totales} cupos confirmados.`, tourId });
}

// Una notificación por tour y día si faltan confirmados y la fecha está dentro de ALERTA_DIAS_ANTES días.
function evaluarMinimo(tourId) {
  const t = db.prepare('SELECT * FROM tours WHERE id = ?').get(tourId);
  if (!t || t.estado !== 'por_confirmar') return;
  const dias = Math.round((Date.parse(t.fecha) - Date.parse(hoyISO())) / 86400000);
  const r = db.prepare('SELECT * FROM v_tour_resumen WHERE tour_id = ?').get(tourId);
  if (dias < 0 || dias > config.ALERTA_DIAS_ANTES || r.faltan <= 0) return;
  crear({ categoria: 'operacion', tipo: 'minimo_pendiente', titulo: 'Mínimo pendiente',
    mensaje: `${t.nombre}: ${r.confirmados} de ${r.minimo_requerido} confirmados. Faltan ${r.faltan} para realizar el tour.`,
    tourId, clave: `minimo_pendiente:${tourId}:${hoyISO()}` });
}

function programarRevisionDiaria() {
  cron.schedule('0 8 * * *', () => {
    db.prepare("SELECT id FROM tours WHERE estado = 'por_confirmar' AND fecha >= ?").all(hoyISO())
      .forEach((t) => evaluarMinimo(t.id));
  }, { timezone: 'America/Santiago' });
}

function listar(categoria) {
  const c = categoria === 'operacion' || categoria === 'sistema' ? categoria : '';
  return db.prepare(`SELECT n.*, t.fecha AS tour_fecha FROM notificaciones n LEFT JOIN tours t ON t.id = n.tour_id
    WHERE (? = '' OR n.categoria = ?) ORDER BY n.creada_en DESC, n.id DESC LIMIT 100`).all(c, c);
}

const conteos = () => db.prepare(`SELECT COUNT(*) AS todas,
  COALESCE(SUM(categoria = 'operacion'), 0) AS operacion,
  COALESCE(SUM(categoria = 'sistema'), 0) AS sistema,
  COALESCE(SUM(leida = 0), 0) AS sin_leer FROM notificaciones`).get();

const marcarLeida = (id) => db.prepare('UPDATE notificaciones SET leida = 1 WHERE id = ?').run(id);
const marcarTodas = () => db.prepare('UPDATE notificaciones SET leida = 1 WHERE leida = 0').run();

module.exports = { crear, avisarCambioEstado, evaluarMinimo, programarRevisionDiaria, listar, conteos, marcarLeida, marcarTodas };