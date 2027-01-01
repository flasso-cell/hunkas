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

// Reproductor de Spotify o YouTube que corresponde a un enlace ya validado; null si es una búsqueda.
export function reproductor(url) {
  const s = /^https:\/\/open\.spotify\.com\/track\/([A-Za-z0-9]+)$/.exec(url), y = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(url);
  return s ? { tipo: 'sp', src: `https://open.spotify.com/embed/track/${s[1]}?theme=0` } : y ? { tipo: 'yt', src: `https://www.youtube-nocookie.com/embed/${y[1]}?playsinline=1` } : null;
}

// Dónde escuchar una canción: sus enlaces de Spotify [{nombre, url}]; si no hay, el de YouTube (`youtube`), y si tampoco, la búsqueda en YouTube.
export function enlacesEscuchar(cancion) {
  const buenos = (Array.isArray(cancion.spotify) ? cancion.spotify : []).filter(s => /^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+$/.test(s?.url));
  if (buenos.length) return buenos.map(s => ({ url: s.url, texto: s.nombre ? `Abrir ${s.nombre} en Spotify` : 'Abrir en Spotify' }));
  if (/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(cancion.youtube)) return [{ url: cancion.youtube, texto: 'Abrir en YouTube' }];
  return [{ url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${cancion.titulo} ${cancion.artista || ''}`.trim())}`, texto: 'Buscar en YouTube' }];
}

export const limpiar = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '');

export const votantes = (datos, id) => Object.keys(datos.votos?.[id] || {}).sort((a, b) => a.localeCompare(b, 'es'));

export function listar(datos, { texto = '', ver = 'todas' } = {}) {
  const t = limpiar(texto);
  return Object.entries(datos.canciones || {})
    .map(([id, c]) => ({ id, ...c }))
    .filter(c => c.titulo)
    .filter(c => ver === 'ensayo' ? votantes(datos, c.id).length : ver !== 'repertorio' || c.fija)
    .filter(c => !t || limpiar(`${c.titulo} ${c.artista || ''}`).includes(t))
    .sort((a, b) => (ver === 'ensayo' ? votantes(datos, b.id).length - votantes(datos, a.id).length : 0)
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
