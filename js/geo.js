import proj4 from '../vendor/proj4.mjs';

// Definiciones UTM por código EPSG. Cubre WGS84, NAD83 y los marcos mexicanos ITRF92 e ITRF2008.
export function defProj(epsg) {
  const g = '+ellps=GRS80 +towgs84=0,0,0 +units=m +no_defs';
  if (epsg === 4326 || epsg === 6365 || epsg === 4483 || epsg === 4269) return '+proj=longlat +datum=WGS84 +no_defs';
  if (epsg > 32600 && epsg <= 32660) return `+proj=utm +zone=${epsg - 32600} +datum=WGS84 +units=m +no_defs`;
  if (epsg > 32700 && epsg <= 32760) return `+proj=utm +zone=${epsg - 32700} +south +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 26901 && epsg <= 26923) return `+proj=utm +zone=${epsg - 26900} ${g}`;
  if (epsg >= 6366 && epsg <= 6371) return `+proj=utm +zone=${epsg - 6366 + 11} ${g}`; // Mexico ITRF2008 / UTM 11N-16N
  if (epsg >= 4484 && epsg <= 4489) return `+proj=utm +zone=${epsg - 4484 + 11} ${g}`; // Mexico ITRF92 / UTM 11N-16N
  if (epsg === 6372 || epsg === 6362) return `+proj=lcc +lat_0=12 +lon_0=-102 +lat_1=17.5 +lat_2=29.5 +x_0=2500000 +y_0=0 ${g}`;
  if (epsg === 3857) return '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs';
  return null;
}

export class Geo {
  // m: [a, b, c, d, e, f] con X = a·col + b·fila + c ; Y = d·col + e·fila + f
  constructor(m, epsg, geografico, claves) {
    this.m = m; this.epsg = epsg; this.geografico = geografico; this.claves = claves;
    const d = epsg && defProj(epsg);
    this.conv = d ? proj4(d, '+proj=longlat +datum=WGS84 +no_defs') : null;
  }
  xy(c, f) { const m = this.m; return [m[0] * c + m[1] * f + m[2], m[3] * c + m[4] * f + m[5]]; }
  lonlat(c, f) { const p = this.xy(c, f); return this.conv ? this.conv.forward(p) : null; }
  // Tamaño de píxel en metros
  gsd() {
    const m = this.m, px = Math.hypot(m[0], m[3]), py = Math.hypot(m[1], m[4]);
    if (this.geografico) return (px * 111320 * Math.cos(m[5] * Math.PI / 180) + py * 110574) / 2;
    if (this.epsg === 3857) return (px + py) / 2 * Math.cos(this.lonlat(0, 0)[1] * Math.PI / 180);
    return (px + py) / 2;
  }
}
