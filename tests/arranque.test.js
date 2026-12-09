process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const db = require('../src/db');
const leer = (nombre) => fs.readFileSync(path.join(__dirname, '..', 'db', nombre), 'utf8');
db.exec(leer('schema.sql'));
db.exec(leer('seed.sql'));
db.exec('DROP TABLE tour_buses');

test('la app migra SQLite antes de cargar consultas de rutas', () => {
  assert.throws(() => db.prepare('SELECT * FROM tour_buses'), /no such table/);
  require('../src/app');
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM tour_buses').get().n, 4);
  assert.deepStrictEqual(db.pragma('foreign_key_check'), []);
});
