// Entrenamiento ligero: una red pequeña aprende sobre los rasgos que ya calcula un modelo grande.
// Cada celda de 4 × 4 px dice qué tan probable es que ahí esté el centro de un objeto y qué tamaño tiene.
export const LADO = 400, CEL = 4, NC = LADO / CEL, REF = 28, OCULTA = 32;
const n2 = NC * NC;

// objs: [{ x0, y0, x1, y1, c }] en píxeles del mosaico. Devuelve mapa de centros por clase, tamaños y dónde valen.
export function objetivos(objs, K) {
  const h = new Float32Array(n2 * K), s = new Float32Array(n2 * 2), m = new Uint8Array(n2), mx = new Float32Array(n2);
  for (const o of objs) {
    const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, w = Math.max(2, o.x1 - o.x0), a = Math.max(2, o.y1 - o.y0);
    if (cx < -w / 2 || cy < -a / 2 || cx > LADO + w / 2 || cy > LADO + a / 2) continue;
    const sx = w * 0.18 + 1.2, sy = a * 0.18 + 1.2, lw = Math.log(w / REF), la = Math.log(a / REF), ci = Math.floor(cx / CEL), cj = Math.floor(cy / CEL);
    for (let j = Math.max(0, Math.floor((cy - 4 * sy) / CEL)); j <= Math.min(NC - 1, Math.ceil((cy + 4 * sy) / CEL)); j++)
      for (let i = Math.max(0, Math.floor((cx - 4 * sx) / CEL)); i <= Math.min(NC - 1, Math.ceil((cx + 4 * sx) / CEL)); i++) {
        const q = j * NC + i, centro = i === ci && j === cj, g = centro ? 1 : Math.exp(-((((i + .5) * CEL - cx) / sx) ** 2 + (((j + .5) * CEL - cy) / sy) ** 2) / 2);
        if (g > h[q * K + o.c]) h[q * K + o.c] = g;
        if (g > mx[q]) { mx[q] = g; if (g > 0.5) { m[q] = 1; s[q * 2] = lw; s[q * 2 + 1] = la; } }
      }
  }
  return { h, s, m, mx };
}

