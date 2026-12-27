import { FuenteFoto, FuenteTiff, FuenteJuego, asignarBandas, gsdFoto } from './raster.js';
import { BANDAS, INDICES, calcular, percentiles, estadistica, clasesDe, tabla, degradado } from './indices.js';
import { compilar } from './formula.js';
import { MODELOS, BASES, detectar, detectarPropio, clasificarVivos, entrenarModelo } from './detectar.js';
import { listar, guardar, borrar, muestrasDe, exportar, importar } from './modelos.js';
import { catalogo, traer, paginaSubir } from './repositorio.js';
import { caja, area, adentro, simplificar, tocaRect, regionesDe } from './contorno.js';
import { contarManchas, modeloColor, otsu } from './manchas.js';
import { medirCopas } from './copas.js';
import { buscarGrietas } from './grietas.js';
import { rasgos, entrenar, validar } from './tipos.js';
import { descargar, csv, geojson, geotiff } from './exportar.js';

const $ = id => document.getElementById(id), nf = (v, d = 0) => Number(v).toLocaleString('es-MX', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const COLORES = ['#f0a33a', '#38a3d1', '#d9534a', '#8f6bd1', '#3fae6b', '#e07fb0', '#c9c23c', '#8a5a3a'];
if ('serviceWorker' in navigator && window.isSecureContext && !new URLSearchParams(location.search).has('sinsw')) {
  navigator.serviceWorker.register('sw.js').then(async () => { // se recarga una sola vez para activar los hilos
    await navigator.serviceWorker.ready; if (!window.crossOriginIsolated && !sessionStorage.tvIso && !S.fuente && !S.ocupado) { sessionStorage.tvIso = 1; location.reload(); } }).catch(() => {});
}

const S = { fuente: null, archivos: [], roles: {}, vista: null, base: null, zonas: [], contadas: null, dib: null, items: [], ejemplos: [], que: '', tipos: [], tipoSel: null, propios: [], repo: [], marcas: [], hist: [], trazo: null,
  indice: null, valores: null, capaInd: null, grietas: null, capaG: null, contadas: null, modo: 'mover', t: { s: 1, x: 0, y: 0 }, parche: null, ocupado: false, cancel: false, arr: null, hoja: 'contar' };

/* ---------- mensajes ---------- */
function pista(t, error) { $('pista').textContent = t || ''; $('pista').classList.toggle('error', !!error); }
function avance(t, f) { $('progreso').hidden = !t; if (t) { $('progTxt').textContent = t; if (f === undefined) $('progBar').removeAttribute('value'); else $('progBar').value = f; } }
async function tarea(f) {
  if (S.ocupado) return; S.ocupado = true; S.cancel = false; botones();
  try { await f(); } catch (e) { console.error(e); pista(e.message || String(e), true); }
  S.ocupado = false; avance(); botones(); pintar();
}
function botones() {
  const h = !!S.fuente && !S.ocupado; for (const i of ['contar', 'grietas', 'indice', 'alinear']) $(i).disabled = !h;
  $('cancelar').hidden = $('cancelar2').hidden = !S.ocupado; if (S.hoja === 'contar') $('cancelar2').hidden = true; else $('cancelar').hidden = true; $('entrenar').disabled = !h; $('copas').disabled = $('vivos').disabled = !h || !S.items.length; $('vivos').hidden = !paraCopas(); $('clasificar').disabled = !h || new Set(S.items.filter(i => i.manual).map(i => i.tipo)).size < 2;
}

/* ---------- abrir ---------- */
const esTiff = a => /\.tiff?$/i.test(a.name);
async function abrir(lista) {
  const a = [...lista].filter(f => /\.(tiff?|jpe?g|png|webp)$/i.test(f.name)); if (!a.length) return pista('Formato no compatible. Usa JPG, PNG o TIFF.', true);
  await tarea(async () => {
    pista(''); avance('Abriendo…'); $('combinar').hidden = true; const tifs = a.filter(esTiff);
    if (a.length > 1 && tifs.length) { const pr = await Promise.all(tifs.map(t => FuenteTiff.abrir(t))); if (pr.some(f => f.nb === 1)) return combinar(a); }
    S.archivos = a; $('lista').hidden = a.length < 2; $('lista').replaceChildren(...a.map((f, i) => new Option(f.name, i))); await abrirUno(a[0]); $('combinar').hidden = a.length < 2;
  });
}
async function combinar(a) {
  avance('Combinando capas…'); const av = [], f = await FuenteJuego.abrir(a, t => av.push(t)); S.archivos = a; $('lista').hidden = $('combinar').hidden = true; await usar(f);
  if (!f.geo) await alinear(); if (av.length) pista([$('pista').textContent, ...new Set(av)].filter(Boolean).join(' '), true);
}
const capas = nuevas => tarea(async () => { const act = S.fuente?.partes ? S.archivos : S.fuente ? [S.archivos[+$('lista').value || 0]] : []; await combinar([...act.filter(x => ![...nuevas].some(n => n.name === x.name && n.size === x.size)), ...nuevas]); });
const abrirUno = async a => usar(esTiff(a) ? await FuenteTiff.abrir(a) : await FuenteFoto.abrir(a));

async function usar(f) {
  Object.assign(S, { desde: null, fuente: f, zonas: [], contadas: null, dib: null, items: [], ejemplos: [], marcas: [], hist: [], trazo: null, tipos: [], tipoSel: null, indice: null, valores: null, capaInd: null, grietas: null, capaG: null, parche: null });
  for (const i of ['resConteo', 'resIndice', 'resPav']) $(i).hidden = true; $('nEj').textContent = '0 marcados'; $('indice').value = '';
  const { roles, seguro } = asignarBandas(f); S.roles = roles; S.seguro = seguro;
  await leerVista(); ficha(); listaIndices(); listaTipos(); listaZonas(); leeMarcas(); $('notaEntreno').textContent = ''; $('contarCon').hidden = true; $('vacio').hidden = true; $('herramientas').hidden = false; modo('mover'); ajustar();
}
async function leerVista() {
  const f = S.fuente, k = Math.min(1, 2400 / Math.max(f.ancho, f.alto)), w = Math.max(1, Math.round(f.ancho * k)), h = Math.max(1, Math.round(f.alto * k));
  avance('Leyendo la imagen…'); S.vista = await f.leer(0, 0, f.ancho, f.alto, w, h, x => avance('Leyendo la imagen…', x));
  const tb = i => (f.tipos ? f.tipos[i] : f.tipo), mx = Math.max(0, ...S.vista.bandas.filter((_, i) => tb(i) !== 'uint8').map(b => percentiles(b, [0.995])[0]).filter(Number.isFinite));
  $('escala').value = f.calibrado ? 1 : !mx ? 255 : mx <= 2 ? 1 : mx <= 12000 ? 10000 : mx <= 40000 ? 32768 : 65535;
  rgbBase();
}
function rgbBase() {
  const f = S.fuente, R = f.rolesRGB || S.roles, r = R.R ?? R.N ?? 0, g = R.G ?? R.R ?? 0, b = R.B ?? R.G ?? r, V = S.vista.bandas, I = [r, g, b];
  let lo = [0, 0, 0], hi = [255, 255, 255]; if (!I.every(i => (f.tipos ? f.tipos[i] : f.tipo) === 'uint8')) { const p = I.map(i => percentiles(V[i], [0.01, 0.99])); lo = p.map(q => q[0]); hi = p.map(q => q[1]); }
  S.rgb = { r, g, b, lo, hi }; S.base = aCanvas(S.vista, S.rgb); S.parche = null;
}
function aCanvas({ w, h, bandas }, { r, g, b, lo, hi }) {
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d'), d = x.createImageData(w, h), A = bandas[r], B = bandas[g], C = bandas[b], k = hi.map((v, i) => 255 / (v - lo[i] || 1));
  for (let i = 0, j = 0; i < w * h; i++, j += 4) { if (A[i] !== A[i]) continue; d.data[j] = (A[i] - lo[0]) * k[0]; d.data[j + 1] = (B[i] - lo[1]) * k[1]; d.data[j + 2] = (C[i] - lo[2]) * k[2]; d.data[j + 3] = 255; }
  x.putImageData(d, 0, 0); return c;
}
function ficha() {
  const f = S.fuente, filas = [['Archivo', f.nombre], ['Tamaño', `${nf(f.ancho)} × ${nf(f.alto)} px`]];
  if (f.geo) filas.push(['Coordenadas', f.geo.epsg ? `EPSG:${f.geo.epsg}` : 'Sistema sin código EPSG']);
  if (f.altura) filas.push(['Altura de vuelo', `${nf(f.altura, 1)} m`]); if (f.gsd) filas.push(['Cobertura', superficie(f.ancho * f.alto * f.gsd ** 2)]);
  if (f.partes) filas.push(['Capas', `${f.nb} de ${f.partes.length} imágenes`], ['Calibración', f.calibrado ? 'Sensor solar DJI' : 'Sin calibrar']);
  $('datos').replaceChildren(...filas.flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
  $('gsd').value = f.gsd ? +(f.gsd * 100).toFixed(3) : ''; $('gsd').disabled = f.gsdOrigen === 'geo'; $('cajaGsd').querySelector('details').hidden = f.gsdOrigen === 'geo'; $('cajaGsd').querySelector('details').open = !f.gsd;
  if (f.altura) $('altura').value = f.altura; if (f.f35) $('focal').value = f.f35; $('alinear').hidden = !f.partes || !!f.geo; $('ficha').hidden = false; $('cajaMas').hidden = false;
  $('bandas').replaceChildren(...Object.entries(BANDAS).flatMap(([k, n]) => { const l = document.createElement('label'), s = document.createElement('select'); l.textContent = n; l.htmlFor = s.id = 'b' + k;
    s.append(new Option('No hay', ''), ...Array.from({ length: f.nb }, (_, i) => new Option(f.nombres[i] || `Banda ${i + 1}`, i))); s.value = S.roles[k] ?? ''; s.onchange = () => { if (s.value === '') delete S.roles[k]; else S.roles[k] = +s.value; S.seguro = true; $('avisoBandas').textContent = ''; rgbBase(); listaIndices(); rehacer(); pintar(); }; return [l, s]; }));
  $('avisoBandas').textContent = S.seguro ? '' : '— verifica el orden'; $('cajaBandas').open = !S.seguro; avisoPav();
}
const superficie = m2 => (m2 >= 10000 ? `${nf(m2 / 10000, 2)} ha` : `${nf(m2, 1)} m²`);
function gsd() { const v = parseFloat($('gsd').value) / 100; if (!(v > 0)) { $('gsd').focus(); throw new Error('Falta el tamaño de píxel. Escríbelo o calcúlalo con la altura de vuelo.'); } return v; }
function avisoPav() { const g = parseFloat($('gsd').value); $('avisoPav').textContent = !g ? '' : g > 0.5 ? `Con ${nf(g, 2)} cm por píxel solo se ven grietas anchas (más de ${nf(g * 2, 1)} cm). Para grietas finas vuela más bajo, a 0.3 cm por píxel o menos.` : ''; }

/* ---------- mapa ---------- */
const cv = $('mapa'), cx = cv.getContext('2d'); let cuadro = 0, tDet = 0;
const aImg = (px, py) => [(px - S.t.x) / S.t.s, (py - S.t.y) / S.t.s];
function ajustar() { const f = S.fuente; if (!f) return; const W = cv.clientWidth, H = cv.clientHeight, s = Math.min(W / f.ancho, H / f.alto) * 0.96; S.t = { s, x: (W - f.ancho * s) / 2, y: (H - f.alto * s) / 2 }; pintar(); }
function pintar() { if (!cuadro) cuadro = requestAnimationFrame(() => { cuadro = 0; dibujar(cx, cv.clientWidth, cv.clientHeight, S.t, devicePixelRatio || 1, cv); detalle(); }); }
function dibujar(g, W, H, t, dpr, c) {
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); const f = S.fuente; if (!f) return;
  g.setTransform(dpr * t.s, 0, 0, dpr * t.s, dpr * t.x, dpr * t.y); g.imageSmoothingEnabled = t.s < 3; g.drawImage(S.base, 0, 0, f.ancho, f.alto);
  if (S.parche) { const p = S.parche; g.drawImage(p.c, p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0); }
  if (S.capaInd && S.hoja === 'indices') { g.globalAlpha = $('opac').value / 100; g.drawImage(S.capaInd, 0, 0, f.ancho, f.alto); g.globalAlpha = 1; }
  g.lineWidth = 1.6 / t.s; const [vx0, vy0] = [(-t.x) / t.s, (-t.y) / t.s], vx1 = vx0 + W / t.s, vy1 = vy0 + H / t.s, ve = i => i.x1 > vx0 && i.x0 < vx1 && i.y1 > vy0 && i.y0 < vy1;
  if (S.hoja === 'contar') {
    for (const it of visibles()) { if (!ve(it)) continue; const k = color(it), w = it.x1 - it.x0, h = it.y1 - it.y0, X = (it.x0 + it.x1) / 2, Y = (it.y0 + it.y1) / 2; g.strokeStyle = g.fillStyle = k; g.beginPath();
      if (Math.max(w, h) * t.s < 9) { g.arc(X, Y, 2.4 / t.s, 0, 7); g.fill(); } else { if (it.copa) { it.copa.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } else g.ellipse(X, Y, w / 2, h / 2, 0, 0, 7); g.stroke(); if (it.manual) { g.beginPath(); g.arc(X, Y, 3 / t.s, 0, 7); g.fill(); } } }
    g.strokeStyle = '#fff'; g.setLineDash([5 / t.s, 4 / t.s]); for (const e of S.ejemplos) g.strokeRect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0); if (S.arr?.caja) { const b = S.arr.caja; g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); } g.setLineDash([]);
  }
  if (S.hoja === 'entrenar') { const cl = [...new Set(S.marcas.map(m => m.tipo))].filter(Boolean), tr = (p, cierra) => { g.beginPath(); p.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); if (cierra) g.closePath(); };
    g.lineWidth = 2 / t.s; for (const m of S.marcas) { if (!ve(m)) continue; g.strokeStyle = g.fillStyle = m.fondo ? '#ff7a6b' : m.tipo ? COLORES[(cl.indexOf(m.tipo) + 1) % COLORES.length] : '#7be0d0'; tr(m.borde, true); g.globalAlpha = 0.18; g.fill(); g.globalAlpha = 1; if (m.fondo) g.setLineDash([6 / t.s, 5 / t.s]); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = g.fillStyle = '#fff'; const b = S.arr?.caja; if (b) g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); if (S.trazo) { tr(S.trazo); g.stroke(); if (S.modo === 'mPoli') for (const [x, y] of S.trazo) { g.beginPath(); g.arc(x, y, 4 / t.s, 0, 7); g.fill(); } } }
  if (S.hoja === 'pavimento' && S.grietas) { g.fillStyle = '#ff5a36'; for (const q of S.grietas) if (ve(q)) { const e = q.esc; g.beginPath(); for (const [x, y] of q.pts) g.rect(x, y, Math.max(e, 1.2 / t.s), Math.max(e, 1.2 / t.s)); g.fill(); } }
  for (const [n, z] of [...S.zonas.map(q => q.p), ...(S.dib ? [S.dib] : [])].entries()) { const hecha = n < S.zonas.length; g.lineWidth = 2 / t.s; g.strokeStyle = '#ffd166'; g.beginPath(); z.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (hecha) g.closePath(); g.stroke();
    if (hecha && S.zonas.length > 1) { const [x, y] = z.reduce((a, b) => (b[1] < a[1] ? b : a)), e = 11 / t.s; g.fillStyle = '#ffd166'; g.beginPath(); g.arc(x, y, e, 0, 7); g.fill(); g.fillStyle = '#3a2a00'; g.font = `600 ${13 / t.s}px "Segoe UI",system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n + 1, x, y); }
    if (!hecha) for (const [x, y] of z) { g.fillStyle = '#ffd166'; g.beginPath(); g.arc(x, y, 4 / t.s, 0, 7); g.fill(); } }
}
const color = it => { const i = S.tipos.findIndex(t => t.nombre === it.tipo); return i >= 0 ? S.tipos[i].color : COLORES[0]; };
// Al acercarse más allá de la vista general se lee esa parte de la imagen a resolución completa
function detalle() {
  clearTimeout(tDet); const f = S.fuente; if (!f || S.t.s * f.ancho / S.vista.w <= 1) return;
  tDet = setTimeout(async () => {
    if (S.ocupado) return; const t = { ...S.t }, W = cv.clientWidth, H = cv.clientHeight, x0 = Math.max(0, -t.x / t.s), y0 = Math.max(0, -t.y / t.s), x1 = Math.min(f.ancho, x0 + W / t.s), y1 = Math.min(f.alto, y0 + H / t.s);
    const cl = [x0, y0, x1, y1].map(v => v.toFixed(1)).join(); if (x1 <= x0 || y1 <= y0 || S.parche?.cl === cl) return; const k = Math.min(t.s, 1) * Math.min(2, devicePixelRatio || 1), w = Math.max(1, Math.min(2000, Math.round((x1 - x0) * k))), h = Math.max(1, Math.min(2000, Math.round((y1 - y0) * k)));
    try { const r = await f.leer(x0, y0, x1, y1, w, h); if (S.fuente !== f || S.t.s !== t.s || S.t.x !== t.x || S.t.y !== t.y) return; S.parche = { c: aCanvas(r, S.rgb), x0, y0, x1, y1, cl }; pintar(); } catch (e) { console.warn(e); }
  }, 220);
}
const AYUDA = { zona: 'Haz clic en cada vértice. Doble clic para cerrar la zona. Para agregar otra, toca Zona de nuevo.', agregar: 'Haz clic donde falte un objeto, o arrastra para encerrarlo y darle su tamaño.', quitar: 'Haz clic sobre lo que quieras quitar.', ejemplo: 'Arrastra para encerrar cada objeto, ajustado a su contorno. Marca al menos 3.', etiquetar: 'Haz clic en los objetos de este tipo.',
  mCaja: 'Arrastra de una esquina a la otra para encerrar un elemento.', mPoli: 'Haz clic en cada vértice del contorno. Doble clic para cerrar.', mMano: 'Mantén presionado y recorre el contorno del elemento. Se cierra al soltar.', mFondo: 'Encierra a mano alzada una parte donde no haya ningún elemento.' };
function modo(m) { S.modo = m; if (m !== 'zona') S.dib = null; if (m !== 'mPoli') S.trazo = null; document.querySelectorAll('#herramientas [data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); cv.classList.toggle('cruz', m !== 'mover'); pista(AYUDA[m]); if (m !== 'etiquetar' && S.tipoSel) { S.tipoSel = null; listaTipos(); } pintar(); }

const dedos = new Map();
cv.addEventListener('pointerdown', e => { if (!S.fuente) return; cv.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.offsetX, e.offsetY]); const [x, y] = aImg(e.offsetX, e.offsetY);
  S.arr = dedos.size > 1 ? null : { px: e.offsetX, py: e.offsetY, t: { ...S.t }, caja: (S.modo === 'ejemplo' || S.modo === 'mCaja' || (S.modo === 'agregar' && S.hoja === 'contar')) && e.button === 0 ? { x0: x, y0: y, x1: x, y1: y, ax: x, ay: y } : null, movio: false }; if (S.arr && e.button === 0 && (S.modo === 'mMano' || S.modo === 'mFondo')) { S.arr.mano = true; S.trazo = [[x, y]]; } else if (S.modo !== 'mPoli') S.trazo = null; });
cv.addEventListener('pointermove', e => { if (!S.fuente) return; const [x, y] = aImg(e.offsetX, e.offsetY); estado(x, y);
  if (dedos.has(e.pointerId) && dedos.size === 2) { const [a, b] = [...dedos.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); dedos.set(e.pointerId, [e.offsetX, e.offsetY]); const [c, d] = [...dedos.values()]; acercar((c[0] + d[0]) / 2, (c[1] + d[1]) / 2, Math.hypot(c[0] - d[0], c[1] - d[1]) / (d0 || 1)); return; }
  const r = S.arr; if (!r) return; if (Math.hypot(e.offsetX - r.px, e.offsetY - r.py) > 4) r.movio = true;
  if (r.mano) { const u = S.trazo?.at(-1); if (u && Math.hypot(x - u[0], y - u[1]) * S.t.s > 2) S.trazo.push([x, y]); } else if (r.caja) Object.assign(r.caja, { x0: Math.min(x, r.caja.ax), x1: Math.max(x, r.caja.ax), y0: Math.min(y, r.caja.ay), y1: Math.max(y, r.caja.ay) }); else if (r.movio) S.t = { s: r.t.s, x: r.t.x + e.offsetX - r.px, y: r.t.y + e.offsetY - r.py }; pintar(); });
const suelta = e => { const r = S.arr; dedos.delete(e.pointerId); S.arr = null; if (!r || !S.fuente || e.type === 'pointercancel') return pintar();
  if (r.mano) { const p = S.trazo; S.trazo = null; if (p?.length > 2) marcar(simplificar(p, 1.5 / S.t.s), S.modo === 'mFondo'); return pintar(); }
  if (r.caja && !(S.modo === 'agregar' && !r.movio)) { const b = r.caja; if ((b.x1 - b.x0) * S.t.s > 3 && (b.y1 - b.y0) * S.t.s > 3) { if (S.modo === 'mCaja') { marcar([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]); return pintar(); } if (S.modo === 'agregar') { agregar(b.x0, b.y0, b.x1, b.y1); return pintar(); } S.ejemplos.push(b); $('nEj').textContent = `${S.ejemplos.length} marcados`; } } else if (!r.movio && e.button === 0) clic(...aImg(e.offsetX, e.offsetY)); pintar(); };
cv.addEventListener('pointerup', suelta); cv.addEventListener('pointercancel', suelta);
cv.addEventListener('dblclick', () => { if (S.modo === 'zona' && S.dib) cerrarZona(); else if (S.modo === 'mPoli') cerrarPoli(); });
cv.addEventListener('wheel', e => { e.preventDefault(); if (S.fuente) acercar(e.offsetX, e.offsetY, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016))); }, { passive: false });
cv.addEventListener('keydown', e => { const k = e.key, t = S.t; if (k === 'Escape') modo('mover'); else if (k === 'Enter' && S.trazo) cerrarPoli(); else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z' && S.hoja === 'entrenar') deshacer(); else if (k === 'Enter' && S.dib) cerrarZona(); else if (k === '+' || k === '-') acercar(cv.clientWidth / 2, cv.clientHeight / 2, k === '+' ? 1.3 : 1 / 1.3); else if (k.startsWith('Arrow')) { S.t = { ...t, x: t.x + (k === 'ArrowLeft' ? 60 : k === 'ArrowRight' ? -60 : 0), y: t.y + (k === 'ArrowUp' ? 60 : k === 'ArrowDown' ? -60 : 0) }; pintar(); } else return; e.preventDefault(); });
function acercar(px, py, f) { const [x, y] = aImg(px, py), s = Math.max(1e-3, Math.min(40, S.t.s * f)); S.t = { s, x: px - x * s, y: py - y * s }; pintar(); }
function estado(x, y) {
  const f = S.fuente, V = S.vista; if (x < 0 || y < 0 || x >= f.ancho || y >= f.alto) return void ($('estado').textContent = ''); let t = `${Math.floor(x)}, ${Math.floor(y)} px`;
  if (f.geo) { const [a, b] = f.geo.xy(x, y); t = f.geo.geografico ? `${b.toFixed(6)}, ${a.toFixed(6)}` : `E ${nf(a, 2)}  N ${nf(b, 2)}`; }
  if (S.valores && S.hoja === 'indices') { const v = S.valores[Math.floor(y / f.alto * V.h) * V.w + Math.floor(x / f.ancho * V.w)]; if (v === v) t += `   ${S.indice.id} ${v.toFixed(3)}`; } $('estado').textContent = t;
}
function agregar(x0, y0, x1, y1) { if (!enZona({ x0, y0, x1, y1 })) return pista('Ese punto queda fuera de las zonas, así que no se cuenta.', true); S.items.push({ x0, y0, x1, y1, p: null, aMano: true, tipo: null }); S.que ||= 'objetos'; resumen(); }
function clic(x, y) {
  if (S.modo === 'zona') { (S.dib ??= []).push([x, y]); return; }
  const cerca = L => { let b = null, bd = Infinity; for (const it of L) { const X = (it.x0 + it.x1) / 2, Y = (it.y0 + it.y1) / 2, d = Math.hypot(X - x, Y - y), r = Math.max(it.x1 - it.x0, it.y1 - it.y0) / 2 + 6 / S.t.s; if (d < r && d < bd) { bd = d; b = it; } } return b; };
  if (S.modo === 'quitar' && S.hoja === 'pavimento' && S.grietas) { let b = null, bd = 14 / S.t.s; for (const q of S.grietas) for (const [a, c] of q.pts) { const d = Math.hypot(a - x, c - y); if (d < bd) { bd = d; b = q; } } if (b) { S.grietas = S.grietas.filter(q => q !== b); resumenPav(); } return; }
  if (S.hoja === 'entrenar') {
    if (S.modo === 'mPoli') { const p = S.trazo ??= []; if (p.length > 2 && Math.hypot(p[0][0] - x, p[0][1] - y) * S.t.s < 9) cerrarPoli(); else p.push([x, y]); }
    if (S.modo === 'quitar') { const m = S.marcas.filter(m => adentro(m.borde, x, y)).sort((a, b) => area(a.borde) - area(b.borde))[0]; if (m) cambiaMarcas(S.marcas.filter(q => q !== m)); } return; }
  if (S.hoja !== 'contar') return;
  if (S.modo === 'quitar') { const b = cerca(visibles()); if (b) { S.items = S.items.filter(i => i !== b); resumen(); } }
  if (S.modo === 'agregar') { const d = S.items.length ? mediana(S.items.map(i => (i.x1 - i.x0 + i.y1 - i.y0) / 2)) : 30 / S.t.s; agregar(x - d / 2, y - d / 2, x + d / 2, y + d / 2); }
  if (S.modo === 'etiquetar' && S.tipoSel) { const b = cerca(S.items); if (b) { if (b.manual && b.tipo === S.tipoSel) { b.manual = false; b.tipo = null; } else { b.manual = true; b.tipo = S.tipoSel; b.pt = null; } listaTipos(); resumen(); } }
}
const mediana = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const sinRepetir = L => { const z = []; for (const p of L || []) if (!z.length || Math.hypot(p[0] - z.at(-1)[0], p[1] - z.at(-1)[1]) * S.t.s > 4) z.push(p); return z; };

/* ---------- marcas para entrenar ---------- */
const claveMarcas = () => `tvMarcas:${S.fuente.nombre}:${S.fuente.ancho}x${S.fuente.alto}`;
function cambiaMarcas(L) { S.hist.push(S.marcas); if (S.hist.length > 60) S.hist.shift(); S.marcas = L; guardaMarcas(); verMarcas(); pintar(); }
function guardaMarcas() { try { if (S.marcas.length) localStorage[claveMarcas()] = JSON.stringify(S.marcas.map(m => ({ b: m.borde.map(p => p.map(v => +v.toFixed(1))), t: m.tipo, f: m.fondo, o: m.ovalo }))); else delete localStorage[claveMarcas()]; } catch { /* sin espacio: las marcas siguen en memoria */ } }
function leeMarcas() { try { S.marcas = JSON.parse(localStorage[claveMarcas()] || '[]').map(m => ({ borde: m.b, ...caja(m.b), tipo: m.t || null, fondo: !!m.f, ovalo: !!m.o })); } catch { S.marcas = []; } verMarcas(); }
function marcar(p, fondo = false) { const L = S.fuente, b = p.map(([x, y]) => [Math.max(0, Math.min(L.ancho, x)), Math.max(0, Math.min(L.alto, y))]); if (area(b) * S.t.s ** 2 < 12) return; cambiaMarcas([...S.marcas, { borde: b, ...caja(b), tipo: fondo ? null : $('tipoMarca').value.trim() || null, fondo }]); if (fondo) document.querySelector('[name=cuales][value=algunos]').checked = true; }
function cerrarPoli() { const p = sinRepetir(S.trazo); S.trazo = null; if (p.length < 3) { pista('El polígono necesita al menos 3 vértices.', true); return pintar(); } marcar(p); pintar(); }
function deshacer() { if (S.trazo?.length) { S.trazo.pop(); if (!S.trazo.length) S.trazo = null; } else if (S.hist.length) { S.marcas = S.hist.pop(); guardaMarcas(); verMarcas(); } pintar(); }
function verMarcas() {
  const n = S.marcas.filter(m => !m.fondo), f = S.marcas.length - n.length, T = {}; for (const m of n) if (m.tipo) T[m.tipo] = (T[m.tipo] || 0) + 1; const c = S.items.filter(enZona).length, e = S.ejemplos.length;
  $('nMarcas').textContent = `${nf(n.length)} ${n.length === 1 ? 'elemento marcado' : 'elementos marcados'}${f ? ` y ${f} de fondo` : ''}${Object.keys(T).length ? `: ${Object.entries(T).map(([k, v]) => `${v} ${k}`).join(', ')}` : ''}`;
  $('deConteo').hidden = !c; $('deConteo').textContent = `Usar los ${nf(c)} del conteo`; $('deEjemplos').hidden = !e; $('deEjemplos').textContent = `Usar los ${e} ejemplos`; $('borraMarcas').hidden = !S.marcas.length; $('tiposMarca').replaceChildren(...Object.keys(T).map(t => new Option(t)));
}
const ovalo = i => Array.from({ length: 16 }, (_, k) => { const a = k / 8 * Math.PI; return [(i.x0 + i.x1) / 2 + Math.cos(a) * (i.x1 - i.x0) / 2, (i.y0 + i.y1) / 2 + Math.sin(a) * (i.y1 - i.y0) / 2]; });
const deCaja = e => [[e.x0, e.y0], [e.x1, e.y0], [e.x1, e.y1], [e.x0, e.y1]];
const traerMarcas = (L, borde, ov) => cambiaMarcas([...S.marcas, ...L.map(i => ({ borde: borde(i), x0: i.x0, y0: i.y0, x1: i.x1, y1: i.y1, tipo: i.tipo || null, fondo: false, ovalo: ov(i) }))]);
const usarConteo = () => traerMarcas(S.items.filter(enZona), i => i.borde || ovalo(i), i => !i.borde);
function irA(h) { document.querySelector(`#pestanas [data-t=${h}]`).click(); }
function verHerramientas() { document.querySelectorAll('#herramientas [data-en]').forEach(b => b.hidden = !b.dataset.en.split(' ').includes(S.hoja)); }

function cerrarZona() { const z = sinRepetir(S.dib); S.dib = null; if (z.length < 3) return pista('La zona necesita al menos 3 vértices.', true); modo('mover'); let n = S.zonas.length + 1; while (S.zonas.some(q => q.nombre === `Zona ${n}`)) n++; cambiaZonas([...S.zonas, { p: z, nombre: `Zona ${n}` }]); pista(''); }
// Una lista nueva en cada cambio: la máscara se recalcula al cambiar la lista
function cambiaZonas(L) { S.zonas = L; if (S.valores) resumenIndice(); if (S.contadas || S.items.length) resumen(); else listaZonas(); if (S.hoja === 'entrenar') verMarcas(); pintar(); }
// Cuántos objetos hay en cada zona; null si esa zona todavía no se analiza. Lo que cae en dos zonas encimadas va a la primera.
function cuentaZonas() { const N = S.zonas.map(z => (S.contadas === 'todo' || S.contadas?.has(z.p) ? 0 : null)); for (const it of S.items) { const k = zonaDe(it); if (k >= 0) N[k] = (N[k] || 0) + 1; } return N; }
function listaZonas() {
  const L = S.zonas, N = cuentaZonas(), g = parseFloat($('gsd').value) / 100, hay = S.contadas || S.items.length, bien = i => (N[i] === null ? 'sin contar' : nf(N[i])); $('cajaZonas').hidden = $('borraZona').hidden = !L.length; $('nZonas').textContent = L.length === 1 ? '1 zona' : `${L.length} zonas`;
  $('zonas').replaceChildren(...L.map((z, i) => { const li = document.createElement('li'), b = document.createElement('b'), n = document.createElement('input'), s = document.createElement('span'), x = document.createElement('button'); b.textContent = i + 1; n.value = z.nombre; n.setAttribute('aria-label', `Nombre de la zona ${i + 1}`); n.onchange = () => { z.nombre = n.value.trim() || `Zona ${i + 1}`; listaZonas(); };
    s.textContent = g ? superficie(area(z.p) * g * g) : ''; x.className = 'boton'; x.type = 'button'; x.textContent = 'Quitar'; x.setAttribute('aria-label', `Quitar ${z.nombre}`); x.onclick = () => { if (!S.ocupado) cambiaZonas(S.zonas.filter(q => q !== z)); }; li.append(b, n, s, x); return li; }));
  $('porZona').hidden = L.length < 2 || !hay; $('porZona').replaceChildren(...L.map((z, i) => { const tr = document.createElement('tr'); tr.append(...[z.nombre, bien(i), N[i] !== null && g ? `${nf(N[i] / (area(z.p) * g * g) * 10000, 1)}/ha` : ''].map(t => { const d = document.createElement('td'); d.textContent = t; return d; })); return tr; }));
}
export const dentro = (z, x, y) => { let r = false; for (let i = 0, j = z.length - 1; i < z.length; j = i++) { const [a, b] = z[i], [c, d] = z[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) r = !r; } return r; };
const enPunto = (x, y) => !S.zonas.length || S.zonas.some(z => dentro(z.p, x, y));
const zonaDe = it => S.zonas.findIndex(z => dentro(z.p, (it.x0 + it.x1) / 2, (it.y0 + it.y1) / 2));
const enZona = it => !S.zonas.length || zonaDe(it) >= 0;
const visibles = () => (S.zonas.length ? S.items.filter(enZona) : S.items);
const tocaZonas = (x0, y0, x1, y1) => !S.zonas.length || S.zonas.some(z => tocaRect(z.p, x0, y0, x1, y1));
const regiones = () => (S.zonas.length ? regionesDe(S.zonas.map(z => z.p), S.fuente.ancho, S.fuente.alto) : [[0, 0, S.fuente.ancho, S.fuente.alto]]);
function region() { const f = S.fuente; if (!S.zonas.length) return [0, 0, f.ancho, f.alto]; const P = S.zonas.flatMap(z => z.p), X = P.map(p => p[0]), Y = P.map(p => p[1]); return [Math.max(0, Math.min(...X)), Math.max(0, Math.min(...Y)), Math.min(f.ancho, Math.max(...X)), Math.min(f.alto, Math.max(...Y))]; }
function mascara() { if (S.mz?.z === S.zonas && S.mz.v === S.vista) return S.mz.m; const { w, h, bandas } = S.vista, m = new Uint8Array(w * h), kx = S.fuente.ancho / w, ky = S.fuente.alto / h; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; m[i] = bandas[0][i] === bandas[0][i] && enPunto((x + 0.5) * kx, (y + 0.5) * ky) ? 1 : 0; } S.mz = { z: S.zonas, v: S.vista, m }; return m; }
function areaPx() { let n = 0; for (const v of mascara()) n += v; return n * (S.fuente.ancho / S.vista.w) * (S.fuente.alto / S.vista.h); }

/* ---------- contar ---------- */
const metodo = () => document.querySelector('[name=met]:checked').value;
function verMetodo() { const m = metodo(); $('cajaDiam').hidden = m !== 'plantas'; $('cajaEjemplos').hidden = m !== 'ejemplos'; document.querySelectorAll('#propios .acciones').forEach(d => d.hidden = d.dataset.de !== m); if (S.modo === 'ejemplo' && m !== 'ejemplos') modo('mover'); }
const contar = () => tarea(async () => {
  const m = metodo(), s = $('umbral').value / 100, f = S.fuente, R = regiones(), op = { cancelado: () => S.cancel, avance: (t, p) => avance(R.length > 1 && S.parte ? `Parte ${S.parte} de ${R.length}: ${t[0].toLowerCase()}${t.slice(1)}` : t, p), toca: tocaZonas }, propio = await obtener(m); let it, tipos = []; modo('mover'); if (!R.length) throw new Error('Las zonas quedan fuera de la imagen.');
  // Analiza cada región por separado y junta los resultados
  const juntar = async hacer => { const sal = []; try { for (const [k, r] of R.entries()) { S.parte = k + 1; const q = await hacer(r); if (S.cancel || q.cancelado) return { items: [], cancelado: true }; sal.push(...(q.items || q).filter(i => { const x = (i.x0 + i.x1) / 2, y = (i.y0 + i.y1) / 2; return R.length < 2 || (x >= r[0] && x < r[2] && y >= r[1] && y < r[3]); })); } } finally { S.parte = 0; } return { items: sal }; };
  if (propio) {
    if (f.nb < 3) throw new Error('Este modelo necesita una imagen a color.'); const g = gsd(), op2 = { gsd: g, ...op };
    const r = await juntar(reg => propio.archivo ? detectar(f, S.rgb, reg, { ...propio, iou: 0.45 }, { ...op2, umbral: 0.02 + 0.56 * (1 - s) }) : detectarPropio(f, S.rgb, reg, propio, { ...op2, umbral: propio.forma === 'contorno' ? 0.8 - 0.6 * s : 0.05 + 0.5 * (1 - s) }));
    if (r.cancelado) return; it = r.items; S.que = propio.clases.length > 1 ? 'objetos' : propio.clases[0]; if (propio.clases.length > 1) tipos = propio.clases;
  } else if (MODELOS[m]) {
    if (f.nb < 3) throw new Error('Este modelo necesita una imagen a color.'); const g = gsd(), M = MODELOS[m]; if (g > 0.4) pista(`Con ${nf(g * 100)} cm por píxel el modelo pierde precisión; trabaja mejor a 10 cm o menos.`, true);
    const r = await juntar(reg => detectar(f, S.rgb, reg, M, { gsd: g, umbral: 0.02 + 2 * M.umbral * (1 - s), ...op })); if (r.cancelado) return; it = r.items; S.que = { arboles: 'árboles', ganado: 'animales', vehiculos: 'vehículos' }[m];
  } else if (m === 'plantas') {
    const d = parseFloat($('diam').value) / 100 / gsd(); if (!(d > 0)) throw new Error('Escribe el diámetro aproximado de la planta.'); if (d < 4) throw new Error(`Una planta de ese tamaño mide solo ${nf(d, 1)} píxeles en esta imagen. Hace falta volar más bajo.`);
    const { v, u } = verdor(s);
    it = (await juntar(reg => contarManchas(f, reg, d, (B, i) => v(B, i) > u, op))).items; S.que = 'plantas';
  } else {
    if (S.ejemplos.length < 3) throw new Error('Marca al menos 3 ejemplos del objeto que buscas.'); it = await porEjemplos(s, op, juntar); S.que = 'objetos'; }
  if (S.cancel) return; S.contadas = S.zonas.length ? new Set(S.zonas.map(z => z.p)) : 'todo'; S.items = it.filter(enZona).map(({ c, ...i }) => ({ ...i, ...(i.borde ? { copa: i.borde } : {}), tipo: tipos[c] ?? null })); S.tipos = [...new Set(S.items.map(i => i.tipo).filter(Boolean))].slice(0, COLORES.length - 1).map((nombre, i) => ({ nombre, color: COLORES[i + 1] })); S.desde = [propio && !propio.archivo ? m : BASES[m] ? m : 'general', propio && !propio.archivo ? propio.nombre : '']; listaTipos(); resumen(); $('resConteo').scrollIntoView({ block: 'nearest' }); if (!S.items.length) pista('No se encontró nada con estos ajustes. Sube la sensibilidad o revisa el tamaño de píxel.', true);
});
// Qué tan verde es un píxel (NDVI con infrarrojo; exceso de verde con cámara normal) y desde qué valor se toma como vegetación
function verdor(s = 0.5) {
  const f = S.fuente, R = S.roles, nir = R.N !== undefined && R.R !== undefined; if (!nir && f.nb < 3) throw new Error('Hace falta una imagen a color, o rojo e infrarrojo.');
  const v = nir ? (B, i) => (B[R.N][i] - B[R.R][i]) / (B[R.N][i] + B[R.R][i]) : (B, i) => { const a = B[S.rgb.r][i], b = B[S.rgb.g][i], c = B[S.rgb.b][i]; return (2 * b - a - c) / (a + b + c + 1); };
  const mz = mascara(), mu = []; for (let i = 0; i < mz.length; i++) if (mz[i]) mu.push(v(S.vista.bandas, i)); const p = percentiles(mu, [0.02, 0.98]), rango = p[1] - p[0]; return { v, u: otsu(mu.filter(x => x >= p[0] && x <= p[1])) + (0.5 - s) * rango * 0.8 };
}
const copas = () => tarea(async () => {
  const { v, u } = verdor(); if (!(await medirCopas(S.fuente, S.items.filter(enZona), (B, i) => v(B, i) > u, { avance, cancelado: () => S.cancel }))) return; resumen();
});
// Vivos y secos: no aplica a animales ni vehículos
const paraCopas = () => !['animales', 'vehículos'].includes(S.que), ESTADO = [['Vivo', '#3fae6b'], ['Seco', '#d9534a']];
const separarVivos = () => tarea(async () => {
  if (S.fuente.nb < 3) throw new Error('Hace falta una imagen a color.'); const g = gsd(), L = visibles().filter(i => !i.manual && (!i.tipo || ESTADO.some(e => e[0] === i.tipo))); if (!L.length) throw new Error('Todos los objetos ya tienen un tipo puesto por ti o por tu modelo.');
  const p = await clasificarVivos(S.fuente, S.rgb, L, { gsd: g, avance, cancelado: () => S.cancel }); if (!p) return;
  L.forEach((i, k) => { i.pSeco = p[k]; i.tipo = ESTADO[p[k] >= 0.5 ? 1 : 0][0]; }); for (const [nombre, color] of ESTADO) if (!S.tipos.some(t => t.nombre === nombre)) S.tipos.push({ nombre, color }); $('cajaTipos').open = true; resumen(); $('resConteo').scrollIntoView({ block: 'nearest' });
});
function verVivos(L) {
  const M = paraCopas() ? L.filter(i => ESTADO.some(e => e[0] === i.tipo)) : [], s = M.filter(i => i.tipo === 'Seco').length, d = M.filter(i => !i.manual && i.pSeco > 0.3 && i.pSeco < 0.7).length;
  $('resVivos').textContent = !L.some(i => i.pSeco !== undefined) ? '' : `${nf(s)} secos y ${nf(M.length - s)} vivos (${nf(s / (M.length || 1) * 100)} % secos).${d ? ` ${d === 1 ? 'Hay 1 dudoso' : `Hay ${d} dudosos`}.` : ''} Para corregir, elige Vivo o Seco en la lista y toca el árbol. Un árbol en reposo, sin hojas, también sale como seco.`;
}
async function porEjemplos(s, op, juntar) {
  const f = S.fuente, { r, g, b, lo, hi } = S.rgb, n = (v, k) => (v - lo[k]) / (hi[k] - lo[k] || 1), C = (B, i) => [n(B[r][i], 0), n(B[g][i], 1), n(B[b][i], 2)].map(v => Math.min(0.999, Math.max(0, v)));
  const diam = mediana(S.ejemplos.map(e => Math.min(e.x1 - e.x0, e.y1 - e.y0))), ob = [], fo = [], N = 24;
  for (const e of S.ejemplos) { // centro de la caja: objeto; anillo alrededor: fondo
    const w = e.x1 - e.x0, h = e.y1 - e.y0, R = await f.leer(e.x0 - w / 2, e.y0 - h / 2, e.x1 + w / 2, e.y1 + h / 2, N * 2, N * 2);
    for (let y = 0; y < N * 2; y++) for (let x = 0; x < N * 2; x++) { const i = y * N * 2 + x, d = Math.hypot((x + .5 - N) / N, (y + .5 - N) / N); if (R.bandas[0][i] !== R.bandas[0][i]) continue; if (d < 0.38) ob.push(C(R.bandas, i)); else if (d > 0.8) fo.push(C(R.bandas, i)); } }
  const mz = mascara(), idx = []; for (let i = 0; i < mz.length; i++) if (mz[i]) idx.push(i); const pg = []; for (let k = 0; k < 20000 && idx.length; k++) pg.push(C(S.vista.bandas, idx[Math.floor(k * idx.length / 20000)]));
  const m1 = modeloColor(ob, fo), m2 = modeloColor(ob, pg.length ? pg : fo), u = 0.75 - s * 0.5, clas = (B, i) => { const v = B[r][i]; if (v !== v) return false; const c = C(B, i); return Math.min(m1(...c), m2(...c)) > u; };
  const { items: it } = await juntar(reg => contarManchas(f, reg, diam, clas, { ...op, largoPx: mediana(S.ejemplos.map(e => Math.max(e.x1 - e.x0, e.y1 - e.y0))) })), A = mediana(S.ejemplos.map(e => (e.x1 - e.x0) * (e.y1 - e.y0))); return it.filter(i => { const a = (i.x1 - i.x0) * (i.y1 - i.y0); return a > A * 0.25 && a < A * 4; });
}
function resumen() {
  const L = visibles(), g = parseFloat($('gsd').value) / 100, falta = S.zonas.length ? cuentaZonas().filter(n => n === null).length : S.contadas instanceof Set; listaZonas(); $('resConteo').hidden = false; $('total').textContent = nf(L.length); $('queSon').textContent = S.que; let t = '';
  if (g && L.length) { const ar = areaPx() * g * g, d = L.map(i => (i.x1 - i.x0 + i.y1 - i.y0) / 2 * g); t = `${nf(L.length / ar * 10000, 1)} por hectárea en ${superficie(ar)}. ${L.some(i => i.borde) ? `Área mediana: ${superficie(mediana(L.filter(i => i.borde).map(i => area(i.borde))) * g * g)}` : `Diámetro mediano: ${nf(mediana(d), 2)} m`}.`; } verVivos(L); $('detalle').textContent = falta ? (S.zonas.length ? `Falta contar ${falta === 1 ? 'una zona' : `${falta} zonas`}: toca Contar.` : 'Solo se ha contado dentro de las zonas que borraste. Toca Contar para revisar toda la imagen.') : t;
  const M = L.filter(i => i.areaCopa !== undefined && enZona(i)), si = M.filter(i => i.copa); $('resCopas').textContent = !M.length ? '' : !si.length ? 'No se distinguió vegetación en los objetos contados.' : `Área de copa: ${g ? `${superficie(si.reduce((q, i) => q + i.areaCopa, 0) * g * g)} en total, ${nf(mediana(si.map(i => i.areaCopa)) * g * g, 2)} m² por planta (mediana). ` : ''}Cubre ${nf(si.reduce((q, i) => q + i.areaCopa, 0) / areaPx() * 100, 1)} % de la superficie.${M.length > si.length ? ` En ${M.length - si.length} no se distinguió la copa.` : ''}`; botones(); listaTipos(); pintar();
}

/* ---------- modelos propios ---------- */
const fecha = t => new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const nuevoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
function descripcion(m) {
  if (!m.clases) return `${nf(m.peso / 1e6, 1)} MB, se descarga al usarlo`; if (m.archivo) return `Modelo externo, ${m.clases.length > 1 ? `${m.clases.length} clases` : m.clases[0]}`; const n = m.fotos.reduce((s, f) => s + f.objetos, 0);
  return `${nf(n)} ejemplos de ${m.fotos.length} ${m.fotos.length === 1 ? 'imagen' : 'imágenes'}${m.clases.length > 1 ? `: ${m.clases.join(', ')}` : ''}. ${fecha(m.fecha)}`;
}
// Modelo elegido por su valor en la lista; los del repositorio se descargan la primera vez
async function obtener(v) {
  const l = S.propios.find(x => v === `propio:${x.id}`), e = !l && S.repo.find(x => v === `propio:${x.id}`); if (!e) return l; avance(`Descargando ${e.nombre}…`);
  const { modelo, muestras } = await importar(await traer(e)); Object.assign(modelo, { id: e.id, repo: e.archivo }); try { await guardar(modelo, muestras); } catch { /* sin espacio: se usa en memoria */ } e.muestras = muestras; S.propios.push(modelo); await listaModelos(null, true); return modelo;
}
async function verRepositorio() { const { lista, fresca } = await catalogo(); S.repo = lista; if (fresca) for (const m of await listar().catch(() => [])) if (m.repo && !lista.some(e => e.id === m.id)) await borrar(m.id); await listaModelos(); }
async function listaModelos(elige, memoria) {
  if (!memoria) try { S.propios = await listar(); } catch { S.propios = []; } const act = elige ? `propio:${elige}` : metodo();
  const fila = m => {
    const v = `propio:${m.id}`, l = document.createElement('label'), r = document.createElement('input'), s = document.createElement('span'), b = document.createElement('b'), t = document.createElement('small'), d = document.createElement('div'), caja = document.createElement('div');
    Object.assign(r, { type: 'radio', name: 'met', value: v, checked: v === act }); r.onchange = verMetodo; b.textContent = m.nombre; t.textContent = descripcion(m); s.append(b, t); l.append(r, s); d.className = 'fila acciones'; d.dataset.de = v;
    if (m.archivo && m.clases) { const q = document.createElement('label'), i = document.createElement('input'); q.textContent = 'cm por píxel del modelo '; Object.assign(i, { type: 'number', min: 0.1, step: 'any', value: +(m.gsd * 100).toFixed(3) }); i.onchange = async () => { if (i.value > 0) { m.gsd = i.value / 100; await guardar(m); } }; q.append(i); d.append(q); }
    const bajar = async () => descargar(`${limpio(m.nombre)}.tvmodelo`, await exportar(m, await muestrasDe(m.id))), e = document.createElement('button'), u = document.createElement('button'), x = document.createElement('button'); e.className = u.className = x.className = 'boton'; e.type = u.type = x.type = 'button'; u.textContent = 'Subir al repositorio'; u.onclick = async () => { window.open(paginaSubir, '_blank', 'noopener'); await bajar(); pista(`Se descargó ${limpio(m.nombre)}.tvmodelo. Arrástralo a la página de GitHub que se abrió y toca Commit changes. En un par de minutos, recarga TerraVista y aparecerá para todos.`); }; e.textContent = 'Descargar'; e.onclick = async () => bajar();
    x.textContent = 'Borrar'; x.onclick = async () => { if (!x.dataset.si) { x.dataset.si = 1; x.textContent = '¿Borrar? Toca otra vez'; setTimeout(() => { delete x.dataset.si; x.textContent = 'Borrar'; }, 4000); return; } await borrar(m.id); if (metodo() === v) document.querySelector('[name=met][value=arboles]').checked = true; await listaModelos(); };
    if (!m.repo && m.clases) d.append(e, u, x); else if (m.clases) d.append(e); caja.append(l, d); return caja; };
  $('repo').replaceChildren(...S.repo.map(r => fila(S.propios.find(m => m.id === r.id) || r))); $('propios').replaceChildren(...S.propios.filter(m => !m.repo).map(fila)); $('delRepo').hidden = !S.repo.length;
  $('tusModelos').hidden = !S.propios.some(m => !m.repo); const p = $('partir').value;
  $('partir').replaceChildren(...Object.entries(BASES).map(([k, b]) => new Option(b.nombre, k)), ...[...S.propios.filter(m => !m.repo), ...S.repo.map(r => S.propios.find(m => m.id === r.id) || r)].filter(m => (m.clases ? !m.archivo : /tvmodelo$/i.test(m.archivo))).map(m => new Option(`Seguir entrenando: ${m.nombre}`, `propio:${m.id}`))); $('partir').value = p || 'general'; if ($('partir').selectedIndex < 0) $('partir').value = 'general'; verMetodo();
}
async function cargarModelos(lista) {
  try { let ult; for (const a of lista) { const { modelo, muestras } = await importar(a); modelo.id = ult = nuevoId(); await guardar(modelo, muestras); } await listaModelos(ult); pista('Modelo cargado. Ya aparece en la lista.'); } catch (e) { pista(e.message, true); }
}
const suyas = async m => { const s = await muestrasDe(m.id); return s.length ? s : S.repo.find(e => e.id === m.id)?.muestras || []; };
const entrenarAqui = () => tarea(async () => {
  const f = S.fuente, nota = $('notaEntreno'); nota.textContent = ''; if (f.nb < 3) throw new Error('Para entrenar hace falta una imagen a color.');
  if (S.trazo) cerrarPoli(); const L = S.marcas.filter(m => !m.fondo && enZona(m)), fondo = S.marcas.filter(m => m.fondo).map(m => m.borde), parcial = document.querySelector('[name=cuales]:checked').value === 'algunos', p = $('partir').value;
  if (L.length < 5) throw new Error(`Hay ${L.length} elementos marcados${S.zonas.length ? ' dentro de las zonas' : ''} y se necesitan al menos 5.`); if (parcial && !fondo.length) throw new Error('Como marcaste solo algunos, usa Fondo para encerrar al menos una parte donde no haya ninguno.');
  const previo = await obtener(p), nombre = $('nombreModelo').value.trim() || previo?.nombre, g = gsd();
  if (!nombre) { $('nombreModelo').focus(); throw new Error('Escribe un nombre para tu modelo.'); }
  const conTipo = L.some(i => i.tipo), sin = L.filter(i => !i.tipo).length; if (conTipo && sin) throw new Error(`${sin} elementos no tienen tipo y los demás sí. Quítalos y márcalos de nuevo con su tipo, o deja todos sin tipo.`);
  const suyo = i => i.tipo || (previo?.clases.length === 1 ? previo.clases[0] : nombre), clases = [...new Set([...(previo?.clases || []), ...L.map(suyo)])]; modo('mover');
  const r = await entrenarModelo(f, S.rgb, region(), { items: L.map(i => ({ x0: i.x0, y0: i.y0, x1: i.x1, y1: i.y1, ...(i.ovalo ? {} : { borde: i.borde }), c: clases.indexOf(suyo(i)) })), clases, base: previo?.base || p, previo, muestras: previo ? await suyas(previo) : [], parcial, fondo, gsd: g, enZona: (x, y) => x >= 0 && y >= 0 && x < f.ancho && y < f.alto && enPunto(x, y), cancelado: () => S.cancel, avance });
  if (!r) return; const igual = previo && !previo.repo && previo.nombre === nombre, m = { id: igual ? previo.id : nuevoId(), nombre, base: previo?.base || p, clases, cabeza: r.cabeza, gsd: r.gsd, forma: r.forma, areaMin: r.areaMin, fecha: Date.now(), fotos: [...(previo?.fotos || []), { nombre: f.nombre, objetos: L.length }], prueba: r.prueba };
  avance('Guardando tu modelo…'); await guardar(m, [r.muestras]); await listaModelos(m.id); $('nombreModelo').value = nombre; $('partir').value = `propio:${m.id}`; $('contarCon').hidden = false; $('contarCon').onclick = () => { irA('contar'); document.querySelector(`[name=met][value="propio:${m.id}"]`).checked = true; verMetodo(); contar(); }; const q = r.prueba, dice = c => `encontró ${c.ok} de ${c.reales} y marcó ${c.sobran} de más`;
  nota.textContent = q ? `Guardado. Prueba con ${q.reales} objetos que no usó para aprender: ${dice(q)}.${q.antes ? ` ${previo ? 'Tu versión anterior' : 'El modelo original'} ${dice(q.antes)}.` : ''}${q.antes && q.f1 < q.antes.f1 - 0.02 ? ' En esta prueba no mejoró: marca otra imagen y sigue entrenando.' : ''}` : 'Guardado. Cuenta con él para revisar cómo quedó. Con 20 elementos o más también se mide su acierto.';
});

/* ---------- tipos ---------- */
function listaTipos() {
  $('tipos').replaceChildren(...S.tipos.map(t => { const li = document.createElement('li'), b = document.createElement('button'), i = document.createElement('i'), s = document.createElement('span'), L = S.items.filter(x => x.tipo === t.nombre), m = L.filter(x => x.manual).length; b.className = 't'; b.setAttribute('aria-pressed', S.tipoSel === t.nombre); i.style.background = t.color; s.textContent = `${L.length} (${m} a mano)`; b.append(i, t.nombre, s); b.onclick = () => { S.tipoSel = t.nombre; modo('etiquetar'); listaTipos(); }; li.append(b); return li; })); botones();
}
function agregarTipo() { const n = $('nuevoTipo').value.trim(); if (!n || S.tipos.some(t => t.nombre === n)) return; if (S.tipos.length >= COLORES.length - 1) return pista(`Se pueden usar hasta ${COLORES.length - 1} tipos.`, true); S.tipos.push({ nombre: n, color: COLORES[S.tipos.length + 1] }); $('nuevoTipo').value = ''; S.tipoSel = n; modo('etiquetar'); listaTipos(); }
const clasificar = () => tarea(async () => {
  const L = S.items; for (const [k, it] of L.entries()) { it.v ??= await rasgos(S.fuente, it, S.rgb); if (k % 25 === 0) avance('Midiendo color y textura…', k / L.length); }
  const mu = L.filter(i => i.manual && i.v).map(i => ({ v: i.v, tipo: i.tipo })); if (new Set(mu.map(m => m.tipo)).size < 2) throw new Error('Etiqueta objetos de al menos dos tipos.');
  const f = entrenar(mu); for (const i of L) if (!i.manual && i.v) { const r = f(i.v); i.tipo = r.tipo; i.pt = r.p; } const v = validar(mu);
  $('notaTipos').textContent = v && mu.length >= 6 ? `Prueba con tus propias etiquetas: acertó ${v.ok} de ${v.n}. Corrige los errores y vuelve a clasificar para mejorar.` : 'Etiqueta más ejemplos para poder estimar el acierto.'; listaTipos();
});

/* ---------- índices ---------- */
function rehacer() { if (S.indice?.propia) calcularFormula(); else if (S.indice) verIndice(); }
function listaIndices() {
  listaCapas();
  const gr = {}; for (const i of INDICES) (gr[i.grupo] ??= []).push(i); const a = $('indice').value;
  $('indice').replaceChildren(new Option('Elige un índice…', ''), ...Object.entries(gr).map(([g, L]) => { const o = document.createElement('optgroup'); o.label = g; o.append(...L.map(i => { const p = new Option(`${i.id} — ${i.nombre}`, i.id); p.disabled = !rolesDe(i); return p; })); return o; })); $('indice').value = a; if ($('indice').selectedIndex < 0) $('indice').value = '';
  const no = INDICES.filter(i => !rolesDe(i)), fb = [...new Set(no.flatMap(i => i.usa.filter(b => S.roles[b] === undefined)))]; $('faltan').textContent = S.fuente && no.length ? `${no.length} índices no están disponibles porque la imagen no tiene estas bandas: ${fb.map(b => BANDAS[b].toLowerCase()).join(', ')}.` : '';
}
// Las bandas de un índice salen todas de la misma cámara: primero la multiespectral y, si no alcanza, la RGB
function rolesDe(i) { return [S.roles, S.fuente?.rolesRGB].find(R => R && i.usa.every(b => R[b] !== undefined)) || null; }
const tipoBanda = i => (S.fuente.tipos ? S.fuente.tipos[i] : S.fuente.tipo);
const factor = i => (tipoBanda(i) === 'uint8' ? 255 : S.fuente.calibrado ? 1 : +$('escala').value);
function banda(i, natural) { const o = S.vista.bandas[i], k = natural ? 1 : factor(i); return k === 1 ? o : o.map(v => v / k); }
function valoresDe(i) { const R = rolesDe(i), C = {}; for (const b of i.usa) C[b] = banda(R[b], i.usa.length === 1); return calcular(i, C, S.vista.w * S.vista.h); }

/* ---------- calculadora ---------- */
const CORTO = { B: 'B', G: 'G', R: 'R', E: 'RE', N: 'NIR', S: 'SWIR', T: 'T' };
function capasDisponibles() { // nombre -> { titulo, dato() }
  const f = S.fuente, m = new Map(); if (!f) return m; const pon = (n, titulo, dato) => { if (!m.has(n)) m.set(n, { titulo, dato }); };
  for (const [k, i] of Object.entries(S.roles)) pon(CORTO[k], BANDAS[k], () => banda(i, k === 'T'));
  for (let i = 0; i < f.nb; i++) { const c = f.claves?.[i] ?? `b${i + 1}`; pon(c, f.nombres[i] || `Banda ${i + 1}`, () => banda(i, /^T(_|$)/.test(c))); }
  for (const x of INDICES) if (rolesDe(x)) pon(x.id, x.nombre, () => valoresDe(x)); return m;
}
const guardadas = () => { try { return JSON.parse(localStorage.tvFormulas || '[]'); } catch { return []; } };
function listaCapas() {
  const C = capasDisponibles(), E = Object.fromEntries(INDICES.map(i => [i.id, 1])), boton = ([n, c]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'capa'; b.textContent = n; b.title = c.titulo; b.onclick = () => { const t = $('formula'); t.setRangeText(n, t.selectionStart, t.selectionEnd, 'end'); t.focus(); }; return b; };
  $('capasB').replaceChildren(...[...C].filter(([n]) => !E[n]).map(boton)); $('capasI').replaceChildren(...[...C].filter(([n]) => E[n]).map(boton)); $('capasIT').hidden = !$('capasI').childElementCount;
  $('guardadas').replaceChildren(new Option('Mis fórmulas…', ''), ...guardadas().map((g, i) => new Option(`${g.nombre}: ${g.texto}`, i))); $('guardadas').hidden = $('borrarF').hidden = !guardadas().length; $('calcular').disabled = !S.fuente;
}
function calcularFormula() {
  try {
    if (!S.fuente || S.ocupado) return; const C = capasDisponibles(), texto = $('formula').value, { usa, f } = compilar(texto, [...C.keys()]), n = S.vista.w * S.vista.h, D = usa.map(u => C.get(u).dato()), v = {}, sal = new Float32Array(n); let ok = 0;
    for (let i = 0; i < n; i++) { let bien = true; for (let k = 0; k < usa.length; k++) { const x = D[k][i]; if (x !== x) { bien = false; break; } v[usa[k]] = x; } const r = bien ? f(v) : NaN; if (Number.isFinite(r)) { sal[i] = r; ok++; } else sal[i] = NaN; }
    if (!ok) throw new Error('La fórmula no dio ningún valor válido. Revisa divisiones entre cero o raíces de negativos.');
    const nombre = $('nombreF').value.trim() || 'Resultado'; $('indice').value = ''; $('errorF').textContent = ''; mostrar({ id: nombre, usa, f, propia: texto, rango: null, paleta: $('paletaF').value }, sal); $('sirve').textContent = `${nombre} = ${texto.trim()}`; $('resIndice').scrollIntoView({ block: 'nearest' });
  } catch (e) { $('errorF').textContent = e.message; }
}
function verIndice() {
  const i = INDICES.find(x => x.id === $('indice').value); $('sirve').textContent = i?.sirve || ''; if (!i) { S.indice = S.valores = S.capaInd = null; $('resIndice').hidden = true; return pintar(); }
  mostrar(i, valoresDe(i));
}
function mostrar(i, valores) {
  S.indice = i; S.valores = valores; const p = percentiles(valores, [0.02, 0.98]), r = i.id === 'BITM' || !i.rango ? p : [Math.max(i.rango[0], Math.min(p[0], i.rango[1])), Math.min(i.rango[1], Math.max(p[1], i.rango[0]))]; if (!(r[1] > r[0])) { const e = estadistica(valores); r[0] = e.min; r[1] = e.max > e.min ? e.max : e.min + 1e-3; }
  const d = Math.max(2, Math.min(6, 2 - Math.floor(Math.log10(r[1] - r[0])))); $('rmin').value = r[0].toFixed(d); $('rmax').value = r[1].toFixed(d); $('resIndice').hidden = false; pintaIndice(); resumenIndice();
}
function pintaIndice() {
  const i = S.indice; if (!i) return; const { w, h } = S.vista, lo = +$('rmin').value, hi = +$('rmax').value, T = tabla(i.paleta), c = new OffscreenCanvas(w, h), g = c.getContext('2d'), d = g.createImageData(w, h);
  for (let j = 0; j < w * h; j++) { const v = S.valores[j]; if (v !== v) continue; const q = Math.max(0, Math.min(255, Math.round((v - lo) / (hi - lo || 1) * 255))) * 3; d.data[j * 4] = T[q]; d.data[j * 4 + 1] = T[q + 1]; d.data[j * 4 + 2] = T[q + 2]; d.data[j * 4 + 3] = 255; } g.putImageData(d, 0, 0); S.capaInd = c; $('rampa').style.background = degradado(i.paleta); pintar();
}
function resumenIndice() {
  const i = S.indice, m = mascara(), e = estadistica(S.valores, m), { tipo, clases } = clasesDe(i, e), g = parseFloat($('gsd').value) / 100, f = S.fuente, V = S.vista, ap = (f.ancho / V.w) * (f.alto / V.h) * (g ? g * g : 1), N = clases.map(() => 0), H = new Array(80).fill(0), lo = +$('rmin').value, hi = +$('rmax').value, T = tabla(i.paleta);
  for (let j = 0; j < m.length; j++) { const v = S.valores[j]; if (!m[j] || v !== v) continue; const k = clases.findIndex(c => v >= c[0] && v < c[1]); if (k >= 0) N[k]++; const b = Math.floor((v - lo) / (hi - lo) * 80); if (b >= 0 && b < 80) H[b]++; }
  $('estInd').textContent = `Promedio ${e.media.toFixed(3)}, desviación ${e.desv.toFixed(3)}, de ${e.min.toFixed(2)} a ${e.max.toFixed(2)}.`; S.tabla = clases.map((c, k) => [c[2], c[0], c[1], N[k] / e.n * 100, g ? N[k] * ap / 10000 : null]);
  $('clases').replaceChildren(...S.tabla.map((c, k) => { const tr = document.createElement('tr'), a = document.createElement('td'), q = document.createElement('i'), md = Number.isFinite(c[1]) && Number.isFinite(c[2]) ? (Math.max(c[1], e.min) + Math.min(c[2], e.max)) / 2 : k ? hi : lo, t = Math.max(0, Math.min(255, Math.round((md - lo) / (hi - lo || 1) * 255))) * 3; q.style.background = `rgb(${T[t]},${T[t + 1]},${T[t + 2]})`; a.append(q, c[0]); const b = document.createElement('td'); b.textContent = `${nf(c[3], 1)} %`; tr.append(a, b); if (c[4] !== null) { const d = document.createElement('td'); d.textContent = superficie(c[4] * 10000); tr.append(d); } return tr; }));
  $('notaClases').textContent = (tipo === 'umbral' ? 'Los límites de clase son orientativos; ajústalos con observación en campo.' : 'Clases relativas al promedio de esta zona. Sirven para ubicar dónde revisar, no como diagnóstico.') + (i.propia && i.usa.some(u => /^RGB/.test(u)) && i.usa.some(u => !/^RGB/.test(u)) ? ' La fórmula mezcla dos cámaras y la foto RGB no está calibrada: compara zonas entre sí, no valores absolutos.' : '') + (i.abs && S.fuente.calibrado ? ' Este índice pide reflectancia absoluta; con fotos sin panel de calibración el valor es aproximado.' : '');
  const c = $('histo'), x = c.getContext('2d'), mx = Math.max(...H, 1); x.clearRect(0, 0, c.width, c.height); H.forEach((v, k) => { const t = Math.round(k / 79 * 255) * 3; x.fillStyle = `rgb(${T[t]},${T[t + 1]},${T[t + 2]})`; const a = v / mx * c.height; x.fillRect(k * c.width / 80, c.height - a, c.width / 80 - 1, a); });
}
function indiceDe(it) { if (!S.valores) return null; const V = S.vista, kx = V.w / S.fuente.ancho, ky = V.h / S.fuente.alto, x0 = Math.max(0, Math.floor(it.x0 * kx)), y0 = Math.max(0, Math.floor(it.y0 * ky)), x1 = Math.min(V.w, Math.ceil(it.x1 * kx)), y1 = Math.min(V.h, Math.ceil(it.y1 * ky)); let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = S.valores[y * V.w + x]; if (v === v) { s += v; n++; } } return n ? s / n : null; }
async function alinear() { avance('Alineando capas…'); const r = await S.fuente.alinear(x => avance('Alineando la foto RGB…', x)); await leerVista(); listaIndices(); rehacer(); const mal = r.filter(x => !x.bien).map(x => x.banda); pista(mal.length ? `No se pudo alinear: ${mal.join(', ')}. Los resultados con esas capas pueden salir desfasados.` : `Capas alineadas (hasta ${nf(Math.max(...r.map(x => Math.hypot(x.dx, x.dy))))} px de desfase corregido).`, mal.length > 0); pintar(); }

