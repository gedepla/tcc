// ============================================================
//  DÓNDE COMPRAR: de un código o un pedido → tienda, costo, precio al cliente y ficha
// ============================================================
//  Lo usa el panel /gestor (página de código y cada tarjeta de pedido). Solo lo ve quien
//  tiene la clave: el cliente nunca ve de qué tienda sale cada producto.
//  Códigos que entiende:
//   - "N° 46" o "#46"          → kit o producto de la tienda de siempre (Seiva, Mega, Nissei, Visão VIP)
//   - "N° A1234"               → sección +18 (Angeles Sex Shop)
//   - "N° 21234567" (8 cifras) → tiendas nuevas (Cellshop, Shopping China, SAX, Atlántico, Elegancia)
//  Si escribís solo números ("176 21234567 A55"), se toman como códigos.
import { leerPedido, proveedorDe, tiendaTexto } from "./compras.js";
import { PRODUCTOS } from "./productos.js";
import { TIENDAS_NUEVAS } from "./tiendas.js";
import { gestionDe, tiendaDe } from "./motor.js";
import { CONFIG } from "./config.js";

// Ficha de cada tienda, sacada de su propia web el 14/12/2026 (fuente = página donde se leyó).
// null = la web de la tienda no lo muestra (no se inventa).
export const FICHAS = {
  "Seiva": { web: "https://seiva.com.py/", whatsapp: null, telefono: null, direccion: null, ciudad: null,
    nota: "Su web no muestra teléfono, WhatsApp ni dirección (solo dice “Pedí por WhatsApp”).", fuente: "https://seiva.com.py/" },
  "Mega Eletrônicos": { web: "https://megaeletronicos.com/", whatsapp: "595976217090", telefono: "(061) 501-350", direccion: "Av. Itá Yvaté esquina Monseñor Rodríguez, Edificio Sarah", ciudad: "Ciudad del Este", fuente: "https://megaeletronicos.com/contacto" },
  "Nissei": { web: "https://nissei.com/py/", whatsapp: "595994902000", telefono: null, direccion: "Av. Adrián Jara esquina Rgto. Piribebuy", ciudad: "Ciudad del Este", nota: "El WhatsApp es el general de Nissei.", fuente: "https://nissei.com/py/donde-estamos" },
  "Visão VIP": { web: "https://www.visaovip.com/", whatsapp: "59561501748", telefono: "+595 994 400530 (ventas)", direccion: "Av. Adrián Jara esq. Regimiento Piribebuy, Shopping Lai Lai, 4º piso", ciudad: "Ciudad del Este", fuente: "https://www.visaovip.com/contacto/" },
  "Cellshop": { web: "https://cellshop.com.py/", whatsapp: "595994193150", telefono: null, direccion: "Av. Carlos Antonio López c/ Monseñor Rodríguez", ciudad: "Ciudad del Este", nota: "Tiene otra tienda en Asunción (Profesora Delia Frutos c/ Aviadores del Chaco).", fuente: "https://mkt.cellshop.com/bio-oficial-py/" },
  "Shopping China": { web: "https://www.shoppingchina.com.py/", whatsapp: "595981701701", telefono: "+595 61 597 7000", direccion: "Avenida Luis María Argaña", ciudad: "Ciudad del Este", fuente: "https://www.shoppingchina.com.py/locales" },
  "SAX Department Store": { web: "https://www.saxdepartment.com/", whatsapp: "595984167575", telefono: "+595 984 167575", direccion: "Av. San Blas", ciudad: "Ciudad del Este", nota: "El número es la atención general de SAX (también tiene tiendas en Asunción y Pedro Juan Caballero).", fuente: "https://www.saxdepartment.com/contato" },
  "Atlántico Shop": { web: "https://www.atlanticoshop.com.py/", whatsapp: "595993439300", telefono: "(061) 502 162", direccion: "Regimiento Piribebuy casi Adrián Jara, Galería Jebai Center, 1er y 3er piso", ciudad: null,
    nota: "Su web no dice la ciudad (por la calle y el teléfono 061 sería Ciudad del Este).", fuente: "https://www.atlanticoshop.com.py/index.php?route=information/contact" },
  "Elegancia Company": { web: "https://www.eleganciacompany.com/", whatsapp: "595973668033", telefono: "+595 973 668033 (ventas online)", direccion: "Av. Adrián Jara, Edificio Victoria", ciudad: "Ciudad del Este", fuente: "https://www.eleganciacompany.com/contact" },
  "Tío Iphonero": { web: "https://tioiphonero.com.py/", whatsapp: "595976500020", telefono: "0976 500 020 (WhatsApp central)", direccion: "Barrio Los Laureles", ciudad: "Asunción",
    nota: "Lun a vie 9:30 a 18:30, sáb 9:30 a 16:00. Delivery propio en Asunción y Central; también retiro en tienda.", fuente: "https://tioiphonero.com.py/contacto/" },
  "Angeles Sex Shop": { web: "https://angelescdesexshop.com.py/", whatsapp: "595973432261", telefono: "(0973) 432 261", direccion: null, ciudad: "Ciudad del Este", nota: "Su web no muestra la dirección. Tiene otra sucursal en Hernandarias.", fuente: "https://angelescdesexshop.com.py/" },
};
export const fichaDe = (prov) => FICHAS[prov] || { web: null, whatsapp: null, telefono: null, direccion: null, ciudad: null, nota: "No tengo los datos de esta tienda." };

