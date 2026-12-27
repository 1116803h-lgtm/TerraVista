// Modelos ONNX y entrenamiento en un hilo aparte. Usa WebGPU si existe; si no, WebAssembly.
import { LADO, NC, CEL, REF, supresion, elegir, azar, rasgosEn, entrenarCabeza, empacar, desempacar, aplicarCabeza, picos } from './aprender.js';
let sesion = null, actual = null, ort = null, motor = null, cabeza = null, curso = null;
const post = (m, t) => self.postMessage(m, t || []);

async function iniciar(forzarCPU) {
  let gpu = false;
  if (!forzarCPU && self.navigator.gpu) { try { gpu = !!(await self.navigator.gpu.requestAdapter()); } catch { gpu = false; } }
  ort = await import(gpu ? '../vendor/ort.webgpu.bundle.min.mjs' : '../vendor/ort.wasm.bundle.min.mjs');
  ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  ort.env.logLevel = 'error';
  motor = gpu ? 'webgpu' : 'wasm';
}

const CACHE = 'terravista-modelos-v2'; // cambia cuando cambian los archivos de modelos/
async function descargar(url) {
  let cache = null; try { cache = await caches.open(CACHE); for (const k of await caches.keys()) if (k.startsWith('terravista-modelos-') && k !== CACHE) caches.delete(k); } catch { /* sin almacenamiento */ }
  const g = await cache?.match(url); if (g) return new Uint8Array(await g.arrayBuffer());
  const r = await fetch(url); if (!r.ok) throw new Error(`No se pudo descargar el modelo (${r.status}).`);
  const total = +r.headers.get('content-length') || 0, partes = []; let n = 0;
  const lec = r.body.getReader();
  for (;;) { const { done, value } = await lec.read(); if (done) break; partes.push(value); n += value.length; post({ tipo: 'descarga', n, total }); }
  const b = new Uint8Array(await new Blob(partes).arrayBuffer());
  try { await cache?.put(url, new Response(b)); } catch { /* cuota llena: se vuelve a descargar la próxima vez */ }
  return b;
}

async function cargar({ clave, url, archivo, cpu }) {
  if (actual === clave) return;
  if (!ort) await iniciar(cpu);
  const b = archivo ? new Uint8Array(await archivo.arrayBuffer()) : await descargar(url); post({ tipo: 'preparando' });
  if (sesion) { await sesion.release(); sesion = null; actual = null; }
  try { sesion = await ort.InferenceSession.create(b, { executionProviders: [motor] }); }
  catch (e) { if (motor !== 'webgpu') throw e; await iniciar(true); sesion = await ort.InferenceSession.create(b, { executionProviders: ['wasm'] }); }
  actual = clave;
}

// Corre la red y devuelve los datos de las salidas pedidas
async function correr(datos, lado, salidas) {
  const t = new ort.Tensor('float32', datos, [1, 3, lado, lado]), r = await sesion.run({ [sesion.inputNames[0]]: t }, salidas), o = {};
  for (const k of salidas) { o[k] = { dims: r[k].dims, data: await r[k].getData() }; r[k].dispose?.(); } t.dispose?.(); return o;
}

// YOLO exportado a ONNX: [1, N, 5 + clases] (v5, v7) o [1, 4 + clases, N] (v8 en adelante), o ya filtrado [1, N, 6]
async function externo(datos, lado, umbral) {
  const n = sesion.outputNames[0], { dims, data } = (await correr(datos, lado, [n]))[n], sal = []; if (dims.length !== 3) throw new Error('Este modelo no tiene la salida de un detector YOLO.');
  const [, a, b] = dims, vert = a < b, N = vert ? b : a, C = vert ? a : b, v = vert ? (i, c) => data[c * N + i] : (i, c) => data[i * C + c], listo = !vert && C === 6 && N <= 1000;
  for (let i = 0; i < N; i++) {
    if (listo) { if (v(i, 4) >= umbral) sal.push(v(i, 0), v(i, 1), v(i, 2), v(i, 3), v(i, 4), v(i, 5)); continue; }
    const o = vert ? 1 : v(i, 4); if (o < umbral) continue; let p = 0, k = 0; for (let c = vert ? 4 : 5; c < C; c++) { const q = v(i, c) * o; if (q > p) { p = q; k = c - (vert ? 4 : 5); } }
    if (p >= umbral) { const x = v(i, 0), y = v(i, 1), w = v(i, 2) / 2, h = v(i, 3) / 2; sal.push(x - w, y - h, x + w, y + h, p, k); }
  }
  return sal;
}
const cajasRetina = ({ boxes: { data: c }, scores: { data: s } }, umbral) => { const sal = []; for (let i = 0; i < s.length; i++) if (s[i] >= umbral) sal.push(c[i * 4], c[i * 4 + 1], c[i * 4 + 2], c[i * 4 + 3], s[i], 0); return sal; };

