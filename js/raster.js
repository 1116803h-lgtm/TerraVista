// Lectura de fotos, ortofotos y juegos de bandas con una misma interfaz:
//   fuente.leer(x0, y0, x1, y1, w, h) -> { w, h, bandas: Float32Array[] }  (NaN = sin dato)
import { fromBlob, Pool } from '../vendor/geotiff.mjs';
import exifr from '../vendor/exifr.mjs';
import { Geo } from './geo.js';

let pool = null;
const obtenerPool = () => (pool ??= new Pool(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))));

const num = v => { const n = parseFloat(Array.isArray(v) ? v[0] : v); return Number.isFinite(n) ? n : undefined; };

async function metadatos(archivo) {
  try {
    const m = await exifr.parse(archivo, { xmp: true, tiff: true, exif: true, gps: true, mergeOutput: true, multiSegment: true }) || {};
    return m;
  } catch { return {}; }
}

// GSD de una foto vertical: altura sobre el terreno y focal equivalente a 35 mm (diagonal de 43.27 mm).
export function gsdFoto(alturaM, f35, w, h) { return alturaM * 43.27 / (f35 * Math.hypot(w, h)); }

// Una foto recortada conserva en EXIF su tamaño original: el ángulo de visión corresponde a ese, no al recorte.
function tamanoOriginal(m, w, h) {
  const a = num(m.ExifImageWidth), b = num(m.ExifImageHeight); if (!a || !b) return [w, h];
  const q = Math.max(a, b) / Math.min(a, b), p = Math.max(w, h) / Math.min(w, h); return Math.abs(q - p) > 0.01 && a * b > w * h ? [a, b] : [w, h];
}

export class FuenteFoto {
  static async abrir(archivo) {
    const o = new FuenteFoto();
    o.nombre = archivo.name; o.img = await createImageBitmap(archivo);
    o.ancho = o.img.width; o.alto = o.img.height; o.nb = 3; o.nombres = ['Rojo', 'Verde', 'Azul'];
    o.tipo = 'uint8'; o.meta = await metadatos(archivo);
    o.altura = num(o.meta.RelativeAltitude); o.f35 = num(o.meta.FocalLengthIn35mmFormat ?? o.meta.FocalLengthIn35mmFilm);
    o.gsd = o.altura > 0 && o.f35 ? gsdFoto(o.altura, o.f35, ...tamanoOriginal(o.meta, o.ancho, o.alto)) : null;
    o.gsdOrigen = o.gsd ? 'exif' : null; o.geo = null;
    return o;
  }
  async leer(x0, y0, x1, y1, w, h) {
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(this.img, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h, B = [0, 1, 2].map(() => new Float32Array(n));
    for (let i = 0; i < n; i++) {
      if (d[i * 4 + 3] === 0) { B[0][i] = B[1][i] = B[2][i] = NaN; continue; }
      B[0][i] = d[i * 4]; B[1][i] = d[i * 4 + 1]; B[2][i] = d[i * 4 + 2];
    }
    return { w, h, bandas: B };
  }
}

const TIPOS = { 1: 'uint', 2: 'int', 3: 'float' };

export class FuenteTiff {
  static async abrir(archivo) {
    const o = new FuenteTiff(); o.nombre = archivo.name;
    const t = await fromBlob(archivo), n = await t.getImageCount(), im = await t.getImage(0);
    o.ancho = im.getWidth(); o.alto = im.getHeight();
    o.tipo = (TIPOS[im.getSampleFormat(0)] || 'uint') + im.getBitsPerSample(0);
    const total = im.getSamplesPerPixel();
    const dir = im.fileDirectory, campo = async k => { try { return dir.hasTag(k) ? await dir.loadValue(k) : undefined; } catch { return undefined; } };
    const extra = await campo('ExtraSamples'), nd = im.getGDALNoData();
    o.noData = nd === null || nd === undefined ? null : Number(nd);
    // La última banda es transparencia si el archivo lo declara así
    o.alfa = extra && [1, 2].includes(extra[extra.length - 1]) ? total - 1 : -1;
    o.nb = o.alfa >= 0 ? total - 1 : total;
    if (!(o.alfa >= 0) && o.tipo === 'uint8' && total === 4) { // 4 bandas de 8 bits: ¿alfa sin declarar?
      const w = Math.min(256, o.ancho), h = Math.min(256, o.alto);
      const cx = (o.ancho - w) >> 1, cy = (o.alto - h) >> 1;
      const [a] = await im.readRasters({ window: [cx, cy, cx + w, cy + h], samples: [3], pool: obtenerPool() });
      if (a.every(v => v === 0 || v === 255) && a.some(v => v === 255)) { o.alfa = 3; o.nb = 3; }
    }
    o.nombres = [];
    for (let i = 0; i < o.nb; i++) {
      let d = null; try { d = (await im.getGDALMetadata(i))?.DESCRIPTION; } catch { /* sin metadatos GDAL */ }
      o.nombres.push(d || null);
    }
    // Niveles: imagen completa y vistas reducidas internas
    o.niveles = [im];
    for (let i = 1; i < n; i++) {
      const v = await t.getImage(i);
      const st = v.fileDirectory.hasTag('NewSubfileType') ? await v.fileDirectory.loadValue('NewSubfileType') : 0;
      if ((st & 4) || v.getSamplesPerPixel() !== total || v.getWidth() >= o.niveles.at(-1).getWidth()) continue;
      if (Math.abs(v.getWidth() / v.getHeight() - o.ancho / o.alto) < 0.02 * o.ancho / o.alto + 0.02) o.niveles.push(v);
    }
    o.geo = await leerGeo(im, campo); o.gsd = o.geo ? o.geo.gsd() : null; o.gsdOrigen = o.geo ? 'geo' : null;
    o.meta = {};
    if (!o.geo) {
      o.meta = await metadatos(archivo);
      const alt = num(o.meta.RelativeAltitude), f35 = num(o.meta.FocalLengthIn35mmFormat ?? o.meta.FocalLengthIn35mmFilm);
      if (alt > 0 && f35) { o.gsd = gsdFoto(alt, f35, o.ancho, o.alto); o.gsdOrigen = 'exif'; }
    }
    return o;
  }

