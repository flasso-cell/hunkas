import { aplicar, listar, votantes, urlSegura, INSTRUMENTOS, instrumentoDe, esAcordes, ordenarTabs, urlBusqueda } from './datos.js';
import { leer, guardar } from './nube.js';

const $ = s => document.querySelector(s);
const vista = $('#vista'), ficha = $('#ficha'), aviso = $('#aviso'), botonInvitar = $('#invitar');

// ---------- Guardado en este dispositivo ----------
const mem = {
  leer(k, def) { try { return JSON.parse(localStorage.getItem('hunkas.' + k)) ?? def; } catch { return def; } },
  poner(k, v) { try { v == null ? localStorage.removeItem('hunkas.' + k) : localStorage.setItem('hunkas.' + k, JSON.stringify(v)); } catch { /* sin espacio */ } },
};
let clave = mem.leer('clave', null);
let nombre = mem.leer('nombre', null);     // quién propone desde este dispositivo
let instrumento = mem.leer('instrumento', 'guitarra'); // el último elegido en este dispositivo
if (!Object.hasOwn(INSTRUMENTOS, instrumento)) instrumento = 'guitarra';
let base = mem.leer('datos', null);       // última versión leída de GitHub
let cola = mem.leer('cola', []);          // cambios aún sin subir
const filtro = { texto: '', ver: 'todas' };
let ocupado = false, abierta = null, temporizador;

const datos = () => aplicar(base, cola);

// ---------- Ayuda para crear elementos (el texto nunca se interpreta como HTML) ----------
function el(tag, props = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list' && k !== 'form') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...hijos.flat().filter(h => h != null && h !== false));
  return n;
}

function decir(texto, accion) {
  aviso.hidden = !texto;
  aviso.replaceChildren(texto || '', ...(accion ? [' ', accion] : []));
}

const extraer = t => (t.match(/(?:github_pat_|ghp_)[A-Za-z0-9_]+/) || [])[0] || null;

// ---------- Sincronización ----------
const ERRORES = {
  'sin-red': 'Sin conexión. Tus cambios se subirán cuando vuelva.',
  clave: 'El enlace del grupo ha caducado. Pide el nuevo.',
  permiso: 'La clave del grupo no tiene permiso para leer y guardar el repertorio.',
  limite: 'GitHub pide una pausa. Se volverá a intentar en un rato.',
  servidor: 'GitHub no responde bien ahora. Se volverá a intentar.',
};

async function sincronizar() {
  if (!clave || ocupado) return;
  ocupado = true;
  try {
    if (cola.length) {
      const lote = cola.slice();
      const titulos = [...new Set(lote.filter(c => ['canciones', 'votos'].includes(c.ruta[0]) && c.ruta[1]).map(c => datos().canciones?.[c.ruta[1]]?.titulo || 'una canción'))];
      const nuevos = await guardar(clave, lote, `${nombre || 'Alguien'}: ${titulos.slice(0, 3).join(', ') || 'lista de ensayo vacía'}${titulos.length > 3 ? '…' : ''}`);
      base = nuevos;
      cola = cola.slice(lote.length);
      mem.poner('cola', cola);
    } else {
      base = (await leer(clave)).datos;
    }
    mem.poner('datos', base);
    decir('');
    pintar();
  } catch (e) {
    decir(ERRORES[e.tipo] || 'Algo ha fallado al sincronizar.',
      ['clave', 'permiso'].includes(e.tipo) && el('button', { type: 'button', className: 'plano', onclick: () => { clave = null; mem.poner('clave', null); pintar(true); } }, 'Cambiar enlace'));
    if (!base) pintar(true);
  } finally {
    ocupado = false;
    if (cola.length && aviso.hidden) programar(200);
  }
}

function programar(ms = 1200) { clearTimeout(temporizador); temporizador = setTimeout(sincronizar, ms); }

function cambiar(...cambios) {
  // Un solo cambio se pasa como (ruta, valor); varios, como objetos {ruta, valor}.
  cola.push(...(Array.isArray(cambios[0]) ? [{ ruta: cambios[0], valor: cambios[1] }] : cambios));
  mem.poner('cola', cola);
  pintar();
  programar();
}

// ---------- Pantallas ----------
function pintar(forzar) {
  botonInvitar.hidden = !clave;
  if (!clave) return pantallaEnlace();
  if (!base) { vista.replaceChildren(el('p', { className: 'vacio' }, 'Cargando el repertorio…')); return; }
  if (!$('#lista') || forzar) montarLista();
  pintarLista();
}

