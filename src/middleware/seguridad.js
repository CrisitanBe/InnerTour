const rateLimit = require('express-rate-limit');
const { paginaError } = require('./errores');

// Límite general: 600 peticiones por IP cada 15 minutos
const limitar = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => paginaError(res, 429, 'Espera unos minutos e inténtalo de nuevo.'),
});

// ¿El POST viene de esta misma app? Se mira Sec-Fetch-Site y, si no viene, Origin o Referer.
function mismoOrigen(req) {
  const sitio = req.get('sec-fetch-site');
  if (sitio === 'same-origin') return true;
  if (sitio === 'cross-site' || sitio === 'same-site') return false;
  for (const valor of [req.get('origin'), req.get('referer')]) {
    try { if (valor && new URL(valor).host === req.get('host')) return true; } catch (e) { /* se ignora */ }
  }
  return false;
}

// Evita que otros sitios envíen formularios a la app (CSRF) y que Google la indexe
function seguridad(req, res, next) {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  if (mismoOrigen(req)) return next();
  const err = new Error('Origen no permitido');
  err.status = 403;
  err.publico = 'No se pudo verificar que la acción viene de esta aplicación. Recarga la página e inténtalo de nuevo.';
  next(err);
}

module.exports = { limitar, seguridad };