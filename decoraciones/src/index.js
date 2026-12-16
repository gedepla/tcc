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
import { actualizar, CATEGORIAS, gestionDe } from "./motor.js";
import { PROVEEDORES } from "./proveedores.js";
import { CONFIG } from "./config.js";
import { responderAsistente } from "./asistente.js";
import { detalleProducto } from "./descripcion.js";
import { traducirPendientes, traducir } from "./idioma.js";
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

// Contacto corto de la tienda: WhatsApp (o teléfono) y la dirección del primer local.
function contactoTienda(pr) {
  const l = pr?.locales?.[0];
  if (!l) return "";
  const num = (n) => n.replace(/^595/, "0").replace(/(\d{4})(\d{3})(\d{3})/, "$1 $2 $3");
  const contacto = l.whatsapp
    ? `<a href="https://wa.me/${esc(l.whatsapp)}" target="_blank" rel="noopener">WhatsApp ${esc(num(l.whatsapp))}</a>`
    : l.telefono ? `<a href="tel:${esc(l.telefono.replace(/\D/g, ""))}">📞 ${esc(l.telefono)}</a>` : "";
  const donde = l.direccion ? `${esc(l.direccion)}, ${esc(pr.ciudad)}` : l.mapa ? `<a href="${esc(l.mapa)}" target="_blank" rel="noopener">ver en el mapa</a> (${esc(pr.ciudad)})` : esc(pr.ciudad);
  return `${contacto}${contacto ? " · " : ""}${donde}`;
}

// Balance del pedido (pedido de Gerardo, 14 dic): cuánto se compra, cuánto paga el cliente, IVA, gestión de envío y ganancia.
// Se calcula al momento con los mismos números del motor; no se guarda nada.
function balance(items) {
  if (!items.length) return "";
  const t = { compra: 0, venta: 0, gestion: 0, ganancia: 0 };
  for (const { cant, k } of items) {
    t.compra += k.costo * cant;
    t.venta += k.precio * cant;
    t.gestion += gestionDe(k.costo, k.prov) * cant;
    t.ganancia += k.ganancia * cant;
  }
  const iva = t.venta - t.compra - t.gestion - t.ganancia;
  const pct = (n, base) => base ? Math.round((n / base) * 100) + " %" : "";
  const fila = (a, b, c = "") => `<tr><td>${a}</td><td style="text-align:right"><b>${b}</b></td><td>${c}</td></tr>`;
  return `<h2 style="margin-top:22px">Balance de este pedido</h2><div class="box"><table>
${fila("Lo que pagás en las tiendas", gs(t.compra))}
${fila("Lo que paga el cliente (productos)", gs(t.venta))}
${fila("Gestión de envío incluida en el precio", gs(t.gestion), "para traer de Ciudad del Este")}
${fila("IVA incluido en el precio", gs(iva), "10 %")}
${fila("Tu ganancia", gs(t.ganancia), pct(t.ganancia, t.compra) + " sobre lo que pagás en las tiendas")}
${fila("Envío al cliente", "aparte", "no está en el precio: se cobra según la zona")}
</table></div>`;
}

