// node pruebas/formula.test.mjs
import { compilar } from '../js/formula.js';
const v = { NIR: 0.5, R: 0.1, RGB_G: 0.3, NDVI: 0.7 }, n = Object.keys(v); let mal = 0;
const da = (t, e) => { const r = compilar(t, n).f(v); if (Math.abs(r - e) > 1e-12) { mal++; console.log('MAL', t, r, e); } };
da('(NIR - R) / (NIR + R)', 0.4 / 0.6); da('nd(nir, r)', 0.4 / 0.6); da('-NIR^2', -0.25); da('2^3^2 * R', 51.2); da('1 - 2 - 3 + R', -3.9); da('8/4/2*R', 0.1);
da('si(NDVI > 0.4, NIR, 0)', 0.5); da('si(NDVI > 0.4 , 0; NIR)', 0); da('sqrt(NIR*2) + abs(-R)', 1.1); da('max(NIR, R) - min(NIR, R)', 0.4); da('(NIR >= 0.5) * (R != 0.1)', 0); da('1.5e-1*RGB_G', 0.045); da('NIR**2', 0.25); da('ln(exp(R))', 0.1);
if (!Number.isNaN(compilar('NIR/(R-0.1)', n).f(v))) { mal++; console.log('MAL división entre cero'); }
for (const t of ['', '2+3', 'NIR R', '(NIR', 'NIR +', 'constructor', 'toString(R)', 'nd(NIR)', 'R $ 2', 'R)', 'SWIR*2']) { try { compilar(t, n); mal++; console.log('MAL aceptó', t); } catch (e) { console.log(`«${t}»: ${e.message}`); } }
console.log(mal ? `${mal} fallas` : 'todo bien'); process.exit(mal ? 1 : 0);
