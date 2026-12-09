const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appScript = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');

function cargarRotador(pagina) {
  const clases = new Set(['fondo-imagen', pagina]);
  const intervalos = [];
  const esperas = [];
  const body = {
    classList: {
      contains: (clase) => clases.has(clase),
      add: (clase) => clases.add(clase),
      remove: (clase) => clases.delete(clase),
    },
    dataset: {},
  };
  const document = {
    body,
    addEventListener() {},
    querySelectorAll: () => [],
  };
  const window = {
    setInterval: (callback, demora) => intervalos.push({ callback, demora }),
    setTimeout: (callback, demora) => esperas.push({ callback, demora }),
  };

  vm.runInNewContext(appScript, { document, window });
  return { body, clases, intervalos, esperas };
}

for (const [pagina, siguiente] of [
  ['fondo-login', 'museo-trenes'],
  ['fondo-privacidad', 'oficina-aerea'],
  ['fondo-respaldo', 'muelle'],
]) {
  test(`${pagina} cambia al siguiente fondo después de cinco minutos`, () => {
    const { body, clases, intervalos, esperas } = cargarRotador(pagina);

    assert.strictEqual(intervalos.length, 1);
    assert.strictEqual(intervalos[0].demora, 300000);
    intervalos[0].callback();
    assert.strictEqual(clases.has('fondo-imagen--cambiando'), true);
    assert.strictEqual(esperas[0].demora, 650);
    esperas[0].callback();
    assert.strictEqual(body.dataset.fondo, siguiente);
    assert.strictEqual(clases.has('fondo-imagen--cambiando'), false);
  });
}
