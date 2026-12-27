// Catálogo de índices. Las fórmulas siguen Awesome Spectral Indices
// (https://github.com/awesome-spectral-indices/awesome-spectral-indices) salvo donde se indica.
// Cada función recibe reflectancias (o valores proporcionales) de las bandas declaradas en `usa`.

export const BANDAS = {
  B: 'Azul', G: 'Verde', R: 'Rojo', E: 'Borde rojo', N: 'Infrarrojo cercano', S: 'SWIR (1.6 µm)', T: 'Térmica',
};

const seg = (a, b) => (Math.abs(b) < 1e-9 ? NaN : a / b);
const VEG = 'Vigor de la vegetación', SEQ = 'Sequía y estrés hídrico', ENF = 'Clorofila y enfermedades',
  SUE = 'Suelo', AGU = 'Agua y humedad';

// abs: la fórmula tiene constantes aditivas, así que necesita reflectancia real (0 a 1), no solo proporcional.
export const INDICES = [
  { id: 'NDVI', grupo: VEG, usa: ['N', 'R'], f: b => seg(b.N - b.R, b.N + b.R), rango: [-0.2, 0.9], paleta: 'veg',
    nombre: 'Vegetación de diferencia normalizada',
    sirve: 'Vigor y cobertura general. Se satura en follaje muy denso; ahí conviene NDRE.',
    clases: [[-1, 0, 'Agua o sombra'], [0, 0.2, 'Suelo desnudo'], [0.2, 0.4, 'Vegetación escasa o estresada'], [0.4, 0.6, 'Vegetación moderada'], [0.6, 1.01, 'Vegetación densa']] },
  { id: 'GNDVI', grupo: VEG, usa: ['N', 'G'], f: b => seg(b.N - b.G, b.N + b.G), rango: [0, 0.8], paleta: 'veg',
    nombre: 'NDVI con banda verde', sirve: 'Más sensible a la clorofila que el NDVI en cultivos ya desarrollados.' },
  { id: 'SAVI', grupo: VEG, usa: ['N', 'R'], abs: true, f: b => seg(1.5 * (b.N - b.R), b.N + b.R + 0.5), rango: [-0.1, 0.8], paleta: 'veg',
    nombre: 'Vegetación ajustada por suelo', sirve: 'Cultivo joven o pastizal ralo, donde el suelo visible altera el NDVI.' },
  { id: 'OSAVI', grupo: VEG, usa: ['N', 'R'], abs: true, f: b => seg(b.N - b.R, b.N + b.R + 0.16), rango: [-0.1, 0.8], paleta: 'veg',
    nombre: 'SAVI optimizado', sirve: 'Igual que SAVI, sin tener que elegir un factor de suelo.' },
  { id: 'EVI', grupo: VEG, usa: ['N', 'R', 'B'], abs: true, f: b => seg(2.5 * (b.N - b.R), b.N + 6 * b.R - 7.5 * b.B + 1), rango: [-0.1, 0.9], paleta: 'veg',
    nombre: 'Vegetación mejorado', sirve: 'Follaje muy denso, donde el NDVI ya no distingue diferencias.' },
  { id: 'VARI', grupo: VEG, usa: ['R', 'G', 'B'], f: b => seg(b.G - b.R, b.G + b.R - b.B), rango: [-0.3, 0.5], paleta: 'veg',
    nombre: 'Vegetación con cámara RGB', sirve: 'Verdor con cámara normal, sin infrarrojo. Es una aproximación y no sustituye al NDVI.' },
  { id: 'GLI', grupo: VEG, usa: ['R', 'G', 'B'], f: b => seg(2 * b.G - b.R - b.B, 2 * b.G + b.R + b.B), rango: [-0.15, 0.35], paleta: 'veg',
    nombre: 'Hoja verde', sirve: 'Separa planta de suelo con cámara RGB. Útil para medir cobertura.' },

  { id: 'CWSI', grupo: SEQ, usa: ['T'], relativo: true, f: b => b.T, rango: [0, 1], paleta: 'estres',
    nombre: 'Estrés hídrico relativo por temperatura',
    sirve: 'Follaje más caliente que el resto suele ser follaje que transpira menos por falta de agua. Aquí se escala entre el 2 % más frío y el 2 % más caliente de la imagen (versión simplificada, sin datos de clima).' },
  { id: 'NDMI', grupo: SEQ, usa: ['N', 'S'], f: b => seg(b.N - b.S, b.N + b.S), rango: [-0.3, 0.6], paleta: 'agua',
    nombre: 'Humedad de la vegetación', sirve: 'Contenido de agua en las hojas. Necesita SWIR, que los drones multiespectrales comunes no traen; sí Sentinel-2 y Landsat.' },
  { id: 'NGRDI', grupo: SEQ, usa: ['R', 'G'], f: b => seg(b.G - b.R, b.G + b.R), rango: [-0.2, 0.3], paleta: 'veg',
    nombre: 'Diferencia verde-rojo', sirve: 'Detecta amarillamiento y secado visibles. Funciona con RGB.' },

  { id: 'NDRE', grupo: ENF, usa: ['N', 'E'], f: b => seg(b.N - b.E, b.N + b.E), rango: [0, 0.5], paleta: 'veg',
    nombre: 'Diferencia normalizada de borde rojo', sirve: 'Baja antes que el NDVI cuando la planta pierde clorofila por enfermedad, plaga o falta de nitrógeno.' },
  { id: 'CIRE', grupo: ENF, usa: ['N', 'E'], f: b => seg(b.N, b.E) - 1, rango: [0, 2.5], paleta: 'veg',
    nombre: 'Clorofila de borde rojo', sirve: 'Casi proporcional a la clorofila del follaje. Bueno para nutrición.' },
  { id: 'CIG', grupo: ENF, usa: ['N', 'G'], f: b => seg(b.N, b.G) - 1, rango: [0, 8], paleta: 'veg',
    nombre: 'Clorofila de banda verde', sirve: 'Clorofila cuando la cámara no tiene borde rojo.' },
  { id: 'MCARI', grupo: ENF, usa: ['E', 'R', 'G'], abs: true, f: b => ((b.E - b.R) - 0.2 * (b.E - b.G)) * seg(b.E, b.R), rango: [0, 0.6], paleta: 'veg',
    nombre: 'Absorción de clorofila modificada', sirve: 'Cambios de clorofila en hoja. Se lee junto con NDRE.' },
  { id: 'PSRI', grupo: ENF, usa: ['R', 'B', 'E'], f: b => seg(b.R - b.B, b.E), rango: [-0.1, 0.4], paleta: 'estres',
    nombre: 'Senescencia de la planta', sirve: 'Sube cuando el follaje envejece, se seca o enferma. Usa la única banda de borde rojo de la cámara.' },

  { id: 'RI', grupo: SUE, usa: ['R', 'G'], f: b => seg(b.R - b.G, b.R + b.G), rango: [-0.2, 0.3], paleta: 'suelo',
    nombre: 'Enrojecimiento', sirve: 'Suelos rojizos con óxidos de hierro. También responde a turbidez en agua.' },
  { id: 'BITM', grupo: SUE, usa: ['R', 'G', 'B'], abs: true, f: b => Math.sqrt((b.B ** 2 + b.G ** 2 + b.R ** 2) / 3), rango: null, paleta: 'gris',
    nombre: 'Brillo del suelo', sirve: 'Suelos claros (secos, salinos o erosionados) contra oscuros (húmedos o con materia orgánica).' },
  { id: 'BI', grupo: SUE, usa: ['S', 'R', 'N', 'B'], f: b => seg((b.S + b.R) - (b.N + b.B), b.S + b.R + b.N + b.B), rango: [-0.4, 0.4], paleta: 'suelo',
    nombre: 'Suelo desnudo', sirve: 'Separa suelo desnudo de vegetación. Necesita SWIR.' },

  { id: 'NDWI', grupo: AGU, usa: ['G', 'N'], f: b => seg(b.G - b.N, b.G + b.N), rango: [-0.8, 0.5], paleta: 'agua',
    nombre: 'Agua superficial', sirve: 'Localiza cuerpos de agua y encharcamientos. No mide la humedad dentro del suelo.',
    clases: [[-1, -0.3, 'Vegetación o superficie seca'], [-0.3, 0, 'Suelo u otra superficie sin agua'], [0, 0.2, 'Muy húmedo o encharcado'], [0.2, 1.01, 'Agua']] },
  { id: 'MNDWI', grupo: AGU, usa: ['G', 'S'], f: b => seg(b.G - b.S, b.G + b.S), rango: [-0.6, 0.6], paleta: 'agua',
    nombre: 'Agua superficial modificado', sirve: 'Agua en zonas urbanas. Necesita SWIR.' },
];

