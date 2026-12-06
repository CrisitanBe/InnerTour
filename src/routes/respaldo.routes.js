const router = require('express').Router();
const multer = require('multer');
const fs = require('fs');
const respaldo = require('../services/respaldo.service');
const nube = require('../services/nube.service');
const { ErrorNegocio } = require('../middleware/errores');

const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
}).single('archivo');

router.get('/respaldo', (req, res) => res.render('respaldo', {
  nube: { activa: nube.activa, ...nube.estado() },
  mensaje: String(req.query.mensaje || ''),
}));

router.get('/respaldo/descargar', async (req, res, next) => {
  try {
    const archivo = await respaldo.crearArchivo();
    res.download(archivo, respaldo.nombreDescarga(), () => fs.unlink(archivo, () => {}));
  } catch (e) { next(e); }
});

router.post('/respaldo/restaurar', (req, res, next) => {
  subir(req, res, (err) => {
    try {
      if (err || !req.file) throw new ErrorNegocio('Elige un archivo de respaldo (.db).');
      respaldo.restaurarDesdeBuffer(req.file.buffer);
      res.redirect('/respaldo?mensaje=' + encodeURIComponent('Respaldo restaurado correctamente.'));
    } catch (e) { next(e); }
  });
});

router.post('/respaldo/nube', async (req, res, next) => {
  try {
    await nube.subir();
    res.redirect('/respaldo');
  } catch (e) { next(e); }
});

module.exports = router;