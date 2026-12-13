// ============================================================
//  WORKER "decoraciones": tienda + motor de precios en uno solo
// ============================================================
//  Para el cliente:
//    /                       la tienda (carpeta publico/)
//    /api/productos.json     productos visibles: código, nombre, precio y categoría (sin costo ni proveedor)
//    /api/asistente (POST)   buscador con IA: el cliente escribe qué busca y la IA elige del catálogo
//    /api/kits.csv           el mismo catálogo en el formato de la tienda TCC (portada en popurrí)
//    /api/chat (POST)        el asistente con IA, con el formato del chat de la tienda TCC
//    /p/D123ABC              link para compartir (en WhatsApp se ve la foto, el nombre y el precio)
//    /api/producto/D123ABC   descripción del producto (vista agrandada), sin datos del proveedor
//    /foto/D123ABC           foto del producto, servida por la tienda (no se ve de qué página sale)
//  Solo para Gerardo (con la clave que se carga como secreto CLAVE):
//    /admin/reporte?clave=…     qué pasó en la última lectura, costo, precio y ganancia de cada producto
//    /admin/compras?clave=…     pegás el pedido de WhatsApp y te dice qué comprar y dónde
//    /admin/actualizar?clave=…  corre el motor ahora
import { actualizar, CATEGORIAS } from "./motor.js";
import { PROVEEDORES } from "./proveedores.js";
import { CONFIG } from "./config.js";
import { responderAsistente } from "./asistente.js";
import { detalleProducto } from "./descripcion.js";
import { kitsCSV } from "./vidriera.js";

