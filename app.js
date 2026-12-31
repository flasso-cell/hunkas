import { aplicar, ESTADOS, NIVELES, listar, urlSegura, INSTRUMENTOS, instrumentoDe, esAcordes } from './datos.js';
import { leer, guardar } from './nube.js';

const $ = s => document.querySelector(s);
const vista = $('#vista'), ficha = $('#ficha'), aviso = $('#aviso'), botonYo = $('#yo');

// ---------- Guardado en este dispositivo ----------
const mem = {
  leer(k, def) { try { return JSON.parse(localStorage.getItem('hunkas.' + k)) ?? def; } catch { return def; } },
  poner(k, v) { try { v == null ? localStorage.removeItem('hunkas.' + k) : localStorage.setItem('hunkas.' + k, JSON.stringify(v)); } catch { /* sin espacio */ } },
};
let clave = mem.leer('clave', null);
let nombre = mem.leer('nombre', null);
let instrumento = mem.leer('instrumento', 'guitarra'); // el último elegido en este dispositivo
if (!Object.hasOwn(INSTRUMENTOS, instrumento)) instrumento = 'guitarra';
let base = mem.leer('datos', null);       // última versión leída de GitHub
let cola = mem.leer('cola', []);          // cambios aún sin subir
const filtro = { texto: '', estado: '' };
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
  if (!clave || !nombre || ocupado) return;
  ocupado = true;
  try {
    if (cola.length) {
      const lote = cola.slice();
      const titulos = [...new Set(lote.filter(c => c.ruta[0] === 'canciones').map(c => datos().canciones?.[c.ruta[1]]?.titulo || 'una canción'))];
      const nuevos = await guardar(clave, lote, `${nombre}: ${titulos.slice(0, 3).join(', ') || 'se une al grupo'}${titulos.length > 3 ? '…' : ''}`);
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

function cambiar(ruta, valor) {
  cola.push({ ruta, valor });
  mem.poner('cola', cola);
  pintar();
  programar();
}

// ---------- Pantallas ----------
function pintar(forzar) {
  botonYo.hidden = !(clave && nombre);
  botonYo.textContent = nombre || '';
  if (!clave) return pantallaEnlace();
  if (!nombre) return pantallaNombre();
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
      if (!c) { error.textContent = 'Ahí no está la clave. Copia el enlace entero que os han pasado.'; return; }
      clave = c; mem.poner('clave', c); decir(''); pintar(true); sincronizar();
    },
  },
  el('h2', {}, 'Entrar en el repertorio'),
  el('p', {}, 'Pega aquí el enlace del grupo. Solo hay que hacerlo una vez en cada móvil u ordenador.'),
  el('label', { htmlFor: 'entrada' }, 'Enlace del grupo'), campo, error,
  el('button', { type: 'submit' }, 'Entrar')));
}

function pantallaNombre() {
  const campo = el('input', { id: 'nombre', type: 'text', maxLength: 20, required: true, autocomplete: 'given-name', value: nombre || '' });
  vista.replaceChildren(el('form', {
    className: 'puerta',
    onsubmit: e => {
      e.preventDefault();
      const n = campo.value.trim();
      if (!n) return;
      nombre = n; mem.poner('nombre', n);
      base ? cambiar(['miembros', n], true) : (cola.push({ ruta: ['miembros', n], valor: true }), mem.poner('cola', cola));
      pintar(true); sincronizar();
    },
  },
  el('h2', {}, '¿Quién eres?'),
  el('p', {}, 'Así el grupo sabe quién se sabe cada canción. Escribe siempre el mismo nombre.'),
  el('label', { htmlFor: 'nombre' }, 'Tu nombre'), campo,
  el('button', { type: 'submit' }, 'Ver el repertorio')));
  campo.focus();
}

const claves = Object.keys(INSTRUMENTOS);
const elegirInstrumento = (grupo, luego) => opciones(grupo, 'Mi instrumento', Object.values(INSTRUMENTOS), claves.indexOf(instrumento), i => {
  instrumento = claves[i]; mem.poner('instrumento', instrumento); luego?.();
});

