// Lógica de datos, sin pantalla ni red: se puede probar con Node.
// Un cambio es {ruta: ['canciones', id, campo, ...], valor}; valor null borra.
// Al guardar se aplican solo los cambios sobre la última versión del archivo,
// así dos personas que editan a la vez no se pisan.
const PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);

export function aplicar(datos, cambios) {
  const d = structuredClone(datos);
  for (const { ruta, valor } of cambios) {
    if (ruta.some(k => PROHIBIDAS.has(k))) continue;
    let o = d;
    for (const k of ruta.slice(0, -1)) {
      if (typeof o[k] !== 'object' || o[k] === null) o[k] = {};
      o = o[k];
    }
    const fin = ruta.at(-1);
    if (valor === null) delete o[fin]; else o[fin] = valor;
  }
  return d;
}

export const INSTRUMENTOS = { guitarra: 'Guitarra', bajo: 'Bajo', bateria: 'Batería', letra: 'Letra' };

// Los enlaces antiguos no llevan instrumento: se deduce del nombre.
export function instrumentoDe(tab) {
  // La dirección de Songsterr dice de qué pista es, aunque el enlace esté mal clasificado.
  if (esSongsterr(tab.url)) {
    if (/-bass-tab-s\d/.test(tab.url)) return 'bajo';
    if (/-drum-tab-s\d/.test(tab.url)) return 'bateria';
  }
  if (Object.hasOwn(INSTRUMENTOS, tab.instrumento || '')) return tab.instrumento;
  const n = limpiar(tab.nombre);
  if (/\b(letra|lyrics)\b/.test(n)) return 'letra';
  return /\b(bajo|bass)\b/.test(n) ? 'bajo' : /\b(bateria|drums?)\b/.test(n) ? 'bateria' : 'guitarra';
}

export const esAcordes = tab => /\bacordes\b|\bchords?\b/.test(limpiar(tab.nombre));

// Primero las tablaturas de Songsterr, luego las demás tablaturas y al final los acordes.
const esSongsterr = url => { try { return /(^|\.)songsterr\.com$/.test(new URL(url).hostname); } catch { return false; } };
const puesto = t => (esAcordes(t) ? 2 : 0) + (esSongsterr(t.url) ? 0 : 1) + (/version|directo/.test(limpiar(t.nombre)) ? 0.5 : 0)
  + (/\bsolos?\b|\bintro\b/.test(limpiar(t.nombre)) || (esSongsterr(t.url) && /-(solo|vocal)-tab-s\d/.test(t.url)) ? 1.6 : 0); // un solo no es la canción entera
export const ordenarTabs = tabs => [...tabs].sort((a, b) => puesto(a) - puesto(b));

// Página de búsqueda para las canciones que aún no tienen enlace guardado.
export function urlBusqueda(cancion, instrumento) {
  const q = encodeURIComponent(`${cancion.titulo} ${cancion.artista || ''}`.trim().replace(/[’']/g, "'"));
  if (instrumento === 'letra') return `https://www.google.com/search?q=${q}%20letra`;
  const inst = { guitarra: '&inst=guitar', bajo: '&inst=bass', bateria: '&inst=drum' }[instrumento] || '';
  return `https://www.songsterr.com/?pattern=${q}${inst}`;
}

const SPOTIFY = /^https:\/\/open\.spotify\.com\/track\/([A-Za-z0-9]+)$/;
const APPLE = /^https:\/\/music\.apple\.com\/([a-z]{2}\/album\/[\w%.-]+\/\d+\?i=\d+)$/;
const YOUTUBE = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/;

// Reproductor que corresponde a un enlace; null si no es de Spotify, Apple Music ni YouTube.
export function reproductor(url) {
  let m;
  if ((m = SPOTIFY.exec(url))) return { tipo: 'sp', src: `https://open.spotify.com/embed/track/${m[1]}?theme=0` };
  if ((m = APPLE.exec(url))) return { tipo: 'am', src: `https://embed.music.apple.com/${m[1]}&theme=dark` };
  if ((m = YOUTUBE.exec(url))) return { tipo: 'yt', src: `https://www.youtube-nocookie.com/embed/${m[1]}?playsinline=1` };
  return null;
}

// Dónde escuchar una canción: sus enlaces de Spotify y de Apple Music [{nombre, url}]. Sin Spotify, además el de YouTube (`youtube`) o su búsqueda.
export function enlacesEscuchar(cancion) {
  const de = (lista, patron, sitio) => (Array.isArray(lista) ? lista : []).filter(s => patron.test(s?.url)).map(s => ({ url: s.url, texto: `Abrir ${s.nombre ? `${s.nombre} ` : ''}en ${sitio}` }));
  const spotify = de(cancion.spotify, SPOTIFY, 'Spotify');
  const youtube = YOUTUBE.test(cancion.youtube) ? { url: cancion.youtube, texto: 'Abrir en YouTube' }
    : { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${cancion.titulo} ${cancion.artista || ''}`.trim())}`, texto: 'Buscar en YouTube' };
  return [...(spotify.length ? spotify : [youtube]), ...de(cancion.apple, APPLE, 'Apple Music')];
}

export const limpiar = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '');

export const votantes = (datos, id) => Object.keys(datos.votos?.[id] || {}).sort((a, b) => a.localeCompare(b, 'es'));

// Notas de una canción, de la más nueva a la más antigua: notas[canción][idNota] = {autor, texto, fecha (ISO, UTC)}.
export const notasDe = (datos, id) => Object.entries(datos.notas?.[id] || {})
  .filter(([, n]) => typeof n?.texto === 'string' && n.texto && !Number.isNaN(Date.parse(n.fecha)))
  .map(([clave, n]) => ({ clave, autor: String(n.autor || 'Alguien'), texto: n.texto, fecha: n.fecha }))
  .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha) || a.clave.localeCompare(b.clave));