// "176, A55 21234567" → "N° 176\nN° A55\nN° 21234567". Un pedido de WhatsApp queda igual.
export function normalizar(texto) {
  const t = String(texto || "").trim();
  if (/^(?:(?:N°|#)?\s*A?\d{1,8}(?:\s*x\s*\d{1,3})?[\s,;]*)+$/i.test(t))
    return [...t.matchAll(/(?:N°|#)?\s*(A?\d{1,8})(\s*x\s*\d{1,3})?/gi)].map((m) => "N° " + m[1].toUpperCase() + (m[2] ? " x" + m[2].replace(/\D/g, "") : "")).join("\n");
  return t;
}

const cantDe = (linea) => { const c = linea.match(/\bx\s*(\d{1,3})\b/i); return c ? Number(c[1]) : 1; };

export function dondeComprar(texto, { lecturas = {}, catalogo = [], adultos = [], tiendas = [] } = {}) {
  const t = normalizar(texto);
  const lineas = [];
  const enCatalogo = Object.fromEntries((catalogo || []).map((k) => [k.id, k]));

  // Kits y productos de siempre
  // (las líneas con código +18 o de 8 cifras no se buscan entre los kits, para no confundir nombres)
  for (const { kit, cant } of leerPedido(t.split(/\n/).filter((l) => !/(?:N°|#)\s*(?:A\d+|\d{8})\b/i.test(l)).join("\n"))) {
    const c = enCatalogo[kit.id] || {};
    const compras = kit.items.map(([clave, n]) => {
      const { proveedor, ref, link } = proveedorDe(clave);
      const l = lecturas[clave] || {};
      return { proveedor, producto: PRODUCTOS[clave]?.muestra || clave, ref, link, cant: n * cant, costo: l.precio ?? null, stock: l.stock !== false };
    });
    const costoUnidad = compras.every((x) => x.costo != null) ? compras.reduce((s, x) => s + x.costo * x.cant, 0) / cant : (c.costo ?? null);
    const t0 = tiendaDe(kit.items[0]?.[0]); const prov = t0 && kit.items.every(([cl]) => tiendaDe(cl) === t0) ? t0 : null;
    lineas.push({ codigo: "N° " + kit.id, nombre: kit.nombre, cant, precio: c.precio ?? null, costo: costoUnidad, gestion: costoUnidad != null ? gestionDe(costoUnidad, prov) : 0, aLaVenta: c.activo !== false && c.precio != null, compras });
  }
  const vistos = new Set();
  for (const linea of t.split(/\n/)) {
    // +18
    const a = linea.match(/(?:N°|#)\s*A(\d+)/i);
    if (a && !vistos.has("A" + a[1])) {
      vistos.add("A" + a[1]);
      const k = (adultos || []).find((x) => x.id === "A" + a[1]);
      const cant = cantDe(linea);
      lineas.push({ codigo: "N° A" + a[1], nombre: k?.nombre || "(hoy no está a la venta)", cant, precio: k?.precio ?? null, costo: k?.costo ?? null, gestion: k ? gestionDe(k.costo, "angeles") : 0, aLaVenta: !!k,
        compras: [{ proveedor: "Angeles Sex Shop", producto: k?.nombre || "Producto " + a[1], ref: "Código " + a[1], link: "https://angelescdesexshop.com.py/?p=" + a[1], cant, costo: k?.costo ?? null, stock: !!k }] });
    }
    // Tiendas nuevas (8 cifras)
    const m = linea.match(/(?:N°|#)\s*(\d{8})\b/i);
    if (m && !vistos.has(m[1])) {
      vistos.add(m[1]);
      const k = (tiendas || []).find((x) => String(x.id) === m[1]);
      const proveedor = k ? TIENDAS_NUEVAS[k.t]?.nombre : Object.values(TIENDAS_NUEVAS).find((x) => x.digito === Math.floor(Number(m[1]) / 1e7))?.nombre || "Tienda nueva";
      const cant = cantDe(linea);
      lineas.push({ codigo: "N° " + m[1], nombre: k?.n || "(hoy no está a la venta)", cant, precio: k?.precio ?? null, costo: k?.c ?? null, gestion: k ? gestionDe(k.c, k.t) : 0, aLaVenta: !!k,
        compras: [{ proveedor, producto: k?.n || "Código " + (Number(m[1]) % 1e7), ref: "Código " + (k?.r || String(Number(m[1]) % 1e7)), link: k?.u || "", cant, costo: k?.c ?? null, stock: !!k }] });
    }
  }

  // Agrupado por tienda, con su ficha y la lista para copiar
  const porTienda = {};
  for (const l of lineas) for (const c of l.compras) {
    const g = (porTienda[c.proveedor] ||= { proveedor: c.proveedor, ficha: fichaDe(c.proveedor), items: [], total: 0 });
    g.items.push({ ...c, para: l.codigo });
    g.total += (c.costo || 0) * c.cant;
  }
  const tiendasGrupos = Object.values(porTienda).sort((a, b) => b.total - a.total)
    .map((g) => ({ ...g, copiar: [`Pedido para ${tiendaTexto(g.proveedor)}:`, ...g.items.map((i) => `- ${i.cant} x ${i.producto}${i.ref ? " (" + i.ref + ")" : ""}${i.link ? "\n  " + i.link : ""}`)].join("\n") }));
  // Balance del pedido, calculado al momento (no se guarda): lo que paga el cliente se reparte en
  // compra en las tiendas + gestión de envío de CDE (va escondida en el precio) + IVA + ganancia.
  const iva = CONFIG.iva || 0;
  const cobro = lineas.reduce((s, l) => s + (l.precio || 0) * l.cant, 0);
  const costo = tiendasGrupos.reduce((s, g) => s + g.total, 0);
  const gestion = lineas.reduce((s, l) => s + (l.precio != null ? l.gestion || 0 : 0) * l.cant, 0);
  const impuesto = Math.round(lineas.reduce((s, l) => s + (l.precio != null ? (l.precio - (l.gestion || 0)) * (1 - 1 / (1 + iva)) : 0) * l.cant, 0));
  const ganancia = cobro - costo - gestion - impuesto;
  const incompleto = lineas.some((l) => l.precio == null || l.compras.some((c) => c.costo == null));
  const balance = { cobro, costo, gestion, iva: impuesto, ganancia, porcentaje: costo ? Math.round((ganancia / costo) * 1000) / 10 : null, incompleto };
  return { ok: true, lineas, tiendas: tiendasGrupos, cobro, costo, ganancia, balance };
}
