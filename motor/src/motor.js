// ============================================================
//  MOTOR: lee proveedores, calcula kits y arma el catálogo
// ============================================================
import { CONFIG } from "./config.js";
import { PRODUCTOS } from "./productos.js";
import { TODOS as KITS } from "./sueltos.js";
import { enEspanol, firma } from "./traducir.js";

const UA = "Mozilla/5.0 (compatible; TuCentroDeCompras-precios/1.0)";
const SEIVA = "https://seiva.com.py";

// ---------- Lectura de proveedores ----------

async function conTiempo(fetchFn, url, ms = 15000, accept = "text/html,application/json;q=0.9,*/*;q=0.8") {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetchFn(url, { signal: ctl.signal, headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "es-PY,es;q=0.9" } });
  } finally {
    clearTimeout(t);
  }
}

// Mega publica algunas fotos con www.megaeletronicos.com/uploads/…, que no abre:
// la misma foto está en resource.megaeletronicos.com.
export const arreglarFoto = (u) => (u ? String(u).replace(/^https?:\/\/(www\.)?megaeletronicos\.com\/uploads\//, "https://resource.megaeletronicos.com/uploads/") : u);

// ---------- Descripciones ----------
const ENT = { "&nbsp;": " ", "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">", "&aacute;": "á", "&eacute;": "é", "&iacute;": "í", "&oacute;": "ó", "&uacute;": "ú", "&ntilde;": "ñ", "&Ntilde;": "Ñ", "&uuml;": "ü", "&deg;": "°", "&reg;": "®", "&trade;": "™" };
// HTML → texto con renglones (las listas quedan con "• ")
// "Nosotros no hacemos envío gratis" (Gerardo, 1/1/2027): ni envío gratis ni carteles de promo en nombres o descripciones
export const sinPromo = (s) => String(s || "").split("\n").filter((l) => !/^\W*(env[ií]o|delivery|frete)\s+gr[aá]tis/i.test(l))
  .map((l) => l.replace(/\b(env[ií]o|delivery|frete)\s+gr[aá]tis\b!?|\bpromo(ci[oó]n)?\b!?|\bsuper ?oferta\b/gi, " ").replace(/\s{2,}/g, " ").replace(/\s+([,.])/g, "$1").trim()).filter(Boolean).join("\n");
export function aTexto(html) {
  if (!html) return "";
  let t = String(html)
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<\s*li[^>]*>/gi, "\n• ")
    .replace(/<\s*(br|\/p|\/div|\/h\d|\/li|\/tr|\/ul)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&[a-z]+;/gi, (e) => ENT[e.toLowerCase()] ?? " ");
  t = t.split("\n").map((l) => l.replace(/[ \t\r]+/g, " ").trim()).filter(Boolean).join("\n");
  t = sinPromo(t);
  return t.length > 1500 ? t.slice(0, 1500).replace(/\s+\S*$/, "") + "…" : t;
}
const jsonTexto = (s) => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };
// Busca la descripción completa en la página del producto (Mega, Nissei, Visão VIP u otras)
export function leerDescripcion(html) {
  // Mega Eletrônicos
  let m = html.match(/class="product-description-box"[^>]*>([\s\S]*?)(?:<!--\s*=====|<\/section>)/i);
  if (m) { const t = aTexto(m[1]); if (t.length > 30) return t; }
  // Nissei (Magento): pestaña "Descripción"
  m = html.match(/product attribute description"[^>]*>\s*<div class="value"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
  if (m) { const t = aTexto(m[1]); if (t.length > 30) return t; }
  // Visão VIP (Next.js): texto + especificaciones dentro de los datos de la página
  const plano = html.replace(/\\"/g, '"');
  m = plano.match(/"productComents":"((?:[^"\\]|\\.)*)"/);
  if (m || /"specificationName"/.test(plano)) {
    const texto = m ? aTexto(jsonTexto(m[1])) : "";
    const specs = [...plano.matchAll(/"specificationName":"((?:[^"\\]|\\.)*)","specificationValue":"((?:[^"\\]|\\.)*)"/g)]
      .slice(0, 14).map(([, n, v]) => `• ${jsonTexto(n).charAt(0) + jsonTexto(n).slice(1).toLowerCase()}: ${jsonTexto(v)}`);
    const t = [texto, specs.length ? "Características:\n" + specs.join("\n") : ""].filter(Boolean).join("\n");
    if (t.length > 30) return t;
  }
  // Estándar schema.org (si no viene cortada con "...")
  for (const b of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const d = (b[1].match(/"description"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1];
    if (d) { const t = aTexto(jsonTexto(d)); if (t.length > 40) return t; }
  }
  m = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  return m ? aTexto(m[1]) : "";
}

// Lee el precio, el stock y la foto que la página publica con el estándar schema.org.
export function leerSchemaOrg(html) {
  const bloques = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const candidatos = [];
  const recorrer = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(recorrer);
    const tipo = [].concat(o["@type"] || []);
    if (tipo.includes("Product")) candidatos.push(o);
    // Productos con variantes (colores, tamaños): el precio está en cada variante.
    if (o.hasVariant) [].concat(o.hasVariant).forEach((v) => recorrer({ ...v, image: v.image || o.image }));
    if (o["@graph"]) recorrer(o["@graph"]);
  };
  for (const b of bloques) {
    try { recorrer(JSON.parse(b)); } catch { /* bloque roto: se ignora */ }
  }
  const leidos = [];
  for (const p of candidatos) {
    const oferta = [].concat(p.offers || [])[0];
    if (!oferta) continue;
    let precio = parseFloat(String(oferta.price ?? oferta.lowPrice ?? "").replace(/[^\d.]/g, ""));
    const moneda = String(oferta.priceCurrency || p.priceCurrency || "").toUpperCase();
    if (moneda === "USD") precio = precio * (CONFIG.cotizacionUSD || 0);
    precio = Math.round(precio);
    if (!precio) continue;
    const disp = String(oferta.availability || "");
    const stock = disp ? /InStock|InStoreOnly|OnlineOnly|LimitedAvailability|PreOrder|BackOrder/i.test(disp) : true;
    const imagen = [].concat(p.image || [])[0];
    leidos.push({ precio, stock, imagen: typeof imagen === "object" ? imagen.url : imagen || null });
  }
  // Si hay variantes, se toma la primera con stock (o la primera, si ninguna tiene).
  // Foto de respaldo: la que la página comparte en redes (og:image).
  let og = (html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) || [])[1] || null;
  if (og && /\/fallback\//.test(og)) og = null;   // "sin foto" genérica de Visão
  for (const l of leidos) if (!l.imagen) l.imagen = og;
  if (leidos.length) return leidos.find((l) => l.stock) || leidos[0];
  // Respaldo: meta product:price:amount
  // Respaldo: metas de producto (Visão VIP publica el precio con IVA en product:sale_price, en guaraníes)
  const meta = html.match(/product:sale_price:amount"\s+content="([\d.]+)"/i) || html.match(/product:price:amount"\s+content="([\d.]+)"/i) || html.match(/product:original_price:amount"\s+content="([\d.]+)"/i);
  const disp = (html.match(/og:availability"\s+content="([^"]+)"/i) || [])[1];
  if (meta) return { precio: Math.round(parseFloat(meta[1])), stock: disp ? /^in ?stock$/i.test(disp.trim()) : !/Sin stock|Agotado|OutOfStock/i.test(html), imagen: og };
  return null;
}

async function leerSeiva(fetchFn) {
  let r = await conTiempo(fetchFn, SEIVA + "/api/productos", 15000, "application/json");
  if (r.status >= 500) r = await conTiempo(fetchFn, SEIVA + "/api/productos", 15000, "application/json"); // un reintento
  if (!r.ok) throw new Error("Seiva respondió " + r.status);
  const datos = await r.json();
  const lista = Array.isArray(datos) ? datos : datos.productos || datos.data || [];
  const porId = new Map(lista.map((p) => [Number(p.id), p]));
  return (id) => {
    const p = porId.get(Number(id));
    if (!p) return { error: "no está en el catálogo de Seiva" };
    const img = p.imagen ? (p.imagen.startsWith("/") ? SEIVA + p.imagen : SEIVA + "/img/productos/" + p.imagen) : null;
    return { precio: Math.round(Number(p.precio)), stock: p.activo !== false && Number(p.stock) > 0, imagen: img, descripcion: aTexto(p.descripcion_larga || p.descripcion || p.seo_descripcion || "") };
  };
}

async function enTandas(lista, tam, fn) {
  const out = [];
  for (let i = 0; i < lista.length; i += tam) out.push(...(await Promise.all(lista.slice(i, i + tam).map(fn))));
  return out;
}

export async function leerProductos(fetchFn, claves) {
  const res = {};
  const deSeiva = claves.filter((c) => PRODUCTOS[c]?.fuente === "seiva");
  const deWeb = claves.filter((c) => PRODUCTOS[c]?.fuente === "web");

  for (const c of claves) {
    const p = PRODUCTOS[c];
    if (!p) res[c] = { error: "producto no definido en productos.js" };
    else if (p.fuente === "manual") res[c] = p.precio ? { precio: p.precio, stock: p.stock !== false, imagen: p.imagen || null } : { error: "falta cargar el precio manual" };
  }

  if (deSeiva.length) {
    try {
      const buscar = await leerSeiva(fetchFn);
      for (const c of deSeiva) res[c] = buscar(PRODUCTOS[c].id);
    } catch (e) {
      for (const c of deSeiva) res[c] = { error: "no se pudo leer Seiva: " + e.message };
    }
  }

  await enTandas(deWeb, 4, async (c) => {
    try {
      const r = await conTiempo(fetchFn, PRODUCTOS[c].url);
      if (r.status === 404) return (res[c] = { error: "la página ya no existe", stock: false });
      if (!r.ok) return (res[c] = { error: "la tienda respondió " + r.status });
      const html = await r.text();
      const d = leerSchemaOrg(html);
      res[c] = d ? { ...d, descripcion: leerDescripcion(html) } : { error: "la página no publica el precio" };
    } catch (e) {
      res[c] = { error: e.name === "AbortError" ? "la tienda tardó demasiado" : e.message };
    }
  });
  return res;
}

// ---------- Cálculo de precios ----------

export function redondear(n, terminacion = CONFIG.terminacion) {
  const paso = 10000;
  return Math.ceil((Math.round(n) - terminacion) / paso) * paso + terminacion;   // Math.round evita saltos por decimales (429000.0000001)
}

// Ganancia limpia (Gerardo, 31/12/2026): el IVA a pagar es el IVA débito (venta / 11) menos el IVA crédito
// (costo / 11) = (venta − costo) / 11. Lo que queda es la ganancia: (venta − costo) × 10 / 11. Todas las reglas
// de ganancia (100.000 mínimo, 20 %, 10 %, etc.) se cumplen sobre esa ganancia limpia, con costos que ya traen IVA.
export const fIva = () => (CONFIG.gananciaSinIva === false ? 1 : 1 + (CONFIG.iva ?? 0.1));
export const gananciaLimpia = (venta, costo) => (venta - costo) / fIva();
const conIvaG = (g) => g * fIva();   // ganancia limpia → lo que hay que sumar al costo
// Tope de ganancia (Gerardo, 31/12/2026): "Vamos a poner un tope de 500.000 máximo de ganancia." Ningún producto deja
// más de CONFIG.gananciaMaxima limpios: se baja al mayor precio terminado en 9.000 que no pase el tope.
export function conTope(precio, costo) {
  const max = CONFIG.gananciaMaxima; if (!max || !precio || costo == null) return precio;
  const t = CONFIG.terminacion ?? 9000;
  return Math.min(precio, Math.floor((costo + conIvaG(max) - t) / 10000) * 10000 + t);
}

const fijos = () => (CONFIG.costoDelivery || 0) + (CONFIG.costoCaja || 0) + (CONFIG.costoPublicidad || 0);

// Gestión escondida en el precio según el proveedor (CONFIG.gestion): monto que se suma al precio final con IVA.
export function gestionDe(costo, proveedor) {
  const g = CONFIG.gestion;
  if (!g || !proveedor || !(g.proveedores || []).includes(proveedor)) return 0;
  return costo >= g.desde ? g.monto : g.montoBarato || 0;
}

// costoConIva: el costo ya trae el IVA (todas las tiendas nuevas: sus precios lo incluyen, y Mega y Elegancia, que
// publican sin IVA, se pasan a "con IVA" al leerlos). Entonces no se suma otra vez (Gerardo, 29/12/2026:
// "si es los precios con IVA, entonces no puedes agregarle dos veces").
export function precioDeVenta(costo, categoria, proveedor, costoConIva = false) {
  const porCat = CONFIG.margenPorCategoria[categoria];
  const mb = CONFIG.margenBarato;
  // Con costo con IVA, el margen es ganancia limpia (se descuenta el IVA a pagar); sin IVA, el IVA se suma al final.
  const f = costoConIva ? fIva() : 1;
  let base;
  if (porCat != null) base = costo * (1 + porCat * f);
  else if (mb && costo < mb.hasta) base = costo * (1 + mb.margen * f);                       // baratos: 30 %
  else base = Math.max(costo * (1 + CONFIG.margenPorDefecto * f), mb ? mb.hasta * (1 + mb.margen * f) : 0); // resto: 20 %, sin bajar del tope de los baratos
  // Piso: la ganancia limpia tiene que ser al menos CONFIG.gananciaMinima del precio final.
  const piso = (costo + fijos()) / (1 - (CONFIG.gananciaMinima || 0) * f);
  // El IVA se suma al final: precio con IVA, listo para dar factura.
  return conTope(redondear(Math.max(base + fijos(), piso) * (costoConIva ? 1 : 1 + (CONFIG.iva || 0))) + gestionDe(costo, proveedor), costo);
}

// Notebooks (29/12/2026): "depende del modelo; si le agregamos 20 % ya no estamos competitivos".
// Base: costo + 10 %, nunca menos de 100.000 de ganancia; el cerebro de precios la baja frente a la competencia.
export function precioNotebook(costo, proveedor) {
  const n = CONFIG.notebooks || { margen: 0.1, gananciaMinima: 100000 };
  return conTope(redondear(Math.max(costo * (1 + conIvaG(n.margen)), costo + conIvaG(n.gananciaMinima))) + gestionDe(costo, proveedor), costo);
}
export const esNotebook = (nombre) => /\b(notebook|laptop|chromebook|macbook|ultrabook)\b/i.test(String(nombre || ""));

// Celulares (pedido de Gerardo, 23/12/2026; Asunción cambiado el 29/12/2026: baratos + 20 %, el resto + 10 % con piso de 100.000): costo + margen los de Asunción (CONFIG.margenCelular) y + 30 % los de
// Ciudad del Este (CONFIG.margenCelularCDE), sin el IVA encima ni el margen de los baratos.
// Se mantiene el redondeo de siempre y la gestión escondida de las tiendas de CDE.
// Escala de ganancia de celulares (Gerardo, 31/12/2026: "si un celular sale 3 millones... no más de 300.000. Si sale
// 5 millones hasta 500.000"; "nosotros no podemos ganar tanto si no, no somos competitivos"): la ganancia limpia, después
// del IVA, es como mucho el 10 % del precio (CONFIG.escalaCelular), nunca menos de 100.000 ni más de 500.000.
// Va sobre la regla de cada tienda: si esa regla ya deja menos, queda como está; si no llega a 100.000, sube.
function escalaCelular(precio, costo) {
  const pct = CONFIG.escalaCelular ?? 0.1; if (!pct || !precio) return precio;
  const t = CONFIG.terminacion ?? 9000, f = fIva(), min = CONFIG.gananciaMinimaCelular ?? 100000, max = CONFIG.gananciaMaxima || 500000;
  const abajo = (x) => Math.floor((x - t) / 10000) * 10000 + t;
  const piso = redondear(costo + min * f);                                     // 100.000 limpios
  const techo = abajo(Math.min(costo / (1 - pct * f), costo + max * f));       // 10 % del precio, hasta 500.000
  return Math.max(piso, Math.min(precio, Math.max(techo, piso)));
}
export function precioCelular(costo, proveedor) { return escalaCelular(precioCelularBase(costo, proveedor), costo); }
function precioCelularBase(costo, proveedor) {
  const asu = (CONFIG.tiendasAsuncion || ["tio"]).includes(proveedor);
  if (!asu) return conTope(redondear(Math.max(costo * (1 + conIvaG(CONFIG.margenCelularCDE ?? 0.2)), costo + conIvaG(CONFIG.gananciaMinimaCelular ?? 100000))) + gestionDe(costo, proveedor), costo);
  // Asunción (29/12/2026): los baratos (con + 20 % quedan en 1.000.000 o menos) van a + 20 %, y los demás a + 10 %;
  // en todos, un piso de CONFIG.gananciaMinimaCelular (100.000 Gs) de ganancia.
  const piso = costo + conIvaG(CONFIG.gananciaMinimaCelular ?? 100000);   // "menos de 100.000 no es negocio" (limpio)
  const barato = redondear(Math.max(costo * (1 + conIvaG(CONFIG.margenCelularBarato ?? 0.2)), piso));
  const tope = CONFIG.tiendas?.topeCelular || 1000000;
  if (barato <= tope) return barato + gestionDe(costo, proveedor);
  // Sin bajar del millón: así uno que cuesta más nunca queda más barato que uno de la lista de baratos.
  const base = Math.max(costo * (1 + conIvaG(CONFIG.margenCelular ?? 0.1)), piso, tope + 1);
  return conTope(redondear(base) + gestionDe(costo, proveedor), costo);
}

// De qué tienda sale un producto del motor (clave corta, la misma de CONFIG.gestion.proveedores).
export function tiendaDe(clave) {
  const p = PRODUCTOS[clave] || {};
  if (p.fuente === "seiva") return "seiva";
  const u = p.url || "";
  return /megaeletronicos\.com/.test(u) ? "mega" : /nissei\.com/.test(u) ? "nissei" : /visaovip\.com/.test(u) ? "visao" : null;
}
// Los kits son siempre de un solo proveedor: el de su primer producto, si todos coinciden.
export const proveedorDe = (kit) => { const t = tiendaDe(kit.items[0]?.[0]); return t && kit.items.every(([c]) => tiendaDe(c) === t) ? t : null; };

function nombreItem(clave, cant) {
  const n = PRODUCTOS[clave]?.muestra || clave;
  return cant > 1 ? `${cant} x ${n}` : n;
}

// Lo grande o pesado (motos, monopatines, televisores…) no se ofrece: solo lo que entra en un paquete chico.
const GRANDE = CONFIG.productosGrandes ? new RegExp(CONFIG.productosGrandes, "i") : null;
export function esGrande(kit) {
  if ((CONFIG.categoriasOcultas || []).includes(kit.categoria)) return true;
  return !!GRANDE && kit.items.some(([c]) => GRANDE.test(PRODUCTOS[c]?.muestra || ""));
}
// Kits y productos de siempre (Gerardo, 31/12/2026: "Claro, quitarle el IVA repetido. Tenemos que ser competitivos"):
// los costos ya traen IVA, así que no se suma otra vez; ganancia limpia con el tope de 500.000. Los de precio normal
// dejan al menos 100.000 limpios ("si no ganamos 100.000 en un producto, no es negocio"); los chicos (costo menor que
// CONFIG.margenBarato.hasta) siguen con su porcentaje: se venden con la compra mínima de 150.000 ("si alguien compra un
// lápiz, no. Entonces, la compra mínima de productos chicos es 150.000").
export function precioKit(kit, costo) {
  if (proveedorDe(kit) === "seiva") return conTope(redondear(costo * (1 + (CONFIG.margenSeiva ?? 0.3))) + gestionDe(costo, "seiva"), costo);
  const p = precioDeVenta(costo, kit.categoria, proveedorDe(kit), true);
  if (costo < (CONFIG.margenBarato?.hasta || 300000)) return p;
  return conTope(Math.max(p, redondear(costo + conIvaG(CONFIG.gananciaMinimaKit ?? 100000)) + gestionDe(costo, proveedorDe(kit))), costo);
}
export function calcularKits(lecturas, anteriores = {}, imagenes = {}) {
  const alertas = [];
  const kits = KITS.map((kit) => {
    const motivos = [];
    let costo = 0;
    const fotos = [];
    for (const [clave, cant] of kit.items) {
      const l = lecturas[clave] || {};
      const nombre = PRODUCTOS[clave]?.muestra || clave;
      if (l.error && !l.precio) { motivos.push(`${nombre}: ${l.error}`); continue; }
      if (l.stock === false) motivos.push(`${nombre}: sin stock`);
      if (l.precio && l.precio < (CONFIG.precioMinimoProducto || 0)) motivos.push(`${nombre}: precio sospechoso (${l.precio}), se oculta el kit`);
      const antes = anteriores[clave] >= (CONFIG.precioMinimoProducto || 0) ? anteriores[clave] : null;
      if (antes && l.precio > antes * (1 + CONFIG.alertaSubida)) {
        motivos.push(`${nombre}: subió de ${antes} a ${l.precio}`);
      }
      costo += l.precio * cant;
      // si la foto de la tienda trae el precio impreso, se usan las de los frascos por separado
      const deFoto = PRODUCTOS[clave]?.fotoComo || [clave];
      for (const fc of deFoto) {
        const foto = arreglarFoto((fc === clave ? l.imagen : lecturas[fc]?.imagen) || imagenes[fc] || PRODUCTOS[fc]?.foto);   // si hoy no vino foto, se usa la última conocida
        if (foto && !fotos.includes(foto)) fotos.push(foto);
      }
    }
    const precio = motivos.some((m) => /no se pudo|no está|no definido|falta|no existe|no publica|respondió|tardó|todavía|subrequests|sospechoso/.test(m)) ? null : precioKit(kit, costo);
    if (kit.suelto && costo < (CONFIG.minimoSuelto || 0) && !PRODUCTOS[kit.items[0][0]]?.sinMinimo) motivos.push(`suelto: cuesta menos de ${CONFIG.minimoSuelto}`);
    if (precio && CONFIG.precioMaximo && precio > CONFIG.precioMaximo) motivos.push(`precio ${precio} supera el máximo de ${CONFIG.precioMaximo}`);
    if (esGrande(kit)) motivos.push("grande: no entra en un paquete chico, no se ofrece por ahora");
    const activo = motivos.length === 0;
    if (!activo && !motivos.every((m) => m.startsWith("suelto:") || m.startsWith("grande:"))) alertas.push({ kit: kit.id, nombre: kit.nombre, motivos });
    const ganancia = precio ? Math.round(gananciaLimpia(precio, costo) - fijos()) : null;   // ganancia limpia: ya restado el IVA a pagar (débito − crédito)
    const misFotos = kit.fotos.length ? kit.fotos : CONFIG.fotosDeProveedores ? fotos : [];
    return {
      id: kit.id, destacado: kit.destacado, categoria: kit.categoria, nombre: kit.nombre, suelto: !!kit.suelto,
      productos: kit.items.map(([c, n]) => nombreItem(c, n)),
      costo, precio, ganancia, minimo: CONFIG.gestion?.minimoPedido || 0, etiqueta: kit.etiqueta, fotos: misFotos.slice(0, 4), activo, motivos,
    };
  });
  return { kits, alertas };
}

// ---------- Salida para la tienda ----------

// Para la ficha de cada kit en la tienda: qué productos lleva y la descripción completa de cada uno.
// Si una tienda no publica descripción, se usa la que está cargada a mano en productos.js (desc).
export function descripcionDe(clave, descripciones = {}, traducciones = {}) {
  const p = PRODUCTOS[clave] || {};
  const leida = enEspanol(clave, descripciones[clave], traducciones);   // la traducida, si vino en portugués
  if (leida && leida.length >= 80) return leida;   // la de la tienda, si es completa
  return p.desc || leida || `${p.muestra || clave}. Producto original, entregado sellado.`;
}
export function detalleTienda(descripciones, traducciones = {}) {
  const usados = new Set(KITS.flatMap((k) => k.items.map(([c]) => c)));
  return {
    kits: Object.fromEntries(KITS.map((k) => [k.id, k.items])),
    productos: Object.fromEntries([...usados].map((c) => [c, { n: PRODUCTOS[c]?.muestra || c, d: descripcionDe(c, descripciones, traducciones) }])),
  };
}

const celda = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export function aCSV(kits) {
  const cab = ["id", "destacado", "categoria", "nombre", "productos", "precio", "etiqueta", "foto1", "foto2", "foto3", "foto4", "activo", "tipo", "minimo", "antes"];
  const filas = kits.map((k) => [
    k.id, k.destacado ? "si" : "no", k.categoria, k.nombre, k.productos.join(" | "), k.precio ?? "",
    k.etiqueta, k.fotos[0], k.fotos[1], k.fotos[2], k.fotos[3], k.activo ? "si" : "no", k.suelto ? "producto" : "kit", k.minimo || "", "",
  ]);
  return [cab, ...filas].map((f) => f.map(celda).join(",")).join("\n") + "\n";
}

// ---------- Corrida completa ----------

export async function actualizar(env, fetchFn = fetch) {
  const inicio = new Date();
  const estado = JSON.parse((await env.CATALOGO.get("estado")) || "{}");
  const anteriores = estado.precios || {};
  const claves = [...new Set(KITS.flatMap((k) => k.items.map(([c]) => c)))];
  const cache = estado.lecturas || {};

  // El plan gratis de Cloudflare permite ~50 consultas por corrida: se leen las páginas
  // más viejas primero, en tandas, y el resto se toma de la última lectura guardada.
  // Las que quedaron con precio sospechoso (ej. leídas en dólares) se vuelven a leer primero.
  // Lecturas viejas "sin stock" (antes de que Mega pasara a "InStoreOnly") no son confiables:
  // se toman como disponibles y se vuelven a leer primero.
  for (const c of Object.keys(cache)) if (cache[c].stock === false && !cache[c].v) cache[c] = { ...cache[c], stock: true, ts: 0 };
  const dudosa = (c) => cache[c]?.precio && cache[c].precio < (CONFIG.precioMinimoProducto || 0) ? 0 : 1;
  const web = claves.filter((c) => PRODUCTOS[c]?.fuente === "web").sort((a, b) => dudosa(a) - dudosa(b) || (!!cache[a] - !!cache[b]) || (cache[a]?.ts || 0) - (cache[b]?.ts || 0));   // lo nunca leído va primero
  const tanda = new Set(web.slice(0, CONFIG.lecturasPorCorrida || 40));
  const aLeer = claves.filter((c) => PRODUCTOS[c]?.fuente !== "web" || tanda.has(c));
  const nuevas = await leerProductos(fetchFn, aLeer);
  const ahora = Date.now();
  const lecturas = {};
  for (const c of claves) {
    if (nuevas[c]) lecturas[c] = nuevas[c];
    else if (cache[c]) lecturas[c] = cache[c];
    else if (PRODUCTOS[c]?.semilla) lecturas[c] = { precio: PRODUCTOS[c].semilla, stock: true, imagen: PRODUCTOS[c].foto || null, aviso: "precio de la planilla, todavía no se leyó la página" };
    else lecturas[c] = { error: "todavía no se leyó (entra en la próxima corrida)" };
  }

  // Si una tienda no respondió, se usa el último precio conocido para no bajar el kit por un corte.
  for (const c of claves) {
    const l = lecturas[c];
    if (l.error && !l.precio && anteriores[c] && !/no existe|no definido|falta/.test(l.error)) {
      lecturas[c] = { precio: anteriores[c], stock: true, imagen: estado.imagenes?.[c] || null, aviso: "último precio conocido (" + l.error + ")" };
    }
  }

  const { kits, alertas } = calcularKits(lecturas, anteriores, estado.imagenes || {});

  const lecturasGuardadas = { ...cache };
  for (const [c, l] of Object.entries(nuevas)) if (l.precio && !l.error) lecturasGuardadas[c] = { precio: l.precio, stock: l.stock, imagen: l.imagen || null, ts: ahora, v: 2 };
  const precios = { ...anteriores };
  const imagenes = { ...(estado.imagenes || {}) };
  // Las descripciones van en su propia llave y solo se leen/escriben cuando cambian (ahorra tiempo de CPU).
  const firmas = { ...(estado.firmas || {}) };
  const cambiadas = Object.entries(nuevas).filter(([c, l]) => l.descripcion && firmas[c] !== firma(l.descripcion));
  for (const [c, l] of Object.entries(nuevas)) {
    if (l.precio && !l.aviso && !l.error && l.precio >= (CONFIG.precioMinimoProducto || 0)) precios[c] = l.precio;
    if (l.imagen) imagenes[c] = l.imagen;
  }

  const reporte = {
    actualizado: inicio.toISOString(),
    segundos: Math.round((Date.now() - inicio.getTime()) / 1000),
    leidosEstaCorrida: Object.keys(nuevas).length,
    kitsActivos: kits.filter((k) => k.activo).length,
    kitsOcultos: kits.filter((k) => !k.activo).length,
    alertas,
    avisos: Object.entries(lecturas).filter(([, l]) => l.aviso).map(([c, l]) => ({ producto: PRODUCTOS[c]?.muestra || c, aviso: l.aviso })),
    // solo los productos con algún problema (así el reporte es liviano)
    productos: Object.fromEntries(Object.entries(lecturas).filter(([, l]) => l.error || l.stock === false).map(([c, l]) => [c, { nombre: PRODUCTOS[c]?.muestra, ...l }])),
  };

  // Para no pasar el límite gratis de escrituras (1.000 por día), el CSV se arma al pedirlo,
  // las descripciones se guardan solo cuando cambian y el reporte va dentro de "estado" (una escritura menos por corrida).
  await env.CATALOGO.put("catalogo.json", JSON.stringify(kits));
  if (cambiadas.length || !estado.firmas) {
    const descripciones = { ...(estado.descripciones || {}), ...JSON.parse((await env.CATALOGO.get("descripciones")) || "{}") };
    for (const [c, l] of cambiadas) { descripciones[c] = l.descripcion; firmas[c] = firma(l.descripcion); }
    for (const [c, d] of Object.entries(descripciones)) firmas[c] = firma(d);
    await env.CATALOGO.put("descripciones", JSON.stringify(descripciones));
    const traducciones = JSON.parse((await env.CATALOGO.get("traducciones")) || "{}");   // las ya pasadas al español
    await env.CATALOGO.put("detalle.json", JSON.stringify(detalleTienda(descripciones, traducciones)));
  }
  await env.CATALOGO.put("estado", JSON.stringify({ precios, imagenes, firmas, lecturas: lecturasGuardadas, reporte }));
  return reporte;
}