export function azar(semilla = 1) { let a = semilla >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const baraja = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

// Escoge qué celdas del mosaico se guardan: todas las de objetos y una muestra del fondo.
export function elegir(obj, valida, nFondo, r) {
  const p = [], f = []; for (let q = 0; q < n2; q++) if (valida[q]) (obj.mx[q] > 0.05 ? p : f).push(q);
  return p.concat(baraja(f, r).slice(0, nFondo));
}

// lotes: [{ n, X: Float32Array(n*D), h: (n*K), s: (n*2), m: (n) }]
export async function entrenarCabeza(lotes, D, K, { epocas = 12, lr = 2e-3, decae = 1e-2, lote = 256, fondo = 1.5, avance, semilla = 1 } = {}) {
  const r = azar(semilla), H = OCULTA, S = K + 2, filas = []; lotes.forEach((l, a) => { for (let i = 0; i < l.n; i++) filas.push([a, i]); });
  if (!filas.length) throw new Error('No hay ejemplos para entrenar.');
  const mu = new Float64Array(D), va = new Float64Array(D); for (const l of lotes) for (let i = 0, k = 0; i < l.n; i++) for (let d = 0; d < D; d++, k++) mu[d] += l.X[k]; for (let d = 0; d < D; d++) mu[d] /= filas.length;
  for (const l of lotes) for (let i = 0, k = 0; i < l.n; i++) for (let d = 0; d < D; d++, k++) va[d] += (l.X[k] - mu[d]) ** 2; const inv = Float32Array.from(va, v => 1 / (Math.sqrt(v / filas.length) + 1e-3)), med = Float32Array.from(mu);
  const mxh = ([a, i]) => { const h = lotes[a].h; let v = 0; for (let c = 0; c < K; c++) v = Math.max(v, h[i * K + c]); return v; };
  let pos = filas.filter(f => mxh(f) > 0.05), neg = filas.filter(f => mxh(f) <= 0.05); if (pos.length > 15000) pos = baraja(pos, r).slice(0, 15000);
  const nNeg = Math.min(neg.length, Math.round(Math.max(3000, pos.length * fondo)));
  const nP = H * D + H + S * H + S, P = new Float32Array(nP), G = new Float32Array(nP), m1 = new Float32Array(nP), m2 = new Float32Array(nP), oB1 = H * D, oW2 = oB1 + H, oB2 = oW2 + S * H;
  const u = (o, n, e) => { const l = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) P[o + i] = (r() * 2 - 1) * l; }; u(0, H * D, D); u(oB1, H, D); u(oW2, S * H, H); u(oB2, S, H); for (let c = 0; c < K; c++) P[oB2 + c] = -3;
  const x = new Float32Array(D), z = new Float32Array(H), o = new Float32Array(S), dz = new Float32Array(H), dO = new Float32Array(S);
  const norma = ([a, i]) => { const X = lotes[a].X, k = i * D; for (let d = 0; d < D; d++) x[d] = (X[k + d] - med[d]) * inv[d]; };
  const adelante = () => { for (let h = 0; h < H; h++) { let t = P[oB1 + h]; const w = h * D; for (let d = 0; d < D; d++) t += P[w + d] * x[d]; z[h] = t > 0 ? t : 0; } for (let s = 0; s < S; s++) { let t = P[oB2 + s]; for (let h = 0; h < H; h++) t += P[oW2 + s * H + h] * z[h]; o[s] = t; } };
  let act = pos.concat(baraja(neg.slice(), r).slice(0, nNeg)), paso = 0; const pasos = epocas * Math.ceil(act.length / lote);
  for (let e = 0; e < epocas; e++) {
    if (e === epocas >> 1 && neg.length > nNeg) { // a media práctica, insiste en el fondo que todavía confunde
      const p = neg.map(f => { norma(f); adelante(); let v = -1e9; for (let c = 0; c < K; c++) v = Math.max(v, o[c]); return [v, f]; }).sort((a, b) => b[0] - a[0]).map(q => q[1]), n = nNeg >> 1;
      act = pos.concat(p.slice(0, n), baraja(p.slice(n), r).slice(0, nNeg - n));
    }
    baraja(act, r);
    for (let b = 0; b < act.length; b += lote) {
      const B = act.slice(b, b + lote); let nc = 0, nm = 0; for (const [a, i] of B) { const l = lotes[a]; for (let c = 0; c < K; c++) if (l.h[i * K + c] >= 0.999) nc++; nm += l.m[i]; } nc = Math.max(1, nc); G.fill(0);
      for (const f of B) {
        const [a, i] = f, l = lotes[a]; norma(f); for (let d = 0; d < D; d++) x[d] = r() < 0.2 ? 0 : x[d] * 1.25; adelante(); dO.fill(0);
        for (let c = 0; c < K; c++) { const q = Math.min(1 - 1e-5, Math.max(1e-5, 1 / (1 + Math.exp(-o[c])))), t = l.h[i * K + c]; // derivada de la pérdida focal respecto a la salida
          dO[c] = (t >= 0.999 ? (1 - q) ** 2 * (2 * q * Math.log(q) - (1 - q)) : (1 - t) ** 4 * q * q * (q - 2 * (1 - q) * Math.log(1 - q))) / nc; }
        if (l.m[i]) for (let k = 0; k < 2; k++) dO[K + k] = Math.max(-1, Math.min(1, o[K + k] - l.s[i * 2 + k])) / (2 * nm);
        dz.fill(0); for (let s = 0; s < S; s++) { const g = dO[s]; if (!g) continue; G[oB2 + s] += g; for (let h = 0; h < H; h++) { G[oW2 + s * H + h] += g * z[h]; dz[h] += g * P[oW2 + s * H + h]; } }
        for (let h = 0; h < H; h++) { if (!(z[h] > 0) || !dz[h]) continue; const g = dz[h], w = h * D; G[oB1 + h] += g; for (let d = 0; d < D; d++) G[w + d] += g * x[d]; }
      }
      const v = lr * Math.max(0, 1 - paso / pasos), c1 = 1 - 0.9 ** (paso + 1), c2 = 1 - 0.999 ** (paso + 1); paso++;
      for (let k = 0; k < nP; k++) { const g = G[k]; m1[k] = 0.9 * m1[k] + 0.1 * g; m2[k] = 0.999 * m2[k] + 0.001 * g * g; P[k] -= v * (decae * P[k] + m1[k] / c1 / (Math.sqrt(m2[k] / c2) + 1e-8)); }
    }
    avance?.((e + 1) / epocas); await new Promise(q => setTimeout(q));
  }
  return { P, med, inv, D, K, act };
}

