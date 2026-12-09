const fs = require('fs');
const path = require('path');
const db = require('./db');
const config = require('./config');
const leer = (nombre) => fs.readFileSync(path.join(__dirname, '..', 'db', nombre), 'utf8');
function crearTablas() {
    const hay = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tours'").get();
    if (!hay) { db.exec(leer('schema.sql')); console.log('Tablas creadas.'); }
    migrarToursMultiBus();
}
function migrarToursMultiBus() {
    const existe = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tour_buses'").get();
    if (existe) return;
    db.pragma('foreign_keys = OFF');
    try {
        db.transaction(() => db.exec(leer('migrations/001_tours_multibus.sql')))();
    } finally {
        db.pragma('foreign_keys = ON');
    }
    const errores = db.pragma('foreign_key_check');
    if (errores.length) throw new Error('La migración de buses encontró referencias inválidas.');
}
const tablaVacia = () => db.prepare('SELECT COUNT(*) AS n FROM tours').get().n === 0;
function cargarSeed() {
    if (!tablaVacia()) { console.log('Ya hay tours: no se cargó el seed.'); 
return; }
    db.exec(leer('seed.sql'));
    console.log('Datos de prueba cargados.');
}
async function preparar() {
    crearTablas();
    if (tablaVacia()) {
        let restaurada = false;
        try {
            
            restaurada = await 
require('./services/nube.service').restaurarSiVacia();
    } catch (e) {
        console.error('No se pudo restaurar desde la nube:', e.message);   // normal hasta crear nube.service.js (Fase 6)
    }
    if (!restaurada && config.CARGAR_SEED) cargarSeed();

}
require('./services/acceso.service').crearAcceso();    //crea (admin / 1111) si todavía no existe
}
// crea el acceso 
module.exports = { crearTablas, migrarToursMultiBus, cargarSeed, tablaVacia, preparar };