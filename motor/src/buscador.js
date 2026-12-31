// ============================================================
//  BUSCADOR "¿No lo encontraste? Escribinos y te lo enviamos."
// ============================================================
//  Cuando el cliente busca algo que la tienda no tiene, la web le pide al motor
//  dos o tres opciones encontradas en internet, sin usar IA (no gasta tokens):
//
//  GET  /buscar?q=freidora de aire   → hasta 3 opciones con foto, descripción en español y precio
//  GET  /buscar-foto?f=…             → la foto de una opción, servida por el motor (el cliente no ve de dónde sale)
//  POST /pedido-especial             → aviso de que el cliente tocó "Pedir ya" (sin pedirle datos): queda en
//                                      /pedidos?clave=… con el código, el link del producto y su costo (solo para el dueño)
//  El cliente pide por WhatsApp con un mensaje ya escrito: producto, descripción, precio, link de la foto
//  (en el dominio de la tienda) y un código. Nunca lleva el nombre ni el link de la tienda proveedora.
//
//  Cómo busca: le pregunta a un buscador web (Brave Search) por páginas de producto de las tiendas
//  de CDE, abre las 5 primeras y lee nombre, precio, stock, foto y descripción con el mismo lector
//  que usa el motor. El precio es costo + 30 %, redondeado como el resto de la tienda.
//  Sin la clave BRAVE_KEY (variable secreta del Worker) no muestra opciones: solo ofrece pedirlo por WhatsApp.
//
//  No usa la base KV para buscar (los resultados quedan 6 horas en la caché de Cloudflare);
//  solo escribe 2 claves cuando un cliente toca "Pedir ya" (una vez por producto y cliente por hora).

import { CONFIG } from "./config.js";
import { leerSchemaOrg, leerDescripcion, redondear, fIva, conTope } from "./motor.js";

export const BUSCADOR = {
  margen: 0.3,          // 30 % sobre el costo, como pidió Gerardo
  opciones: 3,          // cuántas opciones se le muestran al cliente
  paginasALeer: 6,      // páginas de producto que se abren por búsqueda (el plan gratis permite ~50 consultas)
  horasCache: 6,        // los precios se vuelven a leer como máximo cada 6 horas
  busquedasPorHora: 20, // por cliente (IP), para que nadie gaste el crédito del buscador
};

// Tiendas donde se buscan productos y forma de sus páginas de producto
const TIENDAS = [
  { dominio: "megaeletronicos.com", producto: /megaeletronicos\.com\/producto\/\d+\//i },
  { dominio: "visaovip.com", producto: /visaovip\.com\/(es\/)?prod\/.+\/\d+\/?$/i },
  { dominio: "nissei.com", producto: /nissei\.com\/py\/[a-z0-9-]+(\.html)?\/?$/i },
];
// Hosts desde donde se pueden servir fotos
const FOTOS = /^(resource\.megaeletronicos\.com|www\.megaeletronicos\.com|megaeletronicos\.com|cdn\.visaovip\.com|www\.visaovip\.com|nissei\.com|www\.nissei\.com|[a-z0-9-]+\.nissei\.com)$/i;
const NOMBRES_TIENDAS = /mega\s*el[eé]tr[oô]nicos|megaeletronicos|vis[aã]o\s*vip|visaovip|nissei|ciudad del este|\bcde\b|shopping china|cellshop|atacado/i;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const normal = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const bytesB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64Bytes = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// El link de la foto va cifrado: quien lo mira no ve de qué tienda sale. Clave: la CLAVE secreta del motor.
async function llaveFotos(env) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("fotos-buscador:" + (env.CLAVE || "tcc")));
  return crypto.subtle.importKey("raw", h, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function cifrarFoto(url, env) {
  const iv = (await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url))).slice(0, 12);   // mismo link → mismo código (sirve la caché)
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await llaveFotos(env), new TextEncoder().encode(url));
  return bytesB64(iv) + "." + bytesB64(c);
}
async function descifrarFoto(t, env) {
  const [iv, c] = String(t).split(".");
  const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64Bytes(iv) }, await llaveFotos(env), b64Bytes(c));
  return new TextDecoder().decode(p);
}

async function conTiempo(url, opts = {}, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); } finally { clearTimeout(t); }
}

