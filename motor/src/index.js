// ============================================================
//  WORKER: rutas públicas y tarea programada
// ============================================================
//  GET /kits.csv     → la tienda lee esto (poné este link en PLANILLA_CSV)
//  GET /kits.json    → lo mismo en JSON (con ?clave= trae costo y ganancia)
//  GET /reporte?clave=TU_CLAVE → página con lo que pasó en la última actualización
//  GET /actualizar?clave=TU_CLAVE → corre el motor ahora
//  GET /compras?clave=TU_CLAVE    → pegás un pedido y te dice qué comprar a cada proveedor
//  GET /planilla.json?clave=TU_CLAVE → kits, productos y proveedores (para archivar)
//  GET /planilla?clave=TU_CLAVE   → los 260 kits con foto, proveedor y códigos (en vivo)
//  GET /planilla.csv?clave=TU_CLAVE → lo mismo para Excel
//  POST /pedido      → pedido enviado desde la web (sin WhatsApp)
//  GET /pedidos?clave=TU_CLAVE → pedidos que llegaron por la web
//  POST /chat        → Karrito, la mascota que responde a los clientes
//  GET /buscar?q=    → productos que la tienda no tiene: 2 o 3 opciones con foto y precio (ver buscador.js)
//  POST /pedido-especial → anota el pedido (sin datos del cliente) cuando toca "Pedir ya" y abre WhatsApp
import { actualizar, aCSV } from "./motor.js";
import { paginaCompras, proveedorDe } from "./compras.js";
import { PRODUCTOS } from "./productos.js";
import { TODOS as KITS } from "./sueltos.js";
import { filasPlanilla, paginaPlanilla, planillaCSV } from "./planilla.js";
import { responderChat } from "./chat.js";
import { actualizarAdultos } from "./adultos.js";
import { guardarPedido, paginaPedidos, avisarPorCorreo } from "./pedidos.js";
import { rutasBuscador } from "./buscador.js";

