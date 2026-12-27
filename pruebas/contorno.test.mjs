// node pruebas/contorno.test.mjs — separar manchas pegadas a objetos y trazar su contorno
import fs from 'node:fs'; import assert from 'node:assert';
const d = new URL('./tmpc/', import.meta.url); fs.mkdirSync(d, { recursive: true }); for (const f of ['aprender', 'contorno']) fs.writeFileSync(new URL(`${f}.mjs`, d), fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8').replace('./aprender.js', './aprender.mjs'));
const C = await import(new URL('contorno.mjs', d)); fs.rmSync(d, { recursive: true });
const M = new C.Mapa(60, 40); for (const [a, b, c, e] of [[5, 5, 12, 35], [15, 5, 22, 35], [30, 10, 50, 15], [55, 1, 56, 2]]) for (let y = b; y < e; y++) for (let x = a; x < c; x++) { M.v[y * 60 + x] = 0.9; M.p[y * 60 + x] = 1; }
const o = C.objetosDe(M.cerrar(), 0.5, { orillaC: 1, areaMin: 5 }); assert.equal(o.length, 3); assert.deepEqual(o.map(x => Math.round(C.area(x.p) / 10)), [29, 29, 15]);
const t = [[0, 0], [10, 0], [10, 100], [0, 100]]; assert(Math.abs(C.radio(t) - 5) < 0.3); assert(C.alargado(t) > 10); assert.equal(C.simplificar([[0, 0], [5, 0.1], [10, 0]], 1).length, 2); console.log('todo bien');
