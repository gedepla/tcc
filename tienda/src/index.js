// ============================================================
//  TIENDA: páginas estáticas + link propio de cada producto
// ============================================================
//  /p/123 → página para compartir: WhatsApp y Facebook muestran la foto, el nombre y el precio
//           del producto; la persona que lo abre entra directo a ese producto en la tienda.
//  Todo lo demás lo sirve la carpeta publico/.
const MOTOR = "https://motor-kits.gedepla.workers.dev";
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const gs = (n) => Number(n).toLocaleString("es-PY") + " Gs";

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/p\/(\d+)\/?$/);
    if (!m) return env.ASSETS.fetch(req);
    const id = m[1], destino = `${url.origin}/#k${id}`;
    let k = null;
    try {
      const r = await env.MOTOR.fetch(new Request(`${MOTOR}/item?id=${id}`));
      if (r.ok) k = await r.json();
    } catch (e) {}
    if (!k) return Response.redirect(`${url.origin}/`, 302);
    let foto = (k.fotos || [])[0] || `${url.origin}/logo-compartir.jpg`;
    if (/seiva\.com\.py/.test(foto)) foto = `${MOTOR}/foto?u=${encodeURIComponent(foto)}`;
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
