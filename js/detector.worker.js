// Inferencia ONNX en un hilo aparte. Usa WebGPU si existe; si no, WebAssembly.
let sesion = null, actual = null, ort = null, motor = null;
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

async function descargar(url) {
  let cache = null; try { cache = await caches.open('terravista-modelos-v1'); } catch { /* sin almacenamiento */ }
  const g = await cache?.match(url); if (g) return new Uint8Array(await g.arrayBuffer());
  const r = await fetch(url); if (!r.ok) throw new Error(`No se pudo descargar el modelo (${r.status}).`);
  const total = +r.headers.get('content-length') || 0, partes = []; let n = 0;
  const lec = r.body.getReader();
  for (;;) { const { done, value } = await lec.read(); if (done) break; partes.push(value); n += value.length; post({ tipo: 'descarga', n, total }); }
  const b = new Uint8Array(await new Blob(partes).arrayBuffer());
  try { await cache?.put(url, new Response(b)); } catch { /* cuota llena: se vuelve a descargar la próxima vez */ }
  return b;
}

async function cargar(url, forzarCPU) {
  if (actual === url) return;
  if (!ort) await iniciar(forzarCPU);
  const b = await descargar(url); post({ tipo: 'preparando' });
  if (sesion) { await sesion.release(); sesion = null; actual = null; }
  try { sesion = await ort.InferenceSession.create(b, { executionProviders: [motor] }); }
  catch (e) { if (motor !== 'webgpu') throw e; await iniciar(true); sesion = await ort.InferenceSession.create(b, { executionProviders: ['wasm'] }); }
  actual = url;
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.tipo === 'cargar') { await cargar(m.url, m.cpu); post({ tipo: 'listo', id: m.id, motor, hilos: ort.env.wasm.numThreads }); }
    if (m.tipo === 'inferir') {
      const t = new ort.Tensor('float32', m.datos, [1, 3, m.lado, m.lado]), r = await sesion.run({ image: t });
      const c = await r.boxes.getData(), s = await r.scores.getData(), sal = [];
      for (let i = 0; i < s.length; i++) if (s[i] >= m.umbral) sal.push(c[i * 4], c[i * 4 + 1], c[i * 4 + 2], c[i * 4 + 3], s[i]);
      r.boxes.dispose?.(); r.scores.dispose?.(); t.dispose?.();
      const a = new Float32Array(sal); post({ tipo: 'cajas', id: m.id, cajas: a }, [a.buffer]);
    }
  } catch (e) { post({ tipo: 'error', id: m.id, mensaje: String(e?.message || e) }); }
};