// Guarda los ejemplos en 8 bits para poder seguir entrenando después con más fotos.
export function empacar(lotes, cab, maximo = 12000) {
  const { act, med, inv, D, K } = cab, paso = Math.max(1, act.length / maximo), n = Math.min(maximo, act.length), X = new Int8Array(n * D), h = new Uint8Array(n * K), s = new Float32Array(n * 2), m = new Uint8Array(n);
  for (let k = 0; k < n; k++) { const [a, i] = act[Math.floor(k * paso)], l = lotes[a]; for (let d = 0; d < D; d++) X[k * D + d] = Math.max(-127, Math.min(127, Math.round((l.X[i * D + d] - med[d]) * inv[d] * 25)));
    for (let c = 0; c < K; c++) h[k * K + c] = Math.round(l.h[i * K + c] * 255); s[k * 2] = l.s[i * 2]; s[k * 2 + 1] = l.s[i * 2 + 1]; m[k] = l.m[i]; }
  return { n, X, h, s, m, med, inv, K };
}
// mapa: posición de cada clase antigua en la lista nueva de clases
export function desempacar(p, D, K, mapa) {
  const X = new Float32Array(p.n * D), h = new Float32Array(p.n * K); for (let i = 0, k = 0; i < p.n; i++) for (let d = 0; d < D; d++, k++) X[k] = p.X[k] / 25 / p.inv[d] + p.med[d];
  for (let i = 0; i < p.n; i++) for (let c = 0; c < p.K; c++) h[i * K + mapa[c]] = p.h[i * p.K + c] / 255; return { n: p.n, X, h, s: p.s, m: p.m };
}

