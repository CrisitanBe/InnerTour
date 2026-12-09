process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const request = require('supertest');

const db = require('../src/db');
const leer = (n) => fs.readFileSync(path.join(__dirname, '..', 'db', n), 'utf8');
db.exec(leer('schema.sql'));
db.exec(leer('seed.sql'));
require('../src/services/acceso.service').crearAcceso();
const app = require('../src/app');

const MISMO_ORIGEN = { Host: '127.0.0.1', Origin: 'http://127.0.0.1' };
const entrar = (clave) => request(app).post('/login').set(MISMO_ORIGEN).type('form').send({ usuario: 'admin', clave });
const cookieDe = (r) => r.headers['set-cookie'][0].split(';')[0];
let sesion = '';

test('sin sesión, una página privada redirige a /login', async () => {
  const r = await request(app).get('/tours');
  assert.strictEqual(r.status, 302);
  assert.match(r.headers.location, /login/);
});

test('sin sesión, una dirección inexistente también redirige a /login', async () => {
  const r = await request(app).get('/no-existe');
  assert.strictEqual(r.status, 302);
});

test('sin sesión, una acción POST responde 401', async () => {
  const r = await request(app).post('/tours').set(MISMO_ORIGEN).type('form').send({ nombre: 'X' });
  assert.strictEqual(r.status, 401);
});

test('/salud y /privacidad son públicas', async () => {
  assert.strictEqual((await request(app).get('/salud')).text, 'OK');
  const login = await request(app).get('/login');
  assert.strictEqual(login.status, 200);
  assert.match(login.text, /class='fondo-imagen fondo-login'/);
  const privacidad = await request(app).get('/privacidad');
  assert.strictEqual(privacidad.status, 200);
  assert.match(privacidad.text, /class='fondo-imagen fondo-privacidad'/);
});

test('las imágenes públicas se sirven desde /img', async () => {
  const logo = await request(app).get('/img/logo.png');
  assert.strictEqual(logo.status, 200);
  assert.match(logo.headers['content-type'], /^image\/png/);

  const galeria = await request(app).get('/img/gallery-muelle.jpg');
  assert.strictEqual(galeria.status, 200);
  assert.match(galeria.headers['content-type'], /^image\/jpeg/);
});

test('una contraseña incorrecta responde 401 con mensaje claro', async () => {
  const r = await entrar('mala');
  assert.strictEqual(r.status, 401);
  assert.match(r.text, /Usuario o contraseña incorrectos/);
});

test('admin / 1111 entra y ve los tours del seed', async () => {
  const r = await entrar('1111');
  assert.strictEqual(r.status, 302);
  sesion = cookieDe(r);
  const p = await request(app).get('/tours?fecha=2026-10-10').set('Cookie', sesion);
  assert.strictEqual(p.status, 200);
  assert.match(p.text, /Historias de Baquedano/);
  assert.match(p.text, /Fecha y hora/);
  assert.match(p.text, /sábado, 10 de octubre de 2026/);
  const respaldo = await request(app).get('/respaldo').set('Cookie', sesion);
  assert.strictEqual(respaldo.status, 200);
  assert.match(respaldo.text, /class='fondo-imagen fondo-respaldo'/);
  assert.doesNotMatch(respaldo.text, /Respaldo en la nube|Desactivado\. Para respaldar automáticamente/);
  assert.match(respaldo.text, /Descargar respaldo/);
  assert.match(respaldo.text, /Restaurar respaldo/);
});

test('crea buses personalizados y los muestra en un tour con varios buses', async () => {
  for (const bus of [
    { nombre: 'Bus web 10', capacidad: 10 },
    { nombre: 'Bus web 12', capacidad: 12 },
  ]) {
    const r = await request(app).post('/bus/buses').set({ ...MISMO_ORIGEN, Cookie: sesion }).type('form').send(bus);
    assert.strictEqual(r.status, 302);
  }
  const buses = db.prepare("SELECT id FROM buses WHERE nombre IN ('Bus web 10', 'Bus web 12') ORDER BY capacidad").all();
  const formulario = await request(app).get('/tours/nuevo').set('Cookie', sesion);
  assert.strictEqual(formulario.status, 200);
  assert.match(formulario.text, /name='bus_ids'/);

  const creado = await request(app).post('/tours').set({ ...MISMO_ORIGEN, Cookie: sesion }).type('form').send({
    nombre: 'Tour web varios buses', ruta: 'Baquedano', fecha: '2099-01-01',
    hora_inicio: '09:00', hora_fin: '11:00', bus_ids: buses.map((b) => b.id),
    cupos_totales: 22, minimo_requerido: 10,
  });
  assert.strictEqual(creado.status, 302);
  const tour = db.prepare("SELECT id FROM tours WHERE nombre = 'Tour web varios buses'").get();
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM tour_buses WHERE tour_id = ?').get(tour.id).n, 2);

  const paginaBus = await request(app).get(`/bus?fecha=2099-01-01&tour=${tour.id}`).set('Cookie', sesion);
  assert.strictEqual(paginaBus.status, 200);
  assert.match(paginaBus.text, /Bus web 10/);
  assert.match(paginaBus.text, /Bus web 12/);
});

test('con sesión, una dirección inexistente responde 404', async () => {
  const r = await request(app).get('/no-existe').set('Cookie', sesion);
  assert.strictEqual(r.status, 404);
  assert.match(r.text, /No encontramos esa página/);
});

test('un POST sin origen responde 403', async () => {
  const r = await request(app).post('/login').type('form').send({ usuario: 'admin', clave: '1111' });
  assert.strictEqual(r.status, 403);
});

test('cambiar la contraseña exige la actual y la vieja deja de servir', async () => {
  const nueva = { nueva: 'ClaveNueva2026', repetir: 'ClaveNueva2026' };
  const mala = await request(app).post('/notificaciones/clave').set(MISMO_ORIGEN).set('Cookie', sesion).type('form').send({ actual: 'otra', ...nueva });
  assert.strictEqual(mala.status, 400);
  assert.match(mala.text, /contraseña actual no es correcta/);

  const buena = await request(app).post('/notificaciones/clave').set(MISMO_ORIGEN).set('Cookie', sesion).type('form').send({ actual: '1111', ...nueva });
  assert.strictEqual(buena.status, 302);
  assert.strictEqual((await entrar('1111')).status, 401);
  assert.strictEqual((await entrar('ClaveNueva2026')).status, 302);
});
