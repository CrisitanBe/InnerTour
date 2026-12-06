const router = require('express').Router();
const multer = require('multer');
const config = require('../config');
const { ErrorNegocio } = require('../middleware/errores');
const excel = require('../services/excel.service');
const imp = require('../services/importacion.service');
const ts = require('../services/tours.service');
const { entero } = require('../services/reservas.service');

const POR_PAGINA = 6;
const FILTROS = ['todos', 'confirmados', 'sin_confirmar'];
const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.MAX_EXCEL_MB * 1024 * 1024, files: 1 },
}).single('archivo');

router.get('/importar', (req, res) => {
  if (!req.query.id) return res.render('importar', { paso: 1, error: null, errores: [] });
  const i = imp.obtener(req.query.id);
  const filtro = FILTROS.includes(req.query.filtro) ? req.query.filtro : 'todos';
  const q = String(req.query.q || '').slice(0, 60).toLowerCase();
  const filtradas = i.personas.filter((p) =>
    (filtro === 'todos' || (filtro === 'confirmados') === p.confirmado) &&
    (!q || p.nombre.toLowerCase().includes(q) || p.correo.includes(q)));
  const paginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const pagina = Math.min(Math.max(1, Number(req.query.pagina) || 1), paginas);
  const filas = filtradas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  res.render('importar', {
    paso: 2,
    id: req.query.id,
    i,
    resumen: imp.resumen(i),
    buses: ts.buses(),
    rutas: ts.rutas(),
    filtro,
    q,
    filas,
    pagina,
    paginas,
    total: filtradas.length,
    error: String(req.query.error || ''),
    desde: filtradas.length ? (pagina - 1) * POR_PAGINA + 1 : 0,
    hasta: (pagina - 1) * POR_PAGINA + filas.length,
  });
});

router.get('/importar/plantilla.xlsx', async (req, res, next) => {
  try { await excel.enviarPlantilla(res); } catch (e) { next(e); }
});

router.post('/importar/validar', (req, res, next) => {
  subir(req, res, async (err) => {
    try {
      if (err) throw new ErrorNegocio(err.code === 'LIMIT_FILE_SIZE'
        ? `El archivo supera los ${config.MAX_EXCEL_MB} MB.`
        : 'No se pudo recibir el archivo.');
      if (!req.file) throw new ErrorNegocio('Elige un archivo Excel (.xlsx).');
      if (!req.file.originalname.toLowerCase().endsWith('.xlsx')) {
        throw new ErrorNegocio('El archivo debe ser .xlsx. En Excel usa Archivo -> Guardar como -> Libro de Excel');
      }
      const { personas, errores } = await excel.leerPersonas(req.file.buffer);
      if (errores.length) {
        const lista = errores.slice(0, 10);
        if (errores.length > 10) lista.push(`Y ${errores.length - 10} más.`);
        return res.status(400).render('importar', { paso: 1, error: null, errores: lista });
      }
      res.redirect('/importar?id=' + imp.iniciar(req.file.originalname, personas));
    } catch (e) {
      if (!e.publico) return next(e);
      res.status(400).render('importar', { paso: 1, error: e.publico, errores: [] });
    }
  });
});

router.post('/importar/:id/config', (req, res) => {
  imp.guardarConfig(req.params.id, req.body);
  res.redirect('/importar?id=' + req.params.id);
});

router.post('/importar/:id/persona/:fila/alternar', (req, res) => {
  imp.alternar(req.params.id, entero(req.params.fila));
  const filtro = FILTROS.includes(req.body.filtro) ? req.body.filtro : 'todos';
  res.redirect(`/importar?id=${req.params.id}&filtro=${filtro}&q=${encodeURIComponent(String(req.body.q || ''))}&pagina=${Number(req.body.pagina) || 1}`);
});

router.post('/importar/:id/crear', (req, res) => {
  try {
    res.redirect('/personas?tour=' + imp.crear(req.params.id));
  } catch (e) {
    if (!e.publico) throw e;
    res.redirect(`/importar?id=${req.params.id}&error=${encodeURIComponent(e.publico)}`);
  }
});

router.post('/importar/:id/cancelar', (req, res) => {
  imp.cancelar(req.params.id);
  res.redirect('/importar');
});

module.exports = router;