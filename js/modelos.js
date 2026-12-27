// Modelos propios: se guardan en IndexedDB y viajan en un archivo .tvmodelo (o .onnx si se entrenaron fuera).
import { OCULTA } from './aprender.js';
import { BASES } from './detectar.js';

let bd = null;
const abrir = () => (bd ??= new Promise((ok, no) => { const r = indexedDB.open('terravista', 1); r.onupgradeneeded = () => { r.result.createObjectStore('modelos', { keyPath: 'id' }); r.result.createObjectStore('muestras'); }; r.onsuccess = () => ok(r.result); r.onerror = () => { bd = null; no(new Error('El navegador no permite guardar modelos en este sitio.')); }; }));
async function hacer(modo, f) { const b = await abrir(); return new Promise((ok, no) => { const t = b.transaction(['modelos', 'muestras'], modo), r = f(t.objectStore('modelos'), t.objectStore('muestras')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(new Error('No se pudo guardar el modelo: revisa el espacio disponible en el navegador.')); }); }
export const listar = async () => (await hacer('readonly', m => m.getAll())).sort((a, b) => b.fecha - a.fecha);
export const guardar = (modelo, muestras) => { navigator.storage?.persist?.(); return hacer('readwrite', (m, s) => { m.put(modelo); if (muestras) s.put(muestras, modelo.id); }); };
export const borrar = id => hacer('readwrite', (m, s) => { m.delete(id); s.delete(id); });
export const muestrasDe = async id => (await hacer('readonly', (_, s) => s.get(id))) || [];

/* ---------- archivo .tvmodelo: "TVM1", largo del encabezado, encabezado JSON y los arreglos uno tras otro ---------- */
const TIPOS = { Float32Array, Int8Array, Uint8Array };
export async function exportar({ id, repo, ...m }, muestras) {
  const modelo = { ...m, fotos: m.fotos.map(f => ({ objetos: f.objetos })) }; if (m.archivo) modelo.archivo = new Uint8Array(await m.archivo.arrayBuffer()); // los nombres de las fotos no salen del equipo
  const datos = [], saca = v => { if (ArrayBuffer.isView(v)) { datos.push(v); return { $: v.constructor.name, n: v.length }; } if (Array.isArray(v)) return v.map(saca); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, saca(x)])); return v; };
  const e = new TextEncoder().encode(JSON.stringify(saca({ modelo, muestras }))), n = new Uint8Array(8); n.set([84, 86, 77, 49]); new DataView(n.buffer).setUint32(4, e.length, true); return new Blob([n, e, ...datos], { type: 'application/octet-stream' });
}
const malo = () => new Error('El archivo no es un modelo de TerraVista o está dañado.');
export async function importar(archivo) {
  if (/\.onnx$/i.test(archivo.name)) return { modelo: await leerOnnx(archivo) };
  const b = await archivo.arrayBuffer(), u = new Uint8Array(b); if (b.byteLength < 8 || String.fromCharCode(...u.slice(0, 4)) !== 'TVM1') throw malo();
  const n = new DataView(b).getUint32(4, true); let p = 8 + n; if (p > b.byteLength) throw malo();
  const mete = v => { if (Array.isArray(v)) return v.map(mete); if (v && typeof v === 'object') { if (v.$) { const T = Object.hasOwn(TIPOS, v.$) && TIPOS[v.$]; if (!T || !Number.isInteger(v.n) || v.n < 0) throw malo(); const t = v.n * T.BYTES_PER_ELEMENT; if (p + t > b.byteLength) throw malo(); const a = new T(b.slice(p, p + t)); p += t; return a; } return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mete(x)])); } return v; };
  let o; try { o = mete(JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + n)))); } catch { throw malo(); }
  if (o.modelo?.archivo) { const { nombre, archivo: a, clases, lado, gsd } = o.modelo; if (!(a instanceof Uint8Array) || !Array.isArray(clases) || !clases.length || !clases.every(x => typeof x === 'string') || !(lado > 0) || !(gsd > 0)) throw malo(); return { modelo: { nombre: String(nombre), archivo: new Blob([a]), clases, lado, gsd, fecha: Date.now(), fotos: [] } }; }
  const { modelo: m, muestras: s } = o, c = m?.cabeza, D = BASES[m?.base]?.D, K = m?.clases?.length, S = K + 2;
  if (!D || !(K > 0) || !m.clases.every(x => typeof x === 'string') || !(m.gsd > 0) || c?.D !== D || c.K !== K || c.med?.length !== D || c.inv?.length !== D || c.P?.length !== OCULTA * D + OCULTA + S * OCULTA + S || !Array.isArray(m.fotos) || !m.fotos.every(f => f.objetos >= 0)) throw malo();
  if (!Array.isArray(s) || !s.every(x => x.X?.length === x.n * D && x.h?.length === x.n * x.K && x.K === K && x.s?.length === x.n * 2 && x.m?.length === x.n && x.med?.length === D && x.inv?.length === D)) throw malo();
  if (m.forma === 'contorno' ? !(m.areaMin >= 0) : m.forma && m.forma !== 'centro') throw malo();
  m.nombre = String(m.nombre || archivo.name.replace(/\.[^.]+$/, '')); m.fecha = +m.fecha || Date.now(); return { modelo: m, muestras: s };
}

