// ============================================================
//  FOTOS: que ningún producto se vea sin foto
// ============================================================
//  Cada producto tiene hasta 3 fotos candidatas de su tienda. /foto/D… prueba una por una.
//  /api/revisar-fotos recorre todos los productos de a 40 (límite de pedidos por vez del plan gratis)
//  y guarda en "fotosRotas" los que no tienen ninguna foto que cargue: la próxima lectura los oculta.

const CABECERAS = { "User-Agent": "Mozilla/5.0 (compatible; DecoraStore/1.0)", Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" };
// Imágenes de relleno de las tiendas (no son la foto del producto)
const RELLENO = /placeholder|no[-_]?image|sin[-_]?imagen|no[-_]?disponible|default[-_.]|loading|spinner|lazy[-_]?load|blank\.(gif|png)|pixel\.(gif|png)|logo/i;
const POR_TANDA = 40;
const DIAS_ROTA = 3;   // pasado este tiempo se vuelve a probar

export const candidatas = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter((u) => /^https?:/.test(u) && !RELLENO.test(u));

// Trae la primera foto que carga. Devuelve la respuesta o null.
export async function traerFoto(urls) {
  for (const u of candidatas(urls)) {
    try {
      const r = await fetch(u, { headers: CABECERAS, cf: { cacheTtl: 604800 } });
      const tipo = r.headers.get("Content-Type") || "";
      const largo = Number(r.headers.get("Content-Length") || 0);
      if (r.ok && tipo.startsWith("image/") && (!largo || largo >= 1500)) return { r, tipo, url: u };
      try { await r.body?.cancel(); } catch {}
    } catch {}
  }
  return null;
}

async function anda(urls) {
  const f = await traerFoto(urls);
  if (!f) return false;
  try { await f.r.body?.cancel(); } catch {}
  return true;
}

export async function leerRotas(env) {
  const rotas = JSON.parse((await env.CATALOGO.get("fotosRotas")) || "{}");
  const limite = Date.now() - DIAS_ROTA * 864e5;
  for (const [c, v] of Object.entries(rotas)) if ((v.ts || 0) < limite) delete rotas[c];
  return rotas;
}

// Revisa una tanda y sigue sola con la próxima (redirección) hasta terminar.
export async function revisarFotos(env, url) {
  const desde = Math.max(0, Number(url.searchParams.get("desde") || 0));
  const mapa = JSON.parse((await env.CATALOGO.get("fotos.json")) || "{}");
  const codigos = Object.keys(mapa).sort();
  const tanda = codigos.slice(desde, desde + POR_TANDA);
  const malas = [];
  await Promise.all(tanda.map(async (c) => { if (!(await anda(mapa[c]))) malas.push(c); }));
  const rotas = await leerRotas(env);
  if (desde === 0) for (const c of Object.keys(rotas)) if (rotas[c].revision) delete rotas[c].revision;
  for (const c of malas) rotas[c] = { ts: Date.now(), revision: true };
  for (const c of tanda) if (!malas.includes(c) && rotas[c]) delete rotas[c];
  await env.CATALOGO.put("fotosRotas", JSON.stringify(rotas));
  const siguiente = desde + POR_TANDA;
  if (siguiente < codigos.length) {
    const u = new URL(url); u.searchParams.set("desde", String(siguiente));
    return Response.redirect(u.toString(), 302);
  }
  const total = Object.keys(rotas).length;
  return Response.json({ revisados: codigos.length, sinFoto: total, codigos: Object.keys(rotas).sort() }, { headers: { "Cache-Control": "no-store" } });
}

// Desde /foto: si un producto no tiene ninguna foto que cargue, se anota (la próxima lectura lo oculta).
export async function anotarRota(env, codigo) {
  const rotas = await leerRotas(env);
  if (rotas[codigo]) return;
  rotas[codigo] = { ts: Date.now() };
  await env.CATALOGO.put("fotosRotas", JSON.stringify(rotas));
}