// Cada canción está en una sola lista. Los votos no se borran al avanzar: si vuelve atrás, los conserva.
export const estado = (datos, id) => {
  const c = datos.canciones?.[id] || {};
  return c.fija ? 'repertorio' : c.ensayo ? 'ensayo' : votantes(datos, id).length ? 'propuestas' : null;
};

export const POR_ENSAYO = 10;

// Qué propuestas entran en los huecos del próximo ensayo: las más votadas. Entre las que empatan a votos se reparte: una de cada persona.
export function sugerir(datos, cuantas = POR_ENSAYO) {
  const de = Object.fromEntries(Object.keys(datos.canciones || {}).map(id => [id, votantes(datos, id)]));
  const lleva = {}, grupo = (id, m) => `${de[id].length} ${m}`;
  const apuntar = id => { for (const m of de[id]) lleva[grupo(id, m)] = (lleva[grupo(id, m)] || 0) + 1; };
  const siguen = listar(datos, { ver: 'ensayo' });
  siguen.forEach(c => apuntar(c.id));
  const quedan = listar(datos, { ver: 'propuestas' }).map(c => c.id), elegidas = [];
  const menos = id => Math.min(...de[id].map(m => lleva[grupo(id, m)] || 0));
  while (quedan.length && siguen.length + elegidas.length < cuantas) {
    const mejor = quedan.reduce((a, b) => (de[b].length - de[a].length || menos(a) - menos(b)) > 0 ? b : a);
    quedan.splice(quedan.indexOf(mejor), 1);
    elegidas.push(mejor); apuntar(mejor);
  }
  return elegidas;
}

export function listar(datos, { texto = '', ver = 'todas' } = {}) {
  const t = limpiar(texto);
  return Object.entries(datos.canciones || {})
    .map(([id, c]) => ({ id, ...c }))
    .filter(c => c.titulo)
    .filter(c => ver === 'todas' || estado(datos, c.id) === ver)
    .filter(c => !t || limpiar(`${c.titulo} ${c.artista || ''}`).includes(t))
    .sort((a, b) => (ver === 'propuestas' || ver === 'ensayo' ? votantes(datos, b.id).length - votantes(datos, a.id).length : 0)
      // En el repertorio manda el orden puesto a mano; las recién fijadas van al final.
      || (ver === 'repertorio' ? (a.orden ?? 1e6) - (b.orden ?? 1e6) : 0) || a.titulo.localeCompare(b.titulo, 'es', { numeric: true }));
}

export function urlSegura(u) {
  try {
    const x = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u.trim()) ? u.trim() : 'https://' + u.trim());
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null;
  } catch { return null; }
}

export function aBase64(texto) {
  let s = '';
  for (const b of new TextEncoder().encode(texto)) s += String.fromCharCode(b);
  return btoa(s);
}
export const deBase64 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
