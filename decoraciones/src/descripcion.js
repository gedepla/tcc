// ============================================================
//  DESCRIPCIÓN DE CADA PRODUCTO (vista agrandada de la tienda)
// ============================================================
//  GET /api/producto/D123ABC → { id, n, p, c, d }
//  d = descripción en texto, sin nada que delate al proveedor (nombre, links, teléfonos, sucursales).
//  De dónde sale: Shopify y WooCommerce la mandan junto con la lista de productos;
//  para las demás se lee la página del producto la primera vez que alguien lo abre
//  (queda guardada 6 horas en la caché de Cloudflare). Si no hay nada, se arma una con el nombre.

import { CATEGORIAS } from "./motor.js";
import { PROVEEDORES } from "./proveedores.js";
import { aTexto } from "./lectores.js";
import { enEspanol } from "./idioma.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const jsonTexto = (s) => { try { return JSON.parse(`"${s}"`); } catch { return s; } };

// Nombres de proveedores (y variantes) que nunca pueden aparecer
const NOMBRES = new RegExp([
  ...Object.values(PROVEEDORES).map((p) => p.nombre),
  "casa\\s*paran[aá]", "hogar\\s*center", "shopping\\s*china", "casa\\s*americana", "ciudad del este", "\\bcde\\b",
].map((n) => n.replace(/\s+/g, "\\s*")).join("|"), "i");

// TEXTO EN MAYÚSCULAS → "Texto en mayúsculas"
function sinGritos(l) {
  const letras = l.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
  if (letras.length < 12 || letras.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length / letras.length < 0.7) return l;
  return l.toLowerCase().replace(/(^|[.!?]\s+|•\s*)([a-záéíóúñ])/g, (_, a, b) => a + b.toUpperCase());
}

export function limpiarDescripcion(t, nombre = "") {
  const vistas = new Set();
  const cortado = /(\.{3}|…)\s*$/.test(String(t || ""));
  t = String(t || "")
    .replace(/(\.{3}|…)\s*$/, "")                       // metadatos cortados: se saca la frase a medias
    .replace(/\s*,\s*,\s*/g, "\n")                        // saltos de línea que vinieron como ", ,"
    .replace(/descripci[oó]n corta\s*[,:]?\s*/gi, "")
    .replace(/(especificaciones|caracter[ií]sticas)\s*[,:]?\s*(\n|$)/gi, "\n$1:\n")
    .replace(/([.:])\s*,\s+(?=[A-ZÁÉÍÓÚÑ])/g, "$1\n");
  const lineas = t.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => {
    if (!l || l.length < 3) return false;
    if (NOMBRES.test(l)) return false;
    if (/https?:\/\/|www\.|@|\+?\d[\d\s-]{7,}\d|whats ?app|sucursal|garant[ií]a|env[ií]o|delivery|retir|stock|consult|cotizaci|precio|pago|cuotas|imagen(es)? (son )?ilustrativ|ilustrativ|c[oó]digo|sku|ref\.?\s*:/i.test(l)) return false;
    const k = l.toLowerCase();
    if (vistas.has(k) || k === String(nombre).toLowerCase()) return false;
    vistas.add(k);
    return true;
  });
  // si el texto venía cortado, se termina en la última frase completa
  if (cortado && lineas.length) {
    const u = lineas.pop();
    const hasta = Math.max(u.lastIndexOf(". "), u.lastIndexOf("! "), u.lastIndexOf("? "), /[.!?]$/.test(u) ? u.length - 1 : -1);
    const coma = u.lastIndexOf(", ");
    if (hasta > 20) lineas.push(u.slice(0, hasta + 1));
    else if (coma > 15) lineas.push(u.slice(0, coma));
    else if (!lineas.length) lineas.push(u.replace(/[\s,;:]+\S*$/, "") + "…");
  }
  // títulos sueltos al final ("Especificaciones", "Material:") no sirven
  while (lineas.length && /^[^.!?]{0,30}:?$/.test(lineas.at(-1)) && /:$|^(especificaciones|caracter[ií]sticas)$/i.test(lineas.at(-1))) lineas.pop();
  let d = lineas.filter(Boolean).map((l) => sinGritos(l.replace(/^,\s*|,\s*$/g, ""))).join("\n");
  if (d.length > 700) d = d.slice(0, 700).replace(/\s+\S*$/, "") + "…";
  return d.length >= 25 ? d : "";
}