/* ---------- pavimento ---------- */
const grietas = () => tarea(async () => {
  const f = S.fuente, g = parseFloat($('gsd').value) / 100 || null, [X0, Y0, X1, Y1] = region(), M = 1200, ov = 40, paso = M - 2 * ov, sal = [], nx = Math.max(1, Math.ceil((X1 - X0) / paso)), ny = Math.max(1, Math.ceil((Y1 - Y0) / paso)), P = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (tocaZonas(X0 + i * paso, Y0 + j * paso, X0 + (i + 1) * paso, Y0 + (j + 1) * paso)) P.push([i, j]); if (P.length > 400) throw new Error('La zona es muy grande para analizarla a resolución completa. Dibuja una zona sobre el pavimento.'); let k = 0;
  for (const [i, j] of P) {
    if (S.cancel) return;
    const x = X0 + i * paso - ov, y = Y0 + j * paso - ov, r = await f.leer(x, y, x + M, y + M, M, M), G = new Float32Array(M * M), B = r.bandas, { r: a, g: b, b: c, lo, hi } = S.rgb;
    for (let q = 0; q < G.length; q++) { const px = x + q % M, py = y + Math.floor(q / M); G[q] = !enPunto(px, py) ? NaN : ((B[a][q] - lo[0]) / (hi[0] - lo[0]) + (B[b][q] - lo[1]) / (hi[1] - lo[1]) + (B[c][q] - lo[2]) / (hi[2] - lo[2])) * 85; }
    for (const t of buscarGrietas(G, M, M, $('sensPav').value / 100)) { const pts = t.pix.map(p => [p % M, (p / M) | 0]).filter(([u, v]) => u >= ov && v >= ov && u < M - ov && v < M - ov); if (pts.length < t.pix.length * 0.05 || !pts.length) continue; const fr = pts.length / t.pix.length; const P = pts.map(([u, v]) => [x + u, y + v]); let x0 = 1e12, y0 = 1e12, x1 = -1, y1 = -1; for (const [u, v] of P) { if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; } sal.push({ pts: P, x0, y0, x1: x1 + 1, y1: y1 + 1, largo: t.largo * fr, ancho: t.ancho, esc: 1 }); }
    avance(`Analizando mosaico ${++k} de ${P.length}`, k / P.length); await new Promise(r => setTimeout(r));
  }
  S.grietas = sal; S.gsdPav = g; resumenPav(); $('resPav').scrollIntoView({ block: 'nearest' }); if (!sal.length) pista('No se encontraron grietas con esta sensibilidad.');
});
function resumenPav() {
  const G = S.grietas, g = S.gsdPav, L = G.reduce((s, q) => s + q.largo, 0), A = areaPx(), u = g ? 0.5 / g : 60, C = new Set(); for (const q of G) for (const [x, y] of q.pts) C.add(Math.floor(y / u) * 1e6 + Math.floor(x / u)); const dan = Math.min(100, C.size * u * u / A * 100);
  $('largoG').textContent = g ? `${nf(L * g, 1)} m` : `${nf(L)} px`; const F = [['Tramos detectados', nf(G.length)], ['Superficie con grietas', `${nf(dan, 1)} %`]]; if (g) F.push(['Grietas por área', `${nf(L * g / (A * g * g), 2)} m/m²`], ['Ancho medio aproximado', `${nf(G.reduce((s, q) => s + q.ancho * q.largo, 0) / (L || 1) * g * 1000)} mm`]);
  $('tablaPav').replaceChildren(...F.map(r => { const tr = document.createElement('tr'); tr.append(...r.map(t => { const d = document.createElement('td'); d.textContent = t; return d; })); return tr; })); $('resPav').hidden = false; pintar();
}

