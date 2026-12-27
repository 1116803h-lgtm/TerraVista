// Objetos largos, irregulares o pegados: en vez de buscar centros, el modelo aprende el interior de cada objeto
// (sin su orilla) y cada mancha separada del mapa resultante es un objeto con su contorno.
import { CEL, NC } from './aprender.js';
export const ANCHO = 32, NUCLEO = 0.35; // ancho típico del objeto en px de trabajo; parte de la orilla que no se enseña como interior

export function caja(p) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x0, y0, x1, y1 }; }
export const area = p => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0)) / 2;
export const adentro = (p, x, y) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, d] = p[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) r = !r; } return r; };
export function orilla(p, x, y) { let m = Infinity; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[j], u = p[i][0] - a, v = p[i][1] - b, t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v || 1))), d = (a + t * u - x) ** 2 + (b + t * v - y) ** 2; if (d < m) m = d; } return Math.sqrt(m); }
// Medio ancho: radio del mayor círculo que cabe dentro
export function radio(p) { const b = caja(p), n = 48, dx = (b.x1 - b.x0) / n, dy = (b.y1 - b.y0) / n; let m = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = b.x0 + (i + .5) * dx, y = b.y0 + (j + .5) * dy; if (adentro(p, x, y)) m = Math.max(m, orilla(p, x, y)); } return m; }
// Qué tan alargado es: 1 para un círculo; crece con el largo o con lo irregular del contorno
export const alargado = (p, r = radio(p)) => area(p) / (Math.PI * r * r || 1);
// ¿El rectángulo toca al polígono?
export function tocaRect(p, x0, y0, x1, y1) {
  if (adentro(p, x0, y0) || adentro(p, x1, y0) || adentro(p, x1, y1) || adentro(p, x0, y1)) return true;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[j], u = p[i][0] - a, v = p[i][1] - b; let t0 = 0, t1 = 1, ok = true; // recorta cada lado contra el rectángulo
    for (const [q, r] of [[-u, a - x0], [u, x1 - a], [-v, b - y0], [v, y1 - b]]) { if (!q) { if (r < 0) ok = false; } else { const t = r / q; if (q < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); } } if (ok && t0 <= t1) return true; }
  return false;
}
// Rectángulos que envuelven las zonas; las que se enciman o tocan se juntan para no analizar ni contar dos veces lo mismo
export function regionesDe(poligonos, ancho, alto) {
  let R = poligonos.map(p => { const b = caja(p); return [Math.max(0, b.x0), Math.max(0, b.y0), Math.min(ancho, b.x1), Math.min(alto, b.y1)]; }).filter(r => r[2] > r[0] && r[3] > r[1]);
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) { R[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; R.splice(j, 1); i = -1; break; } }
  return R;
}
// Simplifica un trazo a mano (Douglas-Peucker)
export function simplificar(p, tol) {
  if (p.length < 3) return p.slice(); const [a, b] = p[0], [c, d] = p.at(-1), L = Math.hypot(c - a, d - b); let m = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) { const [x, y] = p[i], e = L ? Math.abs((c - a) * (b - y) - (a - x) * (d - b)) / L : Math.hypot(x - a, y - b); if (e > m) { m = e; k = i; } }
  return m <= tol ? [p[0], p.at(-1)] : [...simplificar(p.slice(0, k + 1), tol).slice(0, -1), ...simplificar(p.slice(k), tol)];
}

// objs: [{ p: polígono en px del mosaico, r: medio ancho, c }]. Mismo formato que objetivos() para entrenar igual.
export function objetivosContorno(objs, K) {
  const n = NC * NC, h = new Float32Array(n * K), mx = new Float32Array(n), cerca = new Uint8Array(n);
  for (const o of objs) { const b = caja(o.p), e = o.r * 0.6, f = v => Math.max(0, Math.min(NC, Math.floor(v / CEL)));
    for (let j = f(b.y0 - e); j < f(b.y1 + e + CEL); j++) for (let i = f(b.x0 - e); i < f(b.x1 + e + CEL); i++) { const x = (i + .5) * CEL, y = (j + .5) * CEL, q = j * NC + i, d = orilla(o.p, x, y); if (!adentro(o.p, x, y)) { if (d < o.r * 0.3) cerca[q] = 1; continue; } cerca[q] = 1; if (d >= NUCLEO * o.r) { h[q * K + o.c] = 1; mx[q] = 1; } } }
  return { h, s: new Float32Array(n * 2), m: new Uint8Array(n), mx, cerca };
}

