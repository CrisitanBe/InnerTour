const ExcelJS = require('exceljs');
const db = require('../db');
const { ErrorNegocio } = require('../middleware/errores');
const { ESTADOS } = require('./tours.service');

const COLUMNAS = ['nombre', 'correo', 'telefono', 'confirmado'];
const NOMBRES = { nombre: 'Nombre', correo: 'Correo', telefono: 'Teléfono', confirmado: 'Confirmado' };
const RE_CORREO = /^[^@ ]+@[^@ ]+[.][^@ ]+$/;
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const normalizar = (s) => String(s).normalize('NFD').replace(/[^a-zA-Z0-9 ]/g, '').trim().toLowerCase();

function valorTexto(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v.result !== undefined) return String(v.result);
    if (v.text) return String(v.text);
    if (v.richText) return v.richText.map((t) => t.text).join('');
    return '';
  }
  return String(v);
}

const limpiar = (v) => [...valorTexto(v)].filter((c) => c.charCodeAt(0) >= 32).join('').trim();

async function leerPersonas(buffer) {
  if (!buffer || buffer.length < 4 || buffer.readUInt32BE(0) !== 0x504b0304) {
    throw new ErrorNegocio('El archivo no es un Excel válido. Debe ser .xlsx.');
  }
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); }
  catch (e) { throw new ErrorNegocio('No se pudo leer el archivo. Guárdalo de nuevo como .xlsx.'); }

  const hoja = wb.getWorksheet('Personas');
  if (!hoja) throw new ErrorNegocio('No encontramos la hoja «Personas». Descarga la plantilla y vuelve a subir el archivo.');

  const col = {};
  hoja.getRow(1).eachCell((c, i) => { col[normalizar(valorTexto(c.value))] = i; });
  for (const c of COLUMNAS) {
    if (!col[c]) throw new ErrorNegocio(`Falta la columna ${NOMBRES[c]}. Descarga la plantilla y vuelve a subir el archivo.`);
  }

  const personas = [];
  const errores = [];
  const vistos = new Map();
  const ultima = Math.min(hoja.rowCount, 5000);
  for (let n = 2; n <= ultima; n++) {
    const fila = hoja.getRow(n);
    const nombre = limpiar(fila.getCell(col.nombre).value);
    const correo = limpiar(fila.getCell(col.correo).value).toLowerCase().split(' ').join('');
    const telefono = limpiar(fila.getCell(col.telefono).value);
    const conf = normalizar(limpiar(fila.getCell(col.confirmado).value));
    if (!nombre && !correo && !telefono && !conf) continue;
    if (personas.length >= 500) throw new ErrorNegocio('El archivo tiene más de 500 personas.');
    if (nombre.length < 2 || nombre.length > 100) errores.push(`Fila ${n}: el nombre debe tener entre 2 y 100 caracteres.`);
    if (!RE_CORREO.test(correo)) errores.push(`Fila ${n}: el correo no es válido.`);
    if (telefono && (telefono.length < 8 || telefono.length > 20)) errores.push(`Fila ${n}: el teléfono debe tener entre 8 y 20 caracteres.`);
    if (vistos.has(correo)) errores.push(`Fila ${n} repite el correo de la fila ${vistos.get(correo)}.`);
    vistos.set(correo, n);
    personas.push({ fila: n, nombre, correo, telefono: telefono || null, confirmado: conf === 'si' });
  }
  if (!personas.length) throw new ErrorNegocio('El archivo no tiene personas. Completa la plantilla y vuelve a subirlo.');
  return { personas, errores };
}

const protegerFormula = (t) => (typeof t === 'string' && /^[=+@-]/.test(t) ? `'${t}` : t);

async function enviar(wb, res, nombre) {
  res.setHeader('Content-Type', MIME);
  res.setHeader('Content-Disposition', `attachment; filename=${nombre}`);
  res.setHeader('Cache-Control', 'no-store');
  await wb.xlsx.write(res);
  res.end();
}

async function enviarPlantilla(res) {
  const wb = new ExcelJS.Workbook();
  const h = wb.addWorksheet('Personas');
  h.columns = [
    { header: 'Nombre', key: 'n', width: 30 },
    { header: 'Correo', key: 'c', width: 34 },
    { header: 'Teléfono', key: 't', width: 20 },
    { header: 'Confirmado', key: 'f', width: 14 },
  ];
  h.addRow({ n: 'Ana Martínez', c: 'ana.martinez@example.com', t: '+56 9 5555 0101', f: 'Sí' });
  h.addRow({ n: 'Camila Rojas', c: 'camila.rojas@example.com', t: '+56 9 5555 0102', f: 'No' });
  h.getRow(1).font = { bold: true };
  await enviar(wb, res, 'plantilla-personas.xlsx');
}

