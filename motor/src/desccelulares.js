// ============================================================
//  DESCRIPCIÓN DE LOS CELULARES DE LAS TIENDAS NUEVAS
// ============================================================
//  Pedido de Gerardo (23/12/2026): todos los celulares de TCC tienen que tener descripción.
//  Los listados de las tiendas traen solo nombre, precio y foto, así que la ficha se arma así:
//  1) Datos reales de la tienda de origen, leídos cuando el cliente abre la ficha (GET /descripcion?id=N):
//     - Tío Iphonero: su API pública (las líneas de especificaciones; nunca su nombre, envíos, pagos ni garantías).
//     - Mega: la tabla de especificaciones de la página del producto, pasada al castellano.
//  2) Lo que dice el nombre del modelo (pantalla, memoria, cámaras, 5G, NFC, color), para lo que falte
//     o si la tienda no responde. Nada se inventa: solo se usa lo que publica la tienda.
//  Lo leído se guarda en la caché de Cloudflare (no gasta escrituras de KV).
import { pulirEspanol } from "./traducir.js";

export const SECCIONES_CELULAR = ["celulares", "iphone", "celulares-mas"];
export const esCelular = (it) => !!it && SECCIONES_CELULAR.includes(it.k);

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", ccedil: "ç", atilde: "ã", otilde: "õ", ecirc: "ê", ocirc: "ô", acirc: "â", Prime: "″", prime: "′", rdquo: "”", ldquo: "“" };
const decodificar = (s) => String(s || "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n] ?? ENT[n.toLowerCase()] ?? " ");
// HTML → renglones de texto
function renglones(html) {
  const t = decodificar(String(html || "")
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<\/t[hd]>\s*<t[hd]\b[^>]*>/gi, ": ")      // tablas: "Etiqueta: valor" en un renglón
    .replace(/<\s*(br|li|\/p|\/div|\/h\d|\/li|\/tr|\/ul|p|h\d)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " "));
  return t.split("\n").map((l) => l.replace(/[ \t\r]+/g, " ").replace(/^[•·\-–*\s]+/, "").trim()).filter(Boolean);
}
const sinAcentos = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// ---------- Lo que dice el nombre ----------
const aGB = (n, u) => Number(n) * (/tb/i.test(u || "") ? 1024 : 1);
export function datosDelNombre(nombre) {
  const n = String(nombre || "");
  const d = {};
  // Memoria: "256GB/4GB RAM", "4/64GB", "8GB+256", "128GB"
  const par = n.match(/(\d{1,4})\s*(GB|TB)?\s*[\/+]\s*(\d{1,4})\s*(GB|TB)\b/i) || n.match(/(\d{1,4})\s*(GB|TB)\s*[\/+]\s*(\d{1,4})()(?![\d.])(?!\s*MP)/i);
  if (par) {
    const u1 = (par[2] || par[4] || "GB").toUpperCase(), u2 = (par[4] || "GB").toUpperCase();
    const a = aGB(par[1], u1), b = aGB(par[3], u2);
    const [ram, alm] = a < b ? [par[1] + " GB", par[3] + " " + u2] : [par[3] + " GB", par[1] + " " + u1];
    d.ram = ram.replace(/\s+/g, " "); d.almacenamiento = alm;
  } else {
    const m = n.match(/(\d{2,4})\s*(GB|TB)\b/i);
    if (m) d.almacenamiento = m[1] + " " + m[2].toUpperCase();
    const r = n.match(/(\d{1,2})\s*GB\s*(de\s*)?RAM/i);
    if (r) d.ram = r[1] + " GB";
  }
  const p = n.match(/(\d{1,2}[.,]\d{1,2})\s*(?:"|″|”|''|pulgadas|pol\b)/i);
  if (p) d.pantalla = p[1].replace(".", ",") + " pulgadas";
  const c = n.match(/(\d{1,3}(?:\s*\+\s*\d{1,3})*)\s*MP?\s*\/\s*(\d{1,3})\s*MP?\b/i);
  if (c) { d.camara = c[1].split("+").map((x) => x.trim() + " MP").join(" + "); d.frontal = c[2] + " MP"; }
  else { const c1 = n.match(/(\d{1,3})\s*MP\b/i); if (c1) d.camara = c1[1] + " MP"; }
  if (/\b5G\b/i.test(n)) d.red = "5G";
  if (/\bNFC\b/i.test(n)) d.nfc = true;
  if (/dual\s*sim|\bdual\b/i.test(n)) d.sim = "Dual SIM";
  else if (/e-?sim/i.test(n)) d.sim = /nano/i.test(n) ? "Nano SIM + eSIM" : "eSIM";
  const col = n.match(/\s[-–]\s([^-–()]+?)\s*(?:\([^)]*\))?\s*$/);
  if (col && !/\d\s*(GB|TB)/i.test(col[1]) && col[1].length <= 30) d.color = col[1].trim();
  const v = n.match(/\((Global|Anatel|India|China|CN|EU|LATAM)\)/i);
  if (v) d.version = /anatel/i.test(v[1]) ? "Anatel (Brasil)" : v[1];
  return d;
}

// Estado del equipo según el nombre
export function condicionDe(nombre) {
  const n = String(nombre || "");
  if (/seminuevo|semi-nuevo|usado|swap/i.test(n)) return "Seminuevo: usado, revisado y funcionando.";
  if (/outlet|caja abierta|open ?box|reacondicionado|refurb/i.test(n)) return "";
  return "Nuevo y original, entregado sellado.";
}

// ---------- Tío Iphonero (API de WooCommerce) ----------
// Se queda solo con las especificaciones: nunca el nombre de la tienda, envíos, retiros, pagos, garantías ni WhatsApp.
const NO_VA = /t[ií]o\b|iphonero|whats|consult|delivery|env[ií]o|retir|laureles|asunci[oó]n|\bcentral\b|pag[aá]|cuota|tarjeta|transferencia|efectivo|factura|garant|imei|blacklist|precio|guaran|\bstock\b|disponibilidad|sucursal|\blocal\b|tienda|compr|llam|tel[eé]fono|horario|https?:|www\.|\.com|destacado|caja sellada|plazo|financ|ahorr|oferta|descuento|\bgs\.?\b|₲/i;
export function especificacionesTio(p) {
  const lineas = [...renglones(p?.short_description), ...renglones(p?.description)]
    .flatMap((l) => l.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚ])/))
    .map((l) => l.replace(/\s*\.\s*$/, "").trim())
    .filter((l) => l.length >= 2 && l.length <= 120 && !NO_VA.test(l));
  const vistas = new Set(), out = [];
  for (let l of lineas) {
    if (/^\d{2,4}\s*(GB|TB)$/i.test(l)) l = "Almacenamiento: " + l;
    else if (/^\d{1,2}\s*GB\s*(de\s*)?RAM$/i.test(l)) l = "Memoria RAM: " + l.replace(/\s*(de\s*)?RAM$/i, "");
    else if (/^pantalla\s+[\d,.]+/i.test(l)) l = l.replace(/^pantalla\s+/i, "Pantalla: ");
    else if (/^colou?r(es)?( disponibles?)?:/i.test(l)) l = l.replace(/^colou?r(es)?( disponibles?)?:/i, "Color:");
    if (/^(ficha t[eé]cnica|modelo|especificaciones( t[eé]cnicas)?|caracter[ií]sticas|en la caja|qu[eé] incluye)\s*:?$/i.test(l)) continue;   // títulos sueltos
    const k = sinAcentos(l).toLowerCase().replace(/[^a-z0-9]/g, "");
    // mismo dato dicho dos veces ("Pantalla: 6,1…" y "Pantalla de 6,1"): primera palabra + primer número
    const num = (l.match(/\d+(?:[.,]\d+)?/) || [])[0];
    const k2 = num ? sinAcentos(l.split(/[\s:]/)[0]).toLowerCase() + "|" + num.replace(",", ".") : "";
    if (!k || vistas.has(k) || (k2 && vistas.has(k2))) continue;
    if (k2) vistas.add(k2);
    // Si el nombre del producto entra en la línea, es la presentación (repite el título): no va
    if (/\b(hotwav|samsung|xiaomi|motorola|redmi|iphone|honor|realme|infinix|tecno|zte|oppo|vivo|nokia|poco)\b.*\d/i.test(l) && l.split(" ").length > 4) continue;
    vistas.add(k); out.push(l);
    if (out.length >= 12) break;
  }
  return out;
}

