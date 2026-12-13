// ============================================================
//  TIENDA: páginas estáticas + link propio de cada producto
// ============================================================
//  /p/123 → página para compartir: WhatsApp y Facebook muestran la foto, el nombre y el precio
//           del producto; la persona que lo abre entra directo a ese producto en la tienda.
//  Todo lo demás lo sirve la carpeta publico/.
import { rutasCuenta } from "./cuenta.js";
const MOTOR = "https://motor-kits.gedepla.workers.dev";
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const gs = (n) => Number(n).toLocaleString("es-PY") + " Gs";

// Foto del producto convertida a JPG de 600×600 con fondo blanco (servicio gratuito wsrv.nl),
// servida desde la propia tienda y guardada en caché un día.
async function fotoJPG(k, url, env) {
  let foto = (k.fotos || [])[0];
  if (!foto) return env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`));
  if (/seiva\.com\.py/.test(foto)) foto = `${MOTOR}/foto?u=${encodeURIComponent(foto)}`;
  const conv = `https://wsrv.nl/?url=${encodeURIComponent(foto)}&w=600&h=600&fit=contain&cbg=white&output=jpg&q=85`;
  try {
    const r = await fetch(conv, { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (r.ok && /image\/jpeg/.test(r.headers.get("content-type") || "")) {
      return new Response(r.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
    }
  } catch (e) {}
  return env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    // Cuenta del cliente ("Entrar con Google", Mi cuenta, Mis pedidos): ver cuenta.js
    const cuenta = await rutasCuenta(req, env, url);
    if (cuenta) return cuenta;
    // Foto de un producto del buscador ("¿No lo encontraste?"), con el link en el dominio de la tienda
    const fb = url.pathname.match(/^\/p\/f\/([\w-]+\.[\w-]+)\.jpg$/);
    if (fb) {
      try {
        const r = await env.MOTOR.fetch(new Request(`${MOTOR}/buscar-foto?f=${fb[1]}`));
        if (r.ok) return new Response(r.body, { headers: { "Content-Type": r.headers.get("Content-Type") || "image/jpeg", "Cache-Control": "public, max-age=604800" } });
      } catch (e) {}
      return env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`));
    }
    const m = url.pathname.match(/^\/p\/(\d+)(\.jpg)?\/?$/);
    if (!m) return env.ASSETS.fetch(req);
    const id = m[1], destino = `${url.origin}/#k${id}`;
    let k = null;
    try {
      const r = await env.MOTOR.fetch(new Request(`${MOTOR}/item?id=${id}`));
      if (r.ok) k = await r.json();
    } catch (e) {}
    if (!k) return m[2] ? env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`)) : Response.redirect(`${url.origin}/`, 302);
    if (m[2]) {
      // la foto ya convertida queda guardada en la caché de Cloudflare: la segunda vez sale al instante
      const clave = new Request(`${url.origin}/p/${id}.jpg`);
      const guardada = await caches.default.match(clave);
      if (guardada) return guardada;
      const r = await fotoJPG(k, url, env);
      if (r.ok && /jpeg/.test(r.headers.get("Content-Type") || "")) {
        const copia = new Response(r.body, r);
        await caches.default.put(clave, copia.clone());
        return copia;
      }
      return r;
    }
    const foto = `${url.origin}/p/${id}.jpg`;   // la foto del producto en JPG (WhatsApp no siempre muestra WebP)
    const titulo = `${k.nombre} — ${gs(k.precio)}`;
    const desc = k.suelto ? `N° ${k.id} · Original, desde Ciudad del Este. Envío a todo el Paraguay.` : `N° ${k.id} · Incluye: ${(k.productos || []).join(", ")}. Envío a todo el Paraguay.`;
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)} · Tu Centro de Compras</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="Tu Centro de Compras">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(foto)}">
<meta property="og:image:secure_url" content="${esc(foto)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="600"><meta property="og:image:height" content="600">
<meta property="og:image:alt" content="${esc(k.nombre)}">
<meta property="og:url" content="${esc(url.href)}">
<meta property="product:price:amount" content="${k.precio}"><meta property="product:price:currency" content="PYG">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${esc(url.href)}">
<meta http-equiv="refresh" content="0;url=${esc(destino)}">
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;color:#0f2544}</style>
</head><body><p>Abriendo <a href="${esc(destino)}">${esc(k.nombre)}</a>…</p>
<script>location.replace(${JSON.stringify(destino)})</script></body></html>`;
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
  },
};
