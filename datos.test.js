import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aplicar, listar, urlSegura, aBase64, deBase64, instrumentoDe, ordenarTabs, urlBusqueda, enlacesEscuchar, reproductor, notasDe, estado, sugerir } from './datos.js';

test('dos personas que editan a la vez no se pisan', () => {
  const d = { canciones: { a: { titulo: 'A' } } };
  const uno = aplicar(d, [{ ruta: ['canciones', 'a', 'nivel', 'Ana'], valor: 2 }]);
  const dos = aplicar(uno, [{ ruta: ['canciones', 'a', 'nivel', 'Luis'], valor: 1 }]);
  assert.deepEqual(dos.canciones.a.nivel, { Ana: 2, Luis: 1 });
  assert.deepEqual(d, { canciones: { a: { titulo: 'A' } } });
});
test('una canción borrada no reaparece en la lista por un cambio tardío', () => {
  const d = aplicar({ canciones: { a: { titulo: 'A' } } }, [{ ruta: ['canciones', 'a'], valor: null }, { ruta: ['canciones', 'a', 'tono'], valor: 'La' }]);
  assert.equal(listar(d).length, 0);
});
test('no toca el prototipo', () => { aplicar({}, [{ ruta: ['__proto__', 'x'], valor: 1 }]); assert.equal({}.x, undefined); });
test('busca sin tildes ni apóstrofos', () => {
  assert.equal(listar({ canciones: { a: { titulo: 'C’mon everybody' } } }, { texto: 'cmon' }).length, 1);
});
test('solo acepta enlaces web', () => {
  assert.equal(urlSegura('javascript:alert(1)'), null);
  assert.equal(urlSegura('ejemplo.com/tab'), 'https://ejemplo.com/tab');
});
test('base64 con acentos', () => assert.equal(deBase64(aBase64('nº 9 ñ ’ 🎸')), 'nº 9 ñ ’ 🎸'));
test('el repertorio inicial tiene las 97 canciones', () => {
  assert.equal(listar(JSON.parse(readFileSync(new URL('./inicial.json', import.meta.url)))).length, 97);
});
test('clasifica los enlaces por instrumento', () => {
  assert.equal(instrumentoDe({ nombre: 'Bajo · Songsterr' }), 'bajo');
  assert.equal(instrumentoDe({ nombre: 'Letra · Genius' }), 'letra');
  assert.equal(instrumentoDe({ nombre: 'Batería · Songsterr' }), 'bateria');
  assert.equal(instrumentoDe({ nombre: 'Acordes · Ultimate Guitar' }), 'guitarra');
  assert.equal(instrumentoDe({ nombre: 'Solo', instrumento: 'bajo' }), 'bajo');
});
test('el próximo ensayo se ordena por propuestas y se puede reiniciar', () => {
  const d = { canciones: { a: { titulo: 'A' }, b: { titulo: 'B' }, c: { titulo: 'C' } }, votos: { a: { Ana: true }, b: { Ana: true, Luis: true }, c: {} } };
  assert.deepEqual(listar(d, { ver: 'propuestas' }).map(c => c.id), ['b', 'a']);
  const nueva = aplicar(d, [{ ruta: ['votos'], valor: null }, { ruta: ['votos', 'c', 'Luis'], valor: true }]);
  assert.deepEqual(listar(nueva, { ver: 'propuestas' }).map(c => c.id), ['c']);
});
test('busca por artista', () => {
  const d = JSON.parse(readFileSync(new URL('./inicial.json', import.meta.url)));
  const r = listar(d, { texto: 'elvis' });
  assert.ok(r.length > 1 && r.some(c => c.titulo === 'Burning Love'));
});
test('Songsterr va primero, y las tablaturas antes que los acordes', () => {
  const t = (nombre, url) => ({ nombre, url });
  const r = ordenarTabs([t('Acordes · UG', 'https://tabs.ultimate-guitar.com/1'), t('Acordes · Songsterr', 'https://www.songsterr.com/2'), t('Tablatura · UG', 'https://tabs.ultimate-guitar.com/3'), t('Bajo · Songsterr', 'https://www.songsterr.com/4')]);
  assert.deepEqual(r.map(x => x.url.at(-1)), ['4', '3', '2', '1']);
});
test('el repertorio solo lista las canciones fijas', () => {
  assert.deepEqual(listar({ canciones: { a: { titulo: 'A' }, b: { titulo: 'B', fija: true } } }, { ver: 'repertorio' }).map(c => c.id), ['b']);
});
test('el repertorio respeta el orden a mano y pone las nuevas al final', () => {
  const canciones = { a: { titulo: 'A', fija: true }, b: { titulo: 'B', fija: true, orden: 2 }, c: { titulo: 'C', fija: true, orden: 1 } };
  assert.deepEqual(listar({ canciones }, { ver: 'repertorio' }).map(c => c.id), ['c', 'b', 'a']);
  assert.deepEqual(listar({ canciones }).map(c => c.id), ['a', 'b', 'c']);
});
test('la búsqueda lleva la canción, el artista y el instrumento', () => {
  const c = { titulo: 'Don’t & go', artista: 'Elvis' };
  assert.equal(urlBusqueda(c, 'bajo'), "https://www.songsterr.com/?pattern=Don't%20%26%20go%20Elvis&inst=bass");
  assert.match(urlBusqueda(c, 'letra'), /letra$/);
});
test('un bajo mal clasificado no sale en guitarra y los solos van después', () => {
  assert.equal(instrumentoDe({ nombre: 'Tablatura · Songsterr', instrumento: 'guitarra', url: 'https://www.songsterr.com/a/wsa/x-bass-tab-s1' }), 'bajo');
  const solo = { nombre: 'Tablatura · Songsterr', url: 'https://www.songsterr.com/a/wsa/x-solo-tab-s1' };
  const ug = { nombre: 'Tablatura · Ultimate Guitar', url: 'https://tabs.ultimate-guitar.com/2' };
  const acordes = { nombre: 'Acordes · Ultimate Guitar', url: 'https://tabs.ultimate-guitar.com/3' };
  assert.deepEqual(ordenarTabs([acordes, solo, ug]), [ug, solo, acordes]);
});
test('Escuchar: Spotify, si no YouTube, y si no la búsqueda', () => {
  const u = 'https://open.spotify.com/track/abc123';
  assert.deepEqual(enlacesEscuchar({ titulo: 'A', spotify: [{ url: u }] }), [{ url: u, texto: 'Abrir en Spotify' }]);
  assert.equal(enlacesEscuchar({ titulo: 'A b', artista: 'C', spotify: [{ url: 'https://malo.com/track/1' }] })[0].url, 'https://www.youtube.com/results?search_query=A%20b%20C');
  const y = 'https://www.youtube.com/watch?v=abcdefghij1';
  assert.deepEqual(enlacesEscuchar({ titulo: 'A', youtube: y }), [{ url: y, texto: 'Abrir en YouTube' }]);
  assert.equal(enlacesEscuchar({ titulo: 'A', spotify: [{ url: u }], youtube: y })[0].url, u);
  assert.equal(enlacesEscuchar({ titulo: 'A', youtube: 'https://malo.com/watch?v=abcdefghij1' })[0].texto, 'Buscar en YouTube');
});