export const precioBuscador = (costo) => conTope(redondear(costo * (1 + BUSCADOR.margen * fIva())), costo);   // margen limpio, sin el IVA a pagar

// ---------- 1. Buscar en internet páginas de producto de las tiendas ----------
async function buscarEnInternet(q, env) {
  if (!env.BRAVE_KEY) return null;
  const pedir = async (consulta) => {
    const url = "https://api.search.brave.com/res/v1/web/search?" + new URLSearchParams({ q: consulta, count: "20", country: "ALL", search_lang: "es", safesearch: "moderate" });
    const r = await conTiempo(url, { headers: { Accept: "application/json", "X-Subscription-Token": env.BRAVE_KEY } }, 8000);
    if (!r.ok) throw new Error("El buscador respondió " + r.status);
    const d = await r.json();
    return [...new Set((d.web?.results || []).map((x) => x.url).filter((u) => TIENDAS.some((t) => t.producto.test(u))))];
  };
  // Primero en las tres tiendas juntas; si no aparece nada, solo en la que tiene el catálogo más grande.
  const links = await pedir(`${q} (${TIENDAS.map((t) => "site:" + t.dominio).join(" OR ")})`);
  return links.length ? links : pedir(`${q} site:${TIENDAS[0].dominio}`);
}

// ---------- 2. Leer cada página de producto ----------
function nombreDe(html) {
  const og = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) || [])[1];
  const ld = (html.match(/"@type"\s*:\s*"Product"[\s\S]{0,400}?"name"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1];
  const tit = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1];
  return limpiarNombre(ld || og || tit || "");
}
function limpiarNombre(n) {
  let t = String(n).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\\"/g, '"').trim();
  // Saca la parte del nombre de la tienda: "Freidora X - Mega Eletrônicos", "Freidora X | Visãovip …"
  t = t.split(/\s+[|–—-]\s+/).filter((p) => !NOMBRES_TIENDAS.test(p) && !/compras? en paraguay|tienda de/i.test(p)).join(" - ");
  return t.replace(/\b(en|de) paraguay\b/gi, "").replace(/^comprar\s+/i, "").replace(/\s{2,}/g, " ").trim().slice(0, 140);
}
// Descripción en español, sin datos de la tienda (nombre, teléfonos, links, envíos, garantía propia)
export function limpiarDescripcion(t) {
  const lineas = String(t || "").split("\n").map((l) => l.trim()).filter((l) => l &&
    !NOMBRES_TIENDAS.test(l) && !/https?:\/\/|www\.|@|\+?\d[\d\s-]{7,}\d|whatsapp|garant[ií]a|env[ií]o|retiro|sucursal|stock|cotizaci[oó]n|consulte|imagen(es)? ilustrativa|ilustrativ/i.test(l));
  let d = lineas.join("\n");
  if (d.length > 700) d = d.slice(0, 700).replace(/\s+\S*$/, "") + "…";
  return d;
}

async function leerProducto(url) {
  const r = await conTiempo(url, { headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "es-PY,es;q=0.9" } });
  if (!r.ok) return null;
  const html = await r.text();
  const s = leerSchemaOrg(html);
  if (!s || !s.precio || !s.stock || !s.imagen) return null;
  if (s.precio < (CONFIG.precioMinimoProducto || 0)) return null;
  const nombre = nombreDe(html);
  if (!nombre) return null;
  // Solo lo que entra en un paquete chico (mismo freno que el resto de la tienda)
  if (CONFIG.productosGrandes && new RegExp(CONFIG.productosGrandes, "i").test(nombre)) return null;
  let foto;
  try { foto = new URL(s.imagen, url); } catch { return null; }
  if (foto.protocol !== "https:" || !FOTOS.test(foto.hostname)) return null;
  foto = foto.toString().replace(/^https?:\/\/(www\.)?megaeletronicos\.com\/uploads\//, "https://resource.megaeletronicos.com/uploads/");
  return { url, costo: s.precio, nombre, descripcion: limpiarDescripcion(leerDescripcion(html)), foto };
}

// ---------- 3. Elegir las mejores opciones ----------
// Las que más palabras de la búsqueda tienen en el nombre van primero; sin coincidencia, no se muestran.
function puntaje(nombre, q) {
  const n = normal(nombre), pal = normal(q).split(" ").filter((w) => w.length > 1);
  const r = pal.map((w) => (w.length > 4 ? w.replace(/(es|s)$/, "") : w));
  return r.filter((w) => n.includes(w)).length / Math.max(r.length, 1);
}

