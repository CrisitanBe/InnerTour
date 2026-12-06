const MESES =  ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];

const fechaCorta = (iso) => iso.split('-').reverse().join('/');          //2026-10-10 -> 10/10/2026
const fechaLarga = (iso) => {                                            //2026-10-10 -> sábado, 10 de octubre de 2026
    const [a, m, d] = iso.split('-').map(Number);
    const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
    return `${dia}, ${d} de ${MESES[m - 1]} de ${a}`;
};

const horaRango = (ini, fin) => `${ini}–${fin}`;
const hoyISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 
'America/Santiago' }).format(new Date());
const esFecha = (s) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(s)) && 
!Number.isNaN(Date.parse(s));

const horaLocal = (utc) => new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
}).format(new Date(String(utc).replace(' ', 'T') + 'Z'));

module.exports = { fechaCorta, fechaLarga, horaRango, hoyISO, esFecha, horaLocal };
