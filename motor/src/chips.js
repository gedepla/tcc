// ============================================================
//  "ENCONTRÁ TU CELULAR IDEAL": memoria, cámara y velocidad de cada celular
// ============================================================
//  Pedido de Gerardo (31/12/2026): ventana en TCC para que el cliente encuentre su celular por presupuesto,
//  RAM, velocidad (del 1 al 5, según el puntaje AnTuTu del procesador) y cámara.
//  Escala (Claude Doc "Filtros para buscar celulares en TCC"):
//    1 = menos de 300.000 · 2 = 300.000 a 499.999 · 3 = 500.000 a 799.999 · 4 = 800.000 a 1.199.999 · 5 = 1.200.000 o más
//  El procesador sale de la ficha de la tienda de origen (o del nombre). Si no se sabe, el celular queda sin nivel:
//  nada se inventa. Los puntajes son los de AnTuTu v10 redondeados, por familia de procesador.
import { datosDelNombre } from "./desccelulares.js";

export const nivelDe = (p) => (p == null ? null : p >= 1200000 ? 5 : p >= 800000 ? 4 : p >= 500000 ? 3 : p >= 300000 ? 2 : 1);

// [expresión sobre el texto del procesador, nombre lindo, puntaje AnTuTu v10 aproximado]
// Orden: lo más específico primero ("8 Gen 3" antes que "8 Gen").
const CHIPS = [
  // Apple (con "Apple", "chip" o "Bionic" al lado: "Galaxy A15" no es un chip de Apple)
  [/(apple|chip)\s*A19\s*Pro\b/i, "Apple A19 Pro", 2100000], [/(apple|chip)\s*A19\b/i, "Apple A19", 1900000],
  [/(apple|chip)\s*A18\s*Pro\b/i, "Apple A18 Pro", 1700000], [/(apple|chip)\s*A18\b/i, "Apple A18", 1600000],
  [/(apple|chip)\s*A17\s*Pro\b/i, "Apple A17 Pro", 1500000], [/(apple|chip)\s*A16\b|A16\s*bionic/i, "Apple A16 Bionic", 1400000],
  [/(apple|chip)\s*A15\b|A15\s*bionic/i, "Apple A15 Bionic", 1300000], [/(apple|chip)\s*A14\b|A14\s*bionic/i, "Apple A14 Bionic", 1100000],
  [/(apple|chip)\s*A13\b|A13\s*bionic/i, "Apple A13 Bionic", 950000], [/(apple|chip)\s*A12\b|A12\s*bionic/i, "Apple A12 Bionic", 750000],
  // Qualcomm Snapdragon
  [/snapdragon\s*8\s*elite/i, "Snapdragon 8 Elite", 2700000], [/snapdragon\s*8\s*(s\s*)?gen\s*4/i, "Snapdragon 8 Gen 4", 2500000],
  [/snapdragon\s*8\s*s\s*gen\s*3/i, "Snapdragon 8s Gen 3", 1500000], [/snapdragon\s*8\s*gen\s*3/i, "Snapdragon 8 Gen 3", 2000000],
  [/snapdragon\s*8\s*gen\s*2/i, "Snapdragon 8 Gen 2", 1500000], [/snapdragon\s*8\s*\+\s*gen\s*1/i, "Snapdragon 8+ Gen 1", 1300000],
  [/snapdragon\s*8\s*gen\s*1/i, "Snapdragon 8 Gen 1", 1100000], [/snapdragon\s*888/i, "Snapdragon 888", 1000000],
  [/snapdragon\s*8[67]\d/i, "Snapdragon 870", 900000],
  [/snapdragon\s*7\s*\+\s*gen\s*[23]/i, "Snapdragon 7+ Gen 2", 1100000], [/snapdragon\s*7\s*s\s*gen\s*3/i, "Snapdragon 7s Gen 3", 800000],
  [/snapdragon\s*7\s*gen\s*[34]/i, "Snapdragon 7 Gen 3", 850000], [/snapdragon\s*7\s*s\s*gen\s*2/i, "Snapdragon 7s Gen 2", 600000],
  [/snapdragon\s*7\s*gen\s*1/i, "Snapdragon 7 Gen 1", 600000], [/snapdragon\s*778/i, "Snapdragon 778G", 750000],
  [/snapdragon\s*7[56]\d/i, "Snapdragon 765G", 450000], [/snapdragon\s*73\d/i, "Snapdragon 732G", 400000], [/snapdragon\s*72\d/i, "Snapdragon 720G", 380000],
  [/snapdragon\s*6\s*s?\s*gen\s*[34]/i, "Snapdragon 6 Gen 3", 600000], [/snapdragon\s*6\s*gen\s*1/i, "Snapdragon 6 Gen 1", 550000],
  [/snapdragon\s*4\s*s?\s*gen\s*2/i, "Snapdragon 4 Gen 2", 450000], [/snapdragon\s*4\s*gen\s*1/i, "Snapdragon 4 Gen 1", 400000],
  [/snapdragon\s*695/i, "Snapdragon 695", 450000], [/snapdragon\s*68[05]/i, "Snapdragon 680", 290000], [/snapdragon\s*6[67]\d/i, "Snapdragon 662", 250000],
  // MediaTek Dimensity y Helio
  [/dimensity\s*94\d\d/i, "Dimensity 9400", 2600000], [/dimensity\s*93\d\d/i, "Dimensity 9300", 2100000], [/dimensity\s*92\d\d/i, "Dimensity 9200", 1400000],
  [/dimensity\s*84\d\d/i, "Dimensity 8400", 1600000], [/dimensity\s*83\d\d/i, "Dimensity 8300", 1400000], [/dimensity\s*8[12]\d\d/i, "Dimensity 8200", 1000000],
  [/dimensity\s*(8020|8050|1080|1200)/i, "Dimensity 8020", 560000], [/dimensity\s*7[34]\d\d/i, "Dimensity 7300", 700000],
  [/dimensity\s*7200/i, "Dimensity 7200", 750000], [/dimensity\s*70[5-9]\d/i, "Dimensity 7050", 550000], [/dimensity\s*70[0-4]\d/i, "Dimensity 7025", 430000],
  [/dimensity\s*6[34]\d\d/i, "Dimensity 6300", 420000], [/dimensity\s*6\d\d\d/i, "Dimensity 6100+", 400000],
  [/dimensity\s*9[0-2]0\b/i, "Dimensity 920", 500000], [/dimensity\s*8[01]0\b/i, "Dimensity 810", 400000], [/dimensity\s*7[0-2]0\b/i, "Dimensity 700", 370000],
  [/helio\s*g200/i, "Helio G200", 500000], [/helio\s*g100/i, "Helio G100", 450000], [/helio\s*g99/i, "Helio G99", 420000],
  [/helio\s*g9[56]/i, "Helio G96", 350000], [/helio\s*g9[01]/i, "Helio G91", 310000], [/helio\s*g8[0-9]/i, "Helio G85", 260000],
  [/helio\s*g[3-7]\d/i, "Helio G36", 150000], [/helio\s*[ap]\d\d/i, "Helio P35", 120000],
  // Samsung Exynos y Google Tensor
  [/exynos\s*2[45]\d\d/i, "Exynos 2400", 1700000], [/exynos\s*2200/i, "Exynos 2200", 1100000], [/exynos\s*1[56]80/i, "Exynos 1580", 750000],
  [/exynos\s*1480/i, "Exynos 1480", 700000], [/exynos\s*1380/i, "Exynos 1380", 560000], [/exynos\s*13[0-3]0/i, "Exynos 1330", 450000],
  [/exynos\s*12[0-9]0/i, "Exynos 1280", 420000], [/exynos\s*8\d\d\b/i, "Exynos 850", 200000],
  [/tensor\s*g[45]/i, "Google Tensor G4", 1100000], [/tensor\s*g3/i, "Google Tensor G3", 1000000],
  // Unisoc (solo si dice Unisoc o Tiger)
  [/(unisoc|tiger)\s*T8[2-9]0\b/i, "Unisoc T820", 550000], [/(unisoc|tiger)\s*T7[6-9]0\b/i, "Unisoc T760", 420000],
  [/(unisoc|tiger)\s*T7[0-5]\d\d\b/i, "Unisoc T7250", 260000], [/(unisoc|tiger)\s*T6\d\d\b/i, "Unisoc T606", 240000],
  [/(unisoc|tiger)\s*(SC\d+|T\d{3})\b/i, "Unisoc SC9863A", 120000],
];
// El nombre como lo escribe la tienda ("Helio G81 Ultra" → "Helio G81"), con la marca bien escrita
const MARCA = { snapdragon: "Snapdragon", dimensity: "Dimensity", helio: "Helio", exynos: "Exynos", tensor: "Google Tensor", unisoc: "Unisoc", tiger: "Unisoc", apple: "Apple", chip: "Apple" };
function lindo(txt, nombre) {
  const t = txt.replace(/\s+/g, " ").trim(), w = t.split(" ")[0].toLowerCase();
  if (!MARCA[w]) return nombre;
  return (MARCA[w] + " " + t.slice(w.length).trim().replace(/\bgen\b/i, "Gen").replace(/\bbionic\b/i, "Bionic").toUpperCase().replace(/GEN/g, "Gen").replace(/BIONIC/g, "Bionic").replace(/ELITE/g, "Elite").replace(/PRO\b/g, "Pro")).trim();
}
export function chipDe(texto) {
  const t = String(texto || "");
  for (const [re, nombre, puntos] of CHIPS) { const m = t.match(re); if (m) return { chip: lindo(m[0], nombre), antutu: puntos }; }
  return null;
}

