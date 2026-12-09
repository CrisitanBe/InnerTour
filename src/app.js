const express = require('express');
const path = require('path');
const helmet = require('helmet');
const config = require('./config');
const db = require('./db');
require('./arranque').crearTablas();
const formato = require('./formato');
const { limitar, seguridad } = require('./middleware/seguridad');
const { exigirLogin } = require('./middleware/autenticacion');
const acceso = require('./services/acceso.service');
const { manejarErrores, noEncontrado } = require('./middleware/errores');

const app = express();
app.set('trust proxy', 1);                        // detrás del proxy de Render
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
app.locals.fmt = formato;                         // en las vistas: fmt.fechaCorta(t.fecha)
app.locals.sinLeer = 0;
app.locals.sesion = false;
app.locals.nubeActiva = Boolean(config.GITHUB_TOKEN && config.GITHUB_REPO);

app.use(helmet({ referrerPolicy: { policy: 'same-origin' }, contentSecurityPolicy: { directives: {
  defaultSrc: [`'self'`], scriptSrc: [`'self'`], styleSrc: [`'self'`],
  imgSrc: [`'self'`, 'data:'], formAction: [`'self'`],
  upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null,
} } }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use('/css', express.static(path.join(__dirname, '..', 'public', 'css')));
app.use('/js', express.static(path.join(__dirname, '..', 'public', 'js')));
app.use('/img', express.static(path.join(__dirname, '..', 'public', 'img')));

app.get('/salud', (req, res) => res.send('OK'));
app.get('/robots.txt', (req, res) => res.type('text/plain')
  .send(['User-agent: *', 'Disallow: /'].join(String.fromCharCode(10))));
  
app.use((req, res, next) => {                     // ¿hay sesión? Lo usan el menú y el pie de página
  res.locals.sesion = acceso.haySesion(req);
  next();
});
app.use(limitar);
app.use(seguridad);

app.use((req, res, next) => {
  if (req.method === 'POST') {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        try { require('./services/nube.service').programarSubida(); } catch (e) {}
      }
    });
  }
  next();
});

// ---- Rutas públicas ----
app.get('/privacidad', (req, res) => res.render('privacidad'));
app.use(require('./routes/acceso.routes'));       // /login y /logout

// ---- Desde aquí TODO exige sesión ----
app.use(exigirLogin);
app.use((req, res, next) => {                     // número de notificaciones sin leer para el menú
  res.locals.sinLeer = db.prepare('SELECT COUNT(*) AS n FROM notificaciones WHERE leida = 0').get().n;
  next();
});

app.get('/', (req, res) => res.redirect('/tours'));
app.use(require('./routes/tours.routes'));
app.use(require('./routes/bus.routes'));
app.use(require('./routes/personas.routes'));
app.use(require('./routes/importar.routes'));
app.use(require('./routes/notificaciones.routes'));
app.use(require('./routes/respaldo.routes'));

app.use(noEncontrado);                            // 404 (solo llega aquí quien tiene sesión)
app.use(manejarErrores);
module.exports = app;