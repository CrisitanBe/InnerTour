process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const { leerPersonas } = require('../src/services/excel.service');

async function libro(filas, cabecera = ['Nombre', 'Correo', 'Teléfono', 'Confirmado'], hoja = 'Personas') {
  const wb = new ExcelJS.Workbook();
  const h = wb.addWorksheet(hoja);
  h.addRow(cabecera);
  filas.forEach((f) => h.addRow(f));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test('lee personas y entiende Sí y No', async () => {
  const r = await leerPersonas(await libro([
    ['Ana', 'ANA@example.com', '+56 9 5555 0101', 'Sí'],
    ['Camila', 'camila@example.com', '', 'No'],
  ]));
  assert.strictEqual(r.errores.length, 0);
  assert.deepStrictEqual(r.personas.map((p) => p.confirmado), [true, false]);
  assert.strictEqual(r.personas[0].correo, 'ana@example.com');
});

test('rechaza un archivo que no es Excel', async () => {
  await assert.rejects(() => leerPersonas(Buffer.from('hola mundo')), /no es un Excel válido/);
});

test('exige la columna Correo', async () => {
  const archivo = await libro([['Ana', '', 'Sí']], ['Nombre', 'Teléfono', 'Confirmado']);
  await assert.rejects(() => leerPersonas(archivo), /Falta la columna Correo/);
});

test('exige la hoja Personas', async () => {
  const archivo = await libro([], undefined, 'Hoja1');
  await assert.rejects(() => leerPersonas(archivo), /Hoja «Personas»|hoja «Personas»/);
});

test('detecta correos repetidos y correos inválidos', async () => {
  const r = await leerPersonas(await libro([
    ['Ana', 'a@example.com', '', 'Sí'],
    ['Ana 2', 'a@example.com', '', 'No'],
    ['Sin correo', 'malo', '', 'No'],
  ]));
  assert.ok(r.errores.some((e) => e.includes('repite')));
  assert.ok(r.errores.some((e) => e.includes('correo no es válido')));
});
