// Contorno de cada copa: rayos desde el centro que avanzan mientras haya vegetación, sin invadir a la planta vecina.
const RAYOS = 32, N = 72;
// verde(bandas, i) dice si un píxel es vegetación. Agrega a cada objeto copa: [[x, y], …] y areaCopa en px²; null si en su centro no hay vegetación.
export async function medirCopas(fuente, items, verde, { avance, cancelado }) {
  const O = items.map(i => ({ i, x: (i.x0 + i.x1) / 2, y: (i.y0 + i.y1) / 2, r: (i.x1 - i.x0 + i.y1 - i.y0) / 4 })), mx = Math.max(1, ...O.map(o => o.r)) * 3, G = new Map(), cl = (x, y) => `${Math.floor(x / mx)},${Math.floor(y / mx)}`; for (const o of O) { const c = cl(o.x, o.y); G.has(c) ? G.get(c).push(o) : G.set(c, [o]); }
  // Se lee por bloques de muchas copas y de ahí se recorta cada una
  const rs = O.map(o => o.r).sort((a, b) => a - b), rm = rs[rs.length >> 1] || 1, lado = Math.max(16 * rm, 4 * rs.at(-1)), B = new Map(); for (const o of O) { const k = `${Math.floor(o.x / lado)},${Math.floor(o.y / lado)}`; B.has(k) ? B.get(k).push(o) : B.set(k, [o]); }
  let n = -1; for (const grupo of B.values()) {
   if (cancelado?.()) return false; const lim = f => grupo.reduce((s, o) => [Math.min(s[0], f(o) - 1.4 * o.r), Math.max(s[1], f(o) + 1.4 * o.r)], [Infinity, -Infinity]), [bx, bX] = lim(o => o.x), [by, bY] = lim(o => o.y), ef = Math.max(2.7 * rm / N, (bX - bx) / 1600, (bY - by) / 1600), bw = Math.ceil((bX - bx) / ef), bh = Math.ceil((bY - by) / ef);
   const d = await fuente.leer(bx, by, bx + bw * ef, by + bh * ef, bw, bh), V = new Uint8Array(bw * bh); for (let q = 0; q < V.length; q++) V[q] = verde(d.bandas, q) ? 1 : 0;
   for (const o of grupo) { n++;
    const L = 1.35 * o.r, esc = 2 * L / N, m = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = Math.floor((o.x - L + (i + .5) * esc - bx) / ef), b = Math.floor((o.y - L + (j + .5) * esc - by) / ef); if (a >= 0 && b >= 0 && a < bw && b < bh) m[j * N + i] = V[b * bw + a]; }
    const es = (x, y) => { const a = Math.round(x), b = Math.round(y); if (a < 1 || b < 1 || a >= N - 1 || b >= N - 1) return false; let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += m[(b + j) * N + a + i]; return s >= 5; };
    const ve = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of G.get(cl(o.x + i * mx, o.y + j * mx)) || []) if (p !== o) { const dx = p.x - o.x, dy = p.y - o.y, D = Math.hypot(dx, dy); if (D > 1e-6 && D < o.r * 1.35 + p.r * 1.35) ve.push([dx / D, dy / D, Math.max(0, Math.min(D, (D * D + o.r * o.r - p.r * p.r) / (2 * D)))]); }
    const c = N / 2 - .5, R = []; let dentro = 0; for (let k = 0; k < RAYOS; k++) { const a = k / RAYOS * 2 * Math.PI, u = Math.cos(a), v = Math.sin(a); let tope = L / esc - 2, ult = 0; for (const [x, y, D] of ve) { const g = u * x + v * y; if (g > 1e-3) tope = Math.min(tope, D / g / esc); }
      for (let t = 0, no = 0; t <= tope; t += .5) { if (es(c + u * t, c + v * t)) { ult = t; no = 0; } else if (++no > 0.12 * N) break; } if (ult) dentro++; R.push(ult); }
    if (dentro < RAYOS / 2) { o.i.copa = null; o.i.areaCopa = 0; } else { // mediana de tres rayos: quita picos sueltos
      const P = R.map((_, k) => { const r = [R[(k + RAYOS - 1) % RAYOS], R[k], R[(k + 1) % RAYOS]].sort((a, b) => a - b)[1] * esc, a = k / RAYOS * 2 * Math.PI; return [o.x + r * Math.cos(a), o.y + r * Math.sin(a)]; }); let s = 0; P.forEach(([x, y], k) => { const [z, w] = P[(k + 1) % RAYOS]; s += x * w - z * y; }); o.i.copa = P; o.i.areaCopa = Math.abs(s) / 2; }
   }
   avance?.(`Midiendo copa ${n + 1} de ${O.length}`, (n + 1) / O.length); await new Promise(q => setTimeout(q));
  }
  return true;
}
