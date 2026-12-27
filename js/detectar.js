import { ANCHO, NUCLEO, Mapa, caja, area, radio, adentro, alargado, objetivosContorno, objetosDe } from './contorno.js';
import { supresion, objetivos, separados, comparar, LADO, CEL, NC, REF } from './aprender.js';

// Conteo con modelos de detección: recorre la imagen por mosaicos a la resolución que el modelo espera.
export const MODELOS = {
  arboles: { nombre: 'Árboles', url: 'modelos/arboles.onnx', peso: '66 MB', gsd: 0.10, lado: 400, umbral: 0.3, iou: 0.15,
    origen: 'DeepForest (Weecology, licencia MIT)' },
  ganado: { nombre: 'Ganado', url: 'modelos/ganado.onnx', peso: '66 MB', gsd: 0.10, lado: 400, umbral: 0.26, iou: 0.15,
    origen: 'DeepForest Livestock (Weecology)' },
  // No se redistribuye: se descarga de su sitio público la primera vez
  vehiculos: { nombre: 'Vehículos', url: 'https://huggingface.co/datasets/UAV4GEO/GeoDeep-Models/resolve/main/car_aerial_detection_yolo7_ITCVD_deepness.onnx', peso: '24 MB', gsd: 0.10, lado: 640, umbral: 0.3, iou: 0.3, externo: true,
    origen: 'Deepness / GeoDeep, YOLOv7 entrenado con ITCVD' },
};

// De qué modelo se toman los rasgos para entrenar uno propio
export const BASES = {
  arboles: { nombre: 'Árboles', url: MODELOS.arboles.url, tipo: 'retina', D: 515 },
  ganado: { nombre: 'Ganado y animales', url: MODELOS.ganado.url, tipo: 'retina', D: 515 },
  general: { nombre: 'Otro objeto (vehículos, tinacos, pacas…)', url: 'modelos/general.onnx', tipo: 'general', D: 768 },
};