// Busca la descripción en la página de un producto (varias formas comunes)
export function descripcionDePagina(html) {
  const pruebas = [];
  // schema.org Product
  for (const b of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (!/"Product"/.test(b[1])) continue;
    const d = (b[1].match(/"description"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1];
    if (d) pruebas.push(aTexto(jsonTexto(d)));
  }
  // WooCommerce: pestaña descripción o descripción corta
  for (const re of [/id=["']tab-description["'][^>]*>([\s\S]*?)<\/div>\s*(?:<div[^>]+id=["']tab-|<\/div>)/i,
    /class=["'][^"']*woocommerce-product-details__short-description[^"']*["'][^>]*>([\s\S]*?)<\/div>/i]) {
    const m = html.match(re); if (m) pruebas.push(aTexto(m[1]));
  }
  // Bloques con "descripcion" / "description" en la clase o el id
  for (const m of html.matchAll(/<(div|section|p)[^>]+(?:class|id)=["'][^"']*(?:descripci[oó]n|description|product-desc|detalle)[^"']*["'][^>]*>([\s\S]{20,3000}?)<\/\1>/gi)) {
    pruebas.push(aTexto(m[2]));
  }
  // Metadatos
  for (const re of [/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i]) {
    const m = html.match(re); if (m) pruebas.push(aTexto(m[1]));
  }
  const cortada = (t) => /(\.{3}|…)\s*$/.test(t);
  return pruebas.filter((t) => t && t.length > 25).sort((a, b) => cortada(a) - cortada(b) || b.length - a.length)[0] || "";
}

const USOS = {
  navidad: "Ideal para decorar el árbol, la mesa o cualquier rincón de la casa en estas fiestas.",
  adornos: "Un detalle que le da estilo a la mesa, el living, un estante o la repisa.",
  floreros: "Le suma un toque natural y fresco a la mesa, el living o la entrada.",
  velas: "Para crear un ambiente cálido y acogedor en el living, el dormitorio o el baño.",
  cuadros: "Para darle vida a tus paredes y lucir tus fotos y recuerdos favoritos.",
  espejos: "Suma luz y amplitud a cualquier ambiente.",
};
export const plantilla = (nombre, cat) =>
  `${nombre}.\n${USOS[cat] || "Un detalle lindo para decorar tu casa."}\nSi querés saber medidas, colores o materiales, consultanos por WhatsApp antes de pedir.`;

// --- el catálogo interno queda unos minutos en memoria ---
let memoria = { ts: 0, porId: {} };
async function catalogo(env) {
  if (Date.now() - memoria.ts > 5 * 60 * 1000) {
    const d = JSON.parse((await env.CATALOGO.get("interno.json")) || "null");
    memoria = { ts: Date.now(), porId: Object.fromEntries((d?.lista || []).filter((k) => k.activo).map((k) => [k.id, k])) };
  }
  return memoria.porId;
}

export async function detalleProducto(id, env, ctx, origen) {
  const cache = caches.default;
  const clave = new Request(`${origen}/__producto/es/${id}`);
  const guardada = await cache.match(clave);
  if (guardada) return guardada;

  const k = (await catalogo(env))[id];
  if (!k) return Response.json({ error: "No existe" }, { status: 404 });
  let d = limpiarDescripcion(k.desc, k.nombre);
  if (!d && k.link) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(k.link, { headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "es-PY,es;q=0.9" }, signal: ctl.signal, cf: { cacheTtl: 86400 } });
      clearTimeout(t);
      if (r.ok) d = limpiarDescripcion(descripcionDePagina(await r.text()), k.nombre);
    } catch { /* sin descripción: va la plantilla */ }
  }
  if (d) d = await enEspanol(env, k.id, d);   // si vino en portugués, va traducida
  const resp = Response.json(
    { id: k.id, n: k.nombre, p: k.precio, c: k.categoria, cat: CATEGORIAS[k.categoria] || "", d: d || plantilla(k.nombre, k.categoria), propia: !d },
    { headers: { "Cache-Control": "public, max-age=3600" } });
  ctx.waitUntil(cache.put(clave, new Response(resp.clone().body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=21600" } })));
  return resp;
}
