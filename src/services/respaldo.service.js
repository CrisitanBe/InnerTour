const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const db = require('../db');
const { ErrorNegocio } = require('../middleware/errores');
const { hoyISO } = require('../formato');

const BORRAR = ['notificaciones', 'reservas', 'pasajeros', 'tours', 'asientos', 'buses', 'acceso'];
const INSERTAR = ['buses', 'asientos', 'tours', 'pasajeros', 'reservas', 'notificaciones', 'acceso'];
const INVALIDO = 'El archivo no es un respaldo válido de InnerTour.';

const nombreDescarga = () => `innertour-respaldo-${hoyISO()}.db`;
const tablaVacia = () => db.prepare('SELECT COUNT(*) AS n FROM tours').get().n === 0;

async function crearArchivo() {
  const destino = path.join(os.tmpdir(), `innertour-${Date.now()}.db`);
  await db.backup(destino);
  return destino;
}

function validarArchivo(ruta) {
  let origen;
  try {
    origen = new Database(ruta, { readonly: true, fileMustExist: true });
    const tablas = origen.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    if (!INSERTAR.every((t) => tablas.includes(t))) throw new ErrorNegocio(INVALIDO);
    if (origen.pragma('integrity_check', { simple: true }) !== 'ok') throw new ErrorNegocio('El respaldo está dañado.');
  } catch (e) {
    throw e.publico ? e : new ErrorNegocio(INVALIDO);
  } finally {
    if (origen) origen.close();
  }
}

function restaurarDesdeArchivo(ruta) {
  validarArchivo(ruta);
  db.prepare('ATTACH DATABASE ? AS respaldo').run(ruta);
  try {
    db.transaction(() => {
      BORRAR.forEach((t) => db.exec(`DELETE FROM main.${t}`));
      INSERTAR.forEach((t) => db.exec(`INSERT INTO main.${t} SELECT * FROM respaldo.${t}`));
    })();
  } catch (e) {
    throw e.publico ? e : new ErrorNegocio('No se pudo restaurar: el respaldo no coincide con esta versión de la app.');
  } finally {
    db.exec('DETACH DATABASE respaldo');
  }
}

function restaurarDesdeBuffer(buffer) {
  const ruta = path.join(os.tmpdir(), `restaurar-${Date.now()}.db`);
  fs.writeFileSync(ruta, buffer);
  try { restaurarDesdeArchivo(ruta); } finally { fs.unlink(ruta, () => {}); }
}

module.exports = { nombreDescarga, tablaVacia, crearArchivo, restaurarDesdeArchivo, restaurarDesdeBuffer };
