// ============================================================
//  CEREBRO DE PRECIOS (pedido de Gerardo, 29/12/2026)
// ============================================================
//  Solo, sin que nadie lo mire: compara cada celular de TCC con el mismo modelo en la competencia
//  (Bristol e Inverfin; Tupi todavía no, su buscador es por JavaScript), y decide el precio con las
//  reglas que dio Gerardo:
//    · referencia de mercado: Bristol, Tupi e Inverfin, precio de contado ("Tío Iphonero no es referencia")
//    · celulares: "menos de 100.000 no es negocio"; lo demás puede ganar 60.000 ("ganamos 60, 70, 100 mil, no hay problema")
//    · ganar bien "pero tampoco que estemos muy por encima, ya que no seríamos competitivos"
//    · si no entra (con 100.000 de ganancia queda más caro que la competencia), no se publica
//  Cada cambio queda anotado (antes, después y por qué) en /cerebro?clave=…
//  Corre dos veces por día, a las 9:00 y a las 21:00 de Asunción ("una vez cada 12 horas", Gerardo 29/12/2026).
//  Cada hora se despierta solo para ver si le toca; si no, sigue el motor de siempre.
//  Toda la tienda donde hay competencia: celulares por modelo y memoria; televisores, electro, audio,
//  informática y consolas por código de modelo. Perfumes y kits no (Bristol, Tupi e Inverfin no los venden).
//  Lugar para la IA: cuando esté la clave de DeepSeek (secreto DEEPSEEK_API_KEY en Cloudflare), la revisión
//  semanal se hace con la consulta de deepseek/analisis-precios-semanal.md. Mientras tanto decide con estas reglas.

import { CONFIG } from "./config.js";
import { gananciaLimpia, conTope, fIva } from "./motor.js";
import { extraVigente } from "./competencia-extra.js";

const C = () => ({ gananciaMinima: 100000, gananciaMinimaOtros: 60000, gananciaBuena: 150000, horasEntrePasadas: 12, horaAsuncion: 9, debajoDe: 10000, subirSiMasBaratoQue: 0.15, quedarDebajo: 0.05, subirComoMucho: 0.1,
  bristolPorCorrida: 25, inverfinPaginas: 12, inverfinHoras: 6, sitemapHoras: 24, ...(CONFIG.cerebro || {}) });

// ---------- Mismo modelo en dos tiendas: marca | modelo | memoria | nuevo o usado ----------
const MARCAS = [[/\biphone\b/, "apple"], [/\bsamsung\b/, "samsung"], [/\bmotorola\b|\bmoto\b/, "motorola"],
  [/\bxiaomi\b|\bredmi\b|\bpoco\b/, "xiaomi"], [/\bhonor\b/, "honor"], [/\brealme\b/, "realme"], [/\binfinix\b/, "infinix"],
  [/\btecno\b/, "tecno"], [/\boppo\b/, "oppo"], [/\bhuawei\b/, "huawei"], [/\bnokia\b/, "nokia"], [/\bitel\b/, "itel"],
  [/\bhotwav\b/, "hotwav"], [/\boukitel\b/, "oukitel"], [/\bzte\b/, "zte"], [/\bvivo\b/, "vivo"]];
const FUERA = new Set(("celular celulares smartphone telefono tel galaxy duos dual sim chip nuevo nueva 4g 5g lte nfc ram de con y " +
  "xiaomi samsung motorola moto honor realme infinix tecno oppo huawei nokia itel hotwav oukitel zte vivo apple esim cpo " +
  "seminuevo reacondicionado por usado funda protector").split(" "));
const COLOR = /\b(negro|negra|gris|azul|verde|rosa|pink|violeta|cafe|marron|plata|silver|blanco|blanca|morado|purpura|dorado|lila|lavanda|naranja|rojo|black|white|blue|green|gold|gray|grey|titanio|natural|burgundy|glacier|orange|red|cyan|magma|crimson|pearl|stealth|sunset|midnight|starlight)\b/g;
const MEMORIA = /(\d+\s*\/\s*)?\d+\s*(gb|tb)\b/;

