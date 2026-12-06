const router = require('express').Router();
const ts = require('../services/tours.service');
const rs = require('../services/reservas.service');
const { entero } = rs;

const FILTROS = ['todos', 'confirmados', 'sin_confirmar'];
const volver = (res, tourId, reservaId) =>
  res.redirect(`/personas?tour=${tourId}${reservaId ? '&persona=' + reservaId + '#panel' : ''}`);

router.get('/personas/exportar', async (req, res, next) => {
  try {
    await require('../services/excel.service').exportarPersonas(res, entero(req.query.tour));
  } catch (e) { next(e); }
});

router.get('/personas', (req, res) => {
  const tourId = req.query.tour ? entero(req.query.tour) : ts.tourPorDefecto();
  if (!tourId) return res.render('personas', { tour: null });
  const tour = ts.obtenerOError(tourId);
  const filtro = FILTROS.includes(req.query.filtro) ? req.query.filtro : 'todos';
  const q = String(req.query.q || '').slice(0, 60);
  res.render('personas', {
    tour,
    tours: ts.paraSelector(),
    filtro,
    q,
    lista: rs.listarPersonas(tourId, filtro, q, req.query.pagina),
    persona: req.query.persona ? rs.detalle(entero(req.query.persona), tourId) : null,
  });
});

router.post('/personas/:tourId/nueva', (req, res) => {
  const tourId = entero(req.params.tourId);
  volver(res, tourId, rs.agregarPersona(tourId, req.body));
});

router.post('/personas/:tourId/:reservaId/confirmar', (req, res) => {
  const tourId = entero(req.params.tourId);
  const reservaId = entero(req.params.reservaId);
  rs.confirmarPersona(reservaId, null, tourId);
  volver(res, tourId, reservaId);
});

router.post('/personas/:tourId/:reservaId/desconfirmar', (req, res) => {
  const tourId = entero(req.params.tourId);
  const reservaId = entero(req.params.reservaId);
  rs.desconfirmarPersona(reservaId, tourId);
  volver(res, tourId, reservaId);
});

router.post('/personas/:tourId/:reservaId/datos', (req, res) => {
  const tourId = entero(req.params.tourId);
  const reservaId = entero(req.params.reservaId);
  rs.actualizarDatos(reservaId, req.body, tourId);
  volver(res, tourId, reservaId);
});

router.post('/personas/:tourId/:reservaId/eliminar', (req, res) => {
  const tourId = entero(req.params.tourId);
  rs.eliminarPersona(entero(req.params.reservaId), tourId);
  volver(res, tourId, null);
});

module.exports = router;