export async function buscarFuera(q, env, ctx, origen) {
  q = String(q || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (normal(q).length < 3) return { ok: false, error: "Escribí al menos 3 letras" };
  const cache = caches.default;
  const clave = new Request(`${origen}/__buscar/${encodeURIComponent(normal(q))}`);
  const guardada = await cache.match(clave);
  if (guardada) return guardada.json();

  let links;
  try { links = await buscarEnInternet(q, env); } catch (e) { return { ok: true, q, opciones: [], aviso: "buscador no disponible" }; }
  if (links === null) return { ok: true, q, opciones: [], sinBuscador: true };

  const leidos = (await Promise.all(links.slice(0, BUSCADOR.paginasALeer).map((u) => leerProducto(u).catch(() => null)))).filter(Boolean);
  const vistos = new Set();
  const opciones = leidos
    .map((p) => ({ ...p, _p: puntaje(p.nombre, q) }))
    .filter((p) => p._p >= 0.5)
    .sort((a, b) => b._p - a._p || a.costo - b.costo)
    .filter((p) => { const k = normal(p.nombre).slice(0, 40); if (vistos.has(k)) return false; vistos.add(k); return true; })
    .slice(0, BUSCADOR.opciones);

  // Lo que ve el cliente: nombre, descripción, precio y foto servida por el motor.
  // El link y el costo quedan guardados aparte (solo para el pedido que le llega al dueño).
  const publicas = [];
  for (const p of opciones) {
    const ref = b64(JSON.stringify({ u: p.url, c: p.costo }));
    const id = ref.length > 0 ? (await sha(ref)).slice(0, 12) : "";
    await cache.put(new Request(`${origen}/__buscar-ref/${id}`), new Response(JSON.stringify({ url: p.url, costo: p.costo, nombre: p.nombre, precio: precioBuscador(p.costo) }), { headers: { "Cache-Control": "public, max-age=604800" } }));
    const f = await cifrarFoto(p.foto, env);
    publicas.push({ id, nombre: p.nombre, descripcion: p.descripcion, precio: precioBuscador(p.costo), foto: `${origen}/buscar-foto?f=${f}`, fotoCodigo: f });
  }
  const r = { ok: true, q, opciones: publicas };
  await cache.put(clave, new Response(JSON.stringify(r), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${BUSCADOR.horasCache * 3600}` } }));
  return r;
}
async function sha(t) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Límite por cliente: cuenta en la caché de Cloudflare (no usa la base KV)
async function demasiadas(req, origen, tipo = "buscar", max = BUSCADOR.busquedasPorHora) {
  const ip = req.headers.get("CF-Connecting-IP") || "x";
  const hora = new Date().toISOString().slice(0, 13);
  const clave = new Request(`${origen}/__limite/${tipo}/${encodeURIComponent(ip)}/${hora}`);
  const n = parseInt((await (await caches.default.match(clave))?.text()) || "0", 10) + 1;
  await caches.default.put(clave, new Response(String(n), { headers: { "Cache-Control": "public, max-age=3600" } }));
  return n > max;
}

// ---------- 4. La foto de una opción ----------
async function foto(url, env, ctx) {
  let origen;
  try { origen = new URL(await descifrarFoto(url.searchParams.get("f") || "", env)); } catch { return new Response("Falta la foto", { status: 400 }); }
  if (origen.protocol !== "https:" || !FOTOS.test(origen.hostname)) return new Response("No permitido", { status: 403 });
  const clave = new Request(url.toString());
  const guardada = await caches.default.match(clave);
  if (guardada) return guardada;
  const r = await conTiempo(origen.toString(), { headers: { "User-Agent": UA, Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", Referer: `https://${origen.hostname.replace(/^(cdn|resource)\./, "www.")}/` }, cf: { cacheTtl: 604800 } });
  const tipo = r.headers.get("Content-Type") || "";
  if (!r.ok || !tipo.startsWith("image/")) return new Response("No se pudo traer la foto", { status: 502 });
  const resp = new Response(r.body, { headers: { "Content-Type": tipo, "Cache-Control": "public, max-age=604800", "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" } });
  ctx.waitUntil(caches.default.put(clave, resp.clone()));
  return resp;
}

// ---------- 5. El cliente tocó "Pedir ya" ----------
// No se le pide ningún dato: el pedido llega por WhatsApp con un código. Acá solo se anota ese código
// con el link y el costo del producto, para que el dueño sepa dónde comprarlo (página privada /pedidos).
async function pedidoEspecial(req, env, origen) {
  let p;
  try { p = JSON.parse(await req.text()); } catch { return { ok: false, error: "Pedido ilegible" }; }
  const q = String(p.q || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const id = String(p.id || "").replace(/[^a-f0-9]/g, "").slice(0, 12);
  if (!q) return { ok: false, error: "Falta lo que buscó" };
  const ip = req.headers.get("CF-Connecting-IP") || "x", hora = new Date().toISOString().slice(0, 13);
  // Una vez por producto y cliente por hora, y como mucho 10 por hora: así nadie llena la base
  const ya = new Request(`${origen}/__pedido-esp/${encodeURIComponent(ip)}/${hora}/${id || encodeURIComponent(normal(q))}`);
  if (await caches.default.match(ya)) return { ok: true, repetido: true };
  if (await demasiadas(req, origen, "pedidos", 10)) return { ok: true, limite: true };
  await caches.default.put(ya, new Response("1", { headers: { "Cache-Control": "public, max-age=3600" } }));
  const ref = id ? await (await caches.default.match(new Request(`${origen}/__buscar-ref/${id}`)))?.json().catch(() => null) : null;
  const nombre = ref?.nombre || String(p.nombre || "").slice(0, 140);
  const precio = ref?.precio || Number(p.precio) || 0;
  const texto = [
    "🔎 PEDIDO DE UN PRODUCTO QUE NO ESTÁ EN LA TIENDA",
    `🔖 Código: ${codigoPedido(id, q)}`,
    `Buscó: “${q}”`,
    nombre ? `✅ Eligió: ${nombre}${precio ? ` — ${precio.toLocaleString("es-PY")} Gs` : ""}` : "Pidió sin elegir una opción",
    ref ? `🛒 Dónde comprarlo: ${ref.url}` : "",
    ref ? `💵 Costo leído: ${ref.costo.toLocaleString("es-PY")} Gs (precio al cliente con 30 %)` : "",
    "📲 El cliente te escribe por WhatsApp con este código.",
  ].filter(Boolean).join("\n");
  const numero = parseInt((await env.CATALOGO.get("pedidos:ultimo")) || "0", 10) + 1;
  await env.CATALOGO.put("pedidos:ultimo", String(numero));
  await env.CATALOGO.put("pedido:" + String(numero).padStart(6, "0"), JSON.stringify({ numero, fecha: new Date().toISOString(), texto, celular: "", correo: "", ip }), { expirationTtl: 60 * 60 * 24 * 180 });
  return { ok: true, numero };
}
// El mismo código lo arma la página para el mensaje de WhatsApp
export const codigoPedido = (id, q) => "B-" + (id ? id.slice(0, 6) : normal(q).replace(/[^a-z0-9]/g, "").slice(0, 6)).toUpperCase();

// ---------- Rutas ----------
export async function rutasBuscador(req, env, ctx, url) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
  if (url.pathname === "/buscar") {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const q = url.searchParams.get("q") || "";
    const r = (await demasiadas(req, url.origin)) && !(await caches.default.match(new Request(`${url.origin}/__buscar/${encodeURIComponent(normal(q))}`)))
      ? { ok: true, q, opciones: [], aviso: "muchas búsquedas" }
      : await buscarFuera(q, env, ctx, url.origin);
    return Response.json(r, { status: r.ok ? 200 : 400, headers: { ...cors, "Cache-Control": "no-store" } });
  }
  if (url.pathname === "/buscar-foto") return foto(url, env, ctx);
  if (url.pathname === "/pedido-especial") {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST") return new Response("Usá POST", { status: 405, headers: cors });
    const r = await pedidoEspecial(req, env, url.origin);
    return Response.json(r, { status: r.ok ? 200 : 400, headers: { ...cors, "Cache-Control": "no-store" } });
  }
  return null;
}