export function claveDe(nombre) {
  const s = String(nombre || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[–—]/g, "-");
  const marca = (MARCAS.find(([re]) => re.test(s)) || [])[1];
  if (!marca) return null;
  const usado = /cpo|reacondicionad|seminuev|usado/.test(s);
  const gbs = [];
  for (const m of s.matchAll(/(\d+)\s*\/\s*(\d+)\s*gb\b/g)) gbs.push(+m[2]);
  for (const m of s.matchAll(/(\d+)\s*(gb|tb)\b/g)) gbs.push(m[2] === "tb" ? +m[1] * 1024 : +m[1]);
  const gb = Math.max(0, ...gbs.filter((n) => n >= 32));
  if (!gb) return null;
  const i = s.search(MEMORIA);
  // Códigos de fábrica que una tienda pone y otra no: Samsung "SM-S938B", Motorola "XT2513-1"
  const antes = (i >= 0 ? s.slice(0, i) : s).replace(/\(.*?\)/g, " ").replace(/\bsm-?[a-z]\d{3,4}[a-z0-9/]*/g, " ").replace(/\bxt\d{4}[-\d]*/g, " ").replace(COLOR, " ");
  const modelo = antes.split(/[^a-z0-9+]+/).filter((w) => w && !FUERA.has(w));
  if (!modelo.length) return null;
  return `${marca}|${modelo.join(" ")}|${gb}|${usado ? "u" : "n"}`;
}