function pantallaEnlace() {
  if ($('#entrada')) return;
  const campo = el('input', { id: 'entrada', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  const error = el('p', { className: 'error', role: 'alert' });
  vista.replaceChildren(el('form', {
    className: 'puerta',
    onsubmit: e => {
      e.preventDefault();
      const c = extraer(campo.value);
      if (!c) { error.textContent = 'Ahí no está la clave. Copia el enlace entero que les han pasado.'; return; }
      clave = c; mem.poner('clave', c); decir(''); pintar(true); sincronizar();
    },
  },
  el('h2', {}, 'Entrar en el repertorio'),
  el('p', {}, 'Pega aquí el enlace del grupo. Solo hay que hacerlo una vez en cada móvil u ordenador.'),
  el('label', { htmlFor: 'entrada' }, 'Enlace del grupo'), campo, error,
  el('button', { type: 'submit' }, 'Entrar')));
}

const claves = Object.keys(INSTRUMENTOS);
const elegirInstrumento = (grupo, luego) => opciones(grupo, 'Quiero ver', Object.values(INSTRUMENTOS), claves.indexOf(instrumento), i => {
  instrumento = claves[i]; mem.poner('instrumento', instrumento); luego?.();
});

function montarLista() {
  vista.replaceChildren(
    el('div', { className: 'barra' },
      elegirInstrumento('instrumento-lista'),
      el('input', { type: 'search', placeholder: 'Buscar canción o artista', value: filtro.texto, 'aria-label': 'Buscar canción o artista', oninput: e => { filtro.texto = e.target.value; pintarLista(); } }),
      el('div', { id: 'filtros', role: 'group', 'aria-label': 'Qué canciones ver' })),
    el('ul', { id: 'lista' }),
    el('button', { type: 'button', id: 'reiniciar', className: 'plano', onclick: e => {
      if (e.target.dataset.seguro) { cambiar(['votos'], null); return; }
      e.target.dataset.seguro = '1'; e.target.textContent = 'Pulsa otra vez para quitar las propuestas de todos';
    } }),
    el('button', { type: 'button', className: 'plano anadir', onclick: nueva }, 'Añadir canción'));
}

// ---------- Propuestas para el próximo ensayo: votos[canción][nombre] = true ----------
function votar(id, luego) {
  if (!nombre) return pedirNombre(() => { const enFicha = abierta; votar(id, luego); enFicha ? abrir(id) : ficha.close(); }, true);
  cambiar(['votos', id, nombre], votantes(datos(), id).includes(nombre) ? null : true);
  luego?.();
}

function botonVotar(id, luego) {
  const d = datos(), n = votantes(d, id).length, mia = votantes(d, id).includes(nombre);
  return el('button', { type: 'button', className: 'votar', 'aria-pressed': String(mia), 'data-foco': 'v-' + id,
    'aria-label': `Proponer ${d.canciones[id].titulo} para el próximo ensayo${n ? `, la proponen ${n}` : ''}`, onclick: () => votar(id, luego) },
  el('span', { className: 'marca', 'aria-hidden': 'true' }), n > 1 ? `Propuesta (${n})` : n ? 'Propuesta' : luego ? 'Proponer para el próximo ensayo' : 'Proponer');
}

function botonFijar(id, luego) {
  const fija = !!datos().canciones[id]?.fija;
  return el('button', { type: 'button', className: 'fijar', 'aria-pressed': String(fija),
    onclick: () => { fija ? cambiar({ ruta: ['canciones', id, 'fija'], valor: null }, { ruta: ['canciones', id, 'orden'], valor: null }) : cambiar(['canciones', id, 'fija'], true); luego(); } }, fija ? 'Fija en el repertorio' : 'Fijar al repertorio');
}

const quienes = id => { const v = votantes(datos(), id); return v.length ? el('span', { className: 'quienes' }, v.join(', ')) : ''; };

function pedirNombre(luego, votando) {
  const miembros = Object.keys(datos().miembros || {}).sort((a, b) => a.localeCompare(b, 'es'));
  const elegir = n => {
    const igual = miembros.find(m => m.toLowerCase() === n.toLowerCase());
    nombre = igual || n; mem.poner('nombre', nombre);
    if (!igual) cambiar(['miembros', nombre], true);
    pintar(); luego();
  };
  const campo = el('input', { id: 'nombre', type: 'text', maxLength: 20, required: true, autocomplete: 'given-name' });
  ficha.replaceChildren(
    el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, '¿Quién eres?'), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
    el('p', {}, votando ? 'Para que el grupo sepa quién la propone. Solo se pregunta una vez en este dispositivo.' : 'Tus próximas propuestas irán con este nombre.'),
    el('div', { className: 'opciones' }, miembros.map(m => el('button', { type: 'button', className: 'miembro', onclick: () => elegir(m) }, m))),
    el('form', { className: 'nombre-nuevo', onsubmit: e => { e.preventDefault(); if (campo.value.trim()) elegir(campo.value.trim()); } },
      el('label', { htmlFor: 'nombre' }, miembros.length ? 'Si no estás, escribe tu nombre' : 'Tu nombre'), campo,
      el('button', { type: 'submit' }, votando ? 'Proponer' : 'Guardar')));
  if (!ficha.open) ficha.showModal();
}

const VACIAS = {
  ensayo: 'Aún no hay propuestas. En «Todas», pulsa «Proponer» en las que quieras ensayar.',
  repertorio: 'Aún no hay canciones fijas. Abre una canción y pulsa «Fijar al repertorio».',
};

// ---------- Ordenar el repertorio: arrastrando el asa, o con las flechas del teclado ----------
let arrastrando = false;

function guardarOrden() {
  const d = datos();
  const ids = [...document.querySelectorAll('#lista .cancion')].map(b => b.dataset.id);
  const nuevos = ids.map((id, i) => ({ ruta: ['canciones', id, 'orden'], valor: i + 1 })).filter(c => d.canciones[c.ruta[1]] && d.canciones[c.ruta[1]].orden !== c.valor);
  if (nuevos.length) cambiar(...nuevos); else pintarLista();
}

function asa(c) {
  const mover = (li, y) => {
    // Se mueven las vecinas y no la fila arrastrada, para no cortar el gesto táctil.
    let v;
    while ((v = li.nextElementSibling) && y > v.getBoundingClientRect().top + v.offsetHeight / 2) li.before(v);
    while ((v = li.previousElementSibling) && y < v.getBoundingClientRect().top + v.offsetHeight / 2) li.after(v);
  };
  return el('button', { type: 'button', className: 'asa', 'data-foco': 'o-' + c.id, 'aria-label': `Mover ${c.titulo}. Arrastra o usa las flechas arriba y abajo`,
    onkeydown: e => {
      const li = e.currentTarget.closest('li');
      const v = e.key === 'ArrowUp' ? li.previousElementSibling : e.key === 'ArrowDown' ? li.nextElementSibling : null;
      if (!v) return;
      e.preventDefault();
      e.key === 'ArrowUp' ? li.after(v) : li.before(v);
      guardarOrden();
    },
    onpointerdown: e => {
      if (e.button || arrastrando) return;
      e.preventDefault();
      const li = e.currentTarget.closest('li'), dedo = e.pointerId;
      let y = e.clientY;
      arrastrando = true; li.classList.add('en-mano');
      const reloj = setInterval(() => {
        const paso = y < 70 ? -12 : y > innerHeight - 70 ? 12 : 0;
        if (paso) { scrollBy(0, paso); mover(li, y); }
      }, 25);
      const mueve = ev => { if (ev.pointerId === dedo) { y = ev.clientY; mover(li, y); } };
      const suelta = ev => {
        if (ev.pointerId !== dedo) return;
        clearInterval(reloj);
        removeEventListener('pointermove', mueve); removeEventListener('pointerup', suelta); removeEventListener('pointercancel', suelta);
        arrastrando = false;
        ev.type === 'pointerup' ? guardarOrden() : pintarLista();
      };
      addEventListener('pointermove', mueve); addEventListener('pointerup', suelta); addEventListener('pointercancel', suelta);
    } }, el('span', { 'aria-hidden': 'true' }));
}

function pintarLista() {
  if (arrastrando) return;
  const d = datos();
  const foco = document.activeElement?.dataset?.foco;
  const cuantas = v => listar(d, { ver: v }).length;
  $('#filtros').replaceChildren(...[['todas', 'Todas'], ['ensayo', `Próximo ensayo (${cuantas('ensayo')})`], ['repertorio', `Repertorio (${cuantas('repertorio')})`]].map(([v, texto]) => el('button', {
    type: 'button', 'aria-pressed': String(filtro.ver === v), 'data-foco': 'f-' + v,
    onclick: () => { filtro.ver = v; pintarLista(); },
  }, texto)));

  const canciones = listar(d, filtro);
  const ordenable = filtro.ver === 'repertorio' && !filtro.texto;
  $('#lista').replaceChildren(...canciones.map(c => el('li', { className: 'tira' },
    el('button', { type: 'button', className: 'cancion', 'data-id': c.id, 'data-foco': 'c-' + c.id, onclick: () => abrir(c.id) },
      el('strong', {}, c.titulo), el('span', { className: 'artista' }, c.artista || ''), filtro.ver === 'ensayo' && quienes(c.id), c.fija && filtro.ver !== 'repertorio' && el('span', { className: 'fija' }, 'En el repertorio')),
    ordenable ? asa(c) : botonVotar(c.id))));
  $('#lista').classList.toggle('ranking', filtro.ver !== 'todas');
  $('#lista').classList.toggle('numerada', ordenable);
  if (!canciones.length) $('#lista').append(el('li', { className: 'vacio' },
    (!filtro.texto && VACIAS[filtro.ver]) || 'Ninguna canción coincide. Prueba con otra búsqueda.'));
  const r = $('#reiniciar');
  r.hidden = !(filtro.ver === 'ensayo' && cuantas('ensayo'));
  r.textContent = 'Vaciar la lista de ensayo'; delete r.dataset.seguro;
  if (foco) $(`main [data-foco="${CSS.escape(foco)}"]`)?.focus();
}

// ---------- Ficha de una canción ----------
function opciones(nombreGrupo, etiqueta, valores, actual, alCambiar) {
  return el('fieldset', {}, el('legend', {}, etiqueta), el('div', { className: 'opciones' },
    valores.map((v, i) => el('label', {}, el('input', { type: 'radio', name: nombreGrupo, checked: actual === i, onchange: () => alCambiar(i) }), el('span', {}, v)))));
}

function abrir(id) {
  const d = datos();
  if (!d.canciones[id]) return;
  const c = { id, ...d.canciones[id] };
  abierta = id;
  const nTabs = el('div', {}), nEditar = el('ul', { className: 'tabs' });
  const pintarTabs = () => {
    const todos = Object.entries(datos().canciones[id]?.tabs || {});
    const suyos = ordenarTabs(todos.map(([, t]) => ({ ...t, u: urlSegura(t.url || '') })).filter(t => t.u && instrumentoDe(t) === instrumento));
    const mejor = suyos[0];
    const enlace = (t, texto, clase) => el('a', { href: t.u, target: '_blank', rel: 'noopener noreferrer', className: clase }, texto);
    const que = INSTRUMENTOS[instrumento].toLowerCase();
    nTabs.replaceChildren(...(mejor ? [
      enlace(mejor, instrumento === 'letra' ? 'Ver letra' : esAcordes(mejor) ? `Ver acordes de ${que}` : `Ver tablatura de ${que}`, 'principal'),
      suyos.length > 1 && el('p', { className: 'otras' }, 'Otras opciones: ', suyos.filter(t => t !== mejor).map(t => enlace(t, t.nombre || new URL(t.u).hostname))),
    ] : instrumento === 'letra' && c.instrumental ? [el('p', { className: 'suave' }, 'Es instrumental: no tiene letra.')
    ] : [
      // Sin enlace guardado, el botón abre la búsqueda ya escrita.
      enlace({ u: urlBusqueda(c, instrumento) }, instrumento === 'letra' ? 'Buscar la letra' : `Buscar tablatura de ${que}`, 'principal'),
      el('p', { className: 'suave' }, 'Aún no hay enlace guardado. Si lo encuentras, cópialo y pégalo aquí abajo para que lo tengan todos.'),
    ]).filter(Boolean));
    nEditar.replaceChildren(...todos.map(([tid, t]) => el('li', {},
      el('span', {}, `${INSTRUMENTOS[instrumentoDe(t)]}: ${t.nombre || t.url}`),
      el('button', { type: 'button', className: 'plano', 'aria-label': `Quitar ${t.nombre || 'enlace'}`, onclick: () => { cambiar(['canciones', id, 'tabs', tid], null); pintarTabs(); } }, 'Quitar'))));
  };
  pintarTabs();

  const url = el('input', { id: 't-url', type: 'text', inputMode: 'url', autocapitalize: 'off', placeholder: 'https://…' });
  const nom = el('input', { id: 't-nom', type: 'text', maxLength: 60, placeholder: 'Tablatura, acordes, solo…' });
  const error = el('p', { className: 'error', role: 'alert' });
  const marca = el('div', {});
  const pintarMarca = () => marca.replaceChildren(botonVotar(id, () => { if (!marca.isConnected) return; pintarMarca(); marca.firstChild.focus(); }), quienes(id), botonFijar(id, () => { pintarMarca(); marca.lastChild.focus(); }));
  pintarMarca();

  ficha.replaceChildren(...[
    el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, c.titulo), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
    c.artista && el('p', { className: 'de' }, c.artista),
    elegirInstrumento('instrumento', () => { pintarTabs(); $('.barra').firstChild.querySelectorAll('input')[claves.indexOf(instrumento)].checked = true; }), nTabs,
    marca,
    el('details', { open: !Object.keys(c.tabs || {}).length }, el('summary', {}, 'Añadir o quitar enlaces'), nEditar,
    el('form', { className: 'nuevo-tab', onsubmit: e => {
      e.preventDefault();
      const u = urlSegura(url.value);
      if (!url.value.trim() || !u) { error.textContent = 'Ese enlace no es válido. Copia la dirección completa de la página.'; return; }
      error.textContent = '';
      cambiar(['canciones', id, 'tabs', crypto.randomUUID().slice(0, 8)], { nombre: nom.value.trim() || new URL(u).hostname, url: u, instrumento });
      url.value = nom.value = ''; pintarTabs();
    } },
    el('div', { className: 'campo' }, el('label', { htmlFor: 't-url' }, 'Enlace'), url),
    el('div', { className: 'campo' }, el('label', { htmlFor: 't-nom' }, 'Qué es'), nom),
    el('button', { type: 'submit' }, 'Añadir enlace'), error, el('p', { className: 'suave' }, 'Se añade a lo que tengas elegido arriba: guitarra, bajo, batería o letra.')),
    el('button', { type: 'button', className: 'plano borrar', onclick: e => {
      if (e.target.dataset.seguro) { ficha.close(); cambiar(['canciones', id], null); }
      else { e.target.dataset.seguro = '1'; e.target.textContent = 'Pulsa otra vez para borrarla para todos'; }
    } }, 'Borrar canción'))].filter(Boolean));
  if (!ficha.open) ficha.showModal();
  ficha.scrollTop = 0;
}