let w = null, sig = 1; const espera = new Map(); let alAvance = null;
function hilo() {
  if (w) return w;
  w = new Worker(new URL('./detector.worker.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data: m }) => {
    if (m.tipo === 'descarga') return alAvance?.(`Descargando modelo: ${(m.n / 1e6).toFixed(0)} MB`, m.total ? m.n / m.total : 0);
    if (m.tipo === 'preparando') return alAvance?.('Preparando el modelo…', 1);
    if (m.tipo === 'practica') return alAvance?.(m.texto, m.f);
    const p = espera.get(m.id); if (!p) return; espera.delete(m.id); m.tipo === 'error' ? p[1](new Error(m.mensaje)) : p[0](m);
  };
  w.onerror = e => { for (const p of espera.values()) p[1](new Error(e.message || 'Falló el hilo de detección.')); espera.clear(); w = null; };
  return w;
}
const pedir = (m, t = []) => new Promise((ok, no) => { const id = sig++; espera.set(id, [ok, no]); hilo().postMessage({ ...m, id }, t); });

const dirigir = u => (/^https:/.test(u) ? u : new URL(`../${u}`, import.meta.url).href);
export const cargarModelo = (m, cpu) => pedir({ tipo: 'cargar', clave: m.archivo ? `propio:${m.id}` : dirigir(m.url), url: m.archivo ? null : dirigir(m.url), archivo: m.archivo, cpu });

// Recorre la región en mosaicos de L × L a la resolución del modelo. rgb: { r, g, b, lo:[3], hi:[3] } estira la imagen a 8 bits.
async function recorrer(fuente, rgb, region, L, f, { cancelado, avance, texto = 'Analizando', filtro, toca, rejilla = 0 }, hacer) {
  const T = L * f, paso = T * 0.8, [X0, Y0, X1, Y1] = region;
  const ini = (a, b) => { const v = []; let x = a; for (;;) { v.push(x); if (x + T >= b - 1e-6) break; const z = Math.max(a, b - T); x = Math.min(x + paso, rejilla ? a + Math.ceil((z - a) / rejilla - 1e-6) * rejilla : z); } return v; };
  let M = ini(Y0, Y1).flatMap(y => ini(X0, X1).map(x => ({ x, y, T }))); if (toca) M = M.filter(m => toca(m.x, m.y, m.x + T, m.y + T)); if (filtro) M = filtro(M); let k = 0; const t0 = performance.now();
  for (const { x, y } of M) {
    if (cancelado?.()) return -1;
    const r = await fuente.leer(x, y, x + T, y + T, L, L), n = L * L, d = new Float32Array(n * 3); let val = 0;
    [rgb.r, rgb.g, rgb.b].forEach((bi, c) => { const b = r.bandas[bi], lo = rgb.lo[c], q = 1 / (rgb.hi[c] - lo || 1);
      for (let i = 0; i < n; i++) { const v = b[i]; if (v === v) { d[c * n + i] = Math.min(1, Math.max(0, (v - lo) * q)); if (!c) val++; } } });
    if (val > n * 0.02) await hacer(d, x, y, T, r);
    k++; const s = (performance.now() - t0) / k * (M.length - k) / 1000;
    avance?.(`${texto} mosaico ${k} de ${M.length}${k > 1 && s > 5 ? `, faltan ${s > 90 ? Math.round(s / 60) + ' min' : Math.round(s) + ' s'}` : ''}`, k / M.length);
  }
  return M.length;
}

export async function detectar(fuente, rgb, region, modelo, { gsd, umbral, cpu, ...op }) {
  alAvance = op.avance; const L = modelo.lado, f = modelo.gsd / gsd, [X0, Y0, X1, Y1] = region, W = fuente.ancho, H = fuente.alto, sal = [], info = await cargarModelo(modelo, cpu);
  const total = await recorrer(fuente, rgb, region, L, f, op, async (d, x, y, T) => {
    const { cajas } = await pedir({ tipo: 'inferir', datos: d, lado: L, umbral, externo: !!(modelo.archivo || modelo.externo) }, [d.buffer]), loc = [];
    for (let i = 0; i < cajas.length; i += 6) loc.push({ x0: cajas[i], y0: cajas[i + 1], x1: cajas[i + 2], y1: cajas[i + 3], p: cajas[i + 4], c: cajas[i + 5] });
    for (const c of supresion(loc, modelo.iou)) {
      // Una caja cortada por el borde del mosaico la recoge completa el mosaico vecino
      const e = 2; if ((c.x0 < e && x > X0) || (c.y0 < e && y > Y0) || (c.x1 > L - e && x + T < X1) || (c.y1 > L - e && y + T < Y1)) continue;
      const q = { x0: x + c.x0 * f, y0: y + c.y0 * f, x1: x + c.x1 * f, y1: y + c.y1 * f, p: c.p, c: c.c }, cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2;
      if (cx >= 0 && cy >= 0 && cx < W && cy < H) sal.push(q);
    }
  });
  return total < 0 ? { items: [], cancelado: true, ...info } : { items: supresion(sal, modelo.iou), motor: info.motor, hilos: info.hilos, mosaicos: total };
}

/* ---------- modelos propios ---------- */
// cabeza: { P, med, inv, D, K } entrenada sobre los rasgos de una de las BASES
export async function detectarPropio(fuente, rgb, region, modelo, opciones) {
  const { base, cabeza, gsd: gm } = modelo, { gsd, umbral, cpu, ...op } = opciones; if (modelo.forma === 'contorno') return detectarContorno(fuente, rgb, region, modelo, opciones);
  alAvance = op.avance; const f = gm / gsd, [X0, Y0, X1, Y1] = region, sal = []; await cargarModelo(BASES[base], cpu); await pedir({ tipo: 'cabeza', cabeza });
  const total = await recorrer(fuente, rgb, region, LADO, f, op, async (d, x, y, T) => {
    const { cajas } = await pedir({ tipo: 'contar', datos: d, base: BASES[base].tipo, umbral }, [d.buffer]), e = 6;
    for (let i = 0; i < cajas.length; i += 6) { const [a, b, c, g, p, k] = cajas.subarray(i, i + 6), u = (a + c) / 2, v = (b + g) / 2; // el centro pegado al borde lo cuenta el mosaico vecino
      if ((u < e && x > X0) || (v < e && y > Y0) || (u > LADO - e && x + T < X1) || (v > LADO - e && y + T < Y1)) continue;
      const q = { x0: x + a * f, y0: y + b * f, x1: x + c * f, y1: y + g * f, p, c: k }, cx = x + u * f, cy = y + v * f; if (cx >= 0 && cy >= 0 && cx < fuente.ancho && cy < fuente.alto) sal.push(q); }
  });
  return total < 0 ? { items: [], cancelado: true } : { items: separados(sal), mosaicos: total };
}

// Copas vivas o secas (clasificador de DeepForest). Se entrenó con recortes a 10 cm por píxel agrandados a 224 px: aquí se preparan igual.
const VIVOS = { url: 'modelos/vivos.onnx', gsd: 0.10, lado: 224, lote: 8 };
export async function clasificarVivos(fuente, rgb, items, { gsd, cpu, avance, cancelado }) {
  alAvance = avance; await cargarModelo(VIVOS, cpu); const L = VIVOS.lado, n = L * L, sal = [], canales = [rgb.r, rgb.g, rgb.b];
  for (let k = 0; k < items.length; k += VIVOS.lote) {
    if (cancelado?.()) return null; const G = items.slice(k, k + VIVOS.lote), d = new Float32Array(G.length * 3 * n);
    for (const [q, it] of G.entries()) {
      const an = it.x1 - it.x0, al = it.y1 - it.y0, w = Math.min(L, Math.max(2, Math.round(an * gsd / VIVOS.gsd))), h = Math.min(L, Math.max(2, Math.round(al * gsd / VIVOS.gsd))), r = await fuente.leer(it.x0, it.y0, it.x1, it.y1, w, h);
      canales.forEach((bi, c) => { const b = r.bandas[bi], lo = rgb.lo[c], e = 1 / (rgb.hi[c] - lo || 1), v = i => { const x = b[i]; return x === x ? Math.min(1, Math.max(0, (x - lo) * e)) : 0; };
        for (let y = 0; y < L; y++) { const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * h / L - 0.5)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
          for (let x = 0; x < L; x++) { const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * w / L - 0.5)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0; d[(q * 3 + c) * n + y * L + x] = (v(y0 * w + x0) * (1 - tx) + v(y0 * w + x1) * tx) * (1 - ty) + (v(y1 * w + x0) * (1 - tx) + v(y1 * w + x1) * tx) * ty; } } });
    }
    sal.push(...(await pedir({ tipo: 'vivos', datos: d, n: G.length }, [d.buffer])).p); avance?.(`Revisando copa ${Math.min(items.length, k + G.length)} de ${items.length}`, (k + G.length) / items.length);
  }
  return sal;
}

