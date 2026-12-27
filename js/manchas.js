// Conteo sin modelo: separa los objetos del fondo por color y divide los que se tocan.

export function otsu(a) {
  let mn = Infinity, mx = -Infinity; for (const v of a) if (v === v) { if (v < mn) mn = v; if (v > mx) mx = v; }
  if (!(mx > mn)) return mn; const N = 256, h = new Float64Array(N); let n = 0;
  for (const v of a) if (v === v) { h[Math.min(N - 1, Math.floor((v - mn) / (mx - mn) * N))]++; n++; }
  let st = 0; for (let i = 0; i < N; i++) st += i * h[i]; let wb = 0, sb = 0, best = -1, u = 0;
  for (let i = 0; i < N; i++) { wb += h[i]; if (!wb) continue; const wf = n - wb; if (!wf) break; sb += i * h[i]; const d = sb / wb - (st - sb) / wf, v = wb * wf * d * d; if (v > best) { best = v; u = i; } }
  return mn + (u + 1) / N * (mx - mn);
}

export function componentes(m, w, h) {
  const et = new Int32Array(w * h), pila = new Int32Array(w * h), lista = []; let n = 0;
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || et[s]) continue; n++; let t = 0; pila[t++] = s; et[s] = n; const c = [];
    while (t) { const i = pila[--t]; c.push(i); const x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (m[j] && !et[j]) { et[j] = n; pila[t++] = j; } } }
    lista.push(c);
  }
  return lista;
}

// Distancia al fondo (chaflán 3-4). El borde del mosaico no cuenta como fondo.
export function distancia(m, w, h) {
  const d = new Float32Array(w * h), G = 1e6; for (let i = 0; i < d.length; i++) d[i] = m[i] ? G : 0;
  const v = (i, x, y, dx, dy, c) => { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) { const q = d[Y * w + X] + c; if (q < d[i]) d[i] = q; } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (d[i]) { v(i, x, y, -1, 0, 1); v(i, x, y, 0, -1, 1); v(i, x, y, -1, -1, 1.35); v(i, x, y, 1, -1, 1.35); } }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (d[i]) { v(i, x, y, 1, 0, 1); v(i, x, y, 0, 1, 1); v(i, x, y, 1, 1, 1.35); v(i, x, y, -1, 1, 1.35); } }
  return d;
}

// Devuelve objetos {cx, cy, x0..y1, area} en píxeles del mosaico. diam: ancho esperado; largo: lado mayor, para no partir objetos alargados.
export function separar(m, w, h, diam, largo = diam) {
  const D = distancia(m, w, h), sal = [], sep = 0.65 * largo, minR = Math.max(1, 0.16 * diam), minA = 0.12 * Math.PI / 4 * diam * diam;
  for (const c of componentes(m, w, h)) {
    if (c.length < minA) continue;
    const S = c.filter(i => D[i] >= minR).sort((a, b) => D[b] - D[a]), picos = [];
    const g = new Map(), q = sep; // cuadrícula de picos para buscar vecinos rápido
    for (const i of S) { const x = i % w, y = (i / w) | 0, gx = Math.floor(x / q), gy = Math.floor(y / q); let ok = true;
      for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) for (const p of g.get((gy + b) * 65536 + gx + a) || []) if ((p.x - x) ** 2 + (p.y - y) ** 2 < Math.max(sep, 0.9 * p.r) ** 2) { ok = false; break; }
      if (ok) { const p = { x, y, r: D[i], n: 0, sx: 0, sy: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 }; picos.push(p); const k = gy * 65536 + gx; g.has(k) ? g.get(k).push(p) : g.set(k, [p]); } }
    if (!picos.length) continue;
    for (const i of c) { const x = i % w, y = (i / w) | 0; let b = picos[0], bd = Infinity;
      for (const p of picos) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; b = p; } }
      b.n++; b.sx += x; b.sy += y; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; }
    for (const p of picos) if (p.n >= minA) sal.push({ cx: p.sx / p.n, cy: p.sy / p.n, x0: p.x0, y0: p.y0, x1: p.x1 + 1, y1: p.y1 + 1, area: p.n });
  }
  return sal;
}

