// node pruebas/indices.test.mjs <spectral-indices-dict.json>
// Compara cada fórmula con la publicada en Awesome Spectral Indices.
import { readFileSync } from 'node:fs';
import { INDICES } from '../js/indices.js';
const ref = JSON.parse(readFileSync(process.argv[2])).SpectralIndices, alias = { NDRE: 'NDREI' }, k = { L: 0.5, g: 2.5, C1: 6, C2: 7.5 };
let mal = 0; for (const i of INDICES) { const r = ref[alias[i.id] || i.id]; if (!r) { console.log('sin referencia', i.id); continue; }
  const b = { B: .04, G: .08, R: .05, E: .2, N: .45, S: .22, T: 30 }, K = { ...k, ...(i.id === 'EVI' ? { L: 1 } : {}) }, v = { ...K, B: b.B, G: b.G, R: b.R, RE1: b.E, RE2: b.E, N: b.N, S1: b.S };
  const e = Function(...Object.keys(v), `return ${r.formula}`)(...Object.values(v)), o = i.f(b), ok = Math.abs(e - o) < 1e-9; if (!ok) mal++; console.log(ok ? 'ok ' : 'MAL', i.id, o.toFixed(4), e.toFixed(4)); }
process.exit(mal ? 1 : 0);