// ---------- Mega Eletrônicos (tabla de especificaciones, en portugués) ----------
const ETIQUETAS = [
  [/^MODELO$/, "Modelo"], [/^COR(ES)?$/, "Color"], [/^MEMORIA INTERNA|^ARMAZENAMENTO/, "Almacenamiento"], [/^MEMORIA RAM|^RAM$/, "Memoria RAM"],
  [/^PROCESSADOR|^PROCESADOR|^CPU|^CHIPSET/, "Procesador"], [/^SISTEMA OPERACIONAL|^SISTEMA OPERATIVO|^SISTEMA$/, "Sistema operativo"], [/^TELA|^DISPLAY|^PANTALLA$/, "Pantalla"],
  [/^TAXA DE ATUALIZACAO/, "Frecuencia de pantalla"], [/^CAMERA TRASEIRA|^CAMERA PRINCIPAL|^CAMARA TRASERA|^CAMARA PRINCIPAL/, "Cámara trasera"], [/^CAMERA FRONTAL|^CAMERA SELFIE|^CAMARA FRONTAL/, "Cámara frontal"],
  [/^CAMERAS?$|^CAMARAS?$/, "Cámaras"], [/^BATERIA/, "Batería"], [/^CARREGADOR|^CARREGAMENTO|^CARGA|^CARGADOR/, "Carga"], [/^CHIP|^SIM|^DUAL SIM|^SLOT.*SIM/, "SIM"],
  [/^CARTAO DE MEMORIA|^EXPANS|^MICRO ?SD/, "Tarjeta de memoria"], [/^NFC/, "NFC"], [/^WI-?FI/, "Wi-Fi"], [/^BLUETOOTH/, "Bluetooth"],
  [/^REDE$|^REDES$|^CONECTIVIDADE$|^TECNOLOGIA DE REDE/, "Red"], [/^CONECTOR|^ENTRADA USB|^USB/, "Conector"], [/^BIOMETRIA|^LEITOR (DE )?(IMPRESSAO )?DIGITAL|^DESBLOQUEIO/, "Desbloqueo"],
  [/^RESISTENCIA|^CERTIFICACAO IP|^PROTECAO/, "Resistencia"], [/^SENSORES/, "Sensores"], [/^AUDIO|^SOM$/, "Audio"], [/^GPS/, "GPS"],
];
const PT_VALOR = [
  [/\bcom\b/gi, "con"], [/\bsem\b/gi, "sin"], [/\bc[aâ]mera(s)?\b/gi, "cámara$1"], [/\btela\b/gi, "pantalla"], [/\btraseira\b/gi, "trasera"],
  [/\bat[eé]\b/gi, "hasta"], [/\bsuporta\b/gi, "soporta"], [/\bsuporte\b/gi, "soporte"], [/\bcart[aã]o\b/gi, "tarjeta"], [/\bmem[oó]ria\b/gi, "memoria"],
  [/\btecnologia\b/gi, "tecnología"], [/\bn[aã]o\b/gi, "No"], [/\bpolegadas\b/gi, "pulgadas"],
  [/\bcarregamento r[aá]pido\b/gi, "carga rápida"], [/\bcarregamento\b/gi, "carga"], [/\bcarregador\b/gi, "cargador"], [/\bimpress[aã]o digital\b/gi, "huella digital"],
  [/\bleitor\b/gi, "lector"], [/\blateral\b/gi, "lateral"], [/\breconhecimento facial\b/gi, "reconocimiento facial"], [/\bprincipal\b/gi, "principal"],
  [/\bultra ?angular\b/gi, "ultra gran angular"], [/\bproximidade\b/gi, "proximidad"], [/\bacelera[cç]?[oô]metro\b/gi, "acelerómetro"], [/\bb[uú]ssola\b/gi, "brújula"],
  [/\bgirosc[oó]pio\b/gi, "giroscopio"], [/\bluminosidade\b/gi, "luz ambiental"], [/\bpreto\b/gi, "Negro"], [/\bbranco\b/gi, "Blanco"], [/\bcinza\b/gi, "Gris"],
  [/\bdourado\b/gi, "Dorado"], [/\bprata\b/gi, "Plata"], [/\bvermelho\b/gi, "Rojo"], [/\broxo\b/gi, "Morado"], [/\bverde\b/gi, "Verde"], [/\be\b/g, "y"],
];
const valorEs = (v) => /^\s*sim\s*$/i.test(v) ? "Sí" : pulirEspanol(PT_VALOR.reduce((t, [re, es]) => t.replace(re, es), v));
export function especificacionesMega(html) {
  const s = String(html || "");
  const i = s.indexOf("<table"), j = s.lastIndexOf("</table>");
  if (i < 0 || j < i) return [];
  const tabla = s.slice(i, Math.min(j + 8, i + 120000));
  const out = [], vistas = new Set();
  for (const [, fila] of tabla.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const celdas = [...fila.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) => renglones(m[1]).join(" ").trim());
    if (celdas.length < 2 || !celdas[1]) continue;
    const etq = sinAcentos(celdas[0]).toUpperCase().trim();
    const par = ETIQUETAS.find(([re]) => re.test(etq));
    if (!par || vistas.has(par[1])) continue;
    let v = celdas[1].replace(/\s+/g, " ").trim();
    if (v.length > 160) v = v.slice(0, 160).replace(/[,;\s]+\S*$/, "") + "…";
    vistas.add(par[1]);
    out.push(`${par[1]}: ${valorEs(v)}`);
  }
  return out;
}