// Modelos muy vendidos cuyo procesador es conocido y no depende de la versión. Lo que no está acá ni en la
// ficha de la tienda queda sin nivel de velocidad.
const MODELOS = [
  // iPhone (Apple publica el chip de cada modelo)
  [/iphone\s*17\s*pro/i, "A19 Pro"], [/iphone\s*(17|air)\b/i, "A19"], [/iphone\s*16\s*pro/i, "A18 Pro"], [/iphone\s*16/i, "A18"],
  [/iphone\s*15\s*pro/i, "A17 Pro"], [/iphone\s*15/i, "A16"], [/iphone\s*14\s*pro/i, "A16"], [/iphone\s*14/i, "A15 Bionic"],
  [/iphone\s*13/i, "A15 Bionic"], [/iphone\s*se.*(2022|3)/i, "A15 Bionic"], [/iphone\s*12/i, "A14 Bionic"], [/iphone\s*11/i, "A13 Bionic"],
  [/iphone\s*x[rs]/i, "A12 Bionic"],
  // Samsung Galaxy
  [/galaxy\s*s25/i, "Snapdragon 8 Elite"], [/galaxy\s*s24\s*fe/i, "Exynos 2400"], [/galaxy\s*s24/i, "Exynos 2400"], [/galaxy\s*s23/i, "Snapdragon 8 Gen 2"],
  [/galaxy\s*a56/i, "Exynos 1580"], [/galaxy\s*a55/i, "Exynos 1480"], [/galaxy\s*a3[56]\b/i, "Exynos 1380"], [/galaxy\s*a26/i, "Exynos 1380"],
  [/galaxy\s*a25/i, "Exynos 1280"], [/galaxy\s*a15\s*5g/i, "Dimensity 6100+"], [/galaxy\s*a1[56]\b(?!.*5g)/i, "Helio G99"],
  [/galaxy\s*a0[56]\b/i, "Helio G85"],
  // Xiaomi, Redmi y Poco
  [/redmi\s*note\s*14\s*pro\s*\+|redmi\s*note\s*14\s*pro\s*plus/i, "Snapdragon 7s Gen 3"], [/redmi\s*note\s*14\s*pro.*5g/i, "Dimensity 7300"],
  [/redmi\s*note\s*14\s*pro/i, "Helio G100"], [/redmi\s*note\s*14.*5g/i, "Dimensity 7025"], [/redmi\s*note\s*14\b/i, "Helio G99"],
  [/redmi\s*note\s*13\s*pro\s*\+/i, "Dimensity 7200"], [/redmi\s*note\s*13\s*pro.*5g/i, "Snapdragon 7s Gen 2"], [/redmi\s*note\s*13\s*pro/i, "Helio G99"],
  [/redmi\s*note\s*13.*5g/i, "Dimensity 6080"], [/redmi\s*note\s*13\b/i, "Snapdragon 685"],
  [/redmi\s*14c/i, "Helio G81"], [/redmi\s*13c/i, "Helio G85"],
  [/poco\s*x7\s*pro/i, "Dimensity 8400"], [/poco\s*x7\b/i, "Dimensity 7300"], [/poco\s*x6\s*pro/i, "Dimensity 8300"], [/poco\s*f6\b/i, "Snapdragon 8s Gen 3"],
  [/poco\s*m6\s*pro/i, "Helio G99"], [/poco\s*c[67]5/i, "Helio G85"],
  // Motorola
  [/moto(rola)?\s*g04|moto(rola)?\s*e14/i, "Unisoc T606"], [/moto(rola)?\s*g24/i, "Helio G85"], [/moto(rola)?\s*g(34|84)\b/i, "Snapdragon 695"],
  [/moto(rola)?\s*g54/i, "Dimensity 7020"], [/moto(rola)?\s*g85/i, "Snapdragon 6s Gen 3"], [/moto(rola)?\s*g75/i, "Snapdragon 6 Gen 3"],
  [/moto(rola)?\s*g55/i, "Dimensity 7025"], [/moto(rola)?\s*g35/i, "Unisoc T760"], [/moto(rola)?\s*g(05|15)\b/i, "Helio G81"],
  [/edge\s*50\s*fusion/i, "Snapdragon 7s Gen 2"],
  // Honor y Realme
  [/honor\s*x6b/i, "Helio G85"], [/honor\s*x[78]b/i, "Snapdragon 680"], [/honor\s*x9b/i, "Snapdragon 6 Gen 1"],
  [/realme\s*c6[13]/i, "Unisoc T612"], [/realme\s*c67/i, "Snapdragon 685"], [/realme\s*note\s*50/i, "Unisoc T612"],
];
const chipModelo = (nombre) => { const m = MODELOS.find(([re]) => re.test(String(nombre || ""))); return m ? chipDe(/^A1\d/.test(m[1]) ? "Apple " + m[1] : m[1]) : null; };