// Lo que no es celular se reconoce por el código de modelo: "HYE32ATHW", "AD-32Q", "UN55U8000"
const UNIDAD = /^\d+(GB|TB|MB|W|L|LT|ML|V|HZ|K|MAH|MP|CM|MM|KG|G|BTU|PULGADAS|IN|RPM)$/;
export function codigosDe(nombre) {
  return [...new Set(String(nombre || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[\s,()\/"+_]+/)
    .map((w) => w.replace(/[-.]/g, "")).filter((w) => w.length >= 5 && /\d/.test(w) && /[A-Z]/.test(w) && !UNIDAD.test(w) && !/^\d+X\d+$/.test(w)))];
}
const ES_CEL = ["celulares", "iphone", "celulares-mas"];
const OTROS = ["tv", "electro", "audio", "tecno", "consolas", "notebooks", "gamer", "hogar"];
// Claves de un producto: celulares por modelo y memoria; el resto por código de modelo
export function clavesDe(nombre, celular) {
  if (celular) { const k = claveDe(nombre); return k ? [k] : []; }
  return codigosDe(nombre).map((c) => "cod|" + c);
}
const clavesCompetencia = (nombre) => [...clavesDe(nombre, true), ...clavesDe(nombre, false)];
// Piso de ganancia: celulares 100.000; lo demás 60.000, o el 20 % del costo en lo barato
export const pisoDe = (it, cfg = C()) => (ES_CEL.includes(it.k) || /\b(notebook|laptop|chromebook|macbook)\b/i.test(it.n || "") ? cfg.gananciaMinima : Math.min(cfg.gananciaMinimaOtros, Math.round(it.c * 0.2)));

// ---------- Lectura de la competencia ----------
const PEDIDO = { headers: { "User-Agent": "Mozilla/5.0 (compatible; TCC-precios/1.0; +https://tucentrodecompras.gedepla.workers.dev)", "Accept-Language": "es-PY,es;q=0.9" } };
const num = (s) => Math.round(parseFloat(String(s).replace(/[^\d.]/g, ""))) || 0;
const gsTexto = (s) => Number(String(s).replace(/\D/g, "")) || 0;

// Inverfin (Shopify): /products.json está permitido en su robots.txt
async function leerInverfin(fetcher, paginas) {
  const out = [];
  for (let n = 1; n <= paginas; n++) {
    const r = await fetcher(`https://inverfin.com.py/products.json?limit=250&page=${n}`, { headers: { ...PEDIDO.headers, Accept: "application/json" } });
    if (!r.ok) throw new Error("Inverfin " + r.status);
    const { products = [] } = await r.json();
    if (!products.length) break;
    for (const p of products) {
      const ks = clavesCompetencia(p.title);
      if (!ks.length) continue;
      const vs = (p.variants || []).map((v) => ({ precio: num(v.price), hay: v.available !== false })).filter((v) => v.precio > 0);
      if (!vs.length) continue;
      const hay = vs.filter((v) => v.hay);
      out.push({ ks, n: p.title, precio: Math.min(...(hay.length ? hay : vs).map((v) => v.precio)), hay: hay.length > 0, url: `https://inverfin.com.py/products/${p.handle}` });
    }
  }
  return out;
}

// Bristol: el sitemap de artículos (permitido) y cada página de producto (permitida); nada con "?" (su robots.txt lo prohíbe)
async function urlsBristol(fetcher) {
  const r = await fetcher("https://www.bristol.com.py/sitemap/catalogo-articulos.xml", PEDIDO);
  if (!r.ok) throw new Error("Bristol sitemap " + r.status);
  const xml = await r.text();
  return [...new Set([...xml.matchAll(/<loc>\s*(https:\/\/www\.bristol\.com\.py\/catalogo\/[^<\s?]+)\s*<\/loc>/g)].map((m) => m[1]))];
}
export function precioBristol(html) {
  const txt = html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const m = txt.match(/contado\s*(?:Gs\.?|₲)\s*([\d.]{5,})/i) || txt.match(/contado[^0-9]{0,60}?([\d]{1,3}(?:\.\d{3}){1,3})/i);
  if (m) return gsTexto(m[1]);
  const ld = html.match(/"price"\s*:\s*"?(\d{5,})/);
  return ld ? +ld[1] : 0;
}
function nombreBristol(url) { return decodeURIComponent(url.split("/catalogo/")[1].split("_")[0]).replace(/-/g, " "); }

// ---------- La decisión ----------
// Mayor precio que termina en 9.000 y no pasa de n (para quedar justo debajo de la competencia)
const bajo = (n) => Math.floor((n - 9000) / 10000) * 10000 + 9000;
// Menor precio que termina en 9.000 y deja al menos "minimo" de ganancia limpia
export const pisoPrecio = (costo, minimo) => Math.ceil((costo + minimo * fIva() - 9000) / 10000) * 10000 + 9000;
export function decidir(it, refs, cfg = C()) {
  const vivas = refs.filter((r) => r.hay && r.precio > 0);
  const base = { costo: it.c, guia: it.precio };
  if (!vivas.length) return { ...base, precio: it.precio, accion: "dejar", motivo: refs.length ? "la competencia lo tiene agotado" : "sin referencia en la competencia" };
  const min = vivas.reduce((a, b) => (b.precio < a.precio ? b : a));
  const ref = { tienda: min.tienda, precio: min.precio, url: min.url };
  const tope = bajo(min.precio - cfg.debajoDe);                      // justo debajo del más barato
  if (it.precio <= tope) {
    // Ya somos más baratos. Si estamos muy abajo, se puede ganar más sin dejar de ser los más baratos.
    // Nunca en usados (seminuevo, CPO): la competencia casi siempre es nuevo y la comparación engaña.
    // Y como mucho un 10 % sobre el precio de la fórmula, para no dar saltos.
    if (!/\|u$/.test(it.clave || "") && it.precio < min.precio * (1 - cfg.subirSiMasBaratoQue)) {
      const nuevo = Math.min(bajo(min.precio * (1 - cfg.quedarDebajo)), bajo(it.precio * (1 + cfg.subirComoMucho)));
      if (nuevo > it.precio) return { ...base, ref, precio: nuevo, accion: "subir", motivo: `estábamos muy por debajo de ${min.tienda} (${min.precio}); subimos un poco y seguimos más baratos` };
    }
    return { ...base, ref, precio: it.precio, accion: "dejar", motivo: `ya somos más baratos que ${min.tienda}` };
  }
  if (gananciaLimpia(tope, it.c) >= cfg.gananciaMinima) return { ...base, ref, precio: tope, accion: "bajar", motivo: `${min.tienda} lo vende a ${min.precio}; bajamos para quedar debajo` };
  // Competencia leída por DeepSeek (Shopping China, Nissei…): Gerardo pidió bajar "hasta donde todavía dejen
  // 100.000 limpios, no más", sin sacarlos. Se bajan al mínimo si eso es menos que el precio de ahora.
  if (min.alPiso) {
    const p = pisoPrecio(it.c, cfg.gananciaMinima);
    if (p < it.precio) return { ...base, ref, precio: p, accion: "bajar", motivo: `${min.tienda} lo vende a ${min.precio}; bajamos hasta dejar ${cfg.gananciaMinima} limpios (no alcanza para quedar debajo)` };
    return { ...base, ref, precio: it.precio, accion: "dejar", motivo: `${min.tienda} lo vende a ${min.precio}; ya estamos en el mínimo de ${cfg.gananciaMinima} limpios` };
  }
  return { ...base, ref, precio: null, accion: "sacar", motivo: `${min.tienda} lo vende a ${min.precio}; debajo de eso ganaríamos menos de ${cfg.gananciaMinima} limpios` };
}

export function decidirTodo(items, refsPorClave, cfg = C()) {
  const out = {};
  for (const it of items) {
    const cel = ES_CEL.includes(it.k);
    if ((!cel && !OTROS.includes(it.k)) || !it.c) continue;
    const ks = clavesDe(it.n, cel);
    if (!ks.length) continue;
    const vistos = new Set(), refs = [];
    for (const k of ks) for (const r of refsPorClave[k] || []) if (!vistos.has(r.url)) { vistos.add(r.url); refs.push(r); }
    const d = decidir({ ...it, clave: ks[0] }, refs, { ...cfg, gananciaMinima: pisoDe(it, cfg) });
    // Oportunidad (el ejemplo del Hotwav X100 SE que le gustó a Gerardo): el proveedor lo bajó de verdad,
    // seguimos debajo de la competencia (o nadie lo tiene) y la venta deja una ganancia buena.
    const oportunidad = !!d.precio && it.a > it.c && gananciaLimpia(d.precio, it.c) >= cfg.gananciaBuena && (!d.ref || d.precio < d.ref.precio);
    if (!refs.length && !oportunidad) continue;
    out[it.id] = { n: it.n, clave: ks[0], refs: refs.slice(0, 6), ...d, ...(oportunidad ? { oportunidad: true, bajaProveedor: it.a - it.c } : {}) };
  }
  return out;
}

// ---------- Una pasada ----------
// Turnos de 12 horas que empiezan a las 9:00 y a las 21:00 de Asunción (12:00 y 0:00 UTC).
const turnoDe = (t, cfg) => Math.floor((t - ((cfg.horaAsuncion + 3) % 12) * 3600e3) / (cfg.horasEntrePasadas * 3600e3));
// leerItems(): los productos de TCC con el precio de la fórmula, sin el cerebro aplicado.
// forzar: corre aunque el turno ya esté terminado (la pasada manual).
export async function pasoCerebro(env, leerItems, fetcher = fetch, ahora = Date.now(), forzar = false) {
  const cfg = C();
  let est = JSON.parse((await env.CATALOGO.get("cerebro:estado")) || "{}");
  const turno = turnoDe(ahora, cfg);
  if (est.turno === turno && est.terminado && !forzar) return { dormido: true };
  if (est.turno !== turno || forzar) est = { ...est, turno, terminado: false, inicio: ahora, inverfinTs: 0, sitemapTs: 0 };
  est.errores = [];
  // Inverfin: el catálogo entero, una vez por turno
  if (!est.inverfinTs) {
    try { est.inverfin = await leerInverfin(fetcher, cfg.inverfinPaginas); est.inverfinTs = ahora; } catch (e) { est.errores.push(String(e.message || e)); }
  }
  // Bristol: la lista de artículos una vez por turno; se leen solo las páginas de modelos que TCC vende
  if (!est.sitemapTs) {
    try { est.bristolUrls = await urlsBristol(fetcher); est.sitemapTs = ahora; } catch (e) { est.errores.push(String(e.message || e)); }
  }
  const items = await leerItems();
  const nuestras = new Set();
  for (const it of items) if (ES_CEL.includes(it.k) || OTROS.includes(it.k)) for (const k of clavesDe(it.n, ES_CEL.includes(it.k))) nuestras.add(k);
  est.bristol = est.bristol || {};
  const candidatas = (est.bristolUrls || []).filter((u) => clavesCompetencia(nombreBristol(u)).some((k) => nuestras.has(k)));
  const pendientes = candidatas.filter((u) => !(est.bristol[u]?.ts >= est.inicio));
  for (const u of pendientes.slice(0, cfg.bristolPorCorrida)) {
    try {
      const r = await fetcher(u, PEDIDO);
      if (r.status === 404) { delete est.bristol[u]; continue; }
      const html = await r.text();
      const precio = precioBristol(html);
      const nom = nombreBristol(u);
      est.bristol[u] = { ks: clavesCompetencia(nom), n: nom, precio, hay: precio > 0 && !/sin stock|agotado/i.test(html.slice(0, 200000)), ts: ahora };
    } catch (e) { est.errores.push("Bristol " + String(e.message || e)); }
  }
  for (const u of Object.keys(est.bristol)) if (!candidatas.includes(u)) delete est.bristol[u];
  est.bristolCandidatas = candidatas.length;
  est.terminado = pendientes.length <= cfg.bristolPorCorrida;

  // Referencias por modelo
  const refs = {};
  const sumar = (ks, r) => { for (const k of ks || []) (refs[k] = refs[k] || []).push(r); };
  for (const r of est.inverfin || []) sumar(r.ks, { tienda: "Inverfin", precio: r.precio, hay: r.hay, url: r.url });
  for (const [u, r] of Object.entries(est.bristol)) sumar(r.ks, { tienda: "Bristol", precio: r.precio, hay: r.hay, url: u });
  // Otras tiendas leídas por DeepSeek (precio contado), con vencimiento
  for (const r of extraVigente(ahora)) sumar(r.ks, { tienda: r.tienda, precio: r.precio, hay: true, url: r.url, alPiso: true });

  const decisiones = decidirTodo(items, refs, cfg);

  // Registro: lo que cambió desde la pasada anterior (decisión o costo del proveedor)
  const antes = JSON.parse((await env.CATALOGO.get("cerebro.json")) || "{}").decisiones || {};
  const log = JSON.parse((await env.CATALOGO.get("cerebro:log")) || "[]");
  const fecha = new Date(ahora).toISOString();
  for (const [id, d] of Object.entries(decisiones)) {
    const a = antes[id];
    if (a && a.costo !== d.costo) log.push({ fecha, id, n: d.n, tipo: "costo", antes: a.costo, despues: d.costo, motivo: "el proveedor cambió el costo" });
    if (!a || a.precio !== d.precio || a.accion !== d.accion) {
      if (d.accion !== "dejar" || (a && a.accion !== "dejar")) log.push({ fecha, id, n: d.n, tipo: d.accion, antes: a ? a.precio : d.guia, despues: d.precio, motivo: d.motivo });
    }
  }
  await env.CATALOGO.put("cerebro.json", JSON.stringify({ actualizado: fecha, decisiones }));
  await env.CATALOGO.put("cerebro:log", JSON.stringify(log.slice(-400)));
  await env.CATALOGO.put("cerebro:estado", JSON.stringify(est));
  return { decisiones: Object.keys(decisiones).length, refs: Object.keys(refs).length, bristolLeidos: Object.keys(est.bristol).length, bristolCandidatas: candidatas.length, inverfin: (est.inverfin || []).length, terminado: est.terminado, errores: est.errores };
}

// Lo que se aplica al catálogo: se vuelve a decidir con la competencia guardada y el costo de ahora,
// así un cambio de costo del proveedor entre pasadas no deja un precio viejo.
export function aplicarCerebro(it, precio, decisiones) {
  const d = decisiones && decisiones[it.id];
  if (!d || !d.refs || !d.refs.length) return { precio };
  const cfg = C();
  const r = decidir({ ...it, precio, clave: d.clave }, d.refs, { ...cfg, gananciaMinima: pisoDe(it, cfg) });
  if (r.accion === "sacar") return { sacar: true };
  return { precio: conTope(r.precio || precio, it.c) };
}

// ---------- Página para revisar ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const gs = (n) => (n == null ? "—" : Number(n).toLocaleString("es-PY"));
export async function paginaCerebro(env) {
  const { actualizado, decisiones = {} } = JSON.parse((await env.CATALOGO.get("cerebro.json")) || "{}");
  const log = JSON.parse((await env.CATALOGO.get("cerebro:log")) || "[]");
  const est = JSON.parse((await env.CATALOGO.get("cerebro:estado")) || "{}");
  const ds = Object.entries(decisiones);
  const cuenta = (a) => ds.filter(([, d]) => d.accion === a).length;
  const fila = ([id, d]) => `<tr><td>${esc(d.n)}<br><small>${id}</small></td><td>${gs(d.costo)}</td><td>${gs(d.guia)}</td><td>${d.ref ? `${gs(d.ref.precio)} <small>${esc(d.ref.tienda)}</small>` : "—"}</td><td><b>${d.accion === "sacar" ? "fuera" : gs(d.precio)}</b></td><td>${esc(d.accion)}</td><td><small>${esc(d.motivo)}</small></td></tr>`;
  const orden = { sacar: 0, bajar: 1, subir: 2, dejar: 3 };
  const tabla = ds.filter(([, d]) => d.ref).sort((a, b) => orden[a[1].accion] - orden[b[1].accion]).map(fila).join("");
  const registro = log.slice(-80).reverse().map((l) => `<tr><td><small>${esc(new Date(l.fecha).toLocaleString("es-PY", { timeZone: "America/Asuncion" }))}</small></td><td>${esc(l.n)}</td><td>${esc(l.tipo)}</td><td>${gs(l.antes)} → ${l.despues == null ? "fuera" : gs(l.despues)}</td><td><small>${esc(l.motivo)}</small></td></tr>`).join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cerebro de precios</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f6f6fb;color:#1d1b2e}table{border-collapse:collapse;width:100%;background:#fff;margin-bottom:24px}td,th{padding:6px 8px;border-bottom:1px solid #e5e3ef;text-align:left;vertical-align:top}small{color:#64748b}</style></head><body>
<h1>Cerebro de precios de TCC</h1>
<p>Última pasada: ${esc(actualizado ? new Date(actualizado).toLocaleString("es-PY", { timeZone: "America/Asuncion" }) : "todavía no corrió")}.
Productos con decisión: <b>${ds.length}</b> · con referencia: <b>${ds.filter(([, d]) => d.ref).length}</b> · bajan: <b>${cuenta("bajar")}</b> · suben: <b>${cuenta("subir")}</b> · fuera: <b>${cuenta("sacar")}</b>.<br>
<small>Bristol: ${Object.keys(est.bristol || {}).length} de ${est.bristolCandidatas || 0} páginas de modelos que vende TCC · Inverfin: ${(est.inverfin || []).length} productos · Tupi: todavía no. Pasadas: 9:00 y 21:00.${(est.errores || []).length ? " Errores: " + esc(est.errores.join(" · ")) : ""}</small></p>
<h2>Oportunidades (como el Hotwav X100 SE: baja real del proveedor, más barato que la competencia, ganancia buena)</h2>
<table><tr><th>Producto</th><th>Costo</th><th>Precio TCC</th><th>Ganancia</th><th>Bajó el proveedor</th><th>Competencia</th></tr>${ds.filter(([, d]) => d.oportunidad).sort((a, b) => (b[1].precio - b[1].costo) - (a[1].precio - a[1].costo)).map(([id, d]) => `<tr><td>${esc(d.n)}<br><small>${id}</small></td><td>${gs(d.costo)}</td><td>${gs(d.precio)}</td><td>${gs(d.precio - d.costo)}</td><td>${gs(d.bajaProveedor)}</td><td>${d.ref ? gs(d.ref.precio) + " " + esc(d.ref.tienda) : "nadie lo tiene"}</td></tr>`).join("")}</table>
<h2>Con referencia en la competencia</h2>
<table><tr><th>Producto</th><th>Costo</th><th>Precio por fórmula</th><th>Competencia más barata</th><th>Precio TCC</th><th>Qué hizo</th><th>Por qué</th></tr>${tabla}</table>
<h2>Registro de cambios</h2>
<table><tr><th>Cuándo</th><th>Producto</th><th>Qué</th><th>Antes → después</th><th>Por qué</th></tr>${registro}</table></body></html>`;
}