// ---------- La descripción que ve el cliente ----------
// especificaciones: renglones leídos de la tienda (pueden venir vacíos)
export function armarDescripcion(nombre, especificaciones = []) {
  const d = datosDelNombre(nombre);
  const lineas = [...especificaciones];
  const hay = (re) => lineas.some((l) => re.test(sinAcentos(l)));
  const agregar = (re, texto) => { if (!hay(re)) lineas.push(texto); };
  if (d.pantalla) agregar(/pantalla|display|\d[.,]\d+\s*(″|"|pulg)/i, `Pantalla: ${d.pantalla}`);
  if (d.ram) agregar(/\bram\b/i, `Memoria RAM: ${d.ram}`);
  if (d.almacenamiento) agregar(/almacenamiento|memoria interna/i, `Almacenamiento: ${d.almacenamiento}`);
  if (d.camara) agregar(/camara|\bmp\b/i, d.frontal ? `Cámara trasera: ${d.camara} · frontal: ${d.frontal}` : `Cámara: ${d.camara}`);
  if (d.red) agregar(/\b5g\b/i, "Red: 5G");
  if (d.nfc) agregar(/\bnfc\b/i, "NFC: sí (pagos con el celular)");
  if (d.sim) agregar(/\bsim\b|chip/i, `SIM: ${d.sim}`);
  if (d.color) agregar(/^colou?r|^colores/i, `Color: ${valorEs(d.color)}`);
  if (d.version) agregar(/version/i, `Versión: ${d.version}`);
  const cond = condicionDe(nombre);
  const cuerpo = lineas.map((l) => "• " + l).join("\n");
  return [cuerpo, cond].filter(Boolean).join("\n") || cond;
}

// Lee la tienda de origen (una sola consulta) y arma la descripción. Si la tienda no responde, usa solo el nombre.
export async function descripcionCelular(it, fetchFn = fetch) {
  let specs = [];
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
    try {
      if (it.t === "tio" && /^\d+$/.test(String(it.r || ""))) {
        const r = await fetchFn(`https://tioiphonero.com.py/wp-json/wc/store/v1/products/${it.r}`, { signal: ctl.signal, headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; TuCentroDeCompras-precios/1.0)" } });
        if (r.ok) specs = especificacionesTio(await r.json());
      } else if (it.t === "mega" && /^https:\/\/(www\.)?megae(le|lec)tronicos\.com(\.py)?\/producto\/\d+\//.test(String(it.u || ""))) {
        // Mega se mudó a megaelectronicos.com.py (31/12/2026): mismo número de producto
        const nueva = String(it.u).replace(/^https:\/\/(www\.)?megae(le|lec)tronicos\.com(\.py)?\//, "https://megaelectronicos.com.py/");
        const r = await fetchFn(nueva, { signal: ctl.signal, headers: { Accept: "text/html", "Accept-Language": "es-PY,es;q=0.9", "User-Agent": "Mozilla/5.0 (compatible; TuCentroDeCompras-precios/1.0)" } });
        if (r.ok) specs = especificacionesMega(await r.text());
      }
    } finally { clearTimeout(tm); }
  } catch (e) { specs = []; }
  return { d: armarDescripcion(it.n, specs), fuente: specs.length ? "tienda" : "nombre" };
}
