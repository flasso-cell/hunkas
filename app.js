import { aplicar, listar, votantes, urlSegura, INSTRUMENTOS, instrumentoDe, esAcordes, ordenarTabs, urlBusqueda, enlacesEscuchar, reproductor, notasDe, estado, sugerir, POR_ENSAYO } from './datos.js';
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
let refrescarNotas = null;                // repinta las notas de la ficha abierta
const borradores = {};                    // notas a medio escribir, por canción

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
      const titulos = [...new Set(lote.filter(c => ['canciones', 'votos', 'notas'].includes(c.ruta[0]) && c.ruta[1]).map(c => datos().canciones?.[c.ruta[1]]?.titulo || 'una canción'))];
      const nuevos = await guardar(clave, lote, `${nombre || 'Alguien'}: ${titulos.slice(0, 3).join(', ') || 'cambios'}${titulos.length > 3 ? '…' : ''}`);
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
  const lista = $('#lista-spotify'), url = clave && base?.listaSpotify;
  lista.hidden = !/^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]+$/.test(url || '');
  if (!lista.hidden) lista.href = url;
  if (!clave) return pantallaEnlace();
  if (!base) { vista.replaceChildren(el('p', { className: 'vacio' }, 'Cargando el repertorio…')); return; }
  if (!$('#lista') || forzar) montarLista();
  pintarLista();
  refrescarNotas?.();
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
    el('button', { type: 'button', id: 'preparar', onclick: prepararEnsayo }, 'Preparar ensayo'),
    el('ul', { id: 'lista' }));
}

// ---------- Propuestas: votos[canción][nombre] = true ----------
function votar(id, luego) {
  if (!nombre) return pedirNombre(() => { const enFicha = abierta; votar(id, luego); enFicha ? abrir(id) : ficha.close(); }, 'propuesta');
  cambiar(['votos', id, nombre], votantes(datos(), id).includes(nombre) ? null : true);
  luego?.();
}

function botonVotar(id, luego) {
  const d = datos(), n = votantes(d, id).length, mia = votantes(d, id).includes(nombre);
  return el('button', { type: 'button', className: 'votar', 'aria-pressed': String(mia), 'data-foco': 'v-' + id,
    'aria-label': `Proponer ${d.canciones[id].titulo}${n ? `, la proponen ${n}` : ''}`, onclick: () => votar(id, luego) },
  el('span', { className: 'marca', 'aria-hidden': 'true' }), n > 1 ? `Propuesta (${n})` : n ? 'Propuesta' : 'Proponer');
}

function botonFijar(id, luego) {
  const fija = !!datos().canciones[id]?.fija;
  return el('button', { type: 'button', className: 'fijar', 'aria-pressed': String(fija), 'data-foco': 'r-' + id, 'aria-label': luego ? null : `Pasar ${datos().canciones[id].titulo} al repertorio`,
    onclick: () => { fija ? cambiar({ ruta: ['canciones', id, 'fija'], valor: null }, { ruta: ['canciones', id, 'orden'], valor: null }) : cambiar(['canciones', id, 'fija'], true); luego?.(); } }, fija ? 'Fija en el repertorio' : luego ? 'Fijar al repertorio' : 'Al repertorio');
}

const LUGAR = { ensayo: 'En el cuarto de ensayo', repertorio: 'En el repertorio' };
const lugar = id => { const e = estado(datos(), id); return LUGAR[e] && el('span', { className: 'lugar ' + e }, LUGAR[e]); };

