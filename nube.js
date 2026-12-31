// Lee y escribe el archivo de datos en el repositorio privado, por la API de GitHub.
import { REPO, ARCHIVO } from './config.js';
import { aplicar, aBase64, deBase64 } from './datos.js';

const BASE = `https://api.github.com/repos/${REPO}`;

export class ErrorNube extends Error {
  constructor(tipo, estado) { super(tipo); this.tipo = tipo; this.estado = estado; }
}

async function pedir(clave, ruta, opciones = {}) {
  let r;
  try {
    r = await fetch(BASE + ruta, {
      cache: 'no-store', ...opciones,
      headers: { Authorization: `Bearer ${clave}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
  } catch { throw new ErrorNube('sin-red'); }
  if (r.status === 401) throw new ErrorNube('clave', 401);
  if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw new ErrorNube('limite', r.status);
  if (r.status === 403) throw new ErrorNube('permiso', 403);
  return r;
}

export async function leer(clave) {
  const r = await pedir(clave, `/contents/${ARCHIVO}`);
  if (r.status === 404) {
    // Falta el archivo (primer uso) o la clave no ve el repositorio.
    const repo = await pedir(clave, '');
    if (!repo.ok) throw new ErrorNube('permiso', repo.status);
    const inicial = await fetch('inicial.json', { cache: 'no-store' });
    if (!inicial.ok) throw new ErrorNube('servidor', inicial.status);
    return { datos: await inicial.json(), sha: null };
  }
  if (!r.ok) throw new ErrorNube('servidor', r.status);
  const j = await r.json();
  return { datos: JSON.parse(deBase64(j.content)), sha: j.sha };
}

export async function guardar(clave, cambios, mensaje) {
  for (let intento = 0; intento < 5; intento++) {
    const { datos, sha } = await leer(clave);
    const nuevos = aplicar(datos, cambios);
    const r = await pedir(clave, `/contents/${ARCHIVO}`, {
      method: 'PUT',
      body: JSON.stringify({ message: mensaje, content: aBase64(JSON.stringify(nuevos, null, 1)), ...(sha && { sha }) }),
    });
    if (r.ok) return nuevos;
    // 409/422: otra persona ha guardado entre medias. Se relee y se repite.
    if (r.status !== 409 && r.status !== 422) throw new ErrorNube(r.status === 404 ? 'permiso' : 'servidor', r.status);
    await new Promise(f => setTimeout(f, 300 * (intento + 1) + Math.random() * 300));
  }
  throw new ErrorNube('servidor', 409);
}
