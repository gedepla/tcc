// ============================================================
//  COMPRAS: de un pedido de WhatsApp → qué comprar y a qué proveedor
// ============================================================
//  GET /compras?clave=TU_CLAVE                → pantalla para pegar el pedido
//  GET /compras?clave=TU_CLAVE&pedido=...     → lista de compras por proveedor
//  El pedido se pega tal cual llega por WhatsApp. Cada línea de kit trae su
//  código (#46) y la cantidad (x2). Si falta el código, se busca por el nombre.
import { TODOS as KITS } from "./sueltos.js";
import { PRODUCTOS } from "./productos.js";
import { NOMBRES_SEIVA } from "./nombres-seiva.js";
import { TIENDAS_NUEVAS } from "./tiendas.js";

const gs = (n) => (n == null ? "–" : Math.round(n).toLocaleString("es-PY") + " Gs");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Tiendas donde se compra cada producto (nombre y web, para quien va a buscarlo)
export const TIENDAS = {
  "Seiva": { web: "seiva.com.py" },
  "Mega Eletrônicos": { web: "megaeletronicos.com" },
  "Nissei": { web: "nissei.com" },
  "Visão VIP": { web: "visaovip.com" },
  ...Object.fromEntries(Object.values(TIENDAS_NUEVAS).map((t) => [t.nombre, { web: t.web }])),
};
export const tiendaTexto = (prov) => prov + (TIENDAS[prov] ? " (" + TIENDAS[prov].web + ")" : "");

export function proveedorDe(clave) {
  const p = PRODUCTOS[clave] || {};
  if (p.fuente === "seiva") return { proveedor: "Seiva", ref: `Código ${p.id} · ${NOMBRES_SEIVA[p.id] || p.muestra}`, link: `https://seiva.com.py/producto/${p.id}` };
  if (p.fuente === "web") {
    const host = new URL(p.url).hostname;
    const proveedor = /mega/.test(host) ? "Mega Eletrônicos" : /nissei/.test(host) ? "Nissei" : /visaovip/.test(host) ? "Visão VIP" : host.replace(/^www\./, "");
    const ref = /mega/.test(host) ? "Código " + (p.url.match(/producto\/(\d+)/) || [])[1]
      : /visaovip/.test(host) ? "Código " + (p.url.match(/\/(\d+)\/?$/) || [])[1]
      : decodeURIComponent(p.url.split("/").pop());
    return { proveedor, ref, link: p.url };
  }
  return { proveedor: p.proveedor || "Manual", ref: p.ref || "", link: p.url || "" };
}