// ---------- Preparar el ensayo: canciones[id].ensayo = true ----------
function prepararEnsayo() {
  refrescarNotas = null;
  const d = datos(), hay = listar(d, { ver: 'ensayo' }).length, propuestas = listar(d, { ver: 'propuestas' });
  const marcadas = new Set(sugerir(d));
  const guardar = el('button', { type: 'submit' });
  const contar = () => { guardar.textContent = `Añadir al ensayo (${marcadas.size})`; guardar.disabled = !marcadas.size; };
  contar();
  const texto = !hay ? `Están marcadas las más votadas, hasta ${POR_ENSAYO}.`
    : `Ya hay ${hay} en el cuarto de ensayo. ${marcadas.size ? `Están marcadas las más votadas para llegar a ${POR_ENSAYO}.` : 'Marquen las que quieran añadir.'}`;
  ficha.replaceChildren(
    el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, 'Preparar ensayo'), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
    el('p', {}, `${texto} Las que no entren siguen en Propuestas con sus votos.`),
    el('form', { onsubmit: e => {
      e.preventDefault();
      const ahora = datos();
      const cambios = [...marcadas].filter(id => estado(ahora, id) === 'propuestas').map(id => ({ ruta: ['canciones', id, 'ensayo'], valor: true }));
      filtro.ver = 'ensayo'; filtro.texto = ''; $('.barra [type=search]').value = '';
      if (cambios.length) cambiar(...cambios); else pintarLista();
      ficha.close(); scrollTo(0, 0);
    } }, el('fieldset', { className: 'elegir' }, el('legend', {}, 'Propuestas'), propuestas.map(c => el('label', {},
      el('input', { type: 'checkbox', value: c.id, checked: marcadas.has(c.id), onchange: e => { marcadas[e.target.checked ? 'add' : 'delete'](c.id); contar(); } }),
      el('span', {}, el('strong', {}, c.titulo), quienes(c.id))))), el('div', { className: 'pie' }, guardar)));
  ficha.showModal();
  ficha.scrollTop = 0;
}

// Descartar saca la canción del ensayo y borra sus votos, para que no vuelva a salir sugerida. Pide una segunda pulsación.
function botonDescartar(id, luego) {
  return el('button', { type: 'button', className: 'plano descartar', 'data-foco': 'd-' + id, 'aria-label': luego ? null : `Descartar ${datos().canciones[id].titulo}`, onclick: e => {
    const b = e.currentTarget;
    if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = '¿Seguro?'; b.removeAttribute('aria-label'); return; }
    cambiar({ ruta: ['canciones', id, 'ensayo'], valor: null }, { ruta: ['votos', id], valor: null });
    luego?.();
  } }, 'Descartar');
}

const quienes = id => { const v = votantes(datos(), id); return v.length ? el('span', { className: 'quienes' }, v.join(', ')) : ''; };

function pedirNombre(luego, motivo) {
  refrescarNotas = null;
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
    el('p', {}, motivo ? `Para que el grupo sepa quién ${motivo === 'nota' ? 'escribe la nota' : 'la propone'}. Solo se pregunta una vez en este dispositivo.` : 'Tus próximas propuestas y notas irán con este nombre.'),
    el('div', { className: 'opciones' }, miembros.map(m => el('button', { type: 'button', className: 'miembro', onclick: () => elegir(m) }, m))),
    el('form', { className: 'nombre-nuevo', onsubmit: e => { e.preventDefault(); if (campo.value.trim()) elegir(campo.value.trim()); } },
      el('label', { htmlFor: 'nombre' }, miembros.length ? 'Si no estás, escribe tu nombre' : 'Tu nombre'), campo,
      el('button', { type: 'submit' }, motivo === 'propuesta' ? 'Proponer' : 'Guardar')));
  if (!ficha.open) ficha.showModal();
}

// ---------- Notas: notas[canción][idNota] = {autor, texto, fecha} ----------
const cuando = f => new Date(f).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function anotar(id, texto) {
  if (!nombre) return pedirNombre(() => { anotar(id, texto); abrir(id); }, 'nota');
  delete borradores[id];
  const fecha = new Date().toISOString();
  cambiar(['notas', id, Date.now().toString(36) + Math.random().toString(36).slice(2, 7)], { autor: nombre, texto, fecha });
}

function seccionNotas(id) {
  const lista = el('ul', {});
  let visto;
  refrescarNotas = () => {
    const notas = notasDe(datos(), id), ahora = JSON.stringify(notas);
    if (ahora === visto) return;
    visto = ahora;
    lista.replaceChildren(...notas.map(n => el('li', {},
      el('p', { className: 'firma' }, el('strong', {}, n.autor), ' ', el('time', { dateTime: n.fecha }, cuando(n.fecha))),
      el('p', { className: 'texto' }, n.texto))));
  };
  refrescarNotas();
  const campo = el('textarea', { id: 'nota', rows: 2, maxLength: 1000, value: borradores[id] || '', oninput: () => { borradores[id] = campo.value; } });
  return el('section', { className: 'notas', 'aria-labelledby': 'notas-titulo' },
    el('h3', { id: 'notas-titulo' }, 'Notas'),
    el('form', { onsubmit: e => {
      e.preventDefault();
      const texto = campo.value.trim();
      if (!texto) { campo.focus(); return; }
      anotar(id, texto);
      if (campo.isConnected) campo.value = '';
    } }, el('label', { htmlFor: 'nota' }, 'Escribe una nota para el grupo'), campo, el('button', { type: 'submit' }, 'Guardar nota')),
    lista);
}

