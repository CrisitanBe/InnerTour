const config = require('./config');
const app = require('./app');
const { preparar } = require('./arranque');
const notif = require('./services/notificaciones.service');

preparar()
  .then(() => {
    notif.programarRevisionDiaria();
    const servidor = app.listen(config.PORT, () => console.log(`InnerTour en http://localhost:${config.PORT}`));
    process.on('SIGTERM', async () => {          // Render avisa antes de apagar: se guarda una última copia
      try { await require('./services/nube.service').subir(); } catch (e) { console.error(e.message); }
      servidor.close(() => process.exit(0));
    });
  })
  .catch((e) => { console.error('No se pudo iniciar:', e); process.exit(1); });