// Junta los mosaicos en un solo mapa de la región, para que un objeto que cruza varios salga completo
export class Mapa {
  constructor(ancho, alto) { this.w = ancho; this.h = alto; const n = ancho * alto; if (n > 6e7) throw new Error('La región es demasiado grande para este modelo. Dibuja una zona más chica.'); this.v = new Float32Array(n); this.p = new Float32Array(n); this.c = new Uint8Array(n); }
  agregar(prob, clase, ci, cj) { for (let j = 0; j < NC; j++) { const y = cj + j; if (y < 0 || y >= this.h) continue; for (let i = 0; i < NC; i++) { const x = ci + i; if (x < 0 || x >= this.w) continue; const w = Math.min(i, j, NC - 1 - i, NC - 1 - j) + .5, a = j * NC + i, q = y * this.w + x; if (w > this.p[q]) this.c[q] = clase[a]; this.v[q] += w * prob[a]; this.p[q] += w; } } }
  cerrar() { for (let q = 0; q < this.v.length; q++) if (this.p[q]) this.v[q] /= this.p[q]; return this; }
}

// Del mapa a objetos. orillaPx: lo que se recortó al enseñar, en celdas; se devuelve creciendo cada mancha sin invadir a la vecina.
export function objetosDe(M, umbral, { orillaC, areaMin }) {
  const { w, h, v, c } = M, et = new Int32Array(w * h), pila = [], L = [];
  for (let s = 0; s < et.length; s++) { if (et[s] || v[s] < umbral) continue; const id = L.length + 1, o = { id, n: 0, s: 0, cl: new Map(), px: [] }; pila.push(s); et[s] = id;
    while (pila.length) { const q = pila.pop(), x = q % w, y = (q / w) | 0; o.n++; o.s += v[q]; o.px.push(q); o.cl.set(c[q], (o.cl.get(c[q]) || 0) + 1); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j, k = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !et[k] && v[k] >= umbral) { et[k] = id; pila.push(k); } } } L.push(o); }
  const sirve = L.filter(o => o.n >= areaMin), ok = new Uint8Array(L.length + 1); for (const o of sirve) ok[o.id] = 1; for (let q = 0; q < et.length; q++) if (et[q] && !ok[et[q]]) et[q] = 0;
  let fr = sirve.flatMap(o => o.px); for (let k = 0; k < Math.round(orillaC); k++) { const nu = []; for (const q of fr) { const x = q % w, y = (q / w) | 0; for (const [i, j] of k % 2 ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const X = x + i, Y = y + j, z = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !et[z]) { et[z] = et[q]; nu.push(z); } } } fr = nu; }
  return sirve.map(o => ({ p: contorno(et, w, h, o), conf: o.s / o.n, c: [...o.cl].sort((a, b) => b[1] - a[1])[0][0] })).filter(o => o.p.length > 2);
}
// Recorre la orilla exterior de una mancha por las aristas de las celdas
function contorno(et, w, h, o) {
  let s = Infinity; for (const q of o.px) if (q < s) s = q; while (s >= w && et[s - w] === o.id) s -= w; const es = (x, y) => x >= 0 && y >= 0 && x < w && y < h && et[y * w + x] === o.id;
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]], x0 = s % w, y0 = (s / w) | 0, P = []; let x = x0, y = y0, d = 0;
  for (let k = 0; k < 4 * w * h + 8; k++) { P.push([x, y]); x += D[d][0]; y += D[d][1]; // la mancha queda a la derecha del avance
    const iz = [[0, -1], [0, 0], [-1, 0], [-1, -1]][d], de = [[0, 0], [-1, 0], [-1, -1], [0, -1]][d]; if (es(x + iz[0], y + iz[1])) d = (d + 3) % 4; else if (!es(x + de[0], y + de[1])) d = (d + 1) % 4; if (x === x0 && y === y0 && d === 0) break; }
  const m = P.findIndex(([a, b]) => Math.hypot(a - P[0][0], b - P[0][1]) === Math.max(...P.map(([u, v]) => Math.hypot(u - P[0][0], v - P[0][1])))); return [...simplificar(P.slice(0, m + 1), 0.9).slice(0, -1), ...simplificar([...P.slice(m), P[0]], 0.9).slice(0, -1)];
}
