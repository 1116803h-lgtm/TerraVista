// Clasificación asistida: el usuario etiqueta algunos objetos y el resto se asigna al tipo más parecido.
export async function rasgos(fuente, it, rgb) {
  const N = 16, r = await fuente.leer(it.x0, it.y0, it.x1, it.y1, N, N), esc = rgb.hi.map((h, i) => h - rgb.lo[i] || 1);
  const v = [], nb = r.bandas.length, dentro = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x - 7.5, y - 7.5) < 7.2 && r.bandas[0][y * N + x] === r.bandas[0][y * N + x]) dentro.push(y * N + x);
  if (dentro.length < 20) return null;
  const est = f => { let s = 0, s2 = 0; for (const i of dentro) { const q = f(i); s += q; s2 += q * q; } s /= dentro.length; return [s, Math.sqrt(Math.max(0, s2 / dentro.length - s * s))]; };
  const suma = i => { let s = 1e-6; for (let k = 0; k < nb; k++) s += Math.max(0, r.bandas[k][i]); return s; };
  for (let k = 0; k < nb; k++) v.push(...est(i => r.bandas[k][i] / suma(i)));      // color sin efecto de brillo
  v.push(...est(i => (r.bandas[rgb.g][i] - rgb.lo[1]) / esc[1]));                    // brillo y contraste
  const V = r.bandas[rgb.g]; let t = 0; for (const i of dentro) t += Math.abs(V[i] - (V[i + 1] ?? V[i])) || 0; v.push(t / dentro.length / esc[1]); // textura
  v.push(Math.log((it.x1 - it.x0) * (it.y1 - it.y0)), Math.abs(Math.log((it.x1 - it.x0) / (it.y1 - it.y0)))); // tamaño y forma
  return v;
}

export function entrenar(muestras) { // [{ v, tipo }]
  const tipos = [...new Set(muestras.map(m => m.tipo))], D = muestras[0].v.length, med = {};
  for (const t of tipos) { const q = muestras.filter(m => m.tipo === t); med[t] = Array.from({ length: D }, (_, i) => q.reduce((s, m) => s + m.v[i], 0) / q.length); }
  const g = Array.from({ length: D }, (_, i) => muestras.reduce((s, m) => s + m.v[i], 0) / muestras.length);
  const va = g.map((mu, i) => { const tot = muestras.reduce((s, m) => s + (m.v[i] - mu) ** 2, 0) / muestras.length, den = muestras.reduce((s, m) => s + (m.v[i] - med[m.tipo][i]) ** 2, 0) / Math.max(1, muestras.length - tipos.length); return den * 0.8 + tot * 0.2 + 1e-9; });
  return v => { const d = tipos.map(t => med[t].reduce((s, mu, i) => s + (v[i] - mu) ** 2 / va[i], 0) / 2), mn = Math.min(...d), e = d.map(x => Math.exp((mn - x) / 2)), S = e.reduce((a, b) => a + b), k = d.indexOf(mn); return { tipo: tipos[k], p: e[k] / S }; };
}
// Acierto estimado dejando fuera un ejemplo a la vez
export function validar(muestras) {
  let ok = 0, n = 0; for (let i = 0; i < muestras.length; i++) { const r = muestras.filter((_, j) => j !== i); if (!r.some(m => m.tipo === muestras[i].tipo)) continue; n++; if (entrenar(r)(muestras[i].v).tipo === muestras[i].tipo) ok++; }
  return n ? { ok, n } : null;
}
