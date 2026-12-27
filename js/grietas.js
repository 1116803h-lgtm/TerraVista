// Grietas en pavimento: líneas delgadas más oscuras que su entorno inmediato.
import { componentes } from './manchas.js';

function media(a, w, h, r) { // promedio en ventana cuadrada con imagen integral
  const S = new Float64Array((w + 1) * (h + 1)), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let f = 0; for (let x = 0; x < w; x++) { f += a[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + f; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    o[y * w + x] = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); }
  return o;
}

// gris: Float32Array. sens: 0 a 1. Devuelve trazos con largo y ancho medio en píxeles.
export function buscarGrietas(gris, w, h, sens = 0.5, largoMin = 40) {
  const n = w * h, g = new Float32Array(n), malo = new Uint8Array(n); let s = 0, c = 0;
  for (let i = 0; i < n; i++) if (gris[i] === gris[i]) { s += gris[i]; c++; } const mu = s / (c || 1);
  for (let i = 0; i < n; i++) { malo[i] = gris[i] === gris[i] ? 0 : 1; g[i] = malo[i] ? mu : gris[i]; }
  const f = media(g, w, h, 1), loc = media(g, w, h, 12), d2 = new Float32Array(n), d = new Float32Array(n);
  for (let i = 0; i < n; i++) { d[i] = loc[i] - f[i]; d2[i] = d[i] * d[i]; }
  const v = media(d2, w, h, 40), k = 2.4 - 1.6 * sens, m = new Uint8Array(n), fuerte = new Uint8Array(n);
  for (let i = 0; i < n; i++) { if (malo[i]) continue; const sg = Math.sqrt(v[i]) + 1e-3; if (d[i] > k * 0.62 * sg) m[i] = 1; if (d[i] > k * sg) fuerte[i] = 1; }
  const sal = [];
  for (const q of componentes(m, w, h)) {
    if (q.length < largoMin) continue; let x0 = w, y0 = h, x1 = 0, y1 = 0, fu = 0;
    for (const i of q) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; fu += fuerte[i]; }
    const ext = Math.hypot(x1 - x0 + 1, y1 - y0 + 1); if (ext < largoMin || fu < q.length * 0.2) continue;
    // Largo por celdas ocupadas: cada celda de 4 px aporta su tramo de línea
    const cel = new Set(q.map(i => ((i / w | 0) >> 2) * 65536 + ((i % w) >> 2))), largo = Math.max(ext, cel.size * 4 * 0.8), ancho = q.length / largo;
    if (largo / ancho < 6) continue;
    sal.push({ pix: q, x0, y0, x1: x1 + 1, y1: y1 + 1, largo, ancho });
  }
  return sal;
}