async function exportarAsistencia(res, fecha, ruta) {
  let filas = db.prepare(`SELECT t.fecha, t.nombre AS tour, t.hora_inicio, t.hora_fin, t.estado, p.nombre, p.correo, p.telefono,
      r.confirmado, r.asistio, a.numero AS asiento
    FROM tours t JOIN reservas r ON r.tour_id = t.id JOIN pasajeros p ON p.id = r.pasajero_id
    LEFT JOIN asientos a ON a.id = r.asiento_id
    WHERE t.fecha = ? AND (? = '' OR t.ruta = ?) ORDER BY t.hora_inicio, p.nombre`).all(fecha, ruta, ruta);

  if (!filas.length) {
    filas = db.prepare(`SELECT t.fecha, t.nombre AS tour, t.hora_inicio, t.hora_fin, t.estado, p.nombre, p.correo, p.telefono,
        r.confirmado, r.asistio, a.numero AS asiento
      FROM tours t JOIN reservas r ON r.tour_id = t.id JOIN pasajeros p ON p.id = r.pasajero_id
      LEFT JOIN asientos a ON a.id = r.asiento_id
      WHERE (? = '' OR t.ruta = ?) ORDER BY t.fecha DESC, t.hora_inicio, p.nombre`).all(ruta, ruta);
  }

  const wb = new ExcelJS.Workbook();
  const h = wb.addWorksheet('Asistencia');
  h.columns = [
    { header: 'Fecha', key: 'fecha', width: 14 },
    { header: 'Tour', key: 'tour', width: 28 },
    { header: 'Hora', key: 'hora', width: 14 },
    { header: 'Estado del tour', key: 'estado', width: 16 },
    { header: 'Persona', key: 'nombre', width: 30 },
    { header: 'Correo', key: 'correo', width: 34 },
    { header: 'Teléfono', key: 'telefono', width: 18 },
    { header: 'Confirmado', key: 'confirmado', width: 12 },
    { header: 'Asistió', key: 'asistio', width: 10 },
    { header: 'Asiento', key: 'asiento', width: 10 },
  ];
  filas.forEach((f) => h.addRow({
    fecha: f.fecha,
    tour: protegerFormula(f.tour),
    hora: `${f.hora_inicio}–${f.hora_fin}`,
    estado: ESTADOS[f.estado],
    nombre: protegerFormula(f.nombre),
    correo: protegerFormula(f.correo),
    telefono: protegerFormula(f.telefono || ''),
    confirmado: f.confirmado ? 'Sí' : 'No',
    asistio: f.asistio ? 'Sí' : 'No',
    asiento: f.asiento || '',
  }));
  h.getRow(1).font = { bold: true };
  await enviar(wb, res, `asistencia-${fecha}.xlsx`);
}

async function exportarPersonas(res, tourId) {
  const t = db.prepare('SELECT nombre, fecha, estado FROM tours WHERE id = ?').get(tourId);
  if (!t) throw new ErrorNegocio('No encontramos ese tour.', 404);
  const filas = db.prepare(`SELECT p.nombre, p.correo, p.telefono, r.confirmado, r.asistio, a.numero AS asiento
    FROM reservas r JOIN pasajeros p ON p.id = r.pasajero_id LEFT JOIN asientos a ON a.id = r.asiento_id
    WHERE r.tour_id = ? ORDER BY p.nombre`).all(tourId);
  const wb = new ExcelJS.Workbook();
  const h = wb.addWorksheet('Personas');
  h.columns = [
    { header: 'Persona', key: 'nombre', width: 30 },
    { header: 'Correo', key: 'correo', width: 34 },
    { header: 'Teléfono', key: 'telefono', width: 18 },
    { header: 'Confirmado', key: 'confirmado', width: 12 },
    { header: 'Asistió', key: 'asistio', width: 10 },
    { header: 'Asiento', key: 'asiento', width: 10 },
    { header: 'Estado del tour', key: 'estado', width: 16 },
  ];
  filas.forEach((f) => h.addRow({
    nombre: protegerFormula(f.nombre),
    correo: protegerFormula(f.correo),
    telefono: protegerFormula(f.telefono || ''),
    confirmado: f.confirmado ? 'Sí' : 'No',
    asistio: f.asistio ? 'Sí' : 'No',
    asiento: f.asiento || '',
    estado: ESTADOS[t.estado],
  }));
  h.getRow(1).font = { bold: true };
  await enviar(wb, res, `personas-${t.fecha}-tour-${tourId}.xlsx`);
}

module.exports = { leerPersonas, protegerFormula, enviarPlantilla, exportarAsistencia, exportarPersonas };