/* ---------- .onnx entrenado fuera: se leen sus metadatos (clases, resolución) sin cargar la red ---------- */
export async function leerOnnx(archivo) {
  const b = new Uint8Array(await archivo.arrayBuffer()), txt = new TextDecoder(), meta = {}; let lado = 0;
  const campos = function* (i, fin) { const entero = () => { let v = 0, k = 1; for (;;) { if (i >= fin) throw malo(); const x = b[i++]; v += (x & 127) * k; if (x < 128) return v; k *= 128; } }; while (i < fin) { const t = entero(), n = Math.floor(t / 8), w = t % 8; if (w === 0) yield [n, entero()]; else if (w === 2) { const l = entero(); if (i + l > fin) throw malo(); yield [n, i, i + l]; i += l; } else if (w === 5) i += 4; else if (w === 1) i += 8; else throw malo(); } };
  const cadena = (a, z) => txt.decode(b.subarray(a, z)); let graf = false;
  for (const [n, a, z] of campos(0, b.length)) {
    if (n === 14 && z) { let k = '', v = ''; for (const [q, c, d] of campos(a, z)) if (q === 1) k = cadena(c, d); else if (q === 2) v = cadena(c, d); meta[k] = v; }
    if (n === 7 && z) { graf = true; for (const [q, c, d] of campos(a, z)) if (q === 11 && d && !lado) for (const [t, e, f] of campos(c, d)) if (t === 2) for (const [, g, h] of campos(e, f)) if (h) for (const [u, i, j] of campos(g, h)) if (u === 2 && j) { const dims = []; for (const [r, k, l] of campos(i, j)) if (r === 1) { let x = 0; for (const [y, w, o] of campos(k, l)) if (y === 1 && o === undefined) x = w; dims.push(x); } if (dims.length === 4) lado = dims[3]; } }
  }
  if (!graf) throw new Error('El archivo ONNX está dañado o incompleto.');
  const nom = meta.class_names || meta.names || ''; let clases = [...nom.matchAll(/["']?(\d+)["']?\s*:\s*(["'])(.*?)\2/g)].sort((x, y) => x[1] - y[1]).map(x => x[3]); if (!clases.length) clases = ['objeto'];
  if (!lado) { const s = /\d+/.exec(meta.imgsz || ''); lado = s ? +s[0] : 640; } const r = parseFloat(meta.resolution);
  return { nombre: archivo.name.replace(/\.onnx$/i, ''), archivo: new Blob([b]), clases, lado, gsd: r > 0 ? r / 100 : 0.1, fecha: Date.now(), fotos: [] };
}