  async leer(x0, y0, x1, y1, w, h, avance) {
    const esc = (x1 - x0) / w; // píxeles originales por píxel pedido
    let niv = this.niveles[0], f = 1;
    for (const v of this.niveles) { const k = this.ancho / v.getWidth(); if (k <= esc * 1.01) { niv = v; f = k; } }
    const NW = niv.getWidth(), NH = niv.getHeight();
    const a0 = x0 / f, b0 = y0 / f, sx = (x1 - x0) / f / w, sy = (y1 - y0) / f / h; // píxeles de nivel por píxel de salida
    const n = w * h, nb = this.nb, B = Array.from({ length: nb }, () => new Float32Array(n)), cta = new Uint32Array(n);
    const muestras = Array.from({ length: nb }, (_, i) => i); if (this.alfa >= 0) muestras.push(this.alfa);
    const nd = this.noData, reducir = sx > 1.01 || sy > 1.01;
    const wx0 = Math.max(0, Math.floor(a0 - 1)), wx1 = Math.min(NW, Math.ceil(a0 + w * sx + 1));
    const wy0 = Math.max(0, Math.floor(b0 - 1)), wy1 = Math.min(NH, Math.ceil(b0 + h * sy + 1));
    if (wx1 <= wx0 || wy1 <= wy0) { B.forEach(b => b.fill(NaN)); return { w, h, bandas: B }; }
    const bloque = niv.getTileHeight() || 256;
    if (reducir) {
      // Promedio por área, leyendo franjas para no cargar toda la ortofoto en memoria
      const alto = Math.max(bloque, Math.floor(16e6 / (wx1 - wx0) / bloque) * bloque);
      for (let y = wy0; y < wy1;) {
        const yf = Math.min(wy1, (Math.floor(y / alto) + 1) * alto);
        const r = await niv.readRasters({ window: [wx0, y, wx1, yf], samples: muestras, pool: obtenerPool() });
        const W = wx1 - wx0, al = this.alfa >= 0 ? r[nb] : null;
        for (let j = y; j < yf; j++) {
          const q = Math.floor((j + 0.5 - b0) / sy); if (q < 0 || q >= h) continue;
          for (let i = wx0; i < wx1; i++) {
            const p = Math.floor((i + 0.5 - a0) / sx); if (p < 0 || p >= w) continue;
            const s = (j - y) * W + i - wx0; if (al && al[s] === 0) continue;
            let v = r[0][s]; if (v !== v || (nd !== null && v === nd && todas(r, nb, s, nd))) continue;
            const d = q * w + p; cta[d]++;
            for (let k = 0; k < nb; k++) B[k][d] += r[k][s];
          }
        }
        y = yf; avance?.((y - wy0) / (wy1 - wy0));
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < nb; k++) B[k][i] = cta[i] ? B[k][i] / cta[i] : NaN;
    } else {
      const r = await niv.readRasters({ window: [wx0, wy0, wx1, wy1], samples: muestras, pool: obtenerPool() });
      const W = wx1 - wx0, H = wy1 - wy0, al = this.alfa >= 0 ? r[nb] : null;
      const malo = s => (al && al[s] === 0) || r[0][s] !== r[0][s] || (nd !== null && r[0][s] === nd && todas(r, nb, s, nd));
      for (let q = 0; q < h; q++) for (let p = 0; p < w; p++) {
        const d = q * w + p, u = a0 + (p + 0.5) * sx - 0.5 - wx0, v = b0 + (q + 0.5) * sy - 0.5 - wy0;
        if (u < -0.6 || v < -0.6 || u > W - 0.4 || v > H - 0.4) { for (let k = 0; k < nb; k++) B[k][d] = NaN; continue; }
        const i0 = Math.max(0, Math.min(W - 1, Math.floor(u))), j0 = Math.max(0, Math.min(H - 1, Math.floor(v)));
        const i1 = Math.min(W - 1, i0 + 1), j1 = Math.min(H - 1, j0 + 1), fx = Math.max(0, u - i0), fy = Math.max(0, v - j0);
        const s = [j0 * W + i0, j0 * W + i1, j1 * W + i0, j1 * W + i1];
        if (s.some(malo)) { const c = Math.round(Math.min(H - 1, Math.max(0, v))) * W + Math.round(Math.min(W - 1, Math.max(0, u)));
          const m = malo(c); for (let k = 0; k < nb; k++) B[k][d] = m ? NaN : r[k][c]; continue; }
        const g = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
        for (let k = 0; k < nb; k++) { const R = r[k]; B[k][d] = R[s[0]] * g[0] + R[s[1]] * g[1] + R[s[2]] * g[2] + R[s[3]] * g[3]; }
      }
    }
    return { w, h, bandas: B };
  }
}
function todas(r, nb, s, nd) { for (let k = 0; k < nb; k++) if (r[k][s] !== nd) return false; return true; }

async function leerGeo(im, campo) {
  const claves = im.getGeoKeys?.(); if (!claves) return null;
  const esc = await campo('ModelPixelScale'), tie = await campo('ModelTiepoint'), tr = await campo('ModelTransformation');
  let m = null;
  if (tr) m = [tr[0], tr[1], tr[3], tr[4], tr[5], tr[7]];
  else if (esc && tie) m = [esc[0], 0, tie[3] - tie[0] * esc[0], 0, -esc[1], tie[4] + tie[1] * esc[1]];
  if (!m) return null;
  const geogr = claves.GTModelTypeGeoKey === 2;
  let epsg = geogr ? claves.GeographicTypeGeoKey : claves.ProjectedCSTypeGeoKey ?? claves.ProjectedCRSGeoKey;
  if (!epsg || epsg === 32767) epsg = null;
  const crudo = {};
  for (const k of ['ModelPixelScale', 'ModelTiepoint', 'ModelTransformation', 'GeoKeyDirectory', 'GeoDoubleParams', 'GeoAsciiParams']) crudo[k] = await campo(k);
  return new Geo(m, epsg, geogr, crudo);
}

// Banda a partir del nombre del archivo o de la descripción interna
const PATRONES = [
  ['E', /(_MS_RE\b|red[\s_-]?edge|borde|(^|[_\W])RE([_\W]|$))/i], ['N', /(_MS_NIR\b|nir|infrar|near)/i], ['S', /(swir)/i],
  ['T', /(lwir|therm|t[eé]rm)/i], ['R', /(_MS_R\b|(^|[_\W])red([_\W]|$)|rojo|(^|[_\W])R([_\W]|$))/i],
  ['G', /(_MS_G\b|green|verde|(^|[_\W])G([_\W]|$))/i], ['B', /(_MS_B\b|blue|azul|(^|[_\W])B([_\W]|$))/i]];
export function bandaDeTexto(t) { for (const [k, re] of PATRONES) if (re.test(t)) return k; return null; }

// Orden de sufijos _1, _2… de MicaSense RedEdge y Altum
const MICASENSE = { 1: 'B', 2: 'G', 3: 'R', 4: 'N', 5: 'E', 6: 'T' };

// Junta varias imágenes de la misma escena sobre la cuadrícula de una de ellas: bandas sueltas,
// la foto RGB de la misma toma u ortofotos distintas del mismo lugar.
const NOMBRE = { B: 'B', G: 'G', R: 'R', E: 'RE', N: 'NIR', S: 'SWIR', T: 'T' };

export class FuenteJuego {
  static async abrir(archivos, aviso) {
    const o = new FuenteJuego(), P = [];
    for (const a of [...archivos].sort((x, y) => x.name.localeCompare(y.name, 'es', { numeric: true }))) {
      const f = /\.tiff?$/i.test(a.name) ? await FuenteTiff.abrir(a) : await FuenteFoto.abrir(a), base = a.name.replace(/\.[^.]+$/, ''), rgb = f.nb === 3 && f.tipo === 'uint8';
      let roles; if (f.nb === 1) {
        const xmp = f.meta?.BandName, mm = base.match(/^(IMG_\d+)_(\d)$/), k = bandaDeTexto(base) || (xmp && bandaDeTexto(String(xmp))) || (mm && MICASENSE[mm[2]]);
        roles = k ? { [k]: 0 } : {};
        if (!f.geo && k && P.some(p => p.f.nb === 1 && p.roles[k] !== undefined)) { aviso?.('Hay más de una toma: solo se usa la primera imagen de cada banda.'); continue; }
      } else { const r = asignarBandas(f); roles = r.roles; if (!r.seguro) o.dudoso = true; if (!f.geo && rgb && P.some(p => p.rgb)) { aviso?.('Hay más de una foto RGB: solo se usa la primera.'); continue; } }
      P.push({ f, rgb, roles, rad: f.nb === 1 ? radiometria(f) : null });
    }
    if (P.length < 2) throw new Error('Se necesitan al menos dos imágenes de la misma escena para combinarlas.');
    // La cuadrícula común es la multiespectral; la RGB, de más detalle, se ajusta a ella
    const peso = p => (p.rgb ? 0 : 1) * 4 + (p.roles.N !== undefined && p.f.nb > 1 ? 2 : 0) + (p.f.nb === 1 && p.roles.G !== undefined ? 1 : 0);
    const mejor = P.reduce((a, b) => (peso(b) > peso(a) ? b : a)); P.splice(P.indexOf(mejor), 1); P.unshift(mejor);
    const r = mejor.f; o.partes = P; o.nombre = r.nombre; o.ancho = r.ancho; o.alto = r.alto; o.geo = r.geo; o.gsd = r.gsd; o.gsdOrigen = r.gsdOrigen; o.altura = r.altura ?? num(r.meta?.RelativeAltitude); o.meta = r.meta || {}; o.tipo = r.tipo;
    const multi = P.filter(p => !p.rgb); o.calibrado = multi.length > 0 && multi.every(p => p.rad); if (!o.calibrado) P.forEach(p => { p.rad = null; });
    for (const p of P) p.t = inicial(r, p.f);
    o.nombres = []; o.claves = []; o.tipos = []; o.roles = {}; o.rolesRGB = null; let nr = 0;
    for (const p of P) {
      p.ini = o.nombres.length; const inv = Object.fromEntries(Object.entries(p.roles).map(([k, i]) => [i, k])), pre = p.rgb ? `RGB${nr++ ? nr : ''}_` : '';
      for (let i = 0; i < p.f.nb; i++) { const k = inv[i], c0 = pre + (k ? NOMBRE[k] : p.f.nb === 1 ? 'capa' : `b${i + 1}`); let c = c0, q = 2; while (o.claves.includes(c)) c = `${c0}_${q++}`;
        const n = p.ini + i; o.claves.push(c); o.tipos.push(p.f.tipo); o.nombres.push(`${c}: ${p.f.nombre}`); if (k && !p.rgb && o.roles[k] === undefined) o.roles[k] = n; }
      if (p.rgb && !o.rolesRGB) { o.rolesRGB = { R: p.ini, G: p.ini + 1, B: p.ini + 2 }; }
    }
    o.nb = o.nombres.length; if (o.rolesRGB && !Object.keys(o.roles).length) o.roles = { ...o.rolesRGB };
    return o;
  }
  // Ventana de la cuadrícula común expresada en píxeles de una de las imágenes
  static ventana({ t }, x0, y0, x1, y1) { return [x0 * t.sx + t.dx, y0 * t.sy + t.dy, x1 * t.sx + t.dx, y1 * t.sy + t.dy]; }
  async leer(x0, y0, x1, y1, w, h, avance) {
    const sal = [];
    for (const [i, p] of this.partes.entries()) {
      const v = FuenteJuego.ventana(p, x0, y0, x1, y1), r = await p.f.leer(...v, w, h);
      if (p.rad) { const c = p.rad, b = r.bandas[0];
        for (let q = 0; q < h; q++) for (let s = 0; s < w; s++) {
          const d = Math.hypot(v[0] + (s + 0.5) * (v[2] - v[0]) / w - c.cx, v[1] + (q + 0.5) * (v[3] - v[1]) / h - c.cy);
          let g = 1, e = d; for (const k of c.k) { g += k * e; e *= d; }
          b[q * w + s] = Math.max(0, b[q * w + s] - c.negro) * g * c.escala;
        } }
      sal.push(...r.bandas); avance?.((i + 1) / this.partes.length);
    }
    return { w, h, bandas: sal };
  }
  // Cada lente ve la escena desplazada, y la cámara RGB además con otro aumento.
  async alinear(avance) {
    const N = 512, W = this.ancho, H = this.alto, lado = Math.min(W, H), x0 = (W - lado) / 2, y0 = (H - lado) / 2, e = lado / N, res = [];
    const lee = async (p, t, a, b, l) => bordes((await p.f.leer(...FuenteJuego.ventana({ t }, a, b, a + l, b + l), N, N)).bandas[p.f.nb > 1 ? p.roles.G ?? 0 : 0], N);
    const centro = (t, k) => ({ sx: t.sx * k, sy: t.sy * k, dx: t.dx + W / 2 * t.sx * (1 - k), dy: t.dy + H / 2 * t.sy * (1 - k) });
    const R = await lee(this.partes[0], this.partes[0].t, x0, y0, lado), k = Math.min(1, lado / N), l2 = N * k, cx = Math.round((W - l2) / 2), cy = Math.round((H - l2) / 2);
    for (const p of this.partes.slice(1)) {
      const t0 = p.t0 ??= p.t, otra = p.rgb !== this.partes[0].rgb; let m = { pico: -1 };
      const prueba = async z => { const t = centro(t0, z), c = correlacionFase(R, await lee(p, t, x0, y0, lado), N); if (c.pico > m.pico) m = { ...c, z, t }; };
      if (otra) { for (let i = -8; i <= 8; i++) { avance?.((i + 8) / 26); await prueba(1 + i * 0.01); } const z = m.z; for (let i = -4; i <= 4; i++) { avance?.((i + 21) / 26); if (i) await prueba(z + i * 0.002); } } else await prueba(1);
      const bien = m.pico > (otra ? 8 : 6); let t = bien ? { ...m.t, dx: m.t.dx + m.dx * e * m.t.sx, dy: m.t.dy + m.dy * e * m.t.sy } : t0;
      if (bien && e > 1) { // segundo paso a resolución completa, para quedar por debajo de un píxel
        const d = correlacionFase(await lee(this.partes[0], this.partes[0].t, cx, cy, l2), await lee(p, t, cx, cy, l2), N);
        if (d.pico > 6 && Math.hypot(d.dx, d.dy) <= 3 * e) t = { ...t, dx: t.dx + d.dx * k * t.sx, dy: t.dy + d.dy * k * t.sy };
      }
      p.t = t; const c = [W / 2 * (t.sx - t0.sx) + t.dx - t0.dx, H / 2 * (t.sy - t0.sy) + t.dy - t0.dy];
      res.push({ banda: this.claves[p.ini].replace(/_R$/, ''), dx: c[0] / t.sx, dy: c[1] / t.sy, bien, pico: m.pico });
    }
    return res;
  }
}

// Relación inicial entre dos imágenes: por coordenadas si son ortofotos, o por el ángulo de visión de cada cámara
function inicial(r, f) {
  if (r === f) return { sx: 1, sy: 1, dx: 0, dy: 0 };
  if (!r.geo !== !f.geo) throw new Error(`No se puede combinar una imagen con coordenadas y otra sin ellas (${(r.geo ? f : r).nombre}).`);
  if (r.geo) {
    const a = r.geo.m, b = f.geo.m; if ((r.geo.epsg || 0) !== (f.geo.epsg || 0)) throw new Error(`Las ortofotos usan sistemas de coordenadas distintos (EPSG:${r.geo.epsg ?? '?'} y EPSG:${f.geo.epsg ?? '?'}). Expórtalas en el mismo.`);
    if (a[1] || a[3] || b[1] || b[3]) throw new Error('Una de las ortofotos está girada respecto al norte. Reexpórtala sin rotación.');
    const t = { sx: a[0] / b[0], sy: a[4] / b[4], dx: (a[2] - b[2]) / b[0], dy: (a[5] - b[5]) / b[4] };
    if (t.dx + r.ancho * t.sx <= 0 || t.dy + r.alto * t.sy <= 0 || t.dx >= f.ancho || t.dy >= f.alto) throw new Error(`${f.nombre} no se traslapa con ${r.nombre}.`); return t;
  }
  const fo = q => q.f35 ?? num(q.meta?.FocalLengthIn35mmFormat ?? q.meta?.FocalLengthIn35mmFilm), a = fo(r), b = fo(f), dg = q => Math.hypot(...tamanoOriginal(q.meta || {}, q.ancho, q.alto));
  const s = a && b ? (b * dg(f)) / (a * dg(r)) : f.ancho / r.ancho; return { sx: s, sy: s, dx: f.ancho / 2 - r.ancho / 2 * s, dy: f.alto / 2 - r.alto / 2 * s };
}

// Señal proporcional a reflectancia para cámaras DJI (P4M, Mavic 3M) con los datos XMP de cada foto:
// (DN − negro) · viñeteo / (ganancia · exposición) · ajuste del sensor / irradiancia del sensor solar.
export function radiometria(f) {
  const m = f.meta || {}, g = num(m.SensorGain), t = num(m.ExposureTime), irr = num(m.Irradiance);
  if (!g || !t || !irr || f.geo) return null;
  const exp = t > 1 ? t / 1e6 : t; // en XMP viene en microsegundos y en EXIF en segundos
  const k = String(m.VignettingData || '').split(/[,\s]+/).map(Number).filter(Number.isFinite);
  return { negro: num(m.BlackLevel) ?? 0, escala: (num(m.SensorGainAdjustment) ?? 1) / (g * exp * irr), k: k.length === 6 ? k : [],
    cx: num(m.CalibratedOpticalCenterX) ?? f.ancho / 2, cy: num(m.CalibratedOpticalCenterY) ?? f.alto / 2 };
}

function bordes(a, N) {
  const s = new Float32Array(N * N);
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const i = y * N + x, v = Math.hypot(a[i + 1] - a[i - 1], a[i + N] - a[i - N]);
    const w = 0.25 * (1 - Math.cos(2 * Math.PI * x / N)) * (1 - Math.cos(2 * Math.PI * y / N)); s[i] = v === v ? v * w : 0;
  }
  return s;
}
function fft(re, im, inv) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let l = 2; l <= n; l <<= 1) { const a = (inv ? 2 : -2) * Math.PI / l, h = l >> 1;
    for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < n; i += l) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
}
function fft2(re, im, N, inv) {
  const a = new Float64Array(N), b = new Float64Array(N);
  for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) { a[x] = re[y * N + x]; b[x] = im[y * N + x]; } fft(a, b, inv); for (let x = 0; x < N; x++) { re[y * N + x] = a[x]; im[y * N + x] = b[x]; } }
  for (let x = 0; x < N; x++) { for (let y = 0; y < N; y++) { a[y] = re[y * N + x]; b[y] = im[y * N + x]; } fft(a, b, inv); for (let y = 0; y < N; y++) { re[y * N + x] = a[y]; im[y * N + x] = b[y]; } }
}
export function correlacionFase(A, B, N) {
  const n = N * N, ar = Float64Array.from(A), ai = new Float64Array(n), br = Float64Array.from(B), bi = new Float64Array(n);
  fft2(ar, ai, N); fft2(br, bi, N);
  for (let i = 0; i < n; i++) { const r = br[i] * ar[i] + bi[i] * ai[i], m = bi[i] * ar[i] - br[i] * ai[i], q = Math.hypot(r, m) + 1e-9; ar[i] = r / q; ai[i] = m / q; }
  fft2(ar, ai, N, true);
  const lim = N / 6; let mx = -Infinity, mi = 0, s2 = 0;
  for (let i = 0; i < n; i++) { s2 += ar[i] * ar[i]; let x = i % N, y = (i / N) | 0; if (x > N / 2) x -= N; if (y > N / 2) y -= N;
    if (Math.abs(x) < lim && Math.abs(y) < lim && ar[i] > mx) { mx = ar[i]; mi = i; } }
  let dx = mi % N, dy = (mi / N) | 0; if (dx > N / 2) dx -= N; if (dy > N / 2) dy -= N;
  // Ajuste entre píxeles con los vecinos del pico
  const x = mi % N, y = (mi / N) | 0, v = (i, j) => Math.max(0, ar[((y + j + N) % N) * N + (x + i + N) % N]), fino = (m, p) => (p > m ? p / (p + mx) : -m / (m + mx));
  dx += fino(v(-1, 0), v(1, 0)); dy += fino(v(0, -1), v(0, 1));
  return { dx, dy, pico: mx / Math.sqrt(s2 / n) };
}

// Asignación inicial de bandas. `seguro` indica si vino de metadatos o es una suposición.
export function asignarBandas(f) {
  const r = {}; const pon = (k, i) => { if (r[k] === undefined) r[k] = i; };
  if (f.partes) return { roles: { ...f.roles }, seguro: !f.dudoso };
  let hallados = 0; f.nombres.forEach((t, i) => { const k = t && bandaDeTexto(t); if (k) { pon(k, i); hallados++; } });
  if (hallados >= Math.min(3, f.nb) && hallados > 0) return { roles: r, seguro: true };
  const O = { 1: '', 3: 'RGB', 4: f.tipo === 'uint8' ? 'RGBN' : 'GREN', 5: 'BGREN', 6: 'BGRENT' }[Math.min(f.nb, 7)] ?? 'BGREN';
  const s = {}; [...O].forEach((k, i) => s[k] = i);
  return { roles: s, seguro: f.nb === 3 && f.tipo === 'uint8' };
}
