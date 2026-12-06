require('dotenv').config();
const e = process.env;

const config = {
    PORT: Number(e.PORT || 3000),
    NODE_ENV: e.NODE_ENV || 'development',
    DB_PATH: e.DB_PATH || './data/innertour.db',
    SESSION_SECRET: e.SESSION_SECRET || (e.NODE_ENV === 'production' ? '' : 'solo-para-desarrollo-local'),
    ALERTA_DIAS_ANTES: Number(e.ALERTA_DIAS_ANTES || 5),
    CARGAR_SEED: e.CARGAR_SEED === '1',
    GITHUB_TOKEN: e.GITHUB_TOKEN || '',
    GITHUB_REPO: e.GITHUB_REPO || '',
    GITHUB_RUTA: e.GITHUB_RUTA || 'respaldo/innertour.db',
    MAX_EXCEL_MB: 10,
};
if (config.NODE_ENV === 'production' && !config.SESSION_SECRET) {
    throw new Error('Falta la variable SESSION_SECRET (guía, sección 4.3).');
}
module.exports = config;