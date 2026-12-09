const router = require('express').Router();
const ts = require('../services/tours.service');
const rs = require('../services/reservas.service');
const { hoyISO, esFecha } = require('../formato');
const { ErrorNegocio } = require('../middleware/errores');

router.param('id', (req, res, next, valor) => {
  if (!/^[0-9]+$/.test(valor)) return next(new ErrorNegocio('Dirección no válida.', 404));
  next();
});

const formulario = (modo, t, error) => {
  const disponibles = ts.buses();
  const enviados = t.bus_ids === undefined ? null : (Array.isArray(t.bus_ids) ? t.bus_ids : [t.bus_ids]);
  const seleccionados = enviados || (modo === 'editar'
    ? ts.busesTour(t.id).map((b) => b.id)
    : (disponibles.length ? [disponibles[0].id] : []));
  const ids = seleccionados.map(Number);
  const capacidad = disponibles.filter((b) => ids.includes(b.id))
    .reduce((suma, b) => suma + b.capacidad, 0);
  const valores = { ...t, bus_ids: seleccionados };
  if (modo === 'crear') {
    valores.cupos_totales = valores.cupos_totales || capacidad;
    valores.minimo_requerido = valores.minimo_requerido || Math.min(20, capacidad || 1);
  }
  return {
    modo, t: valores, error, buses: disponibles, capacidad,
    rutas: ts.rutas(), resumen: modo === 'editar' ? ts.obtener(t.id) : null,
  };
};

function leerUltimoAsistencia(req) {
  const cab = String(req.get('cookie') || '');
  for (const parte of cab.split(';')) {
    const idx = parte.indexOf('=');
    if (idx > -1 && parte.slice(0, idx).trim() === 'ultimo_asistencia_tour') {
      const n = Number(parte.slice(idx + 1).trim());
      if (Number.isInteger(n) && n > 0) return n;
    }
  }
  return null;
}

router.get('/tours', (req, res) => {
  const mostrarTodos = req.query.todos === '1';
  const tieneFecha = !mostrarTodos && esFecha(req.query.fecha);
  const fecha = esFecha(req.query.fecha) ? req.query.fecha : hoyISO();
  const ruta = String(req.query.ruta || '');
  const tours = tieneFecha ? ts.listarPorFecha(fecha, ruta) : ts.listarTodos(ruta);
  const opcionesAsistencia = tieneFecha ? ts.listarPorFecha(fecha, '') : ts.listarTodos('');
  const baseLista = opcionesAsistencia.length ? opcionesAsistencia : tours;
  const elegidoId = Number(req.query.asistenciaTour) || leerUltimoAsistencia(req);
  const asistenciaTour = baseLista.find((t) => t.id === elegidoId) || ts.proximo(baseLista) || tours[0] || null;
  res.render('tours/index', {
    fecha, ruta, tours, opcionesAsistencia: baseLista,
    rutas: ts.rutas(), kpis: ts.kpis(tours),
    proximo: asistenciaTour, asistenciaTourId: asistenciaTour ? asistenciaTour.id : null,
  });
});

router.get('/tours/exportar', async (req, res, next) => {
  try {
    const fecha = esFecha(req.query.fecha) ? req.query.fecha : hoyISO();
    await require('../services/excel.service').exportarAsistencia(res, fecha, String(req.query.ruta || ''));
  } catch (e) { next(e); }
});

router.get('/tours/nuevo', (req, res) => res.render('tours/formulario', formulario('crear', { fecha: hoyISO() }, null)));

router.post('/tours', (req, res) => {
  try {
    const id = ts.crear(req.body);
    res.redirect('/tours?fecha=' + ts.obtener(id).fecha);
  } catch (e) {
    if (!e.publico) throw e;
    res.status(400).render('tours/formulario', formulario('crear', {
      ...req.body, bus_ids: req.body.bus_ids === undefined ? [] : req.body.bus_ids,
    }, e.publico));
  }
});

router.get('/tours/:id/editar', (req, res) => {
  res.render('tours/formulario', formulario('editar', ts.obtenerOError(Number(req.params.id)), null));
});

router.post('/tours/:id', (req, res) => {
  const id = Number(req.params.id);
  try {
    ts.actualizar(id, req.body);
    res.redirect('/tours?fecha=' + ts.obtener(id).fecha);
  } catch (e) {
    if (!e.publico) throw e;
    res.status(400).render('tours/formulario', formulario('editar', {
      ...ts.obtenerOError(id), ...req.body, bus_ids: req.body.bus_ids === undefined ? [] : req.body.bus_ids, id,
    }, e.publico));
  }
});

const accion = (nombre) => (req, res) => {
  const id = Number(req.params.id);
  const t = ts.obtenerOError(id);
  ts[nombre](id);
  res.redirect('/tours?fecha=' + t.fecha);
};
router.post('/tours/:id/cancelar', accion('cancelar'));
router.post('/tours/:id/reactivar', accion('reactivar'));
router.post('/tours/:id/realizado', accion('marcarRealizado'));
router.post('/tours/:id/eliminar', accion('eliminar'));

router.get('/tours/:id/asistencia', (req, res) => {
  const tour = ts.obtenerOError(Number(req.params.id));
  res.cookie('ultimo_asistencia_tour', String(tour.id), { httpOnly: true, sameSite: 'lax', path: '/' });
  const q = String(req.query.q || '').slice(0, 60);
  res.render('tours/asistencia', { tour, q, personas: rs.listarEmbarque(tour.id, q) });
});

router.post('/tours/:id/embarque/iniciar', (req, res) => {
  const id = Number(req.params.id);
  ts.iniciarEmbarque(id);
  res.redirect(`/tours/${id}/asistencia`);
});

router.post('/tours/:id/asistencia/:reservaId', (req, res) => {
  const id = Number(req.params.id);
  rs.marcarAsistencia(rs.entero(req.params.reservaId), id, req.body.asistio === '1');
  res.redirect(`/tours/${id}/asistencia?q=${encodeURIComponent(String(req.body.q || ''))}`);
});

module.exports = router;