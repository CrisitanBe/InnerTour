// Formularios o campos con data-autosubmit se envían al cambiar (filtros, archivo)
document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-autosubmit]') && el.form) el.form.submit();
    const f = el.closest('form[data-autoguardar]');
    if (f) f.submit();
});
// Formularios con data-confirmar piden confirmación antes de enviarse
document.addEventListener('submit', (e) => {
    const msg = e.target.getAttribute('data-confirmar');
    if (msg && !window.confirm(msg)) e.preventDefault();
});
// Enlaces con data-volver vuelven a la página anterior
document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-volver]');
    if (b) { e.preventDefault(); window.history.back(); }
});