// "¿Dónde compro?" (pedido de Gerardo, 14 dic: que sea lo más simple posible).
// Pega el pedido de WhatsApp o los códigos sueltos, toca un botón y ve, por producto: nombre, tienda, contacto y botón para abrirlo.
// No se guarda nada: ni en el servidor ni en el navegador (la página va con no-store y el formulario sin autocompletar).
function paginaCompras(d, texto, clave) {
  let resultado = "";
  if (texto) {
    const porCodigo = new Map((d?.lista || []).map((k) => [k.id, k]));
    const vistos = new Set();
    const items = texto.toUpperCase().split("\n").flatMap((linea) => {
      // Cantidad: "x2" al final o antes del "=" del pedido (así "30x40" en un nombre no se confunde con la cantidad).
      const cant = Number((linea.match(/\sX\s?(\d{1,3})\s*(?:=|$)/) || [])[1] || 1);
      return [...linea.matchAll(/\b(D[0-9A-Z]{6})\b/g)].map(([, cod]) => ({ cant, k: porCodigo.get(cod), cod }));
    }).filter((i) => !vistos.has(i.cod) && vistos.add(i.cod));
    resultado = items.length
      ? items.map(({ cant, k, cod }) => {
          if (!k) return `<div class="item"><div class="txt"><b>${cod}</b><br>No encontré este código. Revisá que esté bien escrito.</div></div>`;
          const pr = PROVEEDORES[k.prov];
          return `<div class="item"><img src="/foto/${cod}" alt="" width="64" height="64">
<div class="txt"><b>${esc(k.nombre)}</b>${cant > 1 ? ` <span class="cant">×${cant}</span>` : ""}<br>
Comprar en <b>${esc(pr?.nombre || "la tienda")}</b> · ${precioTienda(k)} · se vende a ${gs(k.precio)}<br><small>${contactoTienda(pr)}</small><br>
<a class="boton" href="${esc(k.link)}" target="_blank" rel="noopener">Abrir en ${esc(pr?.nombre || "la tienda")}</a>
<button type="button" class="claro" onclick="navigator.clipboard.writeText(this.dataset.l).then(()=>this.textContent='Link copiado')" data-l="${esc(k.link)}">Copiar link</button><br>
<small class="link"><a href="${esc(k.link)}" target="_blank" rel="noopener">${esc(k.link)}</a></small></div></div>`;
        }).join("") + balance(items.filter((i) => i.k))
      : "<p>No encontré códigos. Los códigos empiezan con D y tienen 7 letras o números, por ejemplo D7Z4J0X.</p>";
  }
  return html(`<style>.item{display:flex;gap:12px;background:#fff;border-radius:10px;padding:10px;margin:10px 0}
.item img{width:64px;height:64px;object-fit:cover;border-radius:8px;flex:none}.txt{line-height:1.45;min-width:0}.link{word-break:break-all}.txt button{padding:8px 12px;margin-left:6px}.cant{color:#b4532a;font-weight:700}
a.boton{display:inline-block;margin-top:6px;background:#b4532a;color:#fff;text-decoration:none;border-radius:8px;padding:8px 14px}
textarea{min-height:110px;font-size:1rem}.fila{display:flex;gap:8px;flex-wrap:wrap}.claro{background:#e9dfd4;color:#2b2420}</style>
<h1>¿Dónde compro?</h1>
<form method="post" action="/admin/compras" autocomplete="off">
<textarea name="texto" autocomplete="off" placeholder="Pegá acá el pedido de WhatsApp o los códigos (D7Z4J0X …)" autofocus>${esc(texto || "")}</textarea>
<p class="fila"><button>¿Dónde compro?</button><button type="button" class="claro" onclick="navigator.clipboard.readText().then(t=>{const a=document.querySelector('textarea');a.value=t;a.form.submit()}).catch(()=>document.querySelector('textarea').focus())">Pegar y buscar</button><a href="/codigo" class="boton claro" style="margin:0">Borrar</a></p></form>${resultado}
<p style="margin-top:28px"><small><a href="/admin/salir">Salir del panel</a></small></p>`, "Decora Store · ¿dónde compro?");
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
    // Traduce al español las descripciones que vinieron en portugués (unas 25 por vez) y dice cuántas faltan
    if (url.pathname === "/api/traducir") {
      // prueba fija del traductor (frase de ejemplo en portugués)
      if (url.searchParams.has("prueba")) {
        const o = "Vaso decorativo em cerâmica, ideal para dar um toque especial na sala de estar.\nNão acompanha flores.";
        return Response.json({ original: o, es: await traducir(env, o) }, { headers: { "Cache-Control": "no-store" } });
      }
      const r = await traducirPendientes(env, (await interno(env))?.lista, 45);
      const salto = Number(url.searchParams.get("salto") || 0);
      // si falta, sigue sola unas vueltas más (cada vuelta es un pedido nuevo con su propio cupo)
      if ((r.resumen.faltaRevisar || r.resumen.faltanTraducir) && salto < 8) {
        const u = new URL(url); u.searchParams.set("salto", String(salto + 1));
        return Response.redirect(u.toString(), 302);
      }
      return Response.json(r, { headers: { "Cache-Control": "no-store" } });
    }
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

  async scheduled(evento, env, ctx) {
    // La corrida de las 5, 15, 25… minutos revisa descripciones en portugués y las traduce al español.
    if (evento.cron === "5-59/10 * * * *") ctx.waitUntil(traducirPendientes(env, (await interno(env))?.lista, 45));
    else ctx.waitUntil(actualizar(env));
  },
};
