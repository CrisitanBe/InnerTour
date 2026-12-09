const fs = require('fs');
const path = require('path');

const archivos = [
  'public/css/app.css',
  'public/js/app.js',
  'src/views/partials/cabecera.ejs',
  'src/views/partials/pie.ejs',
  'src/views/partials/navegacion.ejs',
  'src/views/login.ejs',
  'src/views/privacidad.ejs',
  'src/views/personas.ejs',
  'src/views/notificaciones.ejs',
  'src/views/tours/index.ejs',
  'src/views/tours/formulario.ejs',
  'src/views/tours/asistencia.ejs',
  'src/services/tours.service.js',
  'src/services/excel.service.js',
  'src/services/notificaciones.service.js',
  'src/routes/tours.routes.js',
  'src/routes/personas.routes.js',
  'src/routes/notificaciones.routes.js',
  'db/schema.sql',
];

let salida = '';

archivos.forEach((rutaRelativa) => {
  const rutaCompleta = path.join(process.cwd(), rutaRelativa);
  salida += `====================================================================\n`;
  salida += `ARCHIVO: ${rutaRelativa}\n`;
  salida += `====================================================================\n`;

  if (fs.existsSync(rutaCompleta)) {
    salida += fs.readFileSync(rutaCompleta, 'utf8') + '\n\n';
  } else {
    salida += `[NO ENCONTRADO]\n\n`;
  }
});

fs.writeFileSync('archivos_para_revisar.txt', salida, 'utf8');
console.log('Listo: se generó archivos_para_revisar.txt');