const { crearTablas, cargarSeed } = require('../src/arranque');
crearTablas();
if (process.argv.includes('--seed')) cargarSeed();