test('reproductor: Spotify y YouTube sí, una búsqueda u otra web no', () => {
  assert.equal(reproductor('https://open.spotify.com/track/abc123').src, 'https://open.spotify.com/embed/track/abc123?theme=0');
  assert.equal(reproductor('https://www.youtube.com/watch?v=abcdefghij1').tipo, 'yt');
  assert.equal(reproductor('https://www.youtube.com/results?search_query=a'), null);
  assert.equal(reproductor('https://malo.com/track/abc'), null);
});

test('Apple Music: va junto a Spotify y con su reproductor', () => {
  const s = 'https://open.spotify.com/track/abc123', a = 'https://music.apple.com/es/album/psycho/626208502?i=626208731';
  assert.deepEqual(enlacesEscuchar({ titulo: 'A', spotify: [{ url: s }], apple: [{ url: a }] }).map(x => x.texto), ['Abrir en Spotify', 'Abrir en Apple Music']);
  assert.equal(reproductor(a).src, 'https://embed.music.apple.com/es/album/psycho/626208502?i=626208731&theme=dark');
  assert.equal(reproductor('https://music.apple.com.malo.com/es/album/x/1?i=2'), null);
});

test('notas: dos personas a la vez no se pisan, y salen de nueva a antigua', () => {
  const nota = (autor, fecha) => ({ autor, texto: 'Hola', fecha });
  const d = aplicar(aplicar({ canciones: {} }, [{ ruta: ['notas', 'c01', 'a'], valor: nota('Ana', '2027-01-01T10:00:00Z') }]), [{ ruta: ['notas', 'c01', 'b'], valor: nota('Luis', '2027-01-01T11:00:00Z') }]);
  assert.deepEqual(notasDe(d, 'c01').map(n => n.autor), ['Luis', 'Ana']);
  assert.deepEqual(notasDe(d, 'c02'), []);
  assert.deepEqual(notasDe({ notas: { c01: { x: null, y: { texto: 'sin fecha' }, z: { texto: 3, fecha: '2027-01-01' } } } }, 'c01'), []);
});

test('ensayo: las más votadas, y los empates se reparten entre los tres', () => {
  const canciones = Object.fromEntries('abcdefgh'.split('').map(k => [k, { titulo: k.toUpperCase() }]));
  const votos = { a: { Ana: true }, b: { Ana: true }, c: { Ana: true }, d: { Luis: true }, e: { Iris: true }, f: { Ana: true, Luis: true, Iris: true }, g: { Ana: true, Luis: true } };
  assert.deepEqual(sugerir({ canciones, votos }, 2), ['f', 'g']);
  assert.deepEqual(sugerir({ canciones, votos }, 5).sort(), ['a', 'd', 'e', 'f', 'g']);
  assert.deepEqual(sugerir({ canciones }, 5), []);
  // Las que siguen del ensayo anterior ocupan sitio.
  assert.deepEqual(sugerir({ canciones: { ...canciones, h: { titulo: 'H', ensayo: true } }, votos }, 2), ['f']);
});

test('una canción está en una sola lista y conserva sus votos', () => {
  const d = { canciones: { a: { titulo: 'A', ensayo: true }, b: { titulo: 'B', ensayo: true, fija: true }, c: { titulo: 'C' }, d: { titulo: 'D' } }, votos: { a: { Ana: true }, b: { Ana: true }, c: { Ana: true } } };
  assert.deepEqual(['a', 'b', 'c', 'd'].map(id => estado(d, id)), ['ensayo', 'repertorio', 'propuestas', null]);
  assert.deepEqual(listar(d, { ver: 'propuestas' }).map(c => c.id), ['c']);
  assert.equal(estado(aplicar(d, [{ ruta: ['canciones', 'a', 'ensayo'], valor: null }]), 'a'), 'propuestas');
});
