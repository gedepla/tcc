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
//  GET /tiendas?clave=TU_CLAVE → cómo va la lectura de las tiendas nuevas (Cellshop, Shopping China, SAX, Atlántico, Elegancia)
//  GET /buscar?q=    → productos que la tienda no tiene: 2 o 3 opciones con foto y precio (ver buscador.js)
//  POST /pedido-especial → anota el pedido (sin datos del cliente) cuando toca "Pedir ya" y abre WhatsApp
//  GET /gestor       → panel privado de pedidos con estados, fotos y notas (ver gestor.js; pide la clave)
//  GET /gestor/codigo → en el mismo panel: un código o pedido → de qué tienda sale, costo, precio y ficha (donde.js)
//  GET /descripcion?id=N → descripción de un celular de las tiendas nuevas (ver desccelulares.js)
//  POST /pedido-nuevo → la tienda anota cada "Pedir ya" con su código TCC-XXXXX (base D1, no KV)
import { actualizar, aCSV, detalleTienda, gestionDe, tiendaDe } from "./motor.js";
import { paginaCompras, proveedorDe } from "./compras.js";
import { PRODUCTOS } from "./productos.js";
import { TODOS as KITS } from "./sueltos.js";
import { filasPlanilla, paginaPlanilla, planillaCSV } from "./planilla.js";
import { responderChat } from "./chat.js";
import { actualizarAdultos } from "./adultos.js";
import { traducirTanda } from "./traducir.js";
import { actualizarTiendas, estadoAnonimo, filasCSVTiendas, leerCatalogoTiendas, TIENDAS_NUEVAS } from "./tiendas.js";
import { CONFIG } from "./config.js";
import { guardarPedido, paginaPedidos, avisarPorCorreo } from "./pedidos.js";
import { rutasBuscador } from "./buscador.js";
import { rutasGestor, crearPedido } from "./gestor.js";
import { rutasCharla } from "./charla.js";
import { dondeComprar } from "./donde.js";
import { descripcionCelular, esCelular } from "./desccelulares.js";
import { buscarFotos, leerFotosModelo, fotoDe, fotosDe } from "./fotosmodelo.js";
import { pasoCerebro, paginaCerebro } from "./cerebro.js";
import { rutasTendencias } from "./tendencias.js";
import { pasoFichas, datosIdeal } from "./chips.js";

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

