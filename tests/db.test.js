process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const db = require('../src/db');
const leer = (n) => fs.readFileSync(path.join(__dirname, '..', 'db', n), 'utf8');
db.exec(leer('schema.sql'));
db.exec(leer('seed.sql'));
const rs = require('../src/services/reservas.service');

test('el seed reproduce los mockups', () => {
  const r = db.prepare('SELECT SUM(confirmados) AS c, SUM(cupos_disponibles) AS d FROM v_tour_resumen').get();
  assert.deepStrictEqual([r.c, r.d], [72, 56]);
});

test('no permite confirmar sobre los cupos totales', () => {
  db.prepare('UPDATE tours SET cupos_totales = 16, minimo_requerido = 10 WHERE id = 3').run();
  const p = db.prepare("INSERT INTO pasajeros (nombre, correo) VALUES ('Extra Uno', 'extra1@example.com')").run().lastInsertRowid;
  assert.throws(
    () => db.prepare('INSERT INTO reservas (tour_id, pasajero_id, confirmado) VALUES (3, ?, 1)').run(p),
    /SOBREVENTA/,
  );
});

test('no permite bajar los cupos por debajo de los confirmados', () => {
  assert.throws(
    () => db.prepare('UPDATE tours SET cupos_totales = 10, minimo_requerido = 5 WHERE id = 4').run(),
    /CUPOS_MENOR_QUE_CONFIRMADOS/,
  );
});

test('no permite repetir correo', () => {
  assert.throws(
    () => db.prepare("INSERT INTO pasajeros (nombre, correo) VALUES ('Otra Ana', 'ANA.MARTINEZ@example.com')").run(),
    /UNIQUE/,
  );
});

test('no permite dos tours del mismo bus a la misma hora', () => {
  assert.throws(
    () => db.prepare(`INSERT INTO tours (nombre, ruta, fecha, hora_inicio, hora_fin, bus_id, cupos_totales, minimo_requerido)
      VALUES ('Choque', 'X', '2026-10-10', '10:00', '12:00', 1, 10, 5)`).run(),
    /BUS_OCUPADO/,
  );
});

test('los tours realizados quedan en solo lectura para las personas', () => {
  db.prepare("UPDATE tours SET estado = 'realizado' WHERE id = 4").run();
  const reserva = db.prepare('SELECT id FROM reservas WHERE tour_id = 4 LIMIT 1').get();
  assert.ok(reserva);
  assert.throws(
    () => rs.actualizarDatos(reserva.id, { nombre: 'Cambio bloqueado', correo: 'bloqueado@example.com', telefono: '' }, 4),
    /no se puede modificar/,
  );
  assert.throws(
    () => rs.eliminarPersona(reserva.id, 4),
    /no se puede modificar/,
  );
});