/* ---------- exportar ---------- */
const limpio = t => t.replace(/[^\p{L}\p{N}_-]+/gu, '_');
const base = () => S.fuente.nombre.replace(/\.[^.]+$/, '');
function filas() { const g = parseFloat($('gsd').value) / 100 || null, geo = S.fuente.geo, id = S.indice?.id;
  return visibles().map((it, i) => { const x = (it.x0 + it.x1) / 2, y = (it.y0 + it.y1) / 2, o = { id: i + 1, clase: S.que, tipo: it.tipo || '', ...(S.zonas.length ? { zona: S.zonas[zonaDe(it)].nombre } : {}), x_px: +x.toFixed(1), y_px: +y.toFixed(1) }; if (geo) { const [a, b] = geo.xy(x, y); o.este = +a.toFixed(geo.geografico ? 8 : 3); o.norte = +b.toFixed(geo.geografico ? 8 : 3); const l = geo.lonlat(x, y); if (l) { o.lon = +l[0].toFixed(8); o.lat = +l[1].toFixed(8); } } if (g) o.diametro_m = +((it.x1 - it.x0 + it.y1 - it.y0) / 2 * g).toFixed(3); if (g && S.items.some(q => q.borde)) o.area_m2 = it.borde ? +(area(it.borde) * g * g).toFixed(2) : ''; if (it.areaCopa !== undefined && g) o.area_copa_m2 = +(it.areaCopa * g * g).toFixed(3); else if (g && S.items.some(q => q.areaCopa !== undefined)) o.area_copa_m2 = ''; o.confianza = it.p == null ? '' : +it.p.toFixed(3); if (S.items.some(q => q.pSeco !== undefined)) o.prob_seco = it.pSeco === undefined ? '' : +it.pSeco.toFixed(3); o.origen = it.aMano ? 'manual' : 'automatico'; if (id) o[id] = (v => (v === null ? '' : +v.toFixed(4)))(indiceDe(it)); return o; }); }
