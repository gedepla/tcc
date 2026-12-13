// ============================================================
//  MOTOR: lee los proveedores, calcula precios y arma el catálogo
// ============================================================
import { CONFIG } from "./config.js";
import { PROVEEDORES, todasLasPaginas } from "./proveedores.js";
import { leerShopify, leerWoo, leerRails } from "./lectores.js";

const UA = "Mozilla/5.0 (compatible; Decoraciones-precios/1.0)";
const HORA = 3600 * 1000;

// ---------- Códigos propios (el cliente nunca ve el código del proveedor) ----------
export function codigo(prov, pid) {
  let h = 0x811c9dc5;
  for (const ch of `${prov}:${pid}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return "D" + h.toString(36).toUpperCase().padStart(7, "0").slice(-6);
}

// ---------- Nombres limpios: sin códigos ni referencias de la tienda ----------
export function limpiarNombre(n) {
  let t = String(n || "")
    .replace(/\b(?:REF|COD|C[OÓ]DIGO|SKU|ART)\.?\s*[:=#]?\s*[\w./-]+/gi, " ")
    .replace(/\(\s*[\w./-]*\d{4,}[\w./-]*\s*\)/g, " ")
    .replace(/\b[A-Z]{1,5}[-.]?\d{4,}[A-Z]?\b/g, " ")
    .replace(/\b\d{5,}\b/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "")
    .trim();
  const letras = t.replace(/[^a-záéíóúñü]/gi, "");
  if (letras && letras === letras.toUpperCase()) t = t.toLowerCase();   // TODO EN MAYÚSCULAS → normal
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// ---------- Categorías de la tienda ----------
export const CATEGORIAS = {
  navidad: "Navidad",
  adornos: "Adornos y figuras",
  floreros: "Floreros y plantas",
  velas: "Velas y aromas",
  cuadros: "Cuadros y portarretratos",
  espejos: "Espejos y relojes",
};
const REGLAS = [
  ["navidad", /navide|navidad|pap[aá] noel|noel|reno\b|pesebre|nacimiento|guirnalda|esfera|bola(s)? de|adorno(s)? para [aá]rbol|christmas|feliz navidad|mu[ñn]eco de nieve|bota navide/i],
  ["velas", /vela|portavela|candelabro|aroma|difusor|incienso|sahumerio|perfumador/i],
  ["floreros", /florero|maceta|macetero|planta|flor(es)?\b|bons[aá]i|suculenta|cactus|helecho|orqu[ií]dea|ramo/i],
  ["cuadros", /cuadro|porta ?retrato|portarretrato|marco|letrero|placa decorativa|l[aá]mina/i],
  ["espejos", /espejo|reloj/i],
];
export function categorizar(nombre, sugerida) {
  for (const [cat, re] of REGLAS) if (re.test(nombre)) return cat;
  return sugerida || "adornos";
}

// ---------- Paquetes chicos ----------
const GRANDE = new RegExp(CONFIG.productosGrandes, "i");
export function esGrande(nombre) {
  if (GRANDE.test(nombre)) return true;
  const medidas = [...String(nombre).matchAll(/(\d+(?:[.,]\d+)?)\s*(cm|m|mt|mts|metros?)\b/gi)].map(([, n, u]) => {
    const v = parseFloat(n.replace(",", "."));
    return /^m/i.test(u) ? v * 100 : v;
  });
  return medidas.some((cm) => cm > CONFIG.medidaMaximaCm);
}

// ---------- Precios ----------
export function redondear(n) {
  const { paso, terminacion } = CONFIG.redondeo;
  return Math.ceil((Math.round(n) - terminacion) / paso) * paso + terminacion;
}
export function precioDeVenta(costo) {
  const mb = CONFIG.margenBarato;
  const margen = Math.max(CONFIG.margen, mb && costo < mb.hasta ? mb.margen : 0);   // nunca menos del 20 %
  return redondear(costo * (1 + margen) * (1 + CONFIG.iva));
}
export const gananciaDe = (precio, costo) => Math.round(precio / (1 + CONFIG.iva) - costo);

// ---------- Lectura de una página de proveedor ----------
async function traer(fetchFn, url, accept) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    return await fetchFn(url, { signal: ctl.signal, headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "es-PY,es;q=0.9" } });
  } finally {
    clearTimeout(t);
  }
}

export async function leerPagina(fetchFn, pagina) {
  const prov = PROVEEDORES[pagina.prov];
  const base = new URL(pagina.url).origin;
  const json = prov.lector !== "rails";
  const r = await traer(fetchFn, pagina.url, json ? "application/json" : "text/html,*/*;q=0.8");
  if (!r.ok) throw new Error("la tienda respondió " + r.status);
  if (prov.lector === "shopify") return leerShopify(await r.json(), base, prov.moneda);
  if (prov.lector === "woocommerce") return leerWoo(await r.json());
  return leerRails(await r.text(), base, prov.moneda, prov.nombreDesdeLink);
}

async function enTandas(lista, tam, fn) {
  for (let i = 0; i < lista.length; i += tam) await Promise.all(lista.slice(i, i + tam).map(fn));
}

// Qué páginas toca leer: las nunca leídas primero, después las más viejas.
// Las que vinieron vacías (pasaron la última página de la categoría) se revisan una vez por día.
export function elegirPaginas(paginas, guardadas, ahora, cuantas) {
  const peso = (pg) => {
    const g = guardadas[pg.clave];
    if (!g) return -1;
    if (g.vacia && ahora - g.ts < 24 * HORA) return Infinity;
    return g.ts || 0;
  };
  return paginas.map((pg) => [pg, peso(pg)]).filter(([, w]) => w !== Infinity).sort((a, b) => a[1] - b[1]).slice(0, cuantas).map(([pg]) => pg);
}

// ---------- Armado del catálogo ----------
export function armarCatalogo(paginas, guardadas, costosAnteriores, ahora) {
  const items = new Map();
  for (const pg of paginas) {
    const g = guardadas[pg.clave];
    if (!g || !g.productos) continue;
    const viejo = ahora - (g.ts || 0) > CONFIG.horasMaximasSinLeer * HORA;
    for (const p of g.productos) {
      const cod = codigo(pg.prov, p.pid);
      if (items.has(cod)) continue;   // el mismo producto puede estar en dos categorías
      const nombre = limpiarNombre(p.nombre);
      const motivos = [];
      if (viejo) motivos.push("la página no se pudo leer en las últimas " + CONFIG.horasMaximasSinLeer + " horas");
      if (!p.stock) motivos.push("sin stock");
      if (p.costo < CONFIG.costoMinimo) motivos.push("muy barato para mandar solo");
      if (p.costo > CONFIG.costoMaximo) motivos.push("más caro que el tope");
      if (esGrande(p.nombre)) motivos.push("grande: no entra en un paquete chico");
      if (!p.foto) motivos.push("sin foto");
      const antes = costosAnteriores[cod];
      if (antes && p.costo > antes * (1 + CONFIG.alertaSubida)) motivos.push(`subió de ${antes} a ${p.costo}`);
      const precio = precioDeVenta(p.costo);
      items.set(cod, {
        id: cod, nombre, categoria: categorizar(nombre, pg.categoria), precio, costo: p.costo,
        ganancia: gananciaDe(precio, p.costo), foto: p.foto, prov: pg.prov, link: p.link,
        activo: motivos.length === 0, motivos,
      });
    }
  }
  return [...items.values()];
}

// Lo único que ve el cliente: código propio, nombre, precio, categoría y la foto servida por la tienda.
export const paraPublico = (lista) => lista.filter((k) => k.activo)
  .sort((a, b) => a.precio - b.precio)
  .map((k) => ({ id: k.id, n: k.nombre, p: k.precio, c: k.categoria }));

// ---------- Corrida completa ----------
export async function actualizar(env, fetchFn = fetch) {
  const inicio = Date.now();
  const estado = JSON.parse((await env.CATALOGO.get("estado")) || "{}");
  const guardadas = estado.paginas || {};
  const costos = estado.costos || {};
  const paginas = todasLasPaginas();
  const tanda = elegirPaginas(paginas, guardadas, inicio, CONFIG.paginasPorCorrida);
  const errores = [];

  await enTandas(tanda, 5, async (pg) => {
    try {
      const productos = await leerPagina(fetchFn, pg);
      guardadas[pg.clave] = { ts: Date.now(), productos, vacia: productos.length === 0 };
    } catch (e) {
      const msg = e.name === "AbortError" ? "la tienda tardó demasiado" : e.message;
      errores.push({ pagina: pg.url, error: msg });
      // se guarda el error pero se conservan los últimos productos leídos (y su hora: si pasan 12 h se ocultan)
      guardadas[pg.clave] = { ...(guardadas[pg.clave] || {}), error: msg, errorTs: Date.now() };
    }
  });

  const lista = armarCatalogo(paginas, guardadas, costos, Date.now());
  const nuevosCostos = { ...costos };
  for (const k of lista) if (!k.motivos.some((m) => m.startsWith("subió"))) nuevosCostos[k.id] = k.costo;

  const porProveedor = {};
  for (const [id, p] of Object.entries(PROVEEDORES)) {
    const suyas = paginas.filter((pg) => pg.prov === id);
    porProveedor[id] = {
      nombre: p.nombre,
      paginas: suyas.length,
      leidas: suyas.filter((pg) => guardadas[pg.clave]?.ts).length,
      conError: suyas.filter((pg) => guardadas[pg.clave]?.error && (guardadas[pg.clave].errorTs || 0) > (guardadas[pg.clave].ts || 0)).length,
      visibles: lista.filter((k) => k.prov === id && k.activo).length,
      ocultos: lista.filter((k) => k.prov === id && !k.activo).length,
    };
  }
  const reporte = {
    actualizado: new Date(inicio).toISOString(),
    segundos: Math.round((Date.now() - inicio) / 1000),
    leidasEstaCorrida: tanda.length,
    visibles: lista.filter((k) => k.activo).length,
    ocultos: lista.filter((k) => !k.activo).length,
    porProveedor,
    errores,
  };

  await env.CATALOGO.put("publico.json", JSON.stringify({ actualizado: reporte.actualizado, categorias: CATEGORIAS, productos: paraPublico(lista) }));
  await env.CATALOGO.put("interno.json", JSON.stringify({ reporte, lista }));
  await env.CATALOGO.put("fotos.json", JSON.stringify(Object.fromEntries(lista.filter((k) => k.activo && k.foto).map((k) => [k.id, k.foto]))));
  await env.CATALOGO.put("estado", JSON.stringify({ paginas: guardadas, costos: nuevosCostos }));
  return reporte;
}