const VACIAS = {
  ensayo: 'Aún no hay ensayo preparado. Pulsa «Preparar ensayo» para elegir las canciones entre las propuestas.',
  propuestas: 'No hay propuestas. En «Todas», pulsa «Proponer» en las que quieras ensayar.',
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
  $('#filtros').replaceChildren(...[['todas', 'Todas'], ['propuestas', 'Propuestas'], ['ensayo', 'Ensayo'], ['repertorio', 'Repertorio']].map(([v, texto]) => el('button', {
    type: 'button', 'aria-pressed': String(filtro.ver === v), 'data-foco': 'f-' + v,
    onclick: () => { filtro.ver = v; pintarLista(); },
  }, texto, v !== 'todas' && el('span', {}, ` ${cuantas(v)}`))));

  const canciones = listar(d, filtro);
  const ordenable = filtro.ver === 'repertorio' && !filtro.texto;
  $('#lista').replaceChildren(...canciones.map(c => el('li', { className: 'tira' },
    el('button', { type: 'button', className: 'cancion', 'data-id': c.id, 'data-foco': 'c-' + c.id, onclick: () => abrir(c.id) },
      el('strong', {}, c.titulo), el('span', { className: 'artista' }, c.artista || ''), filtro.ver === 'propuestas' && quienes(c.id), filtro.ver === 'todas' && lugar(c.id)),
    ordenable ? asa(c) : filtro.ver === 'ensayo' ? el('div', { className: 'salidas' }, botonFijar(c.id), botonDescartar(c.id)) : !LUGAR[estado(d, c.id)] && botonVotar(c.id))));
  $('#lista').classList.toggle('ranking', filtro.ver !== 'todas');
  $('#lista').classList.toggle('numerada', ordenable);
  if (!canciones.length) $('#lista').append(el('li', { className: 'vacio' },
    (!filtro.texto && VACIAS[filtro.ver]) || 'Ninguna canción coincide. Prueba con otra búsqueda.'));
  $('#preparar').hidden = !(filtro.ver === 'propuestas' || filtro.ver === 'ensayo') || !cuantas('propuestas');
  if (foco) ($(`main [data-foco="${CSS.escape(foco)}"]`) || $(`[data-foco=f-${filtro.ver}]`)).focus();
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
  const nTabs = el('div', {});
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
      el('p', { className: 'suave' }, 'Aún no tenemos el enlace directo.'),
    ]).filter(Boolean));
  };
  pintarTabs();

  const marca = el('div', {});
  const pintarMarca = () => marca.replaceChildren(lugar(id) || botonVotar(id, () => { if (!marca.isConnected) return; pintarMarca(); marca.firstChild.focus(); }), quienes(id), botonFijar(id, () => { pintarMarca(); marca.querySelector('.fijar').focus(); }),
    ...(estado(datos(), id) === 'ensayo' ? [botonDescartar(id, () => { pintarMarca(); marca.firstChild.focus(); })] : []));
  pintarMarca();

  ficha.replaceChildren(...[
    el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, c.titulo), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
    c.artista && el('p', { className: 'de' }, c.artista),
    elegirInstrumento('instrumento', () => { pintarTabs(); $('.barra').firstChild.querySelectorAll('input')[claves.indexOf(instrumento)].checked = true; }), nTabs,
    el('div', { className: 'escuchar' }, enlacesEscuchar(c).flatMap(s => {
      const r = navigator.onLine && reproductor(s.url);
      return [
        r && el('iframe', { className: r.tipo, src: r.src, title: `Reproductor: ${c.titulo}`, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', referrerPolicy: 'strict-origin-when-cross-origin' }),
        el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', className: r ? 'fuera' : '' }, s.texto),
      ].filter(Boolean);
    })),
    marca,
    seccionNotas(id),
  ].filter(Boolean));
  if (!ficha.open) ficha.showModal();
  ficha.scrollTop = 0;
}

function invitar() {
  refrescarNotas = null;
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
  const id = abierta; abierta = null; refrescarNotas = null;
  ficha.querySelectorAll('iframe').forEach(f => f.remove()); // deja de sonar al cerrar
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