const CORS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" };
const gs = (n) => (n == null ? "–" : n.toLocaleString("es-PY") + " Gs");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function paginaReporte(r, kits) {
  if (!r) return "<p>Todavía no corrió ninguna actualización. Abrí /actualizar?clave=… para correrla.</p>";
  const filas = kits
    .map((k) => `<tr class="${k.activo ? "" : "off"}"><td>${k.id}</td><td>${esc(k.nombre)}</td><td>${gs(k.costo)}</td><td>${gs(k.precio)}</td><td>${gs(k.ganancia)}</td><td>${k.activo ? "Visible" : "Oculto: " + esc(k.motivos.join("; "))}</td></tr>`)
    .join("");
  const avisos = (r.avisos || []).map((a) => `<li>${esc(a.producto)}: ${esc(a.aviso)}</li>`).join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Motor de kits</title><style>
body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f6f6fb;color:#1d1b2e}
h1{font-size:1.3rem}table{border-collapse:collapse;width:100%;background:#fff;font-size:.9rem}
td,th{padding:6px 8px;border-bottom:1px solid #e5e3ef;text-align:left;vertical-align:top}
tr.off td{color:#9a3412;background:#fff7ed}.box{overflow-x:auto}.res{display:flex;gap:16px;flex-wrap:wrap;margin:12px 0}
.res div{background:#fff;padding:10px 14px;border-radius:10px}</style></head><body>
<h1>Motor de kits · Tu Centro de Compras</h1>
<p>Última actualización: ${new Date(r.actualizado).toLocaleString("es-PY", { timeZone: "America/Asuncion" })} (${r.segundos} s)</p>
<div class="res"><div><b>${r.kitsActivos}</b> kits visibles</div><div><b>${r.kitsOcultos}</b> kits ocultos</div></div>
${avisos ? `<h2>Tiendas que no respondieron (se usó el último precio)</h2><ul>${avisos}</ul>` : ""}
<div class="box"><table><tr><th>#</th><th>Kit</th><th>Costo</th><th>Precio</th><th>Ganancia</th><th>Estado</th></tr>${filas}</table></div>
</body></html>`;
}

// Las fotos de algunos proveedores (Seiva) no se dejan mostrar en otras páginas:
// el motor las trae y las entrega él, guardadas una semana en la caché de Cloudflare.
const FOTOS_PERMITIDAS = ["seiva.com.py", "resource.megaeletronicos.com", "www.megaeletronicos.com", "nissei.com", "cdn.visaovip.com", "www.visaovip.com"];
async function foto(url, ctx) {
  let origen;
  try { origen = new URL(url.searchParams.get("u") || ""); } catch { return new Response("Falta la foto", { status: 400 }); }
  if (origen.protocol !== "https:" || !FOTOS_PERMITIDAS.includes(origen.hostname)) return new Response("Proveedor no permitido", { status: 403 });
  const cache = caches.default;
  const clave = new Request(url.toString());
  const guardada = await cache.match(clave);
  if (guardada) return guardada;
  const r = await fetch(origen.toString(), { headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
    Referer: "https://" + origen.hostname.replace(/^cdn\./, "www.") + "/",
  }, cf: { cacheTtl: 604800 } });
  const tipo = r.headers.get("Content-Type") || "";
  if (!r.ok || !tipo.startsWith("image/")) return new Response("No se pudo traer la foto", { status: 502 });
  const resp = new Response(r.body, { headers: { "Content-Type": tipo, "Cache-Control": "public, max-age=604800", "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" } });
  ctx.waitUntil(cache.put(clave, resp.clone()));
  return resp;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/buscar") || url.pathname === "/pedido-especial") {
      const r = await rutasBuscador(req, env, ctx, url);
      if (r) return r;
    }
    if (url.pathname === "/pedido") {
      const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
      if (req.method === "OPTIONS") return new Response(null, { headers: cors });
      if (req.method !== "POST") return new Response("Usá POST", { status: 405, headers: cors });
      const { pedido, ...r } = await guardarPedido(req, env);
      if (pedido) r.correo = await avisarPorCorreo(env, pedido, url.origin);
      return Response.json(r, { status: r.ok ? 200 : 400, headers: { ...cors, "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/config-correo") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      const cfg = { url: url.searchParams.get("url") || "", token: url.searchParams.get("token") || "" };
      if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(cfg.url)) return new Response("El link tiene que ser el de la app web de Apps Script (termina en /exec)", { status: 400 });
      await env.CATALOGO.put("config:correo", JSON.stringify(cfg));
      const prueba = await avisarPorCorreo(env, { numero: "PRUEBA", texto: "✅ Pedidos web activados: desde ahora cada pedido que se envíe desde la página te llega a este correo.", celular: "-", correo: "" }, url.origin);
      return Response.json({ ok: true, correoDePrueba: prueba });
    }
    if (url.pathname === "/pedidos") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      return new Response(await paginaPedidos(env, env.CLAVE, url.origin), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/promo-img") {
      const n = (url.searchParams.get("n") || "").replace(/[^a-z0-9-]/gi, "");
      const cors = { "Access-Control-Allow-Origin": "*" };
      if (req.method === "OPTIONS") return new Response(null, { headers: { ...cors, "Access-Control-Allow-Methods": "GET,POST", "Access-Control-Allow-Headers": "Content-Type" } });
      if (req.method === "POST") {
        if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401, headers: cors });
        await env.CATALOGO.put("promo:" + n, await req.arrayBuffer(), { expirationTtl: 60 * 60 * 24 * 30 });
        return new Response("ok", { headers: cors });
      }
      const img = await env.CATALOGO.get("promo:" + n, "arrayBuffer");
      if (!img) return new Response("No existe", { status: 404, headers: cors });
      return new Response(img, { headers: { ...cors, "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" } });
    }
    if (url.pathname === "/chat") {
      const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
      if (req.method === "OPTIONS") return new Response(null, { headers: cors });
      if (req.method !== "POST") return new Response("Usá POST", { status: 405, headers: cors });
      const r = await responderChat(req, env);
      return Response.json(r, { headers: { ...cors, "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/kits.csv") {
      const csv = aCSV(JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]"));
      return new Response(csv, { headers: { ...CORS, "Content-Type": "text/csv; charset=utf-8" } });
    }
    // Sección +18 (página aparte): productos de Angeles Sex Shop, sin costo para el público
    if (url.pathname === "/adultos.json") {
      let j = await env.CATALOGO.get("adultos.json");
      if (!j) { await actualizarAdultos(env); j = await env.CATALOGO.get("adultos.json"); }
      const d = JSON.parse(j || '{"items":[]}');
      d.items = (d.items || []).map(({ costo, ...k }) => k);
      return Response.json(d, { headers: { ...CORS } });
    }
    if (url.pathname === "/detalle.json") {
      const j = await env.CATALOGO.get("detalle.json");
      return new Response(j || '{"kits":{},"productos":{}}', { headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
    }
    // Un solo producto o kit (para el link de "Compartir" con foto y precio)
    if (url.pathname === "/item") {
      const id = url.searchParams.get("id");
      const k = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]").find((x) => String(x.id) === id);
      if (!k) return Response.json(null, { status: 404, headers: CORS });
      const { costo, ganancia, motivos, ...publico } = k;
      return Response.json(publico, { headers: { ...CORS, "Cache-Control": "public, max-age=300" } });
    }
    if (url.pathname === "/kits.json") {
      const j = await env.CATALOGO.get("catalogo.json");
      // Sin clave no se muestran costos ni ganancias (son solo para el dueño)
      const conClave = env.CLAVE && url.searchParams.get("clave") === env.CLAVE;
      const lista = JSON.parse(j || "[]").map((k) => (conClave ? k : (({ costo, ganancia, motivos, ...r }) => r)(k)));
      return Response.json(lista, { headers: { ...CORS } });
    }
    if (url.pathname === "/reporte") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      const r = JSON.parse((await env.CATALOGO.get("reporte")) || "null");
      const k = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]");
      return new Response(paginaReporte(r, k), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/foto") return foto(url, ctx);
    // Flyers ya renderizados (PNG) para subir a Meta: PUT con clave, GET público
    if (url.pathname === "/flyer") {
      const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
      if (req.method === "OPTIONS") return new Response(null, { headers: cors });
      const id = (url.searchParams.get("id") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
      if (!id) return new Response("Falta id", { status: 400, headers: cors });
      if (req.method === "PUT") {
        if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401, headers: cors });
        const buf = await req.arrayBuffer();
        if (buf.byteLength > 8e6) return new Response("Muy grande", { status: 413, headers: cors });
        await env.CATALOGO.put("flyer:" + id, buf, { expirationTtl: 60 * 60 * 24 * 60 });
        return new Response("ok", { headers: cors });
      }
      const img = await env.CATALOGO.get("flyer:" + id, "arrayBuffer");
      if (!img) return new Response("No existe", { status: 404, headers: cors });
      return new Response(img, { headers: { ...cors, "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
    }
    if (url.pathname === "/planilla" || url.pathname === "/planilla.csv") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      const estado = JSON.parse((await env.CATALOGO.get("estado")) || "{}");
      const catalogo = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]");
      const rep = JSON.parse((await env.CATALOGO.get("reporte")) || "null");
      const filas = filasPlanilla(catalogo, estado.lecturas || {}, estado.imagenes || {});
      if (url.pathname === "/planilla.csv") {
        const adultos = (JSON.parse((await env.CATALOGO.get("adultos.json")) || "{}").items) || [];
        return new Response(planillaCSV(filas, url.origin, adultos), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="productos-tu-centro-de-compras.csv"', "Cache-Control": "no-store" } });
      }
      const cuando = rep ? new Date(rep.actualizado).toLocaleString("es-PY", { timeZone: "America/Asuncion" }) : "–";
      return new Response(paginaPlanilla(filas, env.CLAVE, url.origin, cuando), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/compras" || url.pathname === "/planilla.json") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      const estado = JSON.parse((await env.CATALOGO.get("estado")) || "{}");
      const catalogo = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]");
      const lecturas = estado.lecturas || {};
      if (url.pathname === "/compras") {
        const adultos = (JSON.parse((await env.CATALOGO.get("adultos.json")) || "{}").items) || [];
        return new Response(paginaCompras(env.CLAVE, url.searchParams.get("pedido") || "", lecturas, catalogo, adultos), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
      }
      const productos = Object.keys(PRODUCTOS).map((c) => ({ clave: c, producto: PRODUCTOS[c].muestra, ...proveedorDe(c), costo: lecturas[c]?.precio ?? null, stock: lecturas[c]?.stock ?? null, imagen: lecturas[c]?.imagen || estado.imagenes?.[c] || null }));
      const kits = catalogo.map((k) => ({ id: k.id, categoria: k.categoria, nombre: k.nombre, precio: k.precio, costo: k.costo, ganancia: k.ganancia, activo: k.activo, motivos: k.motivos, items: KITS.find((x) => x.id === k.id)?.items || [] }));
      return Response.json({ actualizado: new Date().toISOString(), kits, productos });
    }
    if (url.pathname === "/actualizar") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      const r = await actualizar(env);
      return Response.json({ ok: true, visibles: r.kitsActivos, ocultos: r.kitsOcultos, alertas: r.alertas });
    }
    return new Response("Motor de kits funcionando. Rutas: /kits.csv /kits.json /reporte", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },

  async scheduled(event, env, ctx) {
    // "3 * * * *": una vez por hora se actualiza la sección +18; el resto de las corridas, la tienda.
    ctx.waitUntil(event.cron === "3 * * * *" ? actualizarAdultos(env) : actualizar(env));
  },
};
