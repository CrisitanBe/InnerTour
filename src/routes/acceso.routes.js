const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const acceso = require('../services/acceso.service');

const limite = rateLimit({                              // 10 intentos de login por IP cada 15 minutos
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).render('login', {
    error: 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.', volver: '', usuario: '',
  }),
});

// Solo se vuelve a direcciones internas (evita redirecciones a otros sitios)
function destinoSeguro(valor) {
  const v = String(valor || '');
  const ok = v.startsWith('/') && !v.startsWith('//') && !v.includes(String.fromCharCode(92)) && !v.startsWith('/login');
  return ok ? v : '/tours';
}

router.get('/login', (req, res) => {
  if (acceso.haySesion(req)) return res.redirect('/tours');
  res.render('login', { error: null, volver: destinoSeguro(req.query.volver), usuario: '' });
});

router.post('/login', limite, (req, res) => {
  const usuario = String(req.body.usuario || '').trim().slice(0, 40);
  if (!acceso.credencialesValidas(usuario, req.body.clave)) {
    return res.status(401).render('login', { error: 'Usuario o contraseña incorrectos.', volver: destinoSeguro(req.body.volver), usuario });
  }
  acceso.ponerCookie(res, acceso.crearToken());
  res.redirect(destinoSeguro(req.body.volver));
});

router.post('/logout', (req, res) => {
  acceso.borrarCookie(res);
  res.redirect('/login');
});

module.exports = router;