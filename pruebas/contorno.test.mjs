// node pruebas/contorno.test.mjs — separar manchas pegadas a objetos y trazar su contorno
import fs from 'node:fs'; import assert from 'node:assert';
const d = new URL('./tmpc/', import.meta.url); fs.mkdirSync(d, { recursive: true }); for (const f of ['aprender', 'contorno']) fs.writeFileSync(new URL(`${f}.mjs`, d), fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8').replace('./aprender.js', './aprender.mjs'));
const C = await import(new URL('contorno.mjs', d)); fs.rmSync(d, { recursive: true });
const M = new C.Mapa(60, 40); for (const [a, b, c, e] of [[5, 5, 12, 35], [15, 5, 22, 35], [30, 10, 50, 15], [55, 1, 56, 2]]) for (let y = b; y < e; y++) for (let x = a; x < c; x++) { M.v[y * 60 + x] = 0.9; M.p[y * 60 + x] = 1; }
const o = C.objetosDe(M.cerrar(), 0.5, { orillaC: 1, areaMin: 5 }); assert.equal(o.length, 3); assert.deepEqual(o.map(x => Math.round(C.area(x.p) / 10)), [29, 29, 15]);
const t = [[0, 0], [10, 0], [10, 100], [0, 100]]; assert(Math.abs(C.radio(t) - 5) < 0.3); assert(C.alargado(t) > 10); assert.equal(C.simplificar([[0, 0], [5, 0.1], [10, 0]], 1).length, 2);
// zonas: rectángulos que las tocan y regiones por analizar sin repetir
const z = [[10, 10], [30, 20], [10, 30]]; assert(C.tocaRect(z, 0, 0, 100, 100)); assert(C.tocaRect(z, 12, 18, 14, 20)); assert(C.tocaRect(z, 20, 0, 22, 100)); assert(!C.tocaRect(z, 27, 10, 30, 13)); assert(!C.tocaRect(z, 40, 0, 50, 50));
const q = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]]; assert.deepEqual(C.regionesDe([q(0, 0, 10), q(80, 80, 40), q(5, 5, 10)], 100, 100), [[0, 0, 15, 15], [80, 80, 100, 100]]); assert.deepEqual(C.regionesDe([q(200, 0, 10)], 100, 100), []);
console.log('todo bien');
