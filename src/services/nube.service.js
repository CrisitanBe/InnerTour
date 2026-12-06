const fs = require('fs');
const config = require('../config');
const respaldo = require('./respaldo.service');

const activa = Boolean(config.GITHUB_TOKEN && config.GITHUB_REPO);
const rutaApi = encodeURIComponent(config.GITHUB_RUTA).replace(/%2F/g, '/');
const URL_API = `https://api.github.com/repos/${config.GITHUB_REPO}/contents/${rutaApi}`;
const cabeceras = (extra = {}) => ({
  Authorization: `Bearer ${config.GITHUB_TOKEN}`,
  'User-Agent': 'innertour',
  'X-GitHub-Api-Version': '2022-11-28',
  ...extra,
});

let temporizador = null;
let estado = { ok: null, cuando: null, error: null };

async function subir() {
  if (!activa) return;
  const archivo = await respaldo.crearArchivo();
  try {
    const contenido = fs.readFileSync(archivo).toString('base64');
    const previo = await fetch(URL_API, { headers: cabeceras() });
    const sha = previo.ok ? (await previo.json()).sha : undefined;
    const r = await fetch(URL_API, {
      method: 'PUT',
      headers: cabeceras({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ message: `Respaldo ${new Date().toISOString()}`, content: contenido, sha }),
    });
    if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
    estado = { ok: true, cuando: new Date(), error: null };
  } catch (e) {
    estado = { ok: false, cuando: new Date(), error: e.message };
    console.error('Respaldo en la nube falló:', e.message);
  } finally {
    fs.unlink(archivo, () => {});
  }
}

function programarSubida() {
  if (!activa) return;
  clearTimeout(temporizador);
  temporizador = setTimeout(subir, 60 * 1000);
}

async function restaurarSiVacia() {
  if (!activa || !respaldo.tablaVacia()) return false;
  const r = await fetch(URL_API, { headers: cabeceras({ Accept: 'application/vnd.github.raw+json' }) });
  if (!r.ok) {
    console.log('No hay respaldo en la nube para restaurar.');
    return false;
  }
  respaldo.restaurarDesdeBuffer(Buffer.from(await r.arrayBuffer()));
  console.log('Datos restaurados desde el respaldo en la nube.');
  return true;
}

module.exports = { activa, estado: () => estado, subir, programarSubida, restaurarSiVacia };
