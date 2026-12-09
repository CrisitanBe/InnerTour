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
const bs = require('../src/services/buses.service');
const ts = require('../src/services/tours.service');
const respaldo = require('../src/services/respaldo.service');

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

test('crea buses personalizados y asigna varios buses a un tour', () => {
  const bus1 = bs.crear({ nombre: 'Bus de prueba 1', capacidad: '1' });
  const bus10 = bs.crear({ nombre: 'Bus de prueba 10', capacidad: '10' });
  const bus12 = bs.crear({ nombre: 'Bus de prueba 12', capacidad: '12' });
  const bus60 = bs.crear({ nombre: 'Bus de prueba 60', capacidad: '60' });
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM asientos WHERE bus_id = ?').get(bus1).n, 1);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM asientos WHERE bus_id = ?').get(bus10).n, 10);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM asientos WHERE bus_id = ?').get(bus12).n, 12);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM asientos WHERE bus_id = ?').get(bus60).n, 60);
  assert.throws(() => bs.crear({ nombre: 'Bus de prueba 61', capacidad: '61' }), /1 y 60/);
  assert.strictEqual(db.prepare('SELECT capacidad FROM buses WHERE id = 1').get().capacidad, 32);

  const tourId = ts.crear({
    nombre: 'Tour de dos buses', ruta: 'Baquedano', fecha: '2099-01-01',
    hora_inicio: '09:00', hora_fin: '11:00', bus_ids: [bus10, bus12],
    cupos_totales: '22', minimo_requerido: '10',
  });
  assert.deepStrictEqual(ts.busesTour(tourId).map((b) => b.capacidad).sort((a, b) => a - b), [10, 12]);
  assert.strictEqual(ts.obtener(tourId).bus_capacidad, 22);
  assert.throws(() => ts.crear({
    nombre: 'Capacidad excedida', ruta: 'Baquedano', fecha: '2099-01-01',
    hora_inicio: '12:00', hora_fin: '13:00', bus_ids: [bus10, bus12],
    cupos_totales: '23', minimo_requerido: '10',
  }), /capacidad total/);
  assert.throws(() => ts.crear({
    nombre: 'Choque segundo bus', ruta: 'Baquedano', fecha: '2099-01-01',
    hora_inicio: '10:30', hora_fin: '12:00', bus_ids: [bus12],
    cupos_totales: '12', minimo_requerido: '5',
  }), /BUS_OCUPADO|otro tour en ese horario/);

  const pasajeroId = db.prepare("INSERT INTO pasajeros (nombre, correo) VALUES ('Pasajera Bus 12', 'pasajera.bus12@example.com')").run().lastInsertRowid;
  const reservaId = db.prepare('INSERT INTO reservas (tour_id, pasajero_id) VALUES (?, ?)').run(tourId, pasajeroId).lastInsertRowid;
  const asiento = db.prepare('SELECT id FROM asientos WHERE bus_id = ? ORDER BY numero LIMIT 1').get(bus12).id;
  rs.confirmarPersona(reservaId, asiento, tourId);
  assert.strictEqual(db.prepare('SELECT asiento_id FROM reservas WHERE id = ?').get(reservaId).asiento_id, asiento);
});

test('restaura relaciones tour-bus y asientos desde un respaldo', async () => {
  const tour = db.prepare("SELECT id FROM tours WHERE nombre = 'Tour de dos buses'").get();
  const ruta = await respaldo.crearArchivo();
  try {
    db.prepare('DELETE FROM tour_buses WHERE tour_id = ?').run(tour.id);
    respaldo.restaurarDesdeArchivo(ruta);
    assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM tour_buses WHERE tour_id = ?').get(tour.id).n, 2);
    assert.ok(db.prepare('SELECT asiento_id FROM reservas WHERE tour_id = ? AND asiento_id IS NOT NULL').get(tour.id));
  } finally {
    fs.unlinkSync(ruta);
  }
});
