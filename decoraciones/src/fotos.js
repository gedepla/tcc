// ============================================================
//  FOTOS: que ningún producto se vea sin foto
// ============================================================
//  Cada producto tiene hasta 3 fotos candidatas de su tienda. /foto/D… prueba una por una.
//  /api/revisar-fotos recorre todos los productos de a 40 (límite de pedidos por vez del plan gratis)
//  y guarda en "fotosRotas" los que no tienen ninguna foto que cargue: la próxima lectura los oculta.

const CABECERAS = { "User-Agent": "Mozilla/5.0 (compatible; DecoraStore/1.0)", Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" };
// Imágenes de relleno de las tiendas (no son la foto del producto)
const RELLENO = /placeholder|no[-_]?image|sin[-_]?imagen|no[-_]?disponible|default[-_.]|loading|spinner|lazy[-_]?load|blank\.(gif|png)|pixel\.(gif|png)|logo/i;
const POR_TANDA = 15;   // 15 productos × hasta 3 fotos = 45 pedidos (el plan gratis permite 50)
const SALTOS = 15;      // tandas por cadena de redirecciones (el navegador corta a las 20)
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

// KV acepta una escritura por segundo en la misma clave: si choca, se espera y se reintenta.
async function guardar(env, rotas) {
  for (let i = 0; i < 3; i++) {
    try { await env.CATALOGO.put("fotosRotas", JSON.stringify(rotas)); return; }
    catch { await new Promise((r) => setTimeout(r, 1200)); }
  }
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
  const salto = Number(url.searchParams.get("salto") || 0);
  const tanda = codigos.slice(desde, desde + POR_TANDA);
  const malas = [];
  await Promise.all(tanda.map(async (c) => { try { if (!(await anda(mapa[c]))) malas.push(c); } catch {} }));
  const rotas = await leerRotas(env);
  let cambio = false;
  for (const c of malas) if (!rotas[c]) { rotas[c] = { ts: Date.now() }; cambio = true; }
  for (const c of tanda) if (!malas.includes(c) && rotas[c]) { delete rotas[c]; cambio = true; }
  if (cambio) await guardar(env, rotas);
  const siguiente = desde + POR_TANDA;
  if (siguiente < codigos.length) {
    const u = new URL(url); u.searchParams.set("desde", String(siguiente));
    if (salto + 1 < SALTOS) { u.searchParams.set("salto", String(salto + 1)); return Response.redirect(u.toString(), 302); }
    u.searchParams.delete("salto");
    return Response.json({ revisadosHasta: siguiente, de: codigos.length, sinFotoHastaAhora: Object.keys(rotas).length, seguir: u.toString() }, { headers: { "Cache-Control": "no-store" } });
  }
  const total = Object.keys(rotas).length;
  return Response.json({ revisados: codigos.length, sinFoto: total, codigos: Object.keys(rotas).sort() }, { headers: { "Cache-Control": "no-store" } });
}

// Desde /foto: si un producto no tiene ninguna foto que cargue, se anota (la próxima lectura lo oculta).
export async function anotarRota(env, codigo) {
  const rotas = await leerRotas(env);
  if (rotas[codigo]) return;
  rotas[codigo] = { ts: Date.now() };
  await guardar(env, rotas);
}

// Diagnóstico: fotos que se repiten en varios productos (suelen ser imágenes de relleno) y fotos por tienda.
export async function resumenFotos(env) {
  const mapa = JSON.parse((await env.CATALOGO.get("fotos.json")) || "{}");
  const usos = {};
  const porHost = {};
  for (const [c, fs] of Object.entries(mapa)) {
    const f = (Array.isArray(fs) ? fs : [fs])[0];
    if (!f) continue;
    (usos[f] ||= []).push(c);
    let h = "?"; try { h = new URL(f).host; } catch {}
    porHost[h] = (porHost[h] || 0) + 1;
  }
  const repetidas = Object.entries(usos).filter(([, cs]) => cs.length > 1).map(([u, cs]) => ({ u, n: cs.length, ej: cs.slice(0, 3) })).sort((a, b) => b.n - a.n);
  return Response.json({ productos: Object.keys(mapa).length, porHost, repetidas: repetidas.slice(0, 40), totalRepetidas: repetidas.length }, { headers: { "Cache-Control": "no-store" } });
}
