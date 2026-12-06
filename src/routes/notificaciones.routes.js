const router = require('express').Router();
const nf = require('../services/notificaciones.service');
const acceso = require('../services/acceso.service');
const { entero } = require('../services/reservas.service');

const CATEGORIAS = ['operacion', 'sistema'];
const volver = (res, categoria) => res.redirect('/notificaciones' +
  (CATEGORIAS.includes(categoria) ? '?categoria=' + categoria : ''));

const pantalla = (categoria) => ({
  categoria,
  lista: nf.listar(categoria),
  conteos: nf.conteos(),
  claveCambiada: acceso.claveCambiada(),
});

router.get('/notificaciones', (req, res) => {
  const categoria = CATEGORIAS.includes(req.query.categoria) ? req.query.categoria : '';
  res.render('notificaciones', {
    ...pantalla(categoria),
    errorClave: '',
    claveOk: req.query.clave === 'ok',
  });
});

router.post('/notificaciones/leer-todas', (req, res) => {
  nf.marcarTodas();
  volver(res, req.body.categoria);
});

router.post('/notificaciones/:id/leida', (req, res) => {
  nf.marcarLeida(entero(req.params.id));
  volver(res, req.body.categoria);
});

router.post('/notificaciones/clave', (req, res) => {
  try {
    acceso.cambiarClave(req.body.actual, req.body.nueva, req.body.repetir);
    acceso.ponerCookie(res, acceso.crearToken());
    res.redirect('/notificaciones?clave=ok');
  } catch (e) {
    if (!e.publico) throw e;
    res.status(400).render('notificaciones', {
      ...pantalla(''),
      errorClave: e.publico,
      claveOk: false,
    });
  }
});

module.exports = router;