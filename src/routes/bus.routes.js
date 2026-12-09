const router = require('express').Router();
const ts = require('../services/tours.service');
const bs = require('../services/buses.service');
const rs = require('../services/reservas.service');
const { hoyISO, esFecha } = require('../formato');

const volver = (res, tourId) => {
  const t = ts.obtenerOError(tourId);
  res.redirect(`/bus?fecha=${t.fecha}&tour=${t.id}`);
};

router.get('/bus', (req, res) => {
  const pedido = req.query.tour ? ts.obtener(Number(req.query.tour)) : null;
  const porDefecto = ts.tourPorDefecto();
  const base = porDefecto ? ts.obtener(porDefecto) : null;
  const fecha = esFecha(req.query.fecha) ? req.query.fecha : (pedido ? pedido.fecha : (base ? base.fecha : hoyISO()));
  const ruta = String(req.query.ruta || '');
  const tours = ts.listarPorFecha(fecha, ruta);
  const tour = tours.find((t) => t.id === Number(req.query.tour)) || tours[0] || null;
  const datos = { fecha, ruta, tours, tour, rutas: ts.rutas(), asientos: [], sel: null, mover: null,
    buses: tour ? ts.busesTour(tour.id) : [], mapas: [], busesDisponibles: ts.buses(),
    errorBus: String(req.query.bus_error || ''), busCreado: req.query.bus_creado === '1',
    sinConfirmar: [], q: String(req.query.q || ''), sinAsiento: 0, editable: false };
  if (tour) {
    datos.mapas = datos.buses.map((bus) => ({ bus, asientos: bs.mapa(tour.id, bus.id) }));
    datos.asientos = datos.mapas.reduce((todos, mapa) => todos.concat(mapa.asientos), []);
    datos.sel = datos.asientos.find((a) => a.id === Number(req.query.asiento)) || null;
    datos.mover = req.query.mover ? rs.paraMover(Number(req.query.mover), tour.id) : null;
    datos.editable = tour.estado !== 'realizado' && tour.estado !== 'cancelado';
    datos.sinAsiento = bs.sinAsiento(tour.id);
    if (datos.sel && !datos.sel.reserva_id) datos.sinConfirmar = rs.sinConfirmar(tour.id, datos.q);
  }
  res.render('bus', datos);
});

router.post('/bus/buses', (req, res) => {
  try {
    bs.crear(req.body);
    res.redirect('/bus?bus_creado=1');
  } catch (e) {
    if (!e.publico) throw e;
    res.redirect('/bus?bus_error=' + encodeURIComponent(e.publico));
  }
});

router.post('/bus/:tourId/asientos/:asientoId/confirmar', (req, res) => {
  const tourId = rs.entero(req.params.tourId);
  rs.confirmarPersona(rs.entero(req.body.reservaId), rs.entero(req.params.asientoId), tourId);
  volver(res, tourId);
});

router.post('/bus/:tourId/asientos/:asientoId/mover', (req, res) => {
  const tourId = rs.entero(req.params.tourId);
  rs.moverAsiento(rs.entero(req.body.reservaId), rs.entero(req.params.asientoId), tourId);
  volver(res, tourId);
});

router.post('/bus/:tourId/reservas/:reservaId/desconfirmar', (req, res) => {
  const tourId = rs.entero(req.params.tourId);
  rs.desconfirmarPersona(rs.entero(req.params.reservaId), tourId);
  volver(res, tourId);
});

router.post('/bus/:tourId/auto', (req, res) => {
  const tourId = rs.entero(req.params.tourId);
  rs.asignarAutomatico(tourId);
  volver(res, tourId);
});

module.exports = router;