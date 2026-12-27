// Conteo con modelos de detección: recorre la imagen por mosaicos a la resolución que el modelo espera.
export const MODELOS = {
  arboles: { nombre: 'Árboles', url: 'modelos/arboles.onnx', peso: '66 MB', gsd: 0.10, lado: 400, umbral: 0.3, iou: 0.15,
    origen: 'DeepForest (Weecology, licencia MIT)' },
  ganado: { nombre: 'Ganado', url: 'modelos/ganado.onnx', peso: '66 MB', gsd: 0.10, lado: 400, umbral: 0.26, iou: 0.15,
    origen: 'DeepForest Livestock (Weecology)' },
};

let w = null, sig = 1; const espera = new Map(); let alAvance = null;
function hilo() {
  if (w) return w;
  w = new Worker(new URL('./detector.worker.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data: m }) => {
    if (m.tipo === 'descarga') return alAvance?.(`Descargando modelo: ${(m.n / 1e6).toFixed(0)} MB`, m.total ? m.n / m.total : 0);
    if (m.tipo === 'preparando') return alAvance?.('Preparando el modelo…', 1);
    const p = espera.get(m.id); if (!p) return; espera.delete(m.id); m.tipo === 'error' ? p[1](new Error(m.mensaje)) : p[0](m);
  };
  w.onerror = e => { for (const p of espera.values()) p[1](new Error(e.message || 'Falló el hilo de detección.')); espera.clear(); w = null; };
  return w;
}
const pedir = (m, t = []) => new Promise((ok, no) => { const id = sig++; espera.set(id, [ok, no]); hilo().postMessage({ ...m, id }, t); });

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

// rgb: { r, g, b, lo:[3], hi:[3] } estira la imagen a 8 bits; region: [x0,y0,x1,y1] en píxeles de la fuente
export async function detectar(fuente, rgb, region, modelo, { gsd, umbral, cpu, cancelado, avance }) {
  alAvance = avance; const L = modelo.lado, f = modelo.gsd / gsd, T = L * f; // lado del mosaico en píxeles originales
  const info = await pedir({ tipo: 'cargar', url: new URL(`../${modelo.url}`, import.meta.url).href, cpu });
  const paso = T * 0.8, [X0, Y0, X1, Y1] = region, W = fuente.ancho, H = fuente.alto, sal = [];
  const ini = (a, b, max) => { const v = []; let x = a; for (;;) { v.push(x); if (x + T >= b) break; x = Math.min(x + paso, Math.max(a, b - T)); } return v; };
  const xs = ini(X0, X1), ys = ini(Y0, Y1), total = xs.length * ys.length; let k = 0; const t0 = performance.now();
  for (const y of ys) for (const x of xs) {
    if (cancelado?.()) return { items: [], cancelado: true, ...info };
    const r = await fuente.leer(x, y, x + T, y + T, L, L), n = L * L, d = new Float32Array(n * 3); let val = 0;
    [rgb.r, rgb.g, rgb.b].forEach((bi, c) => { const b = r.bandas[bi], lo = rgb.lo[c], q = 1 / (rgb.hi[c] - lo || 1);
      for (let i = 0; i < n; i++) { const v = b[i]; if (v === v) { d[c * n + i] = Math.min(1, Math.max(0, (v - lo) * q)); if (!c) val++; } } });
    if (val > n * 0.02) {
      const { cajas } = await pedir({ tipo: 'inferir', datos: d, lado: L, umbral }, [d.buffer]);
      const loc = []; for (let i = 0; i < cajas.length; i += 5) loc.push({ x0: cajas[i], y0: cajas[i + 1], x1: cajas[i + 2], y1: cajas[i + 3], p: cajas[i + 4] });
      for (const c of supresion(loc, modelo.iou)) {
        // Una caja cortada por el borde del mosaico la recoge completa el mosaico vecino
        const e = 2; if ((c.x0 < e && x > X0) || (c.y0 < e && y > Y0) || (c.x1 > L - e && x + T < X1) || (c.y1 > L - e && y + T < Y1)) continue;
        const q = { x0: x + c.x0 * f, y0: y + c.y0 * f, x1: x + c.x1 * f, y1: y + c.y1 * f, p: c.p }, cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2;
        if (cx >= 0 && cy >= 0 && cx < W && cy < H) sal.push(q);
      }
    }
    k++; const s = (performance.now() - t0) / k * (total - k) / 1000;
    avance?.(`Analizando mosaico ${k} de ${total}${k > 1 && s > 5 ? `, faltan ${s > 90 ? Math.round(s / 60) + ' min' : Math.round(s) + ' s'}` : ''}`, k / total);
  }
  return { items: supresion(sal, modelo.iou), motor: info.motor, hilos: info.hilos, mosaicos: total };
}