// partes: [{ X: Float32Array(canales*lado²), canales, lado, modo }] en orden de rasgos. Aplica la primera capa en su resolución original y amplía después.
export function aplicarCabeza(partes, { P, med, inv, D, K }) {
  const H = OCULTA, S = K + 2, oB1 = H * D, oW2 = oB1 + H, oB2 = oW2 + S * H, Z = new Float32Array(n2 * H); let d0 = 0;
  for (const p of partes) {
    const C = p.canales, L = p.lado, nn = L * L, A = new Float32Array(nn * H), W = new Float32Array(H);
    for (let c = 0; c < C; c++) { const o = c * nn, d = d0 + c; for (let h = 0; h < H; h++) W[h] = P[h * D + d] * inv[d]; for (let q = 0; q < nn; q++) { const v = p.X[o + q] - med[d], b = q * H; for (let h = 0; h < H; h++) A[b + h] += W[h] * v; } }
    if (L === NC) for (let q = 0; q < Z.length; q++) Z[q] += A[q];
    else for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) mezcla(L, i, j, p.modo, (q, w) => { const a = (j * NC + i) * H, b = q * H; for (let h = 0; h < H; h++) Z[a + h] += w * A[b + h]; });
    d0 += C;
  }
  const s = new Float32Array(n2 * S); for (let q = 0; q < n2; q++) { for (let h = 0; h < H; h++) Z[q * H + h] = Math.max(0, Z[q * H + h] + P[oB1 + h]); for (let k = 0; k < S; k++) { let t = P[oB2 + k]; for (let h = 0; h < H; h++) t += P[oW2 + k * H + h] * Z[q * H + h]; s[q * S + k] = t; } }
  return s;
}
// Ampliación bilineal (o al vecino) de una malla L × L a la de celdas
export function mezcla(L, i, j, modo, f) {
  const k = L / NC; if (modo === 'vecino') return f(Math.floor(j * k) * L + Math.floor(i * k), 1);
  const x = Math.max(0, (i + .5) * k - .5), y = Math.max(0, (j + .5) * k - .5), a = Math.floor(x), b = Math.floor(y), a1 = Math.min(L - 1, a + 1), b1 = Math.min(L - 1, b + 1), u = x - a, v = y - b;
  f(b * L + a, (1 - u) * (1 - v)); if (u) f(b * L + a1, u * (1 - v)); if (v) f(b1 * L + a, (1 - u) * v); if (u && v) f(b1 * L + a1, u * v);
}
export function rasgosEn(partes, D, celdas) {
  const X = new Float32Array(celdas.length * D); celdas.forEach((q, n) => { const i = q % NC, j = (q / NC) | 0; let d0 = n * D; for (const p of partes) { const nn = p.lado * p.lado; mezcla(p.lado, i, j, p.modo, (g, w) => { for (let c = 0; c < p.canales; c++) X[d0 + c] += w * p.X[c * nn + g]; }); d0 += p.canales; } }); return X;
}
// Picos del mapa de centros → [x0, y0, x1, y1, p, clase]
export function picos(s, K, umbral) {
  const S = K + 2, v = new Float32Array(n2), c = new Uint8Array(n2), sal = []; for (let q = 0; q < n2; q++) { let m = -1e9; for (let k = 0; k < K; k++) if (s[q * S + k] > m) { m = s[q * S + k]; c[q] = k; } v[q] = m; }
  const u = Math.log(umbral / (1 - umbral)); for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) { const q = j * NC + i, t = v[q]; if (t < u) continue; let ok = true;
    for (let b = -1; b <= 1 && ok; b++) for (let a = -1; a <= 1; a++) { const I = i + a, J = j + b; if ((a || b) && I >= 0 && J >= 0 && I < NC && J < NC && v[J * NC + I] > t) { ok = false; break; } } if (!ok) continue;
    const w = Math.exp(Math.max(-2, Math.min(2, s[q * S + K]))) * REF, h = Math.exp(Math.max(-2, Math.min(2, s[q * S + K + 1]))) * REF, x = (i + .5) * CEL, y = (j + .5) * CEL; sal.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2, 1 / (1 + Math.exp(-t)), c[q]]); }
  return sal;
}
// Quita repetidos por cercanía entre centros: no depende de la forma, así los objetos en fila no se borran entre sí.
export function separados(items, k = 0.5) {
  const t = i => Math.sqrt((i.x1 - i.x0) * (i.y1 - i.y0)), sal = [], g = new Map(); let mx = 1; for (const i of items) mx = Math.max(mx, t(i)); mx *= k;
  for (const i of items.slice().sort((a, b) => b.p - a.p)) { const x = (i.x0 + i.x1) / 2, y = (i.y0 + i.y1) / 2, a = Math.floor(x / mx), b = Math.floor(y / mx), s = t(i); let ok = true;
    for (let u = -1; u <= 1 && ok; u++) for (let v = -1; v <= 1 && ok; v++) for (const o of g.get(`${a + u},${b + v}`) || []) if (Math.hypot(o.x - x, o.y - y) <= k * Math.min(s, o.s)) { ok = false; break; }
    if (!ok) continue; const c = `${a},${b}`, o = { x, y, s }; g.has(c) ? g.get(c).push(o) : g.set(c, [o]); sal.push(i); }
  return sal;
}
// Compara un conteo con el corregido: un acierto es un centro dentro del objeto real, uno a uno.
export function comparar(pred, real) {
  const u = new Set(); let ok = 0; for (const p of pred.slice().sort((a, b) => (b.p ?? 0) - (a.p ?? 0))) { const x = (p.x0 + p.x1) / 2, y = (p.y0 + p.y1) / 2; let m = -1, md = 1;
    real.forEach((q, i) => { if (u.has(i)) return; const d = Math.max(Math.abs(x - (q.x0 + q.x1) / 2) / ((q.x1 - q.x0) / 2), Math.abs(y - (q.y0 + q.y1) / 2) / ((q.y1 - q.y0) / 2)); if (d < md) { md = d; m = i; } }); if (m >= 0) { u.add(m); ok++; } }
  return { ok, sobran: pred.length - ok, faltan: real.length - ok, reales: real.length, f1: pred.length + real.length ? 2 * ok / (pred.length + real.length) : 0 };
}

export function supresion(items, iou) {
  // NMS con cuadrícula espacial, para que miles de cajas no cuesten n²
  items.sort((a, b) => b.p - a.p); let mx = 1; for (const c of items) mx = Math.max(mx, c.x1 - c.x0, c.y1 - c.y0);
  const g = new Map(), sal = [];
  for (const c of items) {
    const gx = Math.floor((c.x0 + c.x1) / 2 / mx), gy = Math.floor((c.y0 + c.y1) / 2 / mx), A = (c.x1 - c.x0) * (c.y1 - c.y0); let ok = true;
    for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) for (const o of g.get(`${gx + i},${gy + j}`) || []) {
      const I = Math.max(0, Math.min(c.x1, o.x1) - Math.max(c.x0, o.x0)) * Math.max(0, Math.min(c.y1, o.y1) - Math.max(c.y0, o.y0));
      if (I / (A + (o.x1 - o.x0) * (o.y1 - o.y0) - I) > iou) { ok = false; break; } }
    if (!ok) continue; const k = `${gx},${gy}`; g.has(k) ? g.get(k).push(c) : g.set(k, [c]); sal.push(c);
  }
  return sal;
}