async function detectarContorno(fuente, rgb, region, { base, cabeza, gsd: gm, areaMin }, { gsd, umbral, cpu, ...op }) {
  alAvance = op.avance; const f = gm / gsd, e = CEL * f, [X0, Y0, X1, Y1] = region, M = new Mapa(Math.ceil((X1 - X0) / e - 1e-6), Math.ceil((Y1 - Y0) / e - 1e-6)); await cargarModelo(BASES[base], cpu); await pedir({ tipo: 'cabeza', cabeza });
  const total = await recorrer(fuente, rgb, region, LADO, f, { ...op, rejilla: e }, async (d, x, y) => { const { prob, clase } = await pedir({ tipo: 'mapa', datos: d, base: BASES[base].tipo }, [d.buffer]); M.agregar(prob, clase, Math.round((x - X0) / e), Math.round((y - Y0) / e)); });
  if (total < 0) return { items: [], cancelado: true };
  return { mosaicos: total, items: objetosDe(M.cerrar(), umbral, { orillaC: NUCLEO * ANCHO / 2 / CEL, areaMin }).map(o => { const borde = o.p.map(([x, y]) => [Math.min(X1, X0 + x * e), Math.min(Y1, Y0 + y * e)]); return { ...caja(borde), borde, p: o.conf, c: o.c }; }) };
}

const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
// Objetos alargados o irregulares se aprenden por su contorno; los compactos, por su centro
export const formaDe = items => (med(items.map(i => (i.borde ? alargado(i.borde) : alargado([[i.x0, i.y0], [i.x1, i.y0], [i.x1, i.y1], [i.x0, i.y1]])))) > 2.8 ? 'contorno' : 'centro');
// Tamaño de píxel de trabajo: el objeto típico debe medir unos 28 px. Los árboles se quedan en los 10 cm del modelo original si caben bien.
export function gsdTrabajo(items, gsd, base) { const m = med(items.map(i => Math.sqrt((i.x1 - i.x0) * (i.y1 - i.y0)))) * gsd; return base === 'arboles' && m / 0.1 > 14 && m / 0.1 < 80 ? 0.1 : m / REF; }

