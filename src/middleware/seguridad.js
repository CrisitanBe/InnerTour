const rateLimit = require('express-rate-limit');
const { paginaError } = require('./errores');

// Límite general: 600 peticiones por IP cada 15 minutos
const limitar = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => paginaError(res, 429, 'Espera unos minutos e inténtalo de nuevo.'),
});

// Evita que otros sitios envíen formularios a la app (CSRF) y que Google la indexe
function seguridad(req, res, next) {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  let ok = false;
  try { ok = new URL(req.get('origin') || '').host === req.get('host'); } catch (e) { ok = false; }
  if (ok) return next();
  const err = new Error('Origen no permitido');
  err.status = 403;
  err.publico = 'No se pudo verificar que la acción viene de esta aplicación. Recarga la página e inténtalo de nuevo.';
  next(err);
}

module.exports = { limitar, seguridad };