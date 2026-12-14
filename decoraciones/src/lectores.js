// ============================================================
//  LECTORES: convierten la respuesta de cada tienda en una lista de productos
//  { pid, nombre, costo, stock, foto, link, desc? }   (costo en guaraníes, sin margen)
// ============================================================
import { CONFIG } from "./config.js";

const ENT = { "&nbsp;": " ", "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">", "&aacute;": "á", "&eacute;": "é", "&iacute;": "í", "&oacute;": "ó", "&uacute;": "ú", "&ntilde;": "ñ", "&Ntilde;": "Ñ", "&uuml;": "ü", "&deg;": "°" };
export const sinHTML = (s) => String(s || "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&[a-z]+;/gi, (e) => ENT[e.toLowerCase()] ?? " ")
  .replace(/\s+/g, " ")
  .trim();

// HTML → texto con saltos de línea (para descripciones)
export const aTexto = (s) => String(s || "")
  .replace(/<\s*(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, "\n")
  .replace(/<li[^>]*>/gi, "• ")
  .split("\n").map(sinHTML).filter(Boolean).join("\n")
  .slice(0, 1500);

const aGs = (monto, moneda) => Math.round(moneda === "USD" ? monto * CONFIG.cotizacionUSD : monto);

// "12.345" (Gs) → 12345 ; "1,35" o "1.35" (US$) → 1.35
function numero(txt, moneda) {
  const t = String(txt).trim();
  if (moneda === "USD") return parseFloat(t.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return parseInt(t.replace(/[^\d]/g, ""), 10);
}

// ---------- Shopify (Casa Paraná): /collections/x/products.json ----------
export function leerShopify(datos, base, moneda = "PYG") {
  return (datos?.products || []).map((p) => {
    const vars = p.variants || [];
    const v = vars.find((x) => x.available) || vars[0] || {};
    return {
      pid: String(p.id),
      nombre: p.title,
      costo: aGs(parseFloat(v.price), moneda),
      stock: vars.some((x) => x.available),
      foto: (p.images || [])[0]?.src || null,
      fotos: (p.images || []).slice(0, 3).map((i) => i?.src).filter(Boolean),
      link: `${base}/products/${p.handle}`,
      desc: aTexto(p.body_html) || undefined,
    };
  }).filter((p) => p.costo > 0);
}

// ---------- WooCommerce (Hogar Center): /wp-json/wc/store/v1/products ----------
export function leerWoo(lista) {
  return (Array.isArray(lista) ? lista : []).map((p) => {
    const pr = p.prices || {};
    const div = 10 ** Number(pr.currency_minor_unit || 0);
    return {
      pid: String(p.id),
      nombre: sinHTML(p.name),
      costo: Math.round(Number(pr.price || 0) / div),
      stock: p.is_in_stock !== false && p.is_purchasable !== false,
      foto: (p.images || [])[0]?.src || null,
      fotos: (p.images || []).slice(0, 3).map((i) => i?.src).filter(Boolean),
      link: p.permalink || null,
      desc: aTexto(p.description || p.short_description) || undefined,
    };
  }).filter((p) => p.costo > 0);
}

// ---------- Tiendas en Rails (Shopping China, Casa Americana): lista en HTML ----------
// Cada producto tiene un link /producto/nombre-del-producto-12345. Se corta el HTML en un
// pedazo por producto (desde su primer link hasta el del producto siguiente) y en cada
// pedazo se busca el precio, la foto y el nombre.
const nombreDeLink = (slug) => {
  const t = slug.replace(/-/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export function leerRails(html, base, moneda, nombreDesdeLink = false) {
  const links = [...html.matchAll(/href=["'](?:https?:\/\/[^"'/]+)?\/producto\/([a-z0-9-]+?)-(\d+)\/?["']/gi)];
  const orden = [];
  const primera = new Map();
  for (const m of links) if (!primera.has(m[2])) { primera.set(m[2], m); orden.push(m[2]); }
  const productos = [];
  orden.forEach((pid, i) => {
    const m = primera.get(pid);
    // la foto suele estar justo antes del link (dentro de la tarjeta): se mira un poco hacia atrás
    const desde = Math.max(0, m.index - 600, i > 0 ? primera.get(orden[i - 1]).index + 1 : 0);
    const hasta = i + 1 < orden.length ? primera.get(orden[i + 1]).index : Math.min(html.length, m.index + 6000);
    const trozo = html.slice(desde, hasta);
    const desdeLink = html.slice(m.index, hasta);

    const patron = moneda === "USD" ? /U\$\s*(?:<[^>]*>\s*)*([\d.,]+)/gi : /(?:Gs\.?|₲)\s*(?:<[^>]*>\s*)*([\d.]+)/gi;
    const precios = [...desdeLink.matchAll(patron)].map((x) => numero(x[1], moneda)).filter((n) => n > 0);
    if (!precios.length) return;
    const costo = aGs(Math.min(...precios), moneda);   // con descuento, el más bajo es el que se paga hoy

    // la foto más cercana al link: la primera después o la última antes (dentro de la misma tarjeta)
    const reImg = /<img[^>]+?(?:data-src|data-lazy|src)=["']([^"']+)["']/gi;
    const atras = [...html.slice(desde, m.index).matchAll(reImg)].pop();
    const adelante = desdeLink.match(new RegExp(reImg.source, "i"));
    const distAtras = atras ? m.index - desde - atras.index : Infinity;
    const distAdelante = adelante ? adelante.index : Infinity;
    let foto = distAdelante <= distAtras ? adelante?.[1] ?? null : atras[1];
    if (foto && /^data:/.test(foto)) foto = null;
    if (foto && foto.startsWith("/")) foto = base + foto;

    let nombre = null;
    if (!nombreDesdeLink) {
      // textos de botones ("Agregar a favoritos", "Comprar"…) no son el nombre del producto
      const boton = /favorito|carrito|comprar|agregar|a[ñn]adir|ver m[aá]s|vista r[aá]pida|wishlist|compartir/i;
      const txt = [...desdeLink.matchAll(/<h\d[^>]*>([\s\S]*?)<\/h\d>/gi)].map((x) => x[1]);
      const tit = [...desdeLink.matchAll(/title=["']([^"']{4,})["']/gi)].map((x) => x[1]);
      const alt = [...trozo.matchAll(/<img[^>]+alt=["']([^"']{4,})["']/gi)].map((x) => x[1]);
      nombre = [...txt, ...tit, ...alt].map(sinHTML).find((n) => n.length >= 4 && !boton.test(n)) || "";
    }
    if (!nombre || nombre.length < 4) nombre = nombreDeLink(m[1]);

    productos.push({
      pid,
      nombre,
      costo,
      stock: !/agotado|sin stock|sin existencia/i.test(desdeLink),
      foto,
      link: `${base}/producto/${m[1]}-${pid}`,
    });
  });
  return productos;
}
