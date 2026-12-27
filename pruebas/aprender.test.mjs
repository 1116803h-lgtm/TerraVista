// node pruebas/aprender.test.mjs — la cabeza aprende a ubicar y distinguir dos clases de objetos sintéticos y sobrevive a empacar.
import fs from 'node:fs'; import assert from 'node:assert';
fs.mkdirSync(new URL('./tmp/', import.meta.url), { recursive: true }); const t = new URL('./tmp/aprender.mjs', import.meta.url); fs.copyFileSync(new URL('../js/aprender.js', import.meta.url), t);
const A = await import(t), { NC, LADO } = A, D = 24, K = 2, r = A.azar(3);
const dir = [0, 1, 2].map(() => Array.from({ length: D }, () => r() * 2 - 1));
function escena(n) { const objs = []; while (objs.length < n) { const x = 25 + r() * 350, y = 25 + r() * 350; if (objs.every(o => Math.hypot(o.cx - x, o.cy - y) > 45)) { const w = 20 + r() * 16, h = 20 + r() * 16; objs.push({ cx: x, cy: y, x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2, c: objs.length % 2 }); } }
  const X = new Float32Array(D * NC * NC); for (let q = 0; q < NC * NC; q++) { const x = (q % NC + .5) * 4, y = (Math.floor(q / NC) + .5) * 4; for (let d = 0; d < D; d++) { let v = (r() - .5) * .6; for (const o of objs) v += 2 * dir[o.c][d] * Math.exp(-((x - o.cx) ** 2 + (y - o.cy) ** 2) / 80); X[d * NC * NC + q] = v; } }
  return { objs, partes: [{ X, canales: D, lado: NC }] }; }
const lotes = [1, 2, 3].map(() => { const e = escena(20), o = A.objetivos(e.objs, K), q = A.elegir(o, new Uint8Array(NC * NC).fill(1), 1200, r), h = new Float32Array(q.length * K), s = new Float32Array(q.length * 2), m = new Uint8Array(q.length); q.forEach((c, i) => { for (let k = 0; k < K; k++) h[i * K + k] = o.h[c * K + k]; s[i * 2] = o.s[c * 2]; s[i * 2 + 1] = o.s[c * 2 + 1]; m[i] = o.m[c]; }); return { n: q.length, X: A.rasgosEn(e.partes, D, q), h, s, m }; });
const mide = c => { const e = escena(25), P = A.separados(A.picos(A.aplicarCabeza(e.partes, c), K, 0.3).map(([x0, y0, x1, y1, p, k]) => ({ x0, y0, x1, y1, p, c: k }))), f = A.comparar(P, e.objs), bien = P.filter(p => e.objs.some(o => o.c === p.c && Math.hypot(o.cx - (p.x0 + p.x1) / 2, o.cy - (p.y0 + p.y1) / 2) < 10)).length; return [f.f1, bien / P.length]; };
const c = await A.entrenarCabeza(lotes, D, K), [f, k] = mide(c); assert(f > 0.9 && k > 0.9, `F1 ${f}, clases ${k}`);
const p = A.empacar(lotes, c), c2 = await A.entrenarCabeza([A.desempacar(p, D, K, [0, 1])], D, K), [f2, k2] = mide(c2); assert(f2 > 0.9 && k2 > 0.9, `tras empacar F1 ${f2}, clases ${k2}`);
fs.rmSync(new URL('./tmp/', import.meta.url), { recursive: true }); console.log('todo bien', f.toFixed(3), k.toFixed(3), f2.toFixed(3), k2.toFixed(3));
