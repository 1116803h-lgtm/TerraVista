export function descargar(nombre, datos, tipo) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(datos instanceof Blob ? datos : new Blob([datos], { type: tipo }));
  a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const c = v => { if (v === null || v === undefined || v !== v) return ''; const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : /^[=+@]/.test(s) ? `'${s}` : s; };
export const csv = filas => '\ufeff' + filas.map(f => f.map(c).join(',')).join('\r\n');

// Contorno cerrado y en sentido antihorario, como pide GeoJSON
const anillo = (c, P) => { const q = c.map(([x, y]) => P(x, y)), a = q.reduce((s, [x, y], i) => { const [z, w] = q[(i + 1) % q.length]; return s + (x - q[0][0]) * (w - q[0][1]) - (z - q[0][0]) * (y - q[0][1]); }, 0); if (a < 0) q.reverse(); return [...q, q[0]]; };
export function geojson(items, geo, props) {
  const ll = geo.conv, P = (x, y) => (ll ? geo.lonlat(x, y).map(v => +v.toFixed(8)) : geo.xy(x, y));
  const o = { type: 'FeatureCollection', features: items.map((it, i) => ({ type: 'Feature', properties: props(it, i), geometry: it.copa ? { type: 'Polygon', coordinates: [anillo(it.copa, P)] } : { type: 'Point', coordinates: P((it.x0 + it.x1) / 2, (it.y0 + it.y1) / 2) } })) };
  if (!ll && geo.epsg) o.crs = { type: 'name', properties: { name: `urn:ogc:def:crs:EPSG::${geo.epsg}` } };
  return JSON.stringify(o);
}

// GeoTIFF Float32 de una banda. Conserva la georreferencia de la ortofoto a la resolución del cálculo.
export function geotiff(a, w, h, fx, fy, geo, nombre) {
  const T = [], asc = s => new TextEncoder().encode(s + '\0'), k = geo?.claves || {};
  const pon = (id, tipo, v) => T.push([id, tipo, v]);
  pon(256, 4, [w]); pon(257, 4, [h]); pon(258, 3, [32]); pon(259, 3, [1]); pon(262, 3, [1]); pon(270, 2, asc(nombre)); pon(273, 4, [0]); pon(277, 3, [1]); pon(278, 4, [h]); pon(279, 4, [w * h * 4]); pon(339, 3, [3]);
  if (geo) { const m = geo.m;
    if (m[1] || m[3]) pon(34264, 12, [m[0] * fx, m[1] * fy, 0, m[2], m[3] * fx, m[4] * fy, 0, m[5], 0, 0, 0, 0, 0, 0, 0, 1]);
    else { pon(33550, 12, [m[0] * fx, -m[4] * fy, 0]); pon(33922, 12, [0, 0, 0, m[2], m[5], 0]); }
    if (k.GeoKeyDirectory) pon(34735, 3, [...k.GeoKeyDirectory]); if (k.GeoDoubleParams) pon(34736, 12, [].concat(...[k.GeoDoubleParams].map(x => (x.length === undefined ? [x] : [...x])))); if (k.GeoAsciiParams) pon(34737, 2, asc(String(k.GeoAsciiParams).replace(/\0+$/, ''))); }
  pon(42113, 2, asc('nan')); T.sort((x, y) => x[0] - y[0]);
  const tam = { 2: 1, 3: 2, 4: 4, 12: 8 }; let ext = 8 + 2 + T.length * 12 + 4; ext += ext % 8 ? 8 - ext % 8 : 0; const pos = [];
  for (const [, t, v] of T) { const n = v.length * tam[t]; if (n > 4) { pos.push(ext); ext += n + (n % 8 ? 8 - n % 8 : 0); } else pos.push(0); }
  const B = new ArrayBuffer(ext + w * h * 4), d = new DataView(B); d.setUint16(0, 0x4949); d.setUint16(2, 42, true); d.setUint32(4, 8, true); d.setUint16(8, T.length, true);
  T.forEach(([id, t, v], i) => { const e = 10 + i * 12; d.setUint16(e, id, true); d.setUint16(e + 2, t, true); d.setUint32(e + 4, v.length, true); if (id === 273) v = [ext];
    const p = pos[i] || e + 8; if (pos[i]) d.setUint32(e + 8, p, true); [...v].forEach((x, j) => t === 2 ? d.setUint8(p + j, x) : t === 3 ? d.setUint16(p + j * 2, x, true) : t === 4 ? d.setUint32(p + j * 4, x, true) : d.setFloat64(p + j * 8, x, true)); });
  const o = new Float32Array(B, ext, w * h); o.set(a); return new Blob([B], { type: 'image/tiff' });
}
