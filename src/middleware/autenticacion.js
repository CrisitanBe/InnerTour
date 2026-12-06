const acceso = require('../services/acceso.service');

function exigirLogin(req, res, next) {
  if (acceso.haySesion(req)) return next();
  if (req.method === 'GET' || req.method === 'HEAD') {
    // Sin sesión, cualquier dirección (exista o no) lleva al login: no se revela qué rutas existen
    return res.redirect('/login?volver=' + encodeURIComponent(req.originalUrl));
  }
  const err = new Error('No autorizado');                 // una acción (POST) sin sesión: error 401
  err.status = 401;
  err.publico = 'Tu sesión venció o no existe. Inicia sesión de nuevo.';
  next(err);
}

module.exports = { exigirLogin };