function nueva() {
  const campo = el('input', { id: 'n-titulo', type: 'text', maxLength: 80, required: true });
  const artista = el('input', { id: 'n-artista', type: 'text', maxLength: 80 });
  ficha.replaceChildren(el('form', { onsubmit: e => {
    e.preventDefault();
    const t = campo.value.trim();
    if (!t) return;
    const id = 'x' + crypto.randomUUID().slice(0, 8);
    cambiar(['canciones', id], { titulo: t, ...(artista.value.trim() && { artista: artista.value.trim() }) });
    abrir(id);
  } },
  el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, 'Añadir canción'), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
  el('div', { className: 'campos' },
    el('div', { className: 'campo' }, el('label', { htmlFor: 'n-titulo' }, 'Título'), campo),
    el('div', { className: 'campo' }, el('label', { htmlFor: 'n-artista' }, 'Artista o versión'), artista)),
  el('button', { type: 'submit' }, 'Añadir')));
  ficha.showModal(); campo.focus();
}

function invitar() {
  const enlace = `${location.origin}${location.pathname}#clave=${clave}`;
  const estado = el('p', { role: 'status' });
  const cambiarNombre = el('button', { type: 'button', className: 'plano', onclick: () => pedirNombre(() => ficha.close()) }, 'Cambiar');
  ficha.replaceChildren(
    el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, 'Invitar al grupo'), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
    el('p', {}, 'Con el enlace del grupo cualquiera puede ver y cambiar el repertorio. Pásalo solo a los del grupo.'),
    el('div', { className: 'acciones' },
      el('button', { type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(enlace); estado.textContent = 'Enlace copiado.'; }
        catch { estado.replaceChildren('Cópialo a mano: ', el('code', {}, enlace)); }
      } }, 'Copiar enlace del grupo')),
    estado,
    ...(nombre ? [el('p', {}, `En este dispositivo propone ${nombre}. `, cambiarNombre)] : []));
  ficha.showModal();
}

// ---------- Arranque ----------
botonInvitar.addEventListener('click', invitar);
ficha.addEventListener('close', () => {
  const id = abierta; abierta = null;
  if (id) $(`#lista [data-id="${CSS.escape(id)}"]`)?.focus();
});
ficha.addEventListener('click', e => { if (e.target === ficha) ficha.close(); });

function leerEnlace() {
  if (!location.hash.includes('clave=')) return;
  const c = extraer(location.hash);
  history.replaceState(null, '', location.pathname);
  if (c) { clave = c; mem.poner('clave', c); }
}
leerEnlace();
addEventListener('hashchange', () => { leerEnlace(); pintar(); sincronizar(); });
addEventListener('online', sincronizar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
setInterval(() => { if (!document.hidden) sincronizar(); }, 30000);
pintar();
sincronizar();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