export function calcular(indice, capas, n) {
  const sal = new Float32Array(n), b = {}, usa = indice.usa;
  for (let i = 0; i < n; i++) {
    let ok = true;
    for (const k of usa) { const v = capas[k][i]; if (!(v === v)) { ok = false; break; } b[k] = v; }
    const v = ok ? indice.f(b) : NaN;
    sal[i] = Number.isFinite(v) ? v : NaN;
  }
  if (indice.relativo) {
    const [lo, hi] = percentiles(sal, [0.02, 0.98]), d = hi - lo || 1;
    for (let i = 0; i < n; i++) sal[i] = Math.min(1, Math.max(0, (sal[i] - lo) / d));
  }
  return sal;
}

export function percentiles(a, ps) {
  const paso = Math.max(1, Math.floor(a.length / 200000)), m = [];
  for (let i = 0; i < a.length; i += paso) if (a[i] === a[i]) m.push(a[i]);
  if (!m.length) return ps.map(() => NaN);
  m.sort((x, y) => x - y);
  return ps.map(p => m[Math.min(m.length - 1, Math.floor(p * m.length))]);
}

export function estadistica(a, dentro) {
  let n = 0, s = 0, s2 = 0, mn = Infinity, mx = -Infinity;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (v !== v || (dentro && !dentro[i])) continue;
    n++; s += v; s2 += v * v; if (v < mn) mn = v; if (v > mx) mx = v;
  }
  const media = s / n;
  return { n, media, desv: Math.sqrt(Math.max(0, s2 / n - media * media)), min: mn, max: mx };
}

