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
 
 
// Logo: si logo.png no carga, se muestra el nombre en texto (sin recuadros rotos)
(function () {
    function revisar(img) {
        const cont = img.closest('[data-logo]');
        if (!cont) return;
        const clase = cont.classList.contains('marca') ? 'marca--sin-imagen' : 'logo--sin-imagen';
        if (img.complete && img.naturalWidth === 0) cont.classList.add(clase);
    }
    document.addEventListener('error', (e) => {
        if (e.target && e.target.tagName === 'IMG') revisar(e.target);
    }, true);
    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-logo] img').forEach(revisar);
    });
})();

// Cambia el fondo de login, privacidad y respaldo cada cinco minutos.
(function () {
    const body = document.body;
    if (!body.classList.contains('fondo-imagen')) return;

    const fondos = ['muelle', 'museo-trenes', 'oficina-aerea'];
    let indice = body.classList.contains('fondo-login') ? 0
        : body.classList.contains('fondo-privacidad') ? 1
            : body.classList.contains('fondo-respaldo') ? 2 : -1;
    if (indice < 0) return;

    window.setInterval(() => {
        const siguiente = (indice + 1) % fondos.length;
        body.classList.add('fondo-imagen--cambiando');
        window.setTimeout(() => {
            body.dataset.fondo = fondos[siguiente];
            body.classList.remove('fondo-imagen--cambiando');
            indice = siguiente;
        }, 650);
    }, 5 * 60 * 1000);
})();