async function png(nombre) { const f = S.fuente, k = Math.min(1, 3000 / Math.max(f.ancho, f.alto)), c = new OffscreenCanvas(1, 1), p = S.parche; S.parche = null; dibujar(c.getContext('2d'), Math.round(f.ancho * k), Math.round(f.alto * k), { s: k, x: 0, y: 0 }, 1, c); S.parche = p; descargar(nombre, await c.convertToBlob({ type: 'image/png' })); }

/* ---------- eventos ---------- */
$('archivo').onchange = e => { abrir(e.target.files); e.target.value = ''; }; $('lista').onchange = e => tarea(() => abrirUno(S.archivos[+e.target.value]));
$('ejemplo').onchange = async e => { const u = e.target.value; e.target.value = ''; if (!u) return; try { avance('Descargando ejemplo…'); const r = await fetch(u); if (!r.ok) throw new Error('No se pudo descargar el ejemplo.'); await abrir([new File([await r.blob()], u.split('/').pop())]); if (u.includes('bosque')) { S.fuente.gsd = 0.1; ficha(); } } catch (x) { avance(); pista(x.message, true); } };
const M = document.querySelector('main'); addEventListener('dragover', e => { e.preventDefault(); M.classList.add('arrastre'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) M.classList.remove('arrastre'); }); addEventListener('drop', e => { e.preventDefault(); M.classList.remove('arrastre'); if (e.dataTransfer.files.length) abrir(e.dataTransfer.files); });
document.querySelectorAll('#pestanas button').forEach(b => b.onclick = () => { S.hoja = b.dataset.t; document.querySelectorAll('#pestanas button').forEach(x => x.setAttribute('aria-selected', x === b)); document.querySelectorAll('.hoja').forEach(h => h.hidden = h.dataset.h !== S.hoja); modo('mover'); verHerramientas(); if (S.hoja === 'entrenar') verMarcas(); botones(); pintar(); });
document.querySelectorAll('#herramientas [data-m]').forEach(b => b.onclick = () => modo(b.dataset.m)); $('ajustar').onclick = ajustar; $('borraZona').onclick = () => { if (!S.ocupado) cambiaZonas([]); };
document.querySelectorAll('[name=met]').forEach(r => r.onchange = verMetodo); $('umbral').oninput = () => $('umbralV').textContent = `${$('umbral').value} %`; $('umbral').oninput();
$('contar').onclick = contar; $('cancelar').onclick = $('cancelar2').onclick = () => { S.cancel = true; }; $('marcar').onclick = () => { S.ejemplos = []; $('nEj').textContent = '0 marcados'; modo('ejemplo'); };
$('gsd').onchange = () => { avisoPav(); if (S.fuente && $('gsd').value) S.fuente.gsd = $('gsd').value / 100; if (S.items.length) resumen(); else listaZonas(); if (S.valores) resumenIndice(); }; $('calcGsd').onclick = () => { const a = +$('altura').value, f = +$('focal').value; if (!(a > 0 && f > 0) || !S.fuente) return pista('Escribe la altura y la focal.', true); $('gsd').value = +(gsdFoto(a, f, S.fuente.ancho, S.fuente.alto) * 100).toFixed(3); $('gsd').onchange(); };
$('escala').onchange = rehacer; $('calcular').onclick = calcularFormula; $('formula').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); calcularFormula(); } };
$('paletaF').onchange = () => { if (S.indice?.propia) { S.indice.paleta = $('paletaF').value; pintaIndice(); resumenIndice(); } };
$('guardarF').onclick = () => { const nombre = $('nombreF').value.trim(), texto = $('formula').value.trim(); if (!nombre || !texto) { $('errorF').textContent = 'Para guardarla escribe la fórmula y un nombre.'; return; } localStorage.tvFormulas = JSON.stringify([...guardadas().filter(g => g.nombre !== nombre), { nombre, texto }]); $('errorF').textContent = ''; listaCapas(); $('guardadas').value = guardadas().length - 1; };
$('guardadas').onchange = e => { const g = guardadas()[e.target.value]; if (g) { $('nombreF').value = g.nombre; $('formula').value = g.texto; } }; $('borrarF').onclick = () => { const i = $('guardadas').value; if (i === '') return; localStorage.tvFormulas = JSON.stringify(guardadas().filter((_, k) => k !== +i)); listaCapas(); };
$('combinar').onclick = () => tarea(() => combinar(S.archivos)); $('mas').onchange = e => { const n = [...e.target.files]; e.target.value = ''; if (n.length) capas(n); }; $('alinear').onclick = () => tarea(alinear); $('indice').onchange = verIndice; $('rmin').onchange = $('rmax').onchange = () => { pintaIndice(); resumenIndice(); }; $('opac').oninput = pintar;
$('vivos').onclick = separarVivos; $('entrenar').onclick = entrenarAqui; $('deshacer').onclick = deshacer; $('deConteo').onclick = usarConteo; $('deEjemplos').onclick = () => traerMarcas(S.ejemplos, deCaja, () => false); $('borraMarcas').onclick = () => { cambiaMarcas([]); pista('Marcas borradas. Deshacer las recupera.'); }; $('aEntrenar').onclick = () => { if (!S.marcas.length) usarConteo(); if (S.desde) { $('partir').value = S.desde[0]; $('nombreModelo').value = S.desde[1]; } irA('entrenar'); }; $('copas').onclick = copas; $('archModelo').onchange = e => { const a = [...e.target.files]; e.target.value = ''; if (a.length) cargarModelos(a); };
$('agregarTipo').onclick = agregarTipo; $('nuevoTipo').onkeydown = e => { if (e.key === 'Enter') agregarTipo(); }; $('clasificar').onclick = clasificar; $('grietas').onclick = grietas;
$('expCsv').onclick = () => { const L = filas(); if (L.length) descargar(`${base()}_conteo.csv`, csv([Object.keys(L[0]), ...L.map(Object.values)]), 'text/csv'); };
$('expGeo').onclick = () => { if (!S.fuente.geo) return pista('La imagen no tiene georreferencia, así que no hay coordenadas que exportar. Usa el CSV.', true); const L = filas(); descargar(`${base()}_conteo.geojson`, geojson(visibles(), S.fuente.geo, (_, i) => L[i]), 'application/geo+json'); };
$('expTif').onclick = () => { const V = S.vista, f = S.fuente; descargar(`${base()}_${limpio(S.indice.id)}.tif`, geotiff(S.valores, V.w, V.h, f.ancho / V.w, f.alto / V.h, f.geo, S.indice.id)); };
$('expClases').onclick = () => descargar(`${base()}_${limpio(S.indice.id)}_clases.csv`, csv([['clase', 'desde', 'hasta', 'porcentaje', 'hectareas'], ...S.tabla.map(r => r.map(v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : '') : v)))]), 'text/csv');
$('expPav').onclick = () => { const geo = S.fuente.geo, g = S.gsdPav; descargar(`${base()}_grietas.csv`, csv([['id', 'x', 'y', 'largo', 'ancho_medio', 'unidad'], ...S.grietas.map((q, i) => { const x = (q.x0 + q.x1) / 2, y = (q.y0 + q.y1) / 2, [a, b] = geo ? geo.xy(x, y) : [x, y]; return [i + 1, +a.toFixed(3), +b.toFixed(3), +(q.largo * (g || 1)).toFixed(3), +(q.ancho * (g || 1)).toFixed(4), g ? 'm' : 'px']; })]), 'text/csv'); };
for (const [i, n] of [['expPng1', 'conteo'], ['expPng2', 'indice'], ['expPng3', 'grietas']]) $(i).onclick = () => png(`${base()}_${n}.png`);
new ResizeObserver(pintar).observe(cv); verMetodo(); listaIndices(); botones(); verHerramientas(); listaModelos().then(verRepositorio); window.TV = S;