// items: el conteo corregido, con c = posición en `clases`. previo: modelo propio que se sigue entrenando. enZona(x, y): dónde vale lo corregido.
export async function entrenarModelo(fuente, rgb, region, { items, clases, base, previo, muestras, gsd, enZona, parcial, fondo = [], cpu, ...op }) {
  alAvance = op.avance; const forma = previo ? previo.forma || 'centro' : formaDe(items), con = forma === 'contorno'; for (const i of items) { i.borde ??= [[i.x0, i.y0], [i.x1, i.y0], [i.x1, i.y1], [i.x0, i.y1]]; i.r ??= radio(i.borde); }
  const B = BASES[base], gm = previo?.gsd ?? (con ? med(items.map(i => 2 * i.r)) * gsd / ANCHO : gsdTrabajo(items, gsd, base)), f = gm / gsd, K = clases.length, n2 = NC * NC;
  // Se aparta una franja con ~30 % de los objetos para medir el acierto en algo que el modelo no vio
  const eje = con ? (med(items.map(i => (i.x1 - i.x0) / (i.y1 - i.y0))) < 1 ? 0 : 1) : region[2] - region[0] >= region[3] - region[1] ? 0 : 1, cen = i => (eje ? i.y0 + i.y1 : i.x0 + i.x1) / 2, ord = items.map(cen).sort((a, b) => a - b), corte = items.length >= 20 ? ord[Math.floor(ord.length * 0.7)] : Infinity;
  await cargarModelo(B, cpu); await pedir({ tipo: 'nuevo', D: B.D, K, base: B.tipo, previas: muestras || [], mapa: previo ? previo.clases.map(c => clases.indexOf(c)) : null });
  const areaMin = con ? Math.min(previo?.areaMin ?? Infinity, ...[items.map(i => area(i.borde)).sort((a, b) => a - b)[Math.floor(items.length * 0.1)] / (CEL * f) ** 2 * 0.2]) : undefined, toca = m => items.some(i => i.x1 > m.x && i.x0 < m.x + m.T && i.y1 > m.y && i.y0 < m.y + m.T), MAX = 40;
  const filtro = M => { M = M.filter(m => { for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (enZona(m.x + m.T * a / 4, m.y + m.T * b / 4)) return true; return toca(m); }); if (M.length <= MAX) return M;
    const con = M.filter(toca), sin = M.filter(m => !toca(m)), reparte = (L, n) => (L.length <= n ? L : Array.from({ length: n }, (_, i) => L[Math.floor(i * L.length / n)])), a = reparte(con, Math.max(30, MAX - sin.length)); return a.concat(reparte(sin, MAX - a.length)); };
  const total = await recorrer(fuente, rgb, region, LADO, f, { ...op, texto: 'Estudiando', filtro }, async (d, x, y, T, r) => {
    const T2 = i => ({ p: i.borde.map(([a, b]) => [(a - x) / f, (b - y) / f]), r: i.r / f, c: i.c }), obj = con ? objetivosContorno(items.map(T2), K) : objetivos(items.map(i => ({ x0: (i.x0 - x) / f, y0: (i.y0 - y) / f, x1: (i.x1 - x) / f, y1: (i.y1 - y) / f, c: i.c })), K),
      cerca = parcial ? (obj.cerca || objetivosContorno(items.map(T2), 1).cerca) : null, grupo = new Uint8Array(n2); let hay = false;
    for (let q = 0; q < n2; q++) { const X = x + (q % NC + .5) * CEL * f, Y = y + (Math.floor(q / NC) + .5) * CEL * f, p = (Math.floor(q / NC) * CEL + 2) * LADO + (q % NC) * CEL + 2, v = r.bandas[rgb.r][p]; if (v === v && enZona(X, Y) && (!parcial || cerca[q] || obj.mx[q] > 0.05 || fondo.some(p => adentro(p, X, Y)))) { grupo[q] = (eje ? Y : X) > corte ? 2 : 1; hay = true; } }
    if (hay) await pedir({ tipo: 'muestrear', datos: d, obj, grupo }, [d.buffer]);
  });
  if (total < 0) return null; let prueba = null;
  if (corte < Infinity) {
    const { cabeza } = await pedir({ tipo: 'practicar', final: false }), zona = region.slice(); zona[eje] = Math.max(region[eje], corte); const real = items.filter(i => cen(i) > corte), vale = L => L.filter(i => cen(i) > corte && enZona((i.x0 + i.x1) / 2, (i.y0 + i.y1) / 2)), o = { gsd, umbral: con ? 0.5 : 0.3, cpu, ...op };
    const r = await detectarPropio(fuente, rgb, zona, { base, cabeza, gsd: gm, forma, areaMin }, { ...o, texto: 'Comprobando' }); if (r.cancelado) return null; prueba = comparar(vale(r.items), real);
    const a = previo ? await detectarPropio(fuente, rgb, zona, previo, { ...o, texto: 'Comparando' }) : MODELOS[base] && !con ? await detectar(fuente, rgb, zona, MODELOS[base], { ...o, umbral: 0.02 + MODELOS[base].umbral, texto: 'Comparando' }) : null; if (a?.cancelado) return null; if (a) prueba.antes = comparar(vale(a.items), real);
  }
  const fin = await pedir({ tipo: 'practicar', final: true }); return { cabeza: fin.cabeza, muestras: fin.muestras, gsd: gm, forma, areaMin, prueba };
}
