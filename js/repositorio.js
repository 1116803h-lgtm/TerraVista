// Modelos guardados en la carpeta modelos/propios/ del repositorio: basta subir ahí el archivo para que aparezca en la lista.
const h = /^([^.]+)\.github\.io$/.exec(location.hostname), REPO = h ? `${h[1]}/${location.pathname.split('/')[1] || `${h[1]}.github.io`}` : '1116803h-lgtm/TerraVista', CARPETA = 'modelos/propios';
export const paginaSubir = `https://github.com/${REPO}/upload/main/${CARPETA}`;

// [{ id, nombre, archivo, peso }]. Si GitHub no responde se usa la última lista conocida; fresca dice si es la actual.
export async function catalogo() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${CARPETA}`, { headers: { Accept: 'application/vnd.github+json' } }); if (!r.ok) throw new Error(r.status);
    const lista = (await r.json()).filter(f => f.type === 'file' && /\.(tvmodelo|onnx)$/i.test(f.name)).map(f => ({ id: `repo-${f.sha}`, nombre: f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '), archivo: f.name, peso: f.size }));
    try { localStorage.tvCatalogo = JSON.stringify(lista); } catch { /* sin almacenamiento */ } return { lista, fresca: true };
  } catch { try { return { lista: JSON.parse(localStorage.tvCatalogo || '[]'), fresca: false }; } catch { return { lista: [], fresca: false }; } }
}
export async function traer(e) {
  const r = await fetch(new URL(`../${CARPETA}/${encodeURIComponent(e.archivo)}`, import.meta.url), { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status === 404 ? 'GitHub todavía está publicando este modelo. Intenta de nuevo en un par de minutos.' : `No se pudo descargar el modelo (${r.status}).`); return new File([await r.blob()], e.archivo);
}