// Clases del catálogo o, si el índice no tiene umbrales de uso general, desviación respecto al resto de la zona.
export function clasesDe(indice, est) {
  if (indice.clases) return { tipo: 'umbral', clases: indice.clases };
  const { media: m, desv: d } = est, I = Infinity;
  return { tipo: 'relativa', clases: [[-I, m - 1.5 * d, 'Muy por debajo del promedio'], [m - 1.5 * d, m - 0.5 * d, 'Por debajo'],
    [m - 0.5 * d, m + 0.5 * d, 'Promedio'], [m + 0.5 * d, m + 1.5 * d, 'Por encima'], [m + 1.5 * d, I, 'Muy por encima del promedio']] };
}

const P = {
  veg: ['#8c2d19', '#d9793a', '#f2d479', '#a9c95a', '#3f8f3c', '#0d4f2b'],
  estres: ['#1d6b5a', '#7fbf8a', '#f3e6a0', '#e59a45', '#a62a1c'],
  agua: ['#b58a55', '#e8dcc0', '#a9d3dc', '#3a8fc0', '#0b3d80'],
  suelo: ['#f4ead6', '#dcb98a', '#b97945', '#7b3f1e'],
  gris: ['#101418', '#f6f6f2'],
};
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export function tabla(paleta) {
  const c = P[paleta].map(hex), t = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const x = i / 255 * (c.length - 1), k = Math.min(c.length - 2, Math.floor(x)), f = x - k;
    for (let j = 0; j < 3; j++) t[i * 3 + j] = c[k][j] + (c[k + 1][j] - c[k][j]) * f;
  }
  return t;
}
export const degradado = p => `linear-gradient(90deg, ${P[p].join(',')})`;
