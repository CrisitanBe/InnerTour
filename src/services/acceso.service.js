const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { ErrorNegocio } = require('../middleware/errores');

const USUARIO = 'admin';
const CLAVE_INICIAL = '1111';
const COOKIE = 'innertour_sesion';
const DURACION = 8 * 60 * 60 * 1000;                  // la sesión dura 8 horas

// ---- Contraseña: hash scrypt con sal; nunca se guarda en texto ----
function hashear(clave) {
  const sal = crypto.randomBytes(16).toString('hex');
  return `scrypt$${sal}$${crypto.scryptSync(String(clave), sal, 32).toString('hex')}`;
}

function verificar(clave, guardado) {
  const [tipo, sal, hash] = String(guardado).split('$');
  if (tipo !== 'scrypt' || !sal || !hash) return false;
  const calculado = crypto.scryptSync(String(clave), sal, 32);
  const esperado = Buffer.from(hash, 'hex');
  return calculado.length === esperado.length && crypto.timingSafeEqual(calculado, esperado);
}

const fila = () => db.prepare('SELECT clave_hash, cambiada FROM acceso WHERE id = 1').get();
const claveCambiada = () => Boolean(fila() && fila().cambiada);

// Crea el acceso la primera vez: admin / 1111, y deja una notificación que pide cambiar la clave
function crearAcceso() {
  if (fila()) return;
  db.prepare('INSERT INTO acceso (id, clave_hash, cambiada) VALUES (1, ?, 0)').run(hashear(CLAVE_INICIAL));
  require('./notificaciones.service').crear({
    categoria: 'sistema', tipo: 'sistema', titulo: 'Cambia la contraseña predeterminada', clave: 'clave_predeterminada',
    mensaje: 'El acceso usa la contraseña predeterminada. Cámbiala en esta pantalla, en «Seguridad de la cuenta».',
  });
}

function credencialesValidas(usuario, clave) {
  const f = fila();
  const claveOk = f ? verificar(clave, f.clave_hash) : false;       // la clave siempre se verifica, para igualar tiempos
  return String(usuario || '').trim().toLowerCase() === USUARIO && claveOk;
}

// Cambio de contraseña: exige la anterior
function cambiarClave(actual, nueva, repetir) {
  const f = fila();
  if (!f || !verificar(actual, f.clave_hash)) throw new ErrorNegocio('La contraseña actual no es correcta.');
  const n = String(nueva || '');
  if (n.length < 8) throw new ErrorNegocio('La nueva contraseña debe tener al menos 8 caracteres.');
  if (n.length > 100) throw new ErrorNegocio('La nueva contraseña es demasiado larga (máximo 100 caracteres).');
  if (n !== String(repetir || '')) throw new ErrorNegocio('La nueva contraseña y su repetición no coinciden.');
  if (verificar(n, f.clave_hash) || n === CLAVE_INICIAL) throw new ErrorNegocio('Elige una contraseña distinta de la actual y de la predeterminada.');
  db.prepare('UPDATE acceso SET clave_hash = ?, cambiada = 1 WHERE id = 1').run(hashear(n));
  db.prepare("UPDATE notificaciones SET leida = 1 WHERE clave_unica = 'clave_predeterminada'").run();
}

// ---- Sesión: cookie firmada (HMAC). Al cambiar la contraseña, las sesiones anteriores dejan de valer ----
const version = () => {
  const f = fila();
  return f ? crypto.createHash('sha256').update(f.clave_hash).digest('hex').slice(0, 16) : 'x';
};
const firmar = (texto) => crypto.createHmac('sha256', config.SESSION_SECRET).update(texto).digest('hex');

function crearToken() {
  const datos = Buffer.from(JSON.stringify({ exp: Date.now() + DURACION, v: version() })).toString('base64url');
  return `${datos}.${firmar(datos)}`;
}

function tokenValido(token) {
  const [datos, firma] = String(token || '').split('.');
  if (!datos || !firma) return false;
  const esperada = Buffer.from(firmar(datos));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !crypto.timingSafeEqual(esperada, recibida)) return false;
  try {
    const d = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
    return d.exp > Date.now() && d.v === version();
  } catch (e) { return false; }
}

function leerCookie(req, nombre) {
  for (const par of (req.get('cookie') || '').split(';')) {
    const i = par.indexOf('=');
    if (i > -1 && par.slice(0, i).trim() === nombre) {
      try { return decodeURIComponent(par.slice(i + 1).trim()); } catch (e) { return ''; }
    }
  }
  return '';
}

const ponerCookie = (res, token) => res.cookie(COOKIE, token, {
  httpOnly: true, sameSite: 'lax', secure: config.NODE_ENV === 'production', maxAge: DURACION, path: '/',
});
const borrarCookie = (res) => res.clearCookie(COOKIE, { path: '/' });
const haySesion = (req) => tokenValido(leerCookie(req, COOKIE));

module.exports = { COOKIE, crearAcceso, claveCambiada, credencialesValidas, cambiarClave, crearToken, tokenValido,
  leerCookie, ponerCookie, borrarCookie, haySesion };