// Modelo de color aprendido de los ejemplos marcados: P(objeto | color) con histogramas suavizados.
const Q = 16;
const celda = (r, g, b) => (Math.min(Q - 1, r * Q | 0) * Q + Math.min(Q - 1, g * Q | 0)) * Q + Math.min(Q - 1, b * Q | 0);
export function modeloColor(objeto, fondo) {
  const ho = new Float32Array(Q ** 3), hf = new Float32Array(Q ** 3);
  const llena = (h, px) => { for (const [r, g, b] of px) { const R = Math.min(Q - 1, r * Q | 0), G = Math.min(Q - 1, g * Q | 0), B = Math.min(Q - 1, b * Q | 0);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const x = R + i, y = G + j, z = B + k; if (x < 0 || y < 0 || z < 0 || x >= Q || y >= Q || z >= Q) continue; h[(x * Q + y) * Q + z] += 1 / (1 << (Math.abs(i) + Math.abs(j) + Math.abs(k))); } }
    const s = px.length * 8; for (let i = 0; i < h.length; i++) h[i] /= s || 1; };
  llena(ho, objeto); llena(hf, fondo); const t = new Float32Array(Q ** 3); for (let i = 0; i < t.length; i++) t[i] = ho[i] / (ho[i] + hf[i] + 1e-5);
  return (r, g, b) => t[celda(r, g, b)];
}

// Recorre la región a la escala en que el objeto mide ~14 píxeles. `clasifica(bandas, i)` decide si un píxel es objeto.
export async function contarManchas(fuente, region, diamPx, clasifica, { avance, cancelado, toca, largoPx = diamPx }) {
  const esc = Math.max(1, diamPx / 14), diam = diamPx / esc, M = 1024, ov = Math.ceil(Math.max(diam, largoPx / esc) * 3), util = M - 2 * ov, [X0, Y0, X1, Y1] = region;
  const nx = Math.max(1, Math.ceil((X1 - X0) / esc / util)), ny = Math.max(1, Math.ceil((Y1 - Y0) / esc / util)), sal = []; let k = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (cancelado?.()) return [];
    const x = X0 + (i * util - ov) * esc, y = Y0 + (j * util - ov) * esc; if (toca && !toca(x + ov * esc, y + ov * esc, x + (M - ov) * esc, y + (M - ov) * esc)) { k++; continue; }
    const r = await fuente.leer(x, y, x + M * esc, y + M * esc, M, M), m = new Uint8Array(M * M);
    for (let q = 0; q < m.length; q++) m[q] = clasifica(r.bandas, q) ? 1 : 0;
    limpiar(m, M, M);
    for (const o of separar(m, M, M, diam, largoPx / esc)) {
      if (o.cx < ov || o.cy < ov || o.cx >= M - ov || o.cy >= M - ov) continue;
      const cx = x + o.cx * esc, cy = y + o.cy * esc; if (cx >= X1 || cy >= Y1) continue;
      sal.push({ x0: x + o.x0 * esc, y0: y + o.y0 * esc, x1: x + o.x1 * esc, y1: y + o.y1 * esc, areaPx: o.area * esc * esc, p: null });
    }
    avance?.(`Analizando mosaico ${++k} de ${nx * ny}`, k / nx / ny); await new Promise(r => setTimeout(r));
  }
  return sal;
}
// Mayoría 3×3: quita puntos sueltos y rellena huecos
function limpiar(m, w, h) {
  const o = m.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; let s = 0; for (let a = -1; a <= 1; a++) s += o[i + a * w - 1] + o[i + a * w] + o[i + a * w + 1]; m[i] = s >= 5 ? 1 : 0; }
}
