class ErrorNegocio extends Error {
  constructor(mensaje, status = 400) { super(mensaje); this.publico = mensaje; this.status = status; }
}

const MENSAJES_BD = {
  SOBREVENTA: 'No quedan cupos disponibles en este tour.',
  ASIENTO_INVALIDO: 'Ese asiento no pertenece al bus de este tour.',
  CUPOS_EXCEDEN_BUS: 'Los cupos totales no pueden superar la capacidad del bus.',
  CUPOS_MENOR_QUE_CONFIRMADOS: 'Hay más confirmados que los cupos totales que intentas dejar.',
  BUS_OCUPADO: 'Ese bus ya tiene otro tour en ese horario.',
};

// Convierte los errores de los triggers en mensajes claros
function traducirErrorBD(e) {
  for (const clave of Object.keys(MENSAJES_BD)) {
    if (String(e.message).startsWith(clave)) return new ErrorNegocio(MENSAJES_BD[clave]);
  }
  if (String(e.message).includes('UNIQUE constraint failed')) return new ErrorNegocio('Ese dato ya existe y no puede repetirse.');
  return e;
}

const TITULOS = {
  401: 'Necesitas iniciar sesión',
  403: 'Acción no permitida',
  404: 'No encontramos esa página',
  429: 'Demasiadas solicitudes',
};

// Muestra la página de error con su código (401, 403, 404, 429, 500...)
const paginaError = (res, codigo, mensaje, titulo) => res.status(codigo).render('error', {
  codigo, mensaje, titulo: titulo || TITULOS[codigo] || 'No se pudo completar la acción',
});

const noEncontrado = (req, res) => paginaError(res, 404, 'Revisa la dirección o vuelve a Tours.');

function manejarErrores(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(err);          // el detalle técnico solo va al registro del servidor
  paginaError(res, status, err.publico || 'Ocurrió un problema. Inténtalo de nuevo; si sigue pasando, avisa al equipo.');
}

module.exports = { ErrorNegocio, traducirErrorBD, paginaError, noEncontrado, manejarErrores };