// Rasgos por celda. En los detectores se suma lo que el modelo original ya opina: confianza y tamaño.
async function rasgos(datos, base) {
  if (base === 'general') { const { feat } = await correr(datos, LADO, ['feat']); return [{ X: feat.data, canales: feat.dims[1], lado: feat.dims[2], modo: 'bilineal' }]; }
  const r = await correr(datos, LADO, ['boxes', 'scores', 'p3', 'p4']), n = NC * NC, E = new Float32Array(n * 3), b = cajasRetina(r, 0.03), L = []; for (let i = 0; i < b.length; i += 6) L.push({ x0: b[i], y0: b[i + 1], x1: b[i + 2], y1: b[i + 3], p: b[i + 4] });
  for (const c of supresion(L, 0.3)) { const w = c.x1 - c.x0, h = c.y1 - c.y0, x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2, sx = w * 0.18 + 1.2, sy = h * 0.18 + 1.2;
    for (let j = 0; j < NC; j++) { const v = Math.exp(-((((j + .5) * CEL - y) / sy) ** 2) / 2) * c.p; if (v < 1e-7) continue; for (let i = 0; i < NC; i++) { const z = v * Math.exp(-((((i + .5) * CEL - x) / sx) ** 2) / 2), q = j * NC + i; if (z > E[q] && z > 1e-7) { E[q] = z; E[n + q] = Math.log(w / REF); E[2 * n + q] = Math.log(h / REF); } } } }
  for (let q = 0; q < n; q++) E[q] = Math.log(E[q] + .01) - Math.log(1.01 - E[q]);
  return [{ X: r.p3.data, canales: r.p3.dims[1], lado: r.p3.dims[2] }, { X: r.p4.data, canales: r.p4.dims[1], lado: r.p4.dims[2], modo: 'vecino' }, { X: E, canales: 3, lado: NC }];
}

const ACCIONES = {
  async cargar(m) { await cargar(m); return [{ motor, hilos: ort.env.wasm.numThreads }]; },
  async inferir(m) { const a = new Float32Array(m.externo ? await externo(m.datos, m.lado, m.umbral) : cajasRetina(await correr(m.datos, m.lado, ['boxes', 'scores']), m.umbral)); return [{ cajas: a }, [a.buffer]]; },
  // Recortes de n copas, ya a 224 px: probabilidad de que cada una esté seca
  async vivos({ datos, n }) { const t = new ort.Tensor('float32', datos, [n, 3, 224, 224]), r = await sesion.run({ input: t }), p = await r.p.getData(), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = p[i * 2 + 1]; r.p.dispose?.(); t.dispose?.(); return [{ p: a }, [a.buffer]]; },
  async cabeza(m) { cabeza = m.cabeza; return [{}]; },
  async contar(m) { const a = new Float32Array(picos(aplicarCabeza(await rasgos(m.datos, m.base), cabeza), cabeza.K, m.umbral).flat()); return [{ cajas: a }, [a.buffer]]; },
  // Probabilidad de interior por celda, para modelos de contorno
  async mapa(m) { const { K } = cabeza, s = aplicarCabeza(await rasgos(m.datos, m.base), cabeza), n = NC * NC, prob = new Float32Array(n), clase = new Uint8Array(n); for (let q = 0; q < n; q++) { let v = -1e9; for (let k = 0; k < K; k++) if (s[q * (K + 2) + k] > v) { v = s[q * (K + 2) + k]; clase[q] = k; } prob[q] = 1 / (1 + Math.exp(-v)); } return [{ prob, clase }, [prob.buffer, clase.buffer]]; },
  async nuevo(m) { curso = { D: m.D, K: m.K, base: m.base, r: azar(7), previas: m.previas.map(p => desempacar(p, m.D, m.K, m.mapa)), lotes: [[], []] }; return [{}]; },
  // grupo: 0 fuera de la zona, 1 práctica, 2 franja apartada
  async muestrear({ datos, obj, grupo }) {
    const P = await rasgos(datos, curso.base), { D, K } = curso;
    for (const g of [1, 2]) { const q = elegir(obj, grupo.map(v => (v === g ? 1 : 0)), 1200, curso.r); if (!q.length) continue; const h = new Float32Array(q.length * K), s = new Float32Array(q.length * 2), m = new Uint8Array(q.length); q.forEach((c, i) => { for (let k = 0; k < K; k++) h[i * K + k] = obj.h[c * K + k]; s[i * 2] = obj.s[c * 2]; s[i * 2 + 1] = obj.s[c * 2 + 1]; m[i] = obj.m[c]; }); curso.lotes[g - 1].push({ n: q.length, X: rasgosEn(P, D, q), h, s, m }); }
    return [{}];
  },
  async practicar({ final }) {
    const { D, K, previas, lotes } = curso, L = [...previas, ...lotes[0], ...(final ? lotes[1] : [])], c = await entrenarCabeza(L, D, K, { avance: f => post({ tipo: 'practica', f, texto: final ? 'Entrenando con todos los ejemplos' : 'Entrenando para la prueba' }) });
    const muestras = final ? empacar(L, c) : null; if (final) curso = null; delete c.act; return [{ cabeza: c, muestras }];
  },
};
self.onmessage = async ({ data: m }) => {
  try { const [r, t] = await ACCIONES[m.tipo](m); post({ ...r, tipo: 'listo', id: m.id }, t); }
  catch (e) { post({ tipo: 'error', id: m.id, mensaje: String(e?.message || e) }); }
};