const gs = (n) => (n == null ? "–" : Number(n).toLocaleString("es-PY") + " Gs");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const html = (cuerpo, titulo = "Decora Store · panel") => new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(titulo)}</title><style>
body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f7f3ee;color:#2b2420}h1{font-size:1.25rem}
table{border-collapse:collapse;width:100%;background:#fff;font-size:.88rem}td,th{padding:6px 8px;border-bottom:1px solid #eee3d8;text-align:left;vertical-align:top}
tr.off td{color:#9a3412;background:#fff7ed}.box{overflow-x:auto}.res{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}
.res div{background:#fff;padding:10px 14px;border-radius:10px}textarea{width:100%;min-height:140px;font:inherit;padding:8px}
button{background:#b4532a;color:#fff;border:0;border-radius:8px;padding:10px 16px;font:inherit;cursor:pointer}a{color:#b4532a}
</style></head><body>${cuerpo}</body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

const autorizado = (url, env) => !!env.CLAVE && url.searchParams.get("clave") === env.CLAVE;

// Las fotos se piden una y otra vez: el mapa código → foto queda en memoria unos minutos.
let fotosCache = { ts: 0, mapa: {} };
async function foto(codigo, env, ctx, req) {
  const cache = caches.default;
  const guardada = await cache.match(req);
  if (guardada) return guardada;
  if (Date.now() - fotosCache.ts > 5 * 60 * 1000) fotosCache = { ts: Date.now(), mapa: JSON.parse((await env.CATALOGO.get("fotos.json")) || "{}") };
  const origen = fotosCache.mapa[codigo];
  if (!origen) return new Response("No existe", { status: 404 });
  const r = await fetch(origen, { headers: { "User-Agent": "Mozilla/5.0 (compatible; DecoraStore/1.0)", Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" }, cf: { cacheTtl: 604800 } });
  const tipo = r.headers.get("Content-Type") || "";
  if (!r.ok || !tipo.startsWith("image/")) return new Response("No se pudo traer la foto", { status: 502 });
  const resp = new Response(r.body, { headers: { "Content-Type": tipo, "Cache-Control": "public, max-age=604800" } });
  ctx.waitUntil(cache.put(req, resp.clone()));
  return resp;
}

// Página chiquita para compartir un producto: WhatsApp muestra foto, nombre y precio, y la persona va directo al producto.
async function compartido(id, env, origen) {
  const { productos = [] } = JSON.parse((await env.CATALOGO.get("publico.json")) || "{}");
  const p = productos.find((x) => x.id === id);
  const destino = `${origen}/#${id}`;
  if (!p) return Response.redirect(origen + "/", 302);
  const titulo = `${p.n} · ${gs(p.p)}`;
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="Decora Store · decoración para tu casa, envíos a todo el Paraguay">
<meta property="og:image" content="${origen}/p/${id}.jpg"><meta property="og:url" content="${origen}/p/${id}"><meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(destino)}"></head><body><a href="${esc(destino)}">Ver ${esc(p.n)}</a></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=600" } });
}

async function interno(env) {
  return JSON.parse((await env.CATALOGO.get("interno.json")) || "null");
}

function paginaReporte(d) {
  if (!d) return html(`<h1>Decora Store</h1><p>El motor todavía no corrió. Abrí <code>/admin/actualizar?clave=…</code> para correrlo ahora.</p>`);
  const r = d.reporte;
  const provs = Object.values(r.porProveedor).map((p) => `<tr><td>${esc(p.nombre)}</td><td>${p.leidas} de ${p.paginas}</td><td>${p.conError}</td><td>${p.visibles}</td><td>${p.ocultos}</td></tr>`).join("");
  const filas = d.lista
    .sort((a, b) => (b.activo - a.activo) || a.precio - b.precio)
    .map((k) => `<tr class="${k.activo ? "" : "off"}"><td>${k.id}</td><td>${esc(k.nombre)}</td><td>${esc(CATEGORIAS[k.categoria])}</td><td>${esc(PROVEEDORES[k.prov]?.nombre)}</td><td>${gs(k.costo)}</td><td>${gs(k.precio)}</td><td>${gs(k.ganancia)}</td><td>${k.activo ? "Visible" : "Oculto: " + esc(k.motivos.join("; "))}</td><td>${k.link ? `<a href="${esc(k.link)}" target="_blank" rel="noopener">ver</a>` : ""}</td></tr>`)
    .join("");
  const errores = (r.errores || []).map((e) => `<li>${esc(e.pagina)}: ${esc(e.error)}</li>`).join("");
  return html(`<h1>Decora Store · última lectura</h1>
<p>${new Date(r.actualizado).toLocaleString("es-PY", { timeZone: "America/Asuncion" })} · ${r.leidasEstaCorrida} páginas leídas en ${r.segundos} s</p>
<div class="res"><div><b>${r.visibles}</b> productos visibles</div><div><b>${r.ocultos}</b> ocultos</div></div>
<div class="box"><table><tr><th>Proveedor</th><th>Páginas leídas</th><th>Con error</th><th>Visibles</th><th>Ocultos</th></tr>${provs}</table></div>
${errores ? `<h2>Páginas que fallaron en esta corrida</h2><ul>${errores}</ul>` : ""}
<h2>Productos</h2><div class="box"><table><tr><th>Código</th><th>Producto</th><th>Categoría</th><th>Proveedor</th><th>Costo</th><th>Precio</th><th>Ganancia</th><th>Estado</th><th>Link</th></tr>${filas}</table></div>`);
}

function paginaCompras(d, texto, clave) {
  let resultado = "";
  if (texto) {
    const porCodigo = new Map((d?.lista || []).map((k) => [k.id, k]));
    const lineas = texto.split("\n").flatMap((linea) => {
      const cant = Number((linea.match(/(\d+)\s*[x×]/i) || [])[1] || 1);
      return [...linea.matchAll(/\b(D[0-9A-Z]{6})\b/g)].map(([, cod]) => ({ cant, k: porCodigo.get(cod), cod }));
    });
    const grupos = {};
    for (const l of lineas) (grupos[l.k?.prov || "?"] ||= []).push(l);
    resultado = Object.entries(grupos).map(([prov, ls]) => {
      const total = ls.reduce((s, l) => s + (l.k ? l.k.costo * l.cant : 0), 0);
      const filas = ls.map((l) => l.k
        ? `<tr><td>${l.cant}</td><td>${l.cod}</td><td>${esc(l.k.nombre)}</td><td>${gs(l.k.costo)}</td><td>${gs(l.k.precio)}</td><td><a href="${esc(l.k.link)}" target="_blank" rel="noopener">abrir en la tienda</a></td></tr>`
        : `<tr><td>${l.cant}</td><td>${l.cod}</td><td colspan="4">Código no encontrado</td></tr>`).join("");
      return `<h2>${esc(PROVEEDORES[prov]?.nombre || "Sin proveedor")}${PROVEEDORES[prov] ? ` · <a href="${esc(PROVEEDORES[prov].contacto)}" target="_blank" rel="noopener">web</a>` : ""}</h2>
<p>Costo total: <b>${gs(total)}</b></p><div class="box"><table><tr><th>Cant.</th><th>Código</th><th>Producto</th><th>Costo</th><th>Precio de venta</th><th></th></tr>${filas}</table></div>`;
    }).join("") || "<p>No encontré códigos (empiezan con D) en el texto.</p>";
  }
  return html(`<h1>Decora Store · qué comprar</h1>
<form method="post" action="/admin/compras?clave=${encodeURIComponent(clave)}"><p>Pegá el pedido tal como llegó por WhatsApp:</p>
<textarea name="texto">${esc(texto || "")}</textarea><p><button>Ver qué comprar</button></p></form>${resultado}`);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/api/productos.json") {
      const j = await env.CATALOGO.get("publico.json");
      return new Response(j || JSON.stringify({ categorias: CATEGORIAS, productos: [] }), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" },
      });
    }
    if (url.pathname === "/api/kits.csv") {
      const { productos = [] } = JSON.parse((await env.CATALOGO.get("publico.json")) || "{}");
      return new Response(kitsCSV(productos, url.origin), { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "public, max-age=120" } });
    }
    if (url.pathname === "/api/chat") {
      if (req.method !== "POST") return new Response("Usá POST", { status: 405 });
      const r = await responderAsistente(req, env);
      return Response.json({ texto: r.texto, kits: r.productos || [], motor: r.motor }, { headers: { "Cache-Control": "no-store" } });
    }
    const pj = url.pathname.match(/^\/p\/(D[0-9A-Z]{6})\.jpg$/);
    if (pj) return foto(pj[1], env, ctx, new Request(url.origin + "/foto/" + pj[1]));
    const pc = url.pathname.match(/^\/p\/(D[0-9A-Z]{6})$/);
    if (pc) return compartido(pc[1], env, url.origin);
    if (url.pathname === "/api/config.json") {
      return Response.json({ whatsapp: CONFIG.whatsapp, nombre: CONFIG.nombreTienda, pedidoMinimo: CONFIG.pedidoMinimo }, { headers: { "Cache-Control": "public, max-age=300" } });
    }
    if (url.pathname === "/api/asistente") {
      if (req.method !== "POST") return new Response("Usá POST", { status: 405 });
      return Response.json(await responderAsistente(req, env), { headers: { "Cache-Control": "no-store" } });
    }
    const d = url.pathname.match(/^\/api\/producto\/(D[0-9A-Z]{6})$/);
    if (d) return detalleProducto(d[1], env, ctx, url.origin);
    const f = url.pathname.match(/^\/foto\/(D[0-9A-Z]{6})$/);
    if (f) return foto(f[1], env, ctx, new Request(url.origin + url.pathname));

    if (url.pathname.startsWith("/admin/")) {
      if (!autorizado(url, env)) return new Response("Clave incorrecta", { status: 401 });
      if (url.pathname === "/admin/actualizar") return Response.json(await actualizar(env));
      if (url.pathname === "/admin/reporte") return paginaReporte(await interno(env));
      if (url.pathname === "/admin/compras") {
        const texto = req.method === "POST" ? String((await req.formData()).get("texto") || "") : "";
        return paginaCompras(await interno(env), texto, url.searchParams.get("clave"));
      }
      return new Response("No existe", { status: 404 });
    }
    return env.ASSETS.fetch(req);
  },

  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(actualizar(env));
  },
};