// Lee el texto del pedido y devuelve [{kit, cant}]
export function leerPedido(texto) {
  const porNombre = [...KITS].sort((a, b) => b.nombre.length - a.nombre.length);
  const res = [];
  for (const linea of String(texto || "").split(/\n/)) {
    const cod = linea.match(/(?:#|N°\s*)(\d{1,5})\b/i);
    const lin = linea.toLowerCase();
    const porCod = cod ? KITS.find((k) => k.id === Number(cod[1])) : null;
    const porNom = porNombre.find((k) => lin.includes(k.nombre.toLowerCase()));
    // si el código y el nombre no coinciden, manda el nombre (lo que leyó el cliente)
    const kit = porNom && porCod && porNom.id !== porCod.id ? porNom : porCod || porNom;
    if (!kit) continue;
    const c = linea.match(/\bx\s*(\d{1,3})\b/i);
    const cant = c ? Number(c[1]) : 1;
    const ya = res.find((r) => r.kit.id === kit.id);
    if (ya) ya.cant += cant; else res.push({ kit, cant });
  }
  return res;
}

export function listaDeCompras(pedido, lecturas = {}) {
  const porProv = {};
  for (const { kit, cant } of pedido) {
    for (const [clave, n] of kit.items) {
      const { proveedor, ref, link } = proveedorDe(clave);
      const g = (porProv[proveedor] ||= { proveedor, items: {}, total: 0 });
      const it = (g.items[clave] ||= { clave, producto: PRODUCTOS[clave]?.muestra || clave, ref, link, cant: 0, kits: [] });
      it.cant += n * cant;
      if (!it.kits.includes("#" + kit.id)) it.kits.push("#" + kit.id);
      const l = lecturas[clave] || {};
      it.costo = l.precio ?? null;
      it.stock = l.stock;
    }
  }
  const grupos = Object.values(porProv).map((g) => {
    const items = Object.values(g.items);
    g.items = items;
    g.total = items.reduce((s, i) => s + (i.costo || 0) * i.cant, 0);
    return g;
  });
  return grupos.sort((a, b) => b.total - a.total);
}

// Tiendas nuevas: códigos de 8 cifras ("N° 21234567"), ver tiendas.js
export function comprasTiendas(texto, tiendas = []) {
  const porId = Object.fromEntries((tiendas || []).map((k) => [String(k.id), k]));
  const grupos = {}, pedidos = [];
  for (const linea of String(texto || "").split(/\n/)) {
    const m = linea.match(/(?:#|N°\s*)(\d{8})\b/i); if (!m) continue;
    const c = linea.match(/\bx\s*(\d{1,3})\b/i), cant = c ? Number(c[1]) : 1;
    const k = porId[m[1]];
    const tienda = k ? TIENDAS_NUEVAS[k.t]?.nombre : Object.values(TIENDAS_NUEVAS).find((t) => t.digito === Math.floor(Number(m[1]) / 1e7))?.nombre || "Tienda nueva";
    pedidos.push({ id: m[1], cant, k: k || {} });
    const g = (grupos[tienda] ||= { proveedor: tienda, items: [], total: 0 });
    g.items.push({ cant, producto: k?.n || "N° " + m[1] + " (hoy no está a la venta: revisar en la tienda)", ref: "Código " + (k?.r || String(Number(m[1]) % 1e7)), link: k?.u || "", costo: k?.c ?? null, kits: ["#" + m[1]], stock: k ? true : false });
    g.total += (k?.c || 0) * cant;
  }
  return { grupos: Object.values(grupos), pedidos };
}

export function paginaCompras(clave, texto, lecturas, catalogo, adultos = [], tiendas = []) {
  const pedido = leerPedido(texto);
  // Sección +18: códigos "N° A1234" = producto 1234 de Angeles Sex Shop
  const porA = Object.fromEntries((adultos || []).map((k) => [k.id, k]));
  const deA = [];
  for (const linea of String(texto || "").split(/\n/)) {
    const m = linea.match(/N°\s*A(\d+)/i); if (!m) continue;
    const c = linea.match(/\bx\s*(\d{1,3})\b/i);
    deA.push({ id: "A" + m[1], cant: c ? Number(c[1]) : 1, k: porA["A" + m[1]] || {} });
  }
  const grupos = pedido.length ? listaDeCompras(pedido, lecturas) : [];
  const precioKit = Object.fromEntries((catalogo || []).map((k) => [k.id, k.precio]));
  if (deA.length) grupos.push({ proveedor: "Angeles Sex Shop", total: deA.reduce((s, a) => s + (a.k.costo || 0) * a.cant, 0),
    items: deA.map((a) => ({ cant: a.cant, producto: a.k.nombre || a.id, ref: "Código " + a.id.slice(1), link: "https://angelescdesexshop.com.py/?p=" + a.id.slice(1), costo: a.k.costo ?? null, kits: [a.id] })) });
  const nuevas = comprasTiendas(texto, tiendas);
  grupos.push(...nuevas.grupos);
  const cobro = pedido.reduce((s, p) => s + (precioKit[p.kit.id] || 0) * p.cant, 0) + deA.reduce((s, a) => s + (a.k.precio || 0) * a.cant, 0)
    + nuevas.pedidos.reduce((s, p) => s + (p.k.precio || 0) * p.cant, 0);
  const costo = grupos.reduce((s, g) => s + g.total, 0);

  const kitsHtml = pedido.map((p) => `<li><b>N° ${p.kit.id}</b> ${esc(p.kit.nombre)} × ${p.cant}</li>`).join("") + deA.map((a) => `<li><b>N° ${a.id}</b> ${esc(a.k.nombre || "")} × ${a.cant}</li>`).join("")
    + nuevas.pedidos.map((p) => `<li><b>N° ${p.id}</b> ${esc(p.k.n || "")} × ${p.cant}</li>`).join("");
  const gruposHtml = grupos.map((g, gi) => {
    const textoCopiar = [`Pedido para ${tiendaTexto(g.proveedor)}:`, ...g.items.map((i) => `- ${i.cant} x ${i.producto}${i.ref ? " (" + i.ref + ")" : ""}${i.link ? "\n  " + i.link : ""}`)].join("\n");
    const filas = g.items.map((i) => `<tr${i.stock === false ? ' class="off"' : ""}>
      <td class="n">${i.cant}</td>
      <td><b>${esc(i.producto)}</b><br><small>${esc(i.ref)}</small>${i.link ? `<br><a href="${esc(i.link)}" target="_blank" rel="noopener">Ver en la tienda ↗</a>` : ""}${i.stock === false ? '<br><b class="alerta">⚠️ Sin stock en la última lectura</b>' : ""}</td>
      <td class="d">${gs(i.costo)}<br><small>${esc(i.kits.join(" "))}</small></td></tr>`).join("");
    return `<section><h2>🏪 ${esc(g.proveedor)} <span>${gs(g.total)}</span></h2>
      <p class="tienda">Tienda: <b>${esc(tiendaTexto(g.proveedor))}</b></p>
      <table>${filas}</table>
      <textarea id="t${gi}" readonly>${esc(textoCopiar)}</textarea>
      <button onclick="copiar(${gi})">📋 Copiar lista para ${esc(g.proveedor)}</button></section>`;
  }).join("");

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Compras · Tu Centro de Compras</title><style>
body{font-family:system-ui,sans-serif;margin:0;padding:14px;background:#f6f6fb;color:#1d1b2e;max-width:720px;margin-inline:auto}
h1{font-size:1.25rem;margin:.2em 0 .6em}h2{font-size:1.1rem;display:flex;justify-content:space-between;margin:0 0 8px}h2 span{color:#15803d}
textarea{width:100%;box-sizing:border-box;font:inherit;padding:10px;border:2px solid #cbd5e1;border-radius:10px}
#pedido{min-height:150px}button{font:inherit;font-weight:700;border:0;border-radius:10px;padding:12px 16px;background:#16a34a;color:#fff;width:100%;margin-top:8px}
section{background:#fff;border-radius:14px;padding:14px;margin:14px 0;box-shadow:0 1px 3px #0001}
table{width:100%;border-collapse:collapse}td{padding:8px 6px;border-bottom:1px solid #eee;vertical-align:top}
td.n{font-size:1.3rem;font-weight:800;width:2.2em;text-align:center}td.d{text-align:right;white-space:nowrap}small{color:#64748b}
tr.off td{background:#fff7ed}.alerta{color:#b45309}section textarea{height:5.5em;margin-top:10px;font-size:.85rem;background:#f8fafc}
.res{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.res div{background:#fff;border-radius:12px;padding:10px;text-align:center}.res b{display:block;font-size:1.05rem}
a{color:#2563eb}.tienda{margin:-4px 0 8px;color:#475569}ul{padding-left:1.2em}.vacio{background:#fff7ed;padding:12px;border-radius:10px}</style></head><body>
<h1>🧾 ¿Qué comprar y a quién?</h1>
<form method="get"><input type="hidden" name="clave" value="${esc(clave)}">
<textarea id="pedido" name="pedido" placeholder="Pegá acá el pedido completo como llegó por WhatsApp">${esc(texto || "")}</textarea>
<button>Ver qué comprar</button></form>
${texto && !pedido.length && !deA.length && !nuevas.pedidos.length ? '<p class="vacio">No encontré productos en ese texto. Fijate que esté el número (N° 1234) o el nombre.</p>' : ""}
${pedido.length || deA.length || nuevas.pedidos.length ? `<section><h2>Pedido</h2><ul>${kitsHtml}</ul>
<div class="res"><div>Cobrás (con IVA)<b>${gs(cobro)}</b></div><div>Comprás<b>${gs(costo)}</b></div><div>Te queda sin IVA<b>${gs(Math.round(cobro / 1.1) - costo)}</b></div></div>
<small>El envío va aparte. Costos según la última lectura de cada tienda.</small></section>${gruposHtml}` : ""}
<script>function copiar(i){const t=document.getElementById('t'+i);const ok=()=>{event.target.textContent='✅ Copiado'};navigator.clipboard?navigator.clipboard.writeText(t.value).then(ok,()=>{t.select();document.execCommand('copy');ok()}):(t.select(),document.execCommand('copy'),ok())}</script>
</body></html>`;
}