// Ficha corta para la ventana: RAM y memoria en GB, cámara principal en MP, procesador y nivel 1-5
const gb = (s) => { const m = String(s || "").match(/(\d+)\s*(GB|TB)/i); return m ? Number(m[1]) * (/tb/i.test(m[2]) ? 1024 : 1) : null; };
// iPhone: Apple no pone la RAM en el nombre; RAM y cámara principal publicadas por Apple para cada modelo
const IPHONE = [[/iphone\s*17\s*pro/i, 12, 48], [/iphone\s*air/i, 12, 48], [/iphone\s*17/i, 8, 48], [/iphone\s*16\s*pro/i, 8, 48], [/iphone\s*16e/i, 8, 48],
  [/iphone\s*16/i, 8, 48], [/iphone\s*15\s*pro/i, 8, 48], [/iphone\s*15/i, 6, 48], [/iphone\s*14\s*pro/i, 6, 48], [/iphone\s*14/i, 6, 12],
  [/iphone\s*13\s*pro/i, 6, 12], [/iphone\s*13/i, 4, 12], [/iphone\s*12\s*pro/i, 6, 12], [/iphone\s*12/i, 4, 12], [/iphone\s*11\s*pro/i, 4, 12], [/iphone\s*11/i, 4, 12]];
export function fichaCelular(nombre, descripcion = "") {
  const d = datosDelNombre(nombre);
  let ram = gb(d.ram), alm = gb(d.almacenamiento);
  const ip = IPHONE.find(([re]) => re.test(String(nombre || "")));
  if (ip && !ram) ram = ip[1];
  if (ip && !d.camara) d.camara = ip[2] + " MP";
  const txt = String(descripcion || "");
  if (!ram) { const m = txt.match(/memoria\s*ram:?\s*(\d{1,2})\s*GB/i); if (m) ram = Number(m[1]); }
  if (!alm) { const m = txt.match(/almacenamiento:?\s*(\d{2,4})\s*(GB|TB)/i); if (m) alm = gb(m[1] + m[2]); }
  let cam = d.camara ? Math.max(...d.camara.split("+").map((x) => parseInt(x, 10) || 0)) : null;
  if (!cam) { const m = txt.match(/c[aá]mara[^\n:]*:\s*[^\n]*?(\d{2,3})\s*MP/i); if (m) cam = Number(m[1]); }
  // Procesador: la línea "Procesador:" de la ficha, después todo el texto, después el nombre, después la tabla de modelos
  const linea = (txt.match(/procesador[^\n:]*:\s*([^\n]+)/i) || [])[1] || "";
  const c = chipDe(linea) || chipDe(txt) || chipDe(nombre) || chipModelo(nombre);
  // Batería en mAh: del nombre o de la ficha ("Batería: 5000 mAh")
  const mb = (String(nombre || "") + "\n" + txt).match(/(\d[\d.]{3,5})\s*mAh/i);
  const bat = mb ? Number(mb[1].replace(/\./g, "")) : null;
  return { ram: ram || null, alm: alm || null, cam: cam || null, chip: c ? c.chip : null, nivel: c ? nivelDe(c.antutu) : null,
    antutu: c ? c.antutu : null, bat: bat >= 1000 && bat <= 20000 ? bat : null, p: linea.trim().slice(0, 60) || null };
}