function montarLista() {
  vista.replaceChildren(
    el('div', { className: 'barra' },
      elegirInstrumento('instrumento-lista'),
      el('input', { type: 'search', placeholder: 'Buscar canción', value: filtro.texto, 'aria-label': 'Buscar canción', oninput: e => { filtro.texto = e.target.value; pintarLista(); } }),
      el('div', { id: 'filtros', role: 'group', 'aria-label': 'Filtrar por estado' })),
    el('ul', { id: 'lista' }),
    el('button', { type: 'button', className: 'plano anadir', onclick: nueva }, 'Añadir canción'));
}

function pintarLista() {
  const d = datos();
  // Los filtros solo aparecen cuando el grupo ya ha empezado a marcar canciones.
  const usados = ESTADOS.slice(1).filter(e => listar(d, { estado: e }).length);
  if (filtro.estado && !usados.includes(filtro.estado)) filtro.estado = '';
  $('#filtros').hidden = !usados.length;
  $('#filtros').replaceChildren(...['', ...usados].map(e => el('button', {
    type: 'button', 'aria-pressed': String(filtro.estado === e), 'data-estado': e,
    onclick: () => { filtro.estado = e; pintarLista(); $(`#filtros [data-estado="${e}"]`).focus(); },
  }, e || 'Todas')));

  const canciones = listar(d, filtro);
  const foco = document.activeElement?.dataset?.id;
  $('#lista').replaceChildren(...canciones.map(c => {
    const estado = c.estado || ESTADOS[0];
    return el('li', {}, el('button', { type: 'button', className: 'tira', 'data-id': c.id, 'data-estado': estado, onclick: () => abrir(c.id) },
      el('strong', {}, c.titulo),
      el('span', { className: 'artista' }, c.artista || ''),
      estado !== ESTADOS[0] && el('span', { className: 'estado' }, estado)));
  }));
  if (!canciones.length) $('#lista').append(el('li', { className: 'vacio' }, 'Ninguna canción coincide. Prueba con otra búsqueda.'));
  if (foco) $(`#lista [data-id="${CSS.escape(foco)}"]`)?.focus();
}