// Productos de las tiendas nuevas que hoy están a la venta (ver tiendas.js)
// El reporte ahora va dentro de "estado"; si todavía no corrió la versión nueva, se usa la llave vieja.
async function leerReporte(env) {
  const e = JSON.parse((await env.CATALOGO.get("estado")) || "{}");
  return e.reporte || JSON.parse((await env.CATALOGO.get("reporte")) || "null");
}
// Datos para "dónde comprar" del panel: se leen de KV (solo lecturas, nada se escribe) y se reusan 5 minutos.
let memoDonde = { ts: 0, datos: null };
async function dondeConDatos(env, texto) {
  if (!memoDonde.datos || Date.now() - memoDonde.ts > 5 * 60e3) {
    const [estado, catalogo, adultos, tiendas] = await Promise.all([
      env.CATALOGO.get("estado"), env.CATALOGO.get("catalogo.json"), env.CATALOGO.get("adultos.json"), itemsTiendas(env)]);
    memoDonde = { ts: Date.now(), datos: { lecturas: JSON.parse(estado || "{}").lecturas || {}, catalogo: JSON.parse(catalogo || "[]"), adultos: JSON.parse(adultos || "{}").items || [], tiendas } };
  }
  return dondeComprar(texto, memoDonde.datos);
}
async function itemsTiendas(env) {
  return (await leerCatalogoTiendas(env)).items || [];
}
function paginaTiendas(d) {
  const filas = Object.entries(TIENDAS_NUEVAS).map(([t, v]) => {
    const r = d.resumen?.[t] || {};
    return `<tr><td>${esc(v.nombre)}<br><small>${esc(v.web)}</small></td><td>${r.productos ?? 0}</td><td>${r.paginasAlDia ?? 0}</td><td>${r.paginasViejas ?? 0}</td><td>${r.errores ?? 0}</td></tr>`;
  }).join("");
  const cuando = d.actualizado ? new Date(d.actualizado).toLocaleString("es-PY", { timeZone: "America/Asuncion" }) : "todavía no corrió";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tiendas nuevas</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f6f6fb;color:#1d1b2e}table{border-collapse:collapse;width:100%;background:#fff}td,th{padding:8px;border-bottom:1px solid #e5e3ef;text-align:left}small{color:#64748b}</style></head><body>
<h1>Tiendas nuevas · lectura automática</h1><p>Última lectura: ${esc(cuando)}. Total a la venta: <b>${(d.items || []).length}</b> productos.</p>
<table><tr><th>Tienda</th><th>Productos a la venta</th><th>Páginas al día</th><th>Páginas sin leer hace +6 h</th><th>Páginas con error</th></tr>${filas}</table>
<p><small>Entra solo lo que tiene stock y pasa los filtros: perfumes de marcas de alta gama (nunca árabes), paquete chico, notebooks solo con teclado en español.</small></p></body></html>`;
}

// Las fotos de algunos proveedores (Seiva) no se dejan mostrar en otras páginas:
// el motor las trae y las entrega él, guardadas una semana en la caché de Cloudflare.
const FOTOS_PERMITIDAS = ["seiva.com.py", "tioiphonero.com.py", "resource.megaeletronicos.com", "www.megaeletronicos.com", "nissei.com", "cdn.visaovip.com", "www.visaovip.com"];
// Fotos con la plantilla de Tío Iphonero (seminuevos: su logo va abajo a la derecha): se recortan.
// La misma regla está en la tienda (publico/index.html y src/index.js).
const TIO_PLANTILLA = /tioiphonero\.com\.py\/.*\/(semi)?nuevo-v\d+-[^/]*$/i;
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
  // ?r=0.76: se muestra solo la parte de arriba de la foto (las fotos con plantilla de un proveedor
  // traen su logo abajo). Se arma un SVG con la foto adentro, así funciona en cualquier navegador.
  const r0 = Number(url.searchParams.get("r"));
  if (r0 >= 0.4 && r0 < 1) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const alto = Math.round(1000 * r0), dato = `data:${tipo.split(";")[0]};base64,${btoa(bin)}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="${alto}" viewBox="0 0 1000 ${alto}"><image width="1000" height="1000" preserveAspectRatio="xMidYMin slice" href="${dato}" xlink:href="${dato}"/></svg>`;
    const rs = new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=604800", "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" } });
    ctx.waitUntil(cache.put(clave, rs.clone()));
    return rs;
  }
  const resp = new Response(r.body, { headers: { "Content-Type": tipo, "Cache-Control": "public, max-age=604800", "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" } });
  ctx.waitUntil(cache.put(clave, resp.clone()));
  return resp;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // Chat propio de las tiendas (globito en TCC, Decora y COPAVE; panel en /gestor/chat/).
    const charla = await rutasCharla(req, env, ctx, url);
    if (charla) return charla;
    const gestor = await rutasGestor(req, env, url, { dondeComprar: (texto) => dondeConDatos(env, texto) });
    if (gestor) return gestor;
    // Tendencias: contadores de búsquedas, vistas, carrito, "Pedir ya" y cuotas (sin datos del visitante)
    const tend = await rutasTendencias(req, env, ctx, url);
    if (tend) return tend;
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
      // También queda en el gestor de pedidos (si la base D1 está conectada).
      if (pedido && env.PEDIDOS) { try { await crearPedido(env.PEDIDOS, { texto: pedido.texto, celular: pedido.celular, origen: "web" }); } catch (e) {} }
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
      // Se arma una vez cada 3 minutos por centro de datos (caché de Cloudflare): armarlo en cada visita
      // podía pasarse del tiempo y la tienda quedaba con la lista a medias, sin celulares.
      const clave = new Request(`${url.origin}/kits.csv?armado=1`);
      const guardado = await caches.default.match(clave);
      if (guardado) return guardado;
      const csv = aCSV(JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]")) + await (async () => { const tf = await leerFotosModelo(env); return filasCSVTiendas(await itemsTiendas(env), (it) => fotosDe(it, tf)); })();
      const resp = new Response(csv, { headers: { ...CORS, "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "public, max-age=180" } });
      ctx.waitUntil(caches.default.put(clave, resp.clone()));
      return resp;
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
    // Descripción de un celular de las tiendas nuevas: se lee la tienda de origen la primera vez y se guarda un día en la caché.
    if (url.pathname === "/descripcion") {
      const id = (url.searchParams.get("id") || "").replace(/\D/g, "");
      const clave = new Request(`${url.origin}/descripcion?id=${id}&v=4`);
      const guardada = await caches.default.match(clave);
      if (guardada) return guardada;
      const it = id ? (await itemsTiendas(env)).find((x) => String(x.id) === id) : null;
      if (!it || !esCelular(it)) return Response.json({ d: "" }, { status: it ? 200 : 404, headers: { ...CORS, "Cache-Control": "public, max-age=300" } });
      const r = await descripcionCelular(it);
      const resp = Response.json({ d: r.d }, { headers: { ...CORS, "Cache-Control": `public, max-age=${r.fuente === "tienda" ? 86400 : 600}` } });
      ctx.waitUntil(caches.default.put(clave, resp.clone()));
      return resp;
    }
    // Un solo producto o kit (para el link de "Compartir" con foto y precio)
    if (url.pathname === "/item") {
      const id = url.searchParams.get("id");
      let k = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]").find((x) => String(x.id) === id);
      if (!k) {
        const t = (await itemsTiendas(env)).find((x) => String(x.id) === id);
        if (t) { const fs = fotosDe(t, await leerFotosModelo(env)).filter(Boolean); k = { id: t.id, categoria: t.k, nombre: t.n, productos: [t.n], precio: t.precio, fotos: fs, activo: true, suelto: true }; }
      }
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
      const r = await leerReporte(env);
      const k = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]");
      return new Response(paginaReporte(r, k), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    // Cuántas descripciones en portugués ya están en español (sin datos privados)
    if (url.pathname === "/traducciones-estado") {
      const t = JSON.parse((await env.CATALOGO.get("traducciones")) || "{}");
      if (!t.r) return Response.json({ pendientes: "todavía no corrió" }, { headers: { ...CORS, "Cache-Control": "no-store" } });
      // las últimas traducidas, con el N° que ve el cliente (para revisarlas en la tienda)
      const { ultimas = [], ...r } = t.r;
      const ejemplos = ultimas.map((c) => KITS.find((k) => k.items.length === 1 && k.items[0][0] === c)?.id).filter(Boolean);
      return Response.json({ ...r, ejemplos }, { headers: { ...CORS, "Cache-Control": "no-store" } });
    }
    // Cerebro de precios: página completa con la clave; resumen sin costos para todos
    if (url.pathname === "/cerebro") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      if (url.searchParams.get("correr")) await pasoCerebro(env, async () => (await leerCatalogoTiendas(env, Date.now(), false)).items || [], fetch, Date.now(), url.searchParams.get("correr") === "nueva");
      return new Response(await paginaCerebro(env), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/cerebro-estado") {
      // ?correr=1 hace una pasada ya (como mucho una cada 10 minutos, para no cargar a nadie)
      if (url.searchParams.get("correr")) {
        const ult = Number(await env.CATALOGO.get("cerebro:ultimaManual")) || 0;
        if (Date.now() - ult > 10 * 60e3) {
          await env.CATALOGO.put("cerebro:ultimaManual", String(Date.now()));
          await pasoCerebro(env, async () => (await leerCatalogoTiendas(env, Date.now(), false)).items || [], fetch, Date.now(), url.searchParams.get("correr") === "nueva");
        }
      }
      const { actualizado, decisiones = {} } = JSON.parse((await env.CATALOGO.get("cerebro.json")) || "{}");
      const est = JSON.parse((await env.CATALOGO.get("cerebro:estado")) || "{}");
      const ds = Object.entries(decisiones).filter(([, d]) => d.ref);
      const dup = (await leerCatalogoTiendas(env)).duplicados || [];
      return Response.json({ actualizado, duplicadosFuera: dup.length, duplicados: dup.slice(0, 40), revisados: Object.keys(decisiones).length, conReferencia: ds.length,
        terminado: !!est.terminado, bristol: { leidos: Object.keys(est.bristol || {}).length, candidatas: est.bristolCandidatas || 0, total: (est.bristolUrls || []).length, conPrecio: Object.values(est.bristol || {}).filter((r) => r.precio > 0).length,
          muestra: Object.values(est.bristol || {}).slice(0, 6).map((r) => ({ n: r.n, ks: r.ks, precio: r.precio, hay: r.hay })) }, inverfin: (est.inverfin || []).length, errores: est.errores || [],
        cambios: ds.filter(([, d]) => d.accion !== "dejar").map(([id, d]) => ({ id, n: d.n, accion: d.accion, formula: d.guia, precio: d.precio, competencia: d.ref })),
        oportunidades: Object.entries(decisiones).filter(([, d]) => d.oportunidad).map(([id, d]) => ({ id, n: d.n, precio: d.precio, competencia: d.ref || null })) },
        { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/tiendas-estado") return Response.json(await estadoAnonimo(env), { headers: { "Cache-Control": "no-store" } });
    if (url.pathname === "/tiendas") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      if (url.searchParams.get("leer")) await actualizarTiendas(env, fetch, Math.min(30, Number(url.searchParams.get("leer")) || 5));
      const d = await leerCatalogoTiendas(env);
      return new Response(paginaTiendas(d), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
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
      const rep = await leerReporte(env);
      const filas = filasPlanilla(catalogo, estado.lecturas || {}, estado.imagenes || {});
      if (url.pathname === "/planilla.csv") {
        const adultos = (JSON.parse((await env.CATALOGO.get("adultos.json")) || "{}").items) || [];
        return new Response(planillaCSV(filas, url.origin, adultos, await itemsTiendas(env)), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="productos-tu-centro-de-compras.csv"', "Cache-Control": "no-store" } });
      }
      const cuando = rep ? new Date(rep.actualizado).toLocaleString("es-PY", { timeZone: "America/Asuncion" }) : "–";
      return new Response(paginaPlanilla(filas, env.CLAVE, url.origin, cuando), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    // Panel privado de TCC (tccgo.com/panel): de qué tienda sale cada producto, su costo y su link. Solo con la clave.
    // "Encontrá tu celular ideal" (31/12/2026): RAM, memoria, cámara, nivel de velocidad 1-5 y procesador de cada celular
    // Celulares a los que les falta foto (sin foto o solo de Mega, cuyo servidor de fotos no anda) o puntaje AnTuTu (31/12/2026).
    // Solo nombre y lo que falta: sirve para completarlos desde la web de cada marca. Sin costos ni tienda de origen.
    // Busca en GSMArena la foto oficial de los modelos sin foto (una tanda por visita, como mucho una vez cada 20 segundos)
    if (url.pathname === "/celulares-fotos-buscar") {
      const marca = new Request(`${url.origin}/celulares-fotos-buscar?marca=1`);
      if (await caches.default.match(marca)) return Response.json({ espera: "probá de nuevo en 20 segundos" }, { headers: { ...CORS } });
      ctx.waitUntil(caches.default.put(marca, new Response("1", { headers: { "Cache-Control": "public, max-age=20" } })));
      const r = await buscarFotos(env, await itemsTiendas(env), fetch, 40);
      await caches.default.delete(new Request(`${url.origin}/kits.csv?armado=1`));
      return Response.json(r, { headers: { ...CORS, "Cache-Control": "no-store" } });
    }
    // Todos los celulares con su precio de venta (el de la tienda) y su ficha: lo mismo que ya es público en kits.csv y celulares-ideal.json, junto
    if (url.pathname === "/celulares-ranking.json") {
      const items = (await itemsTiendas(env)).filter(esCelular), d = await datosIdeal(env, items);
      const lista = items.map((it) => { const x = d[it.id] || []; return { id: it.id, n: it.n, precio: it.precio, antutu: x[5] || null, chip: x[4] || null, ram: x[0] || null, alm: x[1] || null }; })
        .sort((a, b) => (b.antutu || 0) - (a.antutu || 0));
      const asu = CONFIG.tiendasAsuncion || ["tio"], cde = items.filter((it) => !asu.includes(it.t)).length;
      return Response.json({ total: items.length, cde, lista }, { headers: { ...CORS, "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/celulares-faltan.json") {
      const items = (await itemsTiendas(env)).filter(esCelular), d = await datosIdeal(env, items), tf = await leerFotosModelo(env);
      const lista = items.map((it) => ({ id: it.id, n: it.n, sinFoto: !fotoDe(it, tf) || /megaeletronicos/.test(fotoDe(it, tf)), chip: (d[it.id] || [])[4] || null, antutu: (d[it.id] || [])[5] || null }))
        .filter((x) => x.sinFoto || !x.antutu);
      return Response.json({ total: items.length, faltan: lista.length, lista }, { headers: { ...CORS, "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/celulares-ideal.json") {
      const clave = new Request(`${url.origin}/celulares-ideal.json?v=4`);
      const guardado = await caches.default.match(clave);
      if (guardado) return guardado;
      const resp = Response.json({ c: await datosIdeal(env, await itemsTiendas(env)) }, { headers: { ...CORS, "Cache-Control": "public, max-age=600" } });
      ctx.waitUntil(caches.default.put(clave, resp.clone()));
      return resp;
    }
    if (url.pathname === "/panel-datos") {
      // IVA como lo cuenta Gerardo (31/12/2026): crédito = costo / 11, débito = venta / 11, a pagar = la resta; ganancia limpia = venta − costo − IVA a pagar
      // Envío del proveedor hasta nosotros (Gerardo, 1/1/2027): 18.000 en lo barato, 35.000 en lo demás; se resta de la ganancia
      const cuentaIva = (v, c, e = 0) => (v && c != null ? { ic: Math.round(c / 11), id: Math.round(v / 11), ip: Math.round((v - c) / 11), e, g: Math.round(v - c - e - (v - c) / 11) } : { g: null, e });
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      const catalogo = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]");
      const datos = {};
      for (const k of catalogo) {
        const items = KITS.find((x) => x.id === k.id)?.items || [];
        const provs = items.map(([c]) => proveedorDe(c));
        const nombres = [...new Set(provs.map((x) => x.proveedor))];
        let web = "";
        try { web = provs[0]?.link ? new URL(provs[0].link).hostname.replace(/^www\./, "") : ""; } catch (e) {}
        datos[k.id] = { t: nombres.join(" + "), w: nombres.length === 1 ? web : "", c: k.costo ?? null, ...cuentaIva(k.precio, k.costo, k.costo != null && items.length ? gestionDe(k.costo, tiendaDe(items[0][0])) : 0), u: provs.length === 1 ? provs[0].link || "" : "", r: provs.length === 1 ? provs[0].ref || "" : "" };
      }
      for (const it of await itemsTiendas(env)) {
        const T = TIENDAS_NUEVAS[it.t] || {};
        datos[it.id] = { t: T.nombre || it.t, w: T.web || "", c: it.c ?? null, ...cuentaIva(it.precio, it.c, it.c != null ? gestionDe(it.c, it.t) : 0), u: it.u || "", r: it.r || "" };
      }
      return Response.json({ actualizado: Date.now(), datos }, { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/compras" || url.pathname === "/planilla.json") {
      if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
      const estado = JSON.parse((await env.CATALOGO.get("estado")) || "{}");
      const catalogo = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]");
      const lecturas = estado.lecturas || {};
      if (url.pathname === "/compras") {
        const adultos = (JSON.parse((await env.CATALOGO.get("adultos.json")) || "{}").items) || [];
        return new Response(paginaCompras(env.CLAVE, url.searchParams.get("pedido") || "", lecturas, catalogo, adultos, await itemsTiendas(env)), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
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
    // "*/6 * * * *": el motor (tienda de siempre). La otra corrida (minutos 3, 9, 15…): las tiendas nuevas,
    // y en el minuto 3 además la sección +18. Van separadas porque cada corrida tiene un límite de consultas.
    const T = CONFIG.tiendas || {};
    const minuto = new Date(event.scheduledTime || Date.now()).getUTCMinutes();
    // Minuto 0 de cada hora: el cerebro de precios (compara con Bristol e Inverfin) en lugar de esa tanda del motor
    if (event.cron === "*/6 * * * *" && minuto === 0) {
      // Si no le toca (pasa a las 9:00 y a las 21:00 de Asunción), corre el motor de siempre
      ctx.waitUntil(pasoCerebro(env, async () => (await leerCatalogoTiendas(env, Date.now(), false)).items || [])
        .then((r) => (r.dormido ? actualizar(env) : console.log("cerebro", JSON.stringify(r)))).catch((e) => console.log("cerebro", String(e))));
      return;
    }
    if (event.cron === "*/6 * * * *") { ctx.waitUntil(actualizar(env)); return; }
    // Minutos 9, 21, 33 y 45: además, una tanda de descripciones en portugués pasa al español (IA gratis de Cloudflare)
    const traducir = [9, 21, 33, 45].includes(minuto);
    ctx.waitUntil(Promise.allSettled(minuto === 3 ? [actualizarAdultos(env)] : [])
      .then(() => actualizarTiendas(env, fetch, T.paginasPorCorrida ?? 10))
      .then(() => itemsTiendas(env).then((it) => pasoFichas(env, it)).then((r) => console.log("fichas", JSON.stringify(r))).catch((e) => console.log("fichas", String(e))))
      .finally(() => traducir ? traducirTanda(env, detalleTienda).catch((e) => console.log("traducir", String(e))) : null));
  },

};
