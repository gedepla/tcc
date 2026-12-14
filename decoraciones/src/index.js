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
//    /admin  (o /codigo)       entrás con la clave, ponés un código o pegás el pedido y te dice de qué tienda es,
//                              cuánto sale ahí y el link para comprarlo
//    /admin/actualizar?clave=…  corre el motor ahora
import { traerFoto, anotarRota, revisarFotos, resumenFotos } from "./fotos.js";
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

// Se compara sin espacios de más al principio o al final (es fácil que se cuelen al copiar o escribir en el celular).
const claveOk = (clave, env) => !!env.CLAVE && String(clave || "").trim() === String(env.CLAVE).trim();
const autorizado = (url, env) => claveOk(url.searchParams.get("clave"), env);

// Sesión recordada: Gerardo entra una vez con la clave y el navegador queda adentro 90 días.
// La cookie guarda una huella de la clave (no la clave): si la clave cambia, todas las sesiones se cierran.
const COOKIE = "decora_panel";
async function huella(env) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("decora-panel:" + String(env.CLAVE).trim()));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function sesionOk(req, env) {
  if (!env.CLAVE) return false;
  const c = (req.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`));
  return !!c && c[1] === (await huella(env));
}
const cookieEntrar = async (env) => `${COOKIE}=${await huella(env)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=7776000`;
const cookieSalir = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
const conCookie = (resp, cookie) => { const r = new Response(resp.body, resp); r.headers.append("Set-Cookie", cookie); return r; };

// Las fotos se piden una y otra vez: el mapa código → foto queda en memoria unos minutos.
let fotosCache = { ts: 0, mapa: {} };
async function foto(codigo, env, ctx, req) {
  const cache = caches.default;
  const guardada = await cache.match(req);
  if (guardada) return guardada;
  if (Date.now() - fotosCache.ts > 5 * 60 * 1000) fotosCache = { ts: Date.now(), mapa: JSON.parse((await env.CATALOGO.get("fotos.json")) || "{}") };
  const origen = fotosCache.mapa[codigo];
  if (!origen) return new Response("No existe", { status: 404 });
  const f = await traerFoto(origen);
  if (!f) {
    ctx.waitUntil(anotarRota(env, codigo));
    return new Response("No se pudo traer la foto", { status: 502 });
  }
  const resp = new Response(f.r.body, { headers: { "Content-Type": f.tipo, "Cache-Control": "public, max-age=604800" } });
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

// Precio en la tienda tal como lo publica (las de dólares, en U$; el costo en Gs usa la cotización de config).
function precioTienda(k) {
  const pr = PROVEEDORES[k.prov];
  if (pr?.moneda === "USD") return `U$ ${(k.costo / CONFIG.cotizacionUSD).toFixed(2).replace(".", ",")} (≈ ${gs(k.costo)})`;
  return gs(k.costo);
}

// Dónde queda la tienda y a quién llamar (los datos están en proveedores.js).
function fichaTienda(pr) {
  if (!pr?.locales) return "";
  const wa = (n) => `<a href="https://wa.me/${n}" target="_blank" rel="noopener">WhatsApp ${esc(n.replace(/^595/, "0").replace(/(\d{4})(\d{3})(\d{3})/, "$1 $2 $3"))}</a>`;
  const locs = pr.locales.map((l) => `<li><b>${esc(l.nombre)}</b>: ${l.direccion ? esc(l.direccion) + ", " : ""}${esc(pr.ciudad)}${l.nota ? ` (${esc(l.nota)})` : ""}${l.horario ? ` · ${esc(l.horario)}` : ""}
${l.telefono ? `<br>📞 <a href="tel:${esc(l.telefono.replace(/\D/g, ""))}">${esc(l.telefono)}</a>` : ""}${l.whatsapp ? ` · ${wa(l.whatsapp)}` : ""}${l.otrosWhatsapp ? ` · otros WhatsApp: ${l.otrosWhatsapp.map(esc).join(", ")}` : ""}${l.mapa ? ` · <a href="${esc(l.mapa)}" target="_blank" rel="noopener">ver en el mapa</a>` : ""}</li>`).join("");
  return `<div class="res"><div>📍 <b>Queda en ${esc(pr.ciudad)}</b><ul style="margin:6px 0 0;padding-left:18px">${locs}</ul>${pr.correo ? `<p style="margin:6px 0 0">✉️ ${esc(pr.correo)}</p>` : ""}</div></div>`;
}

// "Buscar código": Gerardo pone uno o varios códigos (o pega el pedido de WhatsApp entero)
// y ve de qué tienda es cada producto, cuánto sale ahí y el link para comprarlo.
function paginaCompras(d, texto, clave) {
  let resultado = "";
  if (texto) {
    const porCodigo = new Map((d?.lista || []).map((k) => [k.id, k]));
    const lineas = texto.toUpperCase().split("\n").flatMap((linea) => {
      const cant = Number((linea.match(/X\s*(\d+)\b/) || linea.match(/\b(\d+)\s*X\b/) || [])[1] || 1);
      return [...linea.matchAll(/\b(D[0-9A-Z]{6})\b/g)].map(([, cod]) => ({ cant, k: porCodigo.get(cod), cod }));
    });
    const grupos = {};
    for (const l of lineas) (grupos[l.k?.prov || "?"] ||= []).push(l);
    resultado = Object.entries(grupos).map(([prov, ls]) => {
      const total = ls.reduce((s, l) => s + (l.k ? l.k.costo * l.cant : 0), 0);
      const filas = ls.map((l) => l.k
        ? `<tr><td><img src="/foto/${l.cod}" alt="" width="56" height="56" style="object-fit:cover;border-radius:6px"></td><td><b>${l.cod}</b><br>${esc(l.k.nombre)}</td><td>${l.cant}</td><td><b>${precioTienda(l.k)}</b></td><td>${gs(l.k.precio)}</td><td><a href="${esc(l.k.link)}" target="_blank" rel="noopener"><b>Abrir en ${esc(PROVEEDORES[l.k.prov]?.nombre || "la tienda")}</b></a></td></tr>`
        : `<tr><td></td><td><b>${l.cod}</b></td><td>${l.cant}</td><td colspan="3">No encontré este código. Puede que ya no esté en la tienda: revisá que esté bien escrito.</td></tr>`).join("");
      return `<h2>${esc(PROVEEDORES[prov]?.nombre || "Códigos no encontrados")}${PROVEEDORES[prov] ? ` · <a href="${esc(PROVEEDORES[prov].contacto)}" target="_blank" rel="noopener">web de la tienda</a>` : ""}</h2>
${fichaTienda(PROVEEDORES[prov])}${PROVEEDORES[prov] ? `<p>Lo que pagás en esta tienda: <b>${gs(total)}</b></p>` : ""}<div class="box"><table><tr><th></th><th>Código y producto</th><th>Cant.</th><th>Precio en la tienda</th><th>Le cobrás al cliente</th><th>Dónde comprarlo</th></tr>${filas}</table></div>`;
    }).join("") || "<p>No encontré códigos. Los códigos empiezan con D y tienen 7 letras o números, por ejemplo D7Z4J0X.</p>";
  }
  return html(`<h1>Decora Store · ¿de dónde es este producto?</h1>
<p style="text-align:right;margin:0"><a href="/admin/salir">Salir del panel</a></p>
<form method="post" action="/admin/compras">
<p>Escribí el código del producto (por ejemplo <b>D7Z4J0X</b>), varios códigos, o pegá el pedido entero como te llegó por WhatsApp:</p>
<textarea name="texto" autofocus>${esc(texto || "")}</textarea><p><button>Buscar</button></p></form>${resultado}`, "Decora Store · buscar código");
}

// Entrada al panel: un solo casillero para la clave (la elige y la carga Gerardo en Cloudflare).
function paginaEntrar(env, error) {
  if (!env.CLAVE) return html(`<h1>Decora Store · panel</h1>
<p>Todavía no cargaste tu clave del panel en Cloudflare. Sin clave, nadie puede ver de qué tienda son los productos (ni vos).</p>
<ol><li>Entrá a Cloudflare con la cuenta de Decoraciones y Estructuras.</li><li>Abrí <b>Workers</b> → <b>decora-store</b> → <b>Settings</b> → <b>Variables and Secrets</b> → <b>Add</b>.</li>
<li>Tipo <b>Secret</b>, nombre <b>CLAVE</b>, y en valor escribí la clave que quieras. Tocá <b>Deploy</b>.</li><li>Volvé a esta página y entrá con esa clave.</li></ol>`, "Decora Store · panel");
  return html(`<h1>Decora Store · panel</h1>${error ? `<p style="color:#9a3412"><b>Clave incorrecta.</b></p>` : ""}
<form method="post" action="/admin/compras"><p><label>Tu clave del panel<br><input name="clave" type="password" autocomplete="current-password" style="font:inherit;padding:8px;width:100%;max-width:320px"></label></p>
<p><label>Código del producto o pedido de WhatsApp (opcional)<br><textarea name="texto"></textarea></label></p><p><button>Entrar</button></p><p>Entrás una sola vez: este navegador queda adentro por 90 días.</p></form>`, "Decora Store · panel");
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
    if (url.pathname === "/api/revisar-fotos") return revisarFotos(env, url);
    if (url.pathname === "/api/resumen-fotos") return resumenFotos(env);
    const f = url.pathname.match(/^\/foto\/(D[0-9A-Z]{6})$/);
    if (f) return foto(f[1], env, ctx, new Request(url.origin + url.pathname));

    if (url.pathname === "/admin/salir") return conCookie(paginaEntrar(env, false), cookieSalir);
    if (url.pathname === "/admin" || url.pathname === "/admin/" || url.pathname === "/codigo") {
      if (await sesionOk(req, env)) return paginaCompras(await interno(env), url.searchParams.get("codigo") || "", "");
      return paginaEntrar(env, false);
    }
    if (url.pathname === "/admin/compras" && req.method === "POST") {
      const f = await req.formData(), texto = String(f.get("texto") || "");
      if (await sesionOk(req, env)) return paginaCompras(await interno(env), texto, "");
      if (!claveOk(f.get("clave"), env)) return paginaEntrar(env, true);
      return conCookie(paginaCompras(await interno(env), texto, ""), await cookieEntrar(env));
    }
    if (url.pathname.startsWith("/admin/")) {
      if (!autorizado(url, env) && !(await sesionOk(req, env))) return paginaEntrar(env, !!url.searchParams.get("clave"));
      if (url.pathname === "/admin/actualizar") return Response.json(await actualizar(env));
      if (url.pathname === "/admin/reporte") return paginaReporte(await interno(env));
      if (url.pathname === "/admin/compras") {
        return paginaCompras(await interno(env), url.searchParams.get("codigo") || "", url.searchParams.get("clave"));
      }
      return new Response("No existe", { status: 404 });
    }
    return env.ASSETS.fetch(req);
  },

  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(actualizar(env));
  },
};
