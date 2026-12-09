// Formularios o campos con data-autosubmit se envían al cambiar (filtros, archivo)
document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-autosubmit]') && el.form) el.form.submit();
    const f = el.closest('form[data-autoguardar]');
    if (f) f.submit();
});
document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.matches('[data-tour-buses] input[name="bus_ids"]')) return;
    const grupo = el.closest('[data-tour-buses]');
    const formulario = grupo.closest('form');
    const cupos = formulario.querySelector('[name="cupos_totales"]');
    const minimo = formulario.querySelector('[name="minimo_requerido"]');
    const salida = grupo.querySelector('[data-capacidad-total]');
    const anterior = Number(cupos.max);
    const valorAnterior = Number(cupos.value);
    const capacidad = [...grupo.querySelectorAll('input[name="bus_ids"]:checked')]
        .reduce((total, bus) => total + Number(bus.dataset.capacidad), 0);
    salida.textContent = String(capacidad);
    cupos.max = String(capacidad || 60);
    minimo.max = String(capacidad || 60);
    if (valorAnterior > capacidad || valorAnterior === anterior) cupos.value = String(capacidad || 1);
    if (Number(minimo.value) > Number(cupos.value)) minimo.value = cupos.value;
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