// ---------- Fichas guardadas (KV "fichas.json") ----------
// Cada pasada lee la ficha de la tienda de origen de unos pocos celulares nuevos (Tío y Mega publican el procesador);
// los demás se arman con el nombre. Se guarda solo lo corto: RAM, memoria, cámara, procesador y nivel.
import { descripcionCelular, esCelular } from "./desccelulares.js";
const VIDA_FICHA = 15 * 864e5;
export async function pasoFichas(env, items, fetchFn = fetch, porPasada = 12) {
  const fichas = JSON.parse((await env.CATALOGO.get("fichas.json")) || "{}");
  const ahora = Date.now(), cel = items.filter(esCelular);
  const vigentes = new Set(cel.map((x) => String(x.id)));
  let cambios = 0, leidas = 0;
  for (const id of Object.keys(fichas)) if (!vigentes.has(id)) { delete fichas[id]; cambios++; }
  for (const it of cel) {
    const f = fichas[it.id];
    if (f && ahora - f.t < VIDA_FICHA && f.n === it.n && "p" in f) continue;
    const conTienda = it.t === "tio" || it.t === "mega";
    if (conTienda && leidas >= porPasada) continue;
    let d = "";
    if (conTienda) { leidas++; d = (await descripcionCelular(it, fetchFn)).d; }
    fichas[it.id] = { ...fichaCelular(it.n, d), n: it.n, t: ahora };
    cambios++;
  }
  if (cambios) await env.CATALOGO.put("fichas.json", JSON.stringify(fichas));
  return { celulares: cel.length, fichas: Object.keys(fichas).length, leidas, cambios };
}
// Lo que lee la ventana de la tienda (datos públicos del celular, sin costos ni proveedor)
export async function datosIdeal(env, items) {
  const fichas = JSON.parse((await env.CATALOGO.get("fichas.json")) || "{}");
  const out = {};
  for (const it of items.filter(esCelular)) {
    const f = fichas[it.id] && fichas[it.id].n === it.n ? fichas[it.id] : fichaCelular(it.n);
    out[it.id] = [f.ram, f.alm, f.cam, f.nivel, f.chip, f.antutu ?? null, f.bat ?? null];
  }
  return out;
}