// ---------- Ficha de una canción ----------
function campoTexto(c, campo, etiqueta, extra = {}) {
  const id = 'c-' + campo;
  const n = el(extra.largo ? 'textarea' : 'input', { id, value: c[campo] || '', maxLength: extra.max || 80, rows: extra.largo ? 3 : null, placeholder: extra.ej || '',
    onchange: e => {
      const v = e.target.value.trim();
      if (campo === 'titulo' && !v) { e.target.value = c.titulo; return; }
      cambiar(['canciones', c.id, campo], v || null);
    } });
  return el('div', { className: 'campo' + (extra.largo || extra.ancho ? ' ancho' : '') }, el('label', { htmlFor: id }, etiqueta), n);
}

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
    const suyos = todos.map(([, t]) => ({ ...t, u: urlSegura(t.url || '') })).filter(t => t.u && instrumentoDe(t) === instrumento);
    const mejor = suyos.find(t => !esAcordes(t)) || suyos[0];
    const enlace = (t, texto, clase) => el('a', { href: t.u, target: '_blank', rel: 'noopener noreferrer', className: clase }, texto);
    const que = INSTRUMENTOS[instrumento].toLowerCase();
    nTabs.replaceChildren(...(mejor ? [
      enlace(mejor, esAcordes(mejor) ? `Ver acordes de ${que}` : `Ver tablatura de ${que}`, 'principal'),
      suyos.length > 1 && el('p', { className: 'otras' }, 'Otras opciones: ', suyos.filter(t => t !== mejor).map(t => enlace(t, t.nombre || new URL(t.u).hostname))),
    ] : [el('p', { className: 'suave' }, `Todavía no hay tablatura de ${que} para esta canción.`)]).filter(Boolean));
    nEditar.replaceChildren(...todos.map(([tid, t]) => el('li', {},
      el('span', {}, `${INSTRUMENTOS[instrumentoDe(t)]}: ${t.nombre || t.url}`),
      el('button', { type: 'button', className: 'plano', 'aria-label': `Quitar ${t.nombre || 'enlace'}`, onclick: () => { cambiar(['canciones', id, 'tabs', tid], null); pintarTabs(); } }, 'Quitar'))));
  };
  pintarTabs();

  const url = el('input', { id: 't-url', type: 'text', inputMode: 'url', autocapitalize: 'off', placeholder: 'https://…' });
  const nom = el('input', { id: 't-nom', type: 'text', maxLength: 60, placeholder: 'Tablatura, acordes, solo…' });
  const error = el('p', { className: 'error', role: 'alert' });
  const otros = Object.keys(d.miembros || {}).filter(g => g !== nombre);

  ficha.replaceChildren(...[
    el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, c.titulo), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
    c.artista && el('p', { className: 'de' }, c.artista),
    elegirInstrumento('instrumento', () => { pintarTabs(); $('.barra').firstChild.querySelectorAll('input')[claves.indexOf(instrumento)].checked = true; }), nTabs,
    (c.tono || c.voz) && el('p', {}, [c.tono && `Tono: ${c.tono}`, c.voz && `Voz: ${c.voz}`].filter(Boolean).join('. ')),
    c.notas && el('p', { className: 'notas' }, c.notas),
    el('details', {}, el('summary', {}, 'Editar esta canción'), ...[
    c.duda && el('p', { className: 'duda' }, `Por confirmar: ${c.duda} `, el('button', { type: 'button', className: 'plano', onclick: e => { cambiar(['canciones', id, 'duda'], null); e.target.parentElement.remove(); } }, 'Confirmada')),
    opciones('estado', 'Estado', ESTADOS, Math.max(0, ESTADOS.indexOf(c.estado)), i => cambiar(['canciones', id, 'estado'], ESTADOS[i])),
    opciones('nivel', `¿Cómo la llevas, ${nombre}?`, NIVELES, c.nivel?.[nombre] || 0, i => cambiar(['canciones', id, 'nivel', nombre], i)),
    otros.length > 0 && el('p', { className: 'resto' }, otros.map(g => el('span', {}, `${g}: `, el('b', {}, NIVELES[c.nivel?.[g] || 0].toLowerCase())))),
    el('h3', {}, 'Enlaces'), nEditar,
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
    el('button', { type: 'submit' }, 'Añadir enlace'), error, el('p', { className: 'suave' }, 'Se añade al instrumento elegido arriba.')),
    el('h3', {}, 'Datos'),
    el('div', { className: 'campos' },
      campoTexto(c, 'titulo', 'Título'), campoTexto(c, 'artista', 'Artista o versión'),
      campoTexto(c, 'tono', 'Nuestro tono', { ej: 'La, Mi m…', max: 20 }), campoTexto(c, 'voz', 'Voz principal', { max: 40 }),
      campoTexto(c, 'notas', 'Notas para el grupo', { largo: true, max: 2000 })),
    el('button', { type: 'button', className: 'plano borrar', onclick: e => {
      if (e.target.dataset.seguro) { ficha.close(); cambiar(['canciones', id], null); }
      else { e.target.dataset.seguro = '1'; e.target.textContent = 'Pulsa otra vez para borrarla para todos'; }
    } }, 'Borrar canción')].filter(Boolean))].filter(Boolean));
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

function menuYo() {
  const enlace = `${location.origin}${location.pathname}#clave=${clave}`;
  const estado = el('p', { role: 'status' });
  ficha.replaceChildren(
    el('div', { className: 'cabeza' }, el('h2', { id: 'ficha-titulo' }, nombre), el('button', { type: 'button', onclick: () => ficha.close() }, 'Cerrar')),
    el('p', {}, 'Con el enlace del grupo cualquiera puede ver y cambiar el repertorio. Pásalo solo a los del grupo.'),
    el('div', { className: 'acciones' },
      el('button', { type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(enlace); estado.textContent = 'Enlace copiado.'; }
        catch { estado.replaceChildren('Cópialo a mano: ', el('code', {}, enlace)); }
      } }, 'Copiar enlace del grupo'),
      el('button', { type: 'button', className: 'plano', onclick: () => { ficha.close(); nombre = null; mem.poner('nombre', null); pintar(); } }, 'No soy esta persona')),
    estado);
  ficha.showModal();
}

// ---------- Arranque ----------
botonYo.addEventListener('click', menuYo);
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
