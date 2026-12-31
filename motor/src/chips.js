// ============================================================
//  "ENCONTRÁ TU CELULAR IDEAL": memoria, cámara y velocidad de cada celular
// ============================================================
//  Pedido de Gerardo (31/12/2026): ventana en TCC para que el cliente encuentre su celular por presupuesto,
//  RAM, velocidad (del 1 al 5, según el puntaje AnTuTu del procesador) y cámara.
//  Escala (Claude Doc "Filtros para buscar celulares en TCC"):
//    1 = menos de 300.000 · 2 = 300.000 a 499.999 · 3 = 500.000 a 799.999 · 4 = 800.000 a 1.199.999 · 5 = 1.200.000 o más
//  El procesador sale de la ficha de la tienda de origen (o del nombre). Si no se sabe, el celular queda sin nivel:
//  sin procesador conocido se estima (marcado "aprox.", pedido de Gerardo 31/12). Puntajes AnTuTu 11 por procesador.
import { datosDelNombre } from "./desccelulares.js";

export const nivelDe = (p) => (p == null ? null : p >= 1200000 ? 5 : p >= 800000 ? 4 : p >= 500000 ? 3 : p >= 300000 ? 2 : 1);

// [expresión sobre el texto del procesador, nombre lindo, puntaje AnTuTu 11]
// Puntajes: NanoReview, "Smartphone Processors Ranking" (columna AnTuTu 11), leído el 31/12/2026:
//   https://nanoreview.net/en/soc-list/rating · Un procesador que no está ahí queda con puntaje null (sin nivel): nada se inventa.
// Orden: lo más específico primero ("8 Gen 3" antes que "8 Gen").
const CHIPS = [
  // Apple (con "Apple", "chip" o "Bionic" al lado: "Galaxy A15" no es un chip de Apple)
  [/(apple|chip)\s*A20\s*Pro\b/i, "Apple A20 Pro", 3434654],
  [/(apple|chip)\s*A19\s*Pro\b/i, "Apple A19 Pro", 2538751], [/(apple|chip)\s*A19\b/i, "Apple A19", 2156126],
  [/(apple|chip)\s*A18\s*Pro\b/i, "Apple A18 Pro", 1782199], [/(apple|chip)\s*A18\b/i, "Apple A18", 1972476],
  [/(apple|chip)\s*A17\s*Pro\b/i, "Apple A17 Pro", 1467470], [/(apple|chip)\s*A16\b|A16\s*bionic/i, "Apple A16 Bionic", 1626008],
  [/(apple|chip)\s*A15\b|A15\s*bionic/i, "Apple A15 Bionic", 1413275], [/(apple|chip)\s*A14\b|A14\s*bionic/i, "Apple A14 Bionic", 1326975],
  [/(apple|chip)\s*A13\b|A13\s*bionic/i, "Apple A13 Bionic", 1101851], [/(apple|chip)\s*A12\b|A12\s*bionic/i, "Apple A12 Bionic", 895627],
  // Qualcomm Snapdragon
  [/snapdragon\s*8\s*elite\s*gen\s*5/i, "Snapdragon 8 Elite Gen 5", 3950082], [/snapdragon\s*8\s*elite/i, "Snapdragon 8 Elite", 3126402],
  [/snapdragon\s*8\s*s\s*gen\s*4/i, "Snapdragon 8s Gen 4", 2314417], [/snapdragon\s*8\s*s\s*gen\s*3/i, "Snapdragon 8s Gen 3", 1797821],
  [/snapdragon\s*8\s*gen\s*3/i, "Snapdragon 8 Gen 3", 2345563], [/snapdragon\s*8\s*gen\s*2/i, "Snapdragon 8 Gen 2", 1757044],
  [/snapdragon\s*8\s*(\+|plus)\s*gen\s*1/i, "Snapdragon 8+ Gen 1", 1420808], [/snapdragon\s*8\s*gen\s*1/i, "Snapdragon 8 Gen 1", 1294871],
  [/snapdragon\s*888/i, "Snapdragon 888", 1135878], [/snapdragon\s*870/i, "Snapdragon 870", 1010069],
  [/snapdragon\s*7\s*(\+|plus)\s*gen\s*3/i, "Snapdragon 7+ Gen 3", 1660924], [/snapdragon\s*7\s*(\+|plus)\s*gen\s*2/i, "Snapdragon 7+ Gen 2", 1317007],
  [/snapdragon\s*7\s*s\s*gen\s*4/i, "Snapdragon 7s Gen 4", 1041898], [/snapdragon\s*7\s*gen\s*4/i, "Snapdragon 7 Gen 4", 1329936],
  [/snapdragon\s*7\s*s\s*gen\s*3/i, "Snapdragon 7s Gen 3", 1041899], [/snapdragon\s*7\s*gen\s*3/i, "Snapdragon 7 Gen 3", 1027925],
  [/snapdragon\s*7\s*s\s*gen\s*2/i, "Snapdragon 7s Gen 2", 798429], [/snapdragon\s*7\s*gen\s*1/i, "Snapdragon 7 Gen 1", 859516],
  [/snapdragon\s*778/i, "Snapdragon 778G", 783606], [/snapdragon\s*765/i, "Snapdragon 765G", 597974],
  [/snapdragon\s*732/i, "Snapdragon 732G", 531656], [/snapdragon\s*720/i, "Snapdragon 720G", 517460],
  [/snapdragon\s*6\s*gen\s*5/i, "Snapdragon 6 Gen 5", 1012134], [/snapdragon\s*6\s*s\s*gen\s*4/i, "Snapdragon 6s Gen 4", 829894],
  [/snapdragon\s*6\s*gen\s*4/i, "Snapdragon 6 Gen 4", 975254], [/snapdragon\s*6\s*s\s*gen\s*3/i, "Snapdragon 6s Gen 3", 617626],
  [/snapdragon\s*6\s*gen\s*3/i, "Snapdragon 6 Gen 3", 840353], [/snapdragon\s*6\s*gen\s*1/i, "Snapdragon 6 Gen 1", 737054],
  [/snapdragon\s*4\s*gen\s*5/i, "Snapdragon 4 Gen 5", 624021], [/snapdragon\s*4\s*gen\s*4/i, "Snapdragon 4 Gen 4", 593849],
  [/snapdragon\s*4\s*s\s*gen\s*2/i, "Snapdragon 4s Gen 2", 506757], [/snapdragon\s*4\s*gen\s*2/i, "Snapdragon 4 Gen 2", 568395],
  [/snapdragon\s*4\s*gen\s*1/i, "Snapdragon 4 Gen 1", 521686], [/snapdragon\s*695/i, "Snapdragon 695", 592015],
  [/snapdragon\s*685/i, "Snapdragon 685", 476175], [/snapdragon\s*680/i, "Snapdragon 680", 424216], [/snapdragon\s*662/i, "Snapdragon 662", 320666],
  // MediaTek Dimensity y Helio
  [/dimensity\s*9500/i, "Dimensity 9500", 3760662], [/dimensity\s*9400/i, "Dimensity 9400", 2825187], [/dimensity\s*9300/i, "Dimensity 9300", 2447714],
  [/dimensity\s*9200/i, "Dimensity 9200", 1755232], [/dimensity\s*8500/i, "Dimensity 8500", 2120347], [/dimensity\s*8400/i, "Dimensity 8400", 1948428],
  [/dimensity\s*8350/i, "Dimensity 8350", 1724757], [/dimensity\s*8300/i, "Dimensity 8300", 1604305], [/dimensity\s*8200/i, "Dimensity 8200", 1240821],
  [/dimensity\s*8100/i, "Dimensity 8100", 1092605], [/dimensity\s*8020/i, "Dimensity 8020", 981459],
  [/dimensity\s*7400/i, "Dimensity 7400", 953150], [/dimensity\s*7300/i, "Dimensity 7300", 879714], [/dimensity\s*7200/i, "Dimensity 7200", 971424],
  [/dimensity\s*7100/i, "Dimensity 7100", 785352], [/dimensity\s*7060/i, "Dimensity 7060", 693978], [/dimensity\s*7050/i, "Dimensity 7050", 806012],
  [/dimensity\s*7030/i, "Dimensity 7030", 765130], [/dimensity\s*7025/i, "Dimensity 7025", 668462], [/dimensity\s*7020/i, "Dimensity 7020", 644203],
  [/dimensity\s*6400/i, "Dimensity 6400", 581041], [/dimensity\s*6300/i, "Dimensity 6300", 528398], [/dimensity\s*6100/i, "Dimensity 6100+", 513809],
  [/dimensity\s*6080/i, "Dimensity 6080", 573460], [/dimensity\s*6020/i, "Dimensity 6020", 530583],
  [/dimensity\s*920\b/i, "Dimensity 920", 750481], [/dimensity\s*810\b/i, "Dimensity 810", 569913], [/dimensity\s*700\b/i, "Dimensity 700", 515647],
  [/helio\s*g200/i, "Helio G200", 603568], [/helio\s*g100/i, "Helio G100", 575630], [/helio\s*g99/i, "Helio G99", 554590],
  [/helio\s*g96/i, "Helio G96", 493222], [/helio\s*g95/i, "Helio G95", 535127], [/helio\s*g91/i, "Helio G91", 354158],
  [/helio\s*g88/i, "Helio G88", 365001], [/helio\s*g85/i, "Helio G85", 348562], [/helio\s*g81/i, "Helio G81", 358608],
  [/helio\s*g80/i, "Helio G80", 318039], [/helio\s*g37/i, "Helio G37", 215798], [/helio\s*g36/i, "Helio G36", 193858],
  [/helio\s*g35/i, "Helio G35", 200794], [/helio\s*p35/i, "Helio P35", 199111],
  // Samsung Exynos y Google Tensor
  [/exynos\s*2600/i, "Exynos 2600", 3161126], [/exynos\s*2500/i, "Exynos 2500", 2289696], [/exynos\s*2400/i, "Exynos 2400", 2046435],
  [/exynos\s*2200/i, "Exynos 2200", 1434169], [/exynos\s*1680/i, "Exynos 1680", 1390055], [/exynos\s*1580/i, "Exynos 1580", 1251512],
  [/exynos\s*1480/i, "Exynos 1480", 1021736], [/exynos\s*1380/i, "Exynos 1380", 767711], [/exynos\s*1330/i, "Exynos 1330", 607489],
  [/exynos\s*1280/i, "Exynos 1280", 615425], [/exynos\s*850\b/i, "Exynos 850", 234339],
  [/tensor\s*g6/i, "Google Tensor G6", 1924350], [/tensor\s*g5/i, "Google Tensor G5", 1549798], [/tensor\s*g4/i, "Google Tensor G4", 1519937], [/tensor\s*g3/i, "Google Tensor G3", 1409016],
  // Unisoc (solo si dice Unisoc o Tiger)
  [/(unisoc|tiger)\s*T8300\b/i, "Unisoc T8300", 639225], [/(unisoc|tiger)\s*T820\b/i, "Unisoc T820", 757199], [/(unisoc|tiger)\s*T760\b/i, "Unisoc T760", 628581],
  [/(unisoc|tiger)\s*T7300\b/i, "Unisoc T7300", 716230], [/(unisoc|tiger)\s*T7250\b/i, "Unisoc T7250", 358483], [/(unisoc|tiger)\s*T620\b/i, "Unisoc T620", 452545], [/(unisoc|tiger)\s*T616\b/i, "Unisoc T616", 390317],
  [/(unisoc|tiger)\s*T615\b/i, "Unisoc T615", 358483], [/(unisoc|tiger)\s*T612\b/i, "Unisoc T612", 342790], [/(unisoc|tiger)\s*T606\b/i, "Unisoc T606", 333647],
  [/(unisoc|tiger)\s*SC9863A/i, "Unisoc SC9863A", 153667],
  // Estimados (aprox.): sin puntaje AnTuTu 11 publicado. Se toma el AnTuTu 10 publicado (Kimovil, Garumax) × 1,16, que es la
  // diferencia entre AnTuTu 10 y 11 del mismo procesador T615/T7250 (308.467 → 358.483, Notebookcheck y NanoReview).
  [/(unisoc|tiger)\s*T7100\b/i, "Unisoc T7100", 300000, 1], [/(unisoc|tiger)\s*T310\b/i, "Unisoc T310", 220000, 1],
  [/asr\s*8662/i, "ASR8662", 273000, 1],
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
  for (const [re, nombre, puntos, aprox] of CHIPS) { const m = t.match(re); if (m) return { chip: lindo(m[0], nombre), antutu: puntos, ...(aprox ? { aprox: 1 } : {}) }; }
  return null;
}

// Modelos muy vendidos cuyo procesador es conocido y no depende de la versión. Lo que no está acá ni en la
// ficha de la tienda queda sin nivel de velocidad.
const MODELOS = [
  // iPhone (Apple publica el chip de cada modelo)
  [/iphone\s*18\s*pro/i, "A20 Pro"], [/iphone\s*air\b/i, "A19 Pro"], [/iphone\s*17\s*pro/i, "A19 Pro"], [/iphone\s*17/i, "A19"], [/iphone\s*16\s*pro/i, "A18 Pro"], [/iphone\s*16/i, "A18"],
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
  // Procesador publicado en GSMArena, la web de la marca o Kimovil (leído el 31/12/2026)
  [/hotwav\s*(x100\s*(se|mecha)|x26\s*ultra|a17\s*pro\s*max|a26\s*ultra|a18\s*pro\s*max)/i, "ASR8662"], [/hotwav\s*x100\s*gt/i, "Unisoc T620"],
  [/honor\s*x5c/i, "Helio G81"], [/honor\s*play\s*20\s*a/i, "Helio G81"], [/honor\s*play\s*20\s*c/i, "Unisoc T615"],
  [/itel\s*a100c/i, "Unisoc T7100"], [/itel\s*super\s*26\s*ultra/i, "Unisoc T7300"], [/blackview\s*wave\s*7c/i, "Unisoc T310"],
  [/ulefone\s*armor\s*26\s*ultra/i, "Dimensity 8020"], [/poco\s*c71/i, "Unisoc T7250"],
  [/fossibot\s*f116\s*pro/i, "Dimensity 7300"], [/fossibot\s*f106\s*plus/i, "Unisoc T615"],
];
const chipModelo = (nombre) => { const m = MODELOS.find(([re]) => re.test(String(nombre || ""))); return m ? chipDe(/^A[12]\d/.test(m[1]) ? "Apple " + m[1] : m[1]) : null; };


// Modelos con puntaje AnTuTu 11 publicado por NanoReview ("AnTuTu Benchmark 11 Rating", leído el 31/12/2026):
//   https://nanoreview.net/en/phone-list/antutu-rating · Va antes que el procesador porque es el puntaje del celular mismo.
//   Donde el modelo tiene versión 4G y 5G con otro procesador, el nombre de la tienda dice "5G" cuando es la 5G.
//   Galaxy S26 y S26+ tienen versión Exynos y Snapdragon: se toma la Exynos, que es el puntaje más bajo de los dos.
// [expresión sobre el nombre, puntaje, procesador]
const NO5G = "(?!.*\\b5g\\b)";
const r = (src) => new RegExp(src, "i");
const TELEFONOS = [
  // Xiaomi, Redmi y Poco
  [r("xiaomi\\s*18\\s*pro\\s*max"), 5001234, "Snapdragon 8 Elite Extreme Gen 6"], [r("xiaomi\\s*18\\s*pro\\b"), 4888150, "Snapdragon 8 Elite Gen 6"],
  [r("xiaomi\\s*17\\s*pro\\s*max"), 3998145, "Snapdragon 8 Elite Gen 5"], [r("xiaomi\\s*17\\s*ultra"), 3667711, "Snapdragon 8 Elite Gen 5"],
  [r("xiaomi\\s*17t\\s*pro"), 3323591, "Dimensity 9500"], [r("xiaomi\\s*17t\\b"), 2173332, "Dimensity 8500 Ultra"],
  [r("poco\\s*f9\\s*ultra"), 4165108, "Snapdragon 8 Elite Gen 5"], [r("poco\\s*f9\\s*pro"), 3228426, "Snapdragon 8 Elite Gen 5"],
  [r("poco\\s*f8\\s*ultra"), 3862914, "Snapdragon 8 Elite Gen 5"], [r("poco\\s*f8\\s*pro"), 3124552, "Snapdragon 8 Elite"],
  [r("poco\\s*x8\\s*pro\\s*max"), 3032039, "Dimensity 9500s"], [r("poco\\s*x8\\s*pro"), 2085754, "Dimensity 8500 Ultra"],
  [r("poco\\s*x8\\s*s\\b"), 1464882, "Snapdragon 7 Gen 4"], [r("poco\\s*x8\\b"), 889090, "Snapdragon 6s Gen 4"],
  [r("poco\\s*x7\\s*pro"), 1930851, "Dimensity 8400 Ultra"], [r("poco\\s*m8\\s*pro"), 1041898, "Snapdragon 7s Gen 4"],
  [r("poco\\s*m8\\b.*\\b5g\\b"), 859658, "Snapdragon 6 Gen 3"], [r("poco\\s*m7\\b(?!\\s*(pro|plus))" + NO5G), 482788, "Snapdragon 685"],
  [r("poco\\s*c85\\b.*\\b5g\\b"), 602813, "Dimensity 6300"], [r("poco\\s*c85\\b(?!x)"), 345034, "Helio G81 Ultra"],
  [r("poco\\s*c81\\s*pro"), 401382, "Unisoc T7250"],
  [r("redmi\\s*note\\s*17\\s*pro\\s*max"), 1007140, "Snapdragon 6 Gen 5"], [r("redmi\\s*note\\s*17\\s*pro"), 876983, "Snapdragon 6s Gen 4"],
  [r("redmi\\s*note\\s*17\\b.*\\b5g\\b"), 593849, "Snapdragon 4 Gen 4"], [r("redmi\\s*note\\s*17\\b"), 489938, "Snapdragon 6s 4G Gen 2"],
  [r("redmi\\s*note\\s*15\\s*pro\\s*(\\+|plus)"), 1024234, "Snapdragon 7s Gen 4"], [r("redmi\\s*note\\s*15\\s*pro\\b.*\\b5g\\b"), 927175, "Dimensity 7400 Ultra"],
  [r("redmi\\s*note\\s*15\\s*pro\\b"), 591254, "Helio G200 Ultra"], [r("redmi\\s*note\\s*15\\b.*\\b5g\\b"), 830765, "Snapdragon 6 Gen 3"],
  [r("redmi\\s*note\\s*15\\b"), 581234, "Helio G100 Ultra"], [r("redmi\\s*note\\s*14\\s*s\\b"), 581553, "Helio G99 Ultra"],
  [r("redmi\\s*17\\b.*\\b5g\\b"), 652054, "Snapdragon 4 Gen 5"], [r("redmi\\s*17\\b"), 365150, "Helio G91 Ultra"],
  [r("redmi\\s*15c\\b.*\\b5g\\b"), 556765, "Dimensity 6300"], [r("redmi\\s*15c\\b"), 361928, "Helio G81 Ultra"],
  [r("redmi\\s*15\\b.*\\b5g\\b"), 632934, "Snapdragon 6s Gen 3"], [r("redmi\\s*15\\b"), 504376, "Snapdragon 685"],
  [r("redmi\\s*a7\\s*pro\\b.*\\b5g\\b"), 646113, "Unisoc T8300"], [r("redmi\\s*a7\\s*pro\\b"), 341105, "Unisoc T7250"],
  // Samsung Galaxy
  [r("galaxy\\s*s26\\s*ultra"), 3939244, "Snapdragon 8 Elite Gen 5"], [r("galaxy\\s*s26\\s*fe"), 2345667, "Exynos 2500"],
  [r("galaxy\\s*s26\\s*(\\+|plus)"), 3119822, "Exynos 2600"], [r("galaxy\\s*s26\\b"), 3161830, "Exynos 2600"],
  [r("galaxy\\s*s25\\s*ultra"), 3128552, "Snapdragon 8 Elite"], [r("galaxy\\s*s25\\s*(\\+|plus)"), 3219688, "Snapdragon 8 Elite"],
  [r("galaxy\\s*s25\\b(?!\\s*(fe|edge))"), 2920032, "Snapdragon 8 Elite"],
  [r("(z\\s*)?fold\\s*8\\s*ultra"), 3453998, "Snapdragon 8 Elite Gen 5"], [r("(z\\s*)?fold\\s*8\\b"), 3382020, "Snapdragon 8 Elite Gen 5"],
  [r("(z\\s*)?flip\\s*8\\b"), 3187668, "Exynos 2600"], [r("(z\\s*)?fold\\s*6\\b"), 2456969, "Snapdragon 8 Gen 3"], [r("(z\\s*)?fold\\s*5\\b"), 1818396, "Snapdragon 8 Gen 2"],
  [r("galaxy\\s*a57\\b"), 1390055, "Exynos 1680"], [r("galaxy\\s*a37\\b"), 1064079, "Exynos 1480"], [r("galaxy\\s*a27\\b"), 903337, "Snapdragon 6 Gen 3"],
  [r("galaxy\\s*a18\\b" + NO5G), 608564, "Exynos 1610"],
  [r("galaxy\\s*a17\\b.*\\b5g\\b"), 632461, "Exynos 1330"], [r("galaxy\\s*a17\\b"), 526972, "Helio G99"],
  [r("galaxy\\s*a16\\b.*\\b5g\\b"), 576249, "Exynos 1330"], [r("galaxy\\s*a16\\b"), 524833, "Helio G99"],
  [r("galaxy\\s*a08\\b" + NO5G), 503026, "Helio G99"], [r("galaxy\\s*a07s\\b" + NO5G), 556902, "Helio G99 Plus"],
  [r("galaxy\\s*a06\\b.*\\b5g\\b"), 522288, "Dimensity 6300"], [r("galaxy\\s*a06\\b"), 338136, "Helio G85"],
  // Motorola
  [r("edge\\s*70\\s*fusi[oó]n"), 1149292, "Snapdragon 7s Gen 3"], [r("edge\\s*70\\b(?!\\s*(pro|max|neo|plus|fusi))"), 1368100, "Snapdragon 7 Gen 4"],
  [r("edge\\s*60\\s*fusion"), 899691, "Dimensity 7400"],
  [r("moto\\s*g86\\s*power"), 867154, "Dimensity 7300"], [r("moto\\s*g86\\b"), 885764, "Dimensity 7300"],
  [r("moto\\s*g77\\b"), 590471, "Dimensity 6400"], [r("moto\\s*g67\\s*power"), 848362, "Snapdragon 7s Gen 2"], [r("moto\\s*g67\\b"), 571355, "Dimensity 6300"],
  [r("moto\\s*g56\\b"), 693978, "Dimensity 7060"], [r("moto\\s*g47\\s*power"), 590471, "Dimensity 6300"], [r("moto\\s*g47\\b"), 596952, "Dimensity 6300"],
  [r("moto\\s*g37\\s*power"), 505018, "Dimensity 6300"], [r("moto\\s*g37\\b"), 596993, "Dimensity 6300"], [r("moto\\s*g35\\b"), 628581, "Unisoc T760"],
  [r("moto\\s*g17\\s*power"), 349240, "Helio G81 Extreme"], [r("moto\\s*g17\\b"), 335081, "Helio G81 Extreme"],
  [r("moto\\s*g06\\s*power"), 358608, "Helio G81 Extreme"], [r("moto\\s*g06\\b"), 353291, "Helio G81 Extreme"],
  // Realme (el P4 Lite RMX5377 tiene el mismo código de modelo que el C100i RMX5377)
  [r("realme\\s*gt\\s*8\\s*pro"), 4024736, "Snapdragon 8 Elite Gen 5"], [r("realme\\s*p4\\s*power"), 1047842, "Dimensity 7400 Ultra"],
  [r("realme\\s*c100x\\b"), 387619, "Unisoc T7250"], [r("realme\\s*c100i\\b|rmx5377"), 337881, "Unisoc T7250"],
  [r("realme\\s*c85\\s*pro"), 460559, "Snapdragon 685"], [r("realme\\s*c85\\b.*\\b5g\\b"), 522460, "Dimensity 6300"], [r("realme\\s*c85\\b"), 527116, "Snapdragon 685"],
  // Honor, Huawei e Infinix
  [r("honor\\s*magic\\s*8\\s*lite"), 994655, "Snapdragon 6 Gen 4"], [r("honor\\s*magic\\s*7\\s*lite"), 666287, "Snapdragon 6 Gen 1"],
  [r("honor\\s*x7d\\b"), 499100, "Snapdragon 685"], [r("pura\\s*80\\s*ultra"), 1395526, "Kirin 9020"],
  [r("infinix\\s*hot\\s*70\\b(?!\\s*pro)"), 571551, "Helio G100 Ultimate"],
];
const telefono = (nombre) => TELEFONOS.find(([re]) => re.test(String(nombre || "").replace(/\s+/g, " ")));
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
  const c0 = chipDe(linea) || chipDe(txt) || chipDe(nombre) || chipModelo(nombre), tl = telefono(nombre);
  // Puntaje del modelo (NanoReview) primero; si no, el del procesador
  const c = tl ? { chip: (c0 && c0.chip) || tl[2], antutu: tl[1] } : c0;
  // Batería en mAh: del nombre o de la ficha ("Batería: 5000 mAh")
  const mb = (String(nombre || "") + "\n" + txt).match(/(\d[\d.]{3,5})\s*mAh/i);
  const bat = mb ? Number(mb[1].replace(/\./g, "")) : null;
  return { ram: ram || null, alm: alm || null, cam: cam || null, chip: c ? c.chip : null, nivel: c ? nivelDe(c.antutu) : null,
    antutu: c ? c.antutu : null, aprox: c && c.aprox ? 1 : null, bat: bat >= 1000 && bat <= 20000 ? bat : null, p: linea.trim().slice(0, 60) || null };
}

// ---------- Fichas guardadas (KV "fichas.json") ----------
// Cada pasada lee la ficha de la tienda de origen de unos pocos celulares nuevos (Tío y Mega publican el procesador);
// los demás se arman con el nombre. Se guarda solo lo corto: RAM, memoria, cámara, procesador y nivel.
import { descripcionCelular, esCelular } from "./desccelulares.js";
const VIDA_FICHA = 15 * 864e5;
export async function pasoFichas(env, items, fetchFn = fetch, porPasada = 25) {
  const fichas = JSON.parse((await env.CATALOGO.get("fichas.json")) || "{}");
  const ahora = Date.now(), cel = items.filter(esCelular);
  const vigentes = new Set(cel.map((x) => String(x.id)));
  let cambios = 0, leidas = 0;
  for (const id of Object.keys(fichas)) if (!vigentes.has(id)) { delete fichas[id]; cambios++; }
  for (const it of cel) {
    const f = fichas[it.id];
    // Mega sin procesador se vuelve a leer una vez desde su web nueva (m4)
    const megaSinChip = it.t === "mega" && f && !f.chip && !f.m4;
    if (f && ahora - f.t < VIDA_FICHA && f.n === it.n && f.v === 2 && !megaSinChip) continue;
    const conTienda = it.t === "tio" || it.t === "mega";
    if (conTienda && leidas >= porPasada) continue;
    let d = "";
    if (conTienda) { leidas++; d = (await descripcionCelular(it, fetchFn)).d; }
    fichas[it.id] = { ...fichaCelular(it.n, d), n: it.n, t: ahora, v: 2, ...(it.t === "mega" ? { m4: 1 } : {}) };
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
    let f = fichas[it.id] && fichas[it.id].n === it.n && fichas[it.id].v === 2 ? fichas[it.id] : fichaCelular(it.n);
    // Sin puntaje guardado: se vuelve a buscar con las tablas de hoy (el procesador guardado, o el modelo por el nombre)
    if (f.antutu == null) {
      const c = (f.chip && chipDe(f.chip)) || null, g = fichaCelular(it.n);
      const nuevo = c && c.antutu ? c : g.antutu ? { chip: g.chip, antutu: g.antutu, aprox: g.aprox } : null;
      if (nuevo) f = { ...f, chip: f.chip || nuevo.chip, antutu: nuevo.antutu, aprox: nuevo.aprox || null, nivel: nivelDe(nuevo.antutu) };
    }
    out[it.id] = [f.ram, f.alm, f.cam, f.nivel, f.chip, f.antutu ?? null, f.bat ?? null, f.aprox ? 1 : 0];
  }
  // Pedido de Gerardo (31/12): ningún celular sin puntaje. Si no se sabe el procesador, se estima con los celulares
  // de la misma marca y la misma RAM; si no hay, con los de la misma RAM y precio parecido (±25%). Queda marcado "aprox.".
  // Un celular sin RAM en el nombre (teléfono básico, como el Nokia 110) no lleva puntaje.
  const lista = items.filter(esCelular), marca = (n) => String(n || "").replace(/^celular\s+/i, "").split(/\s+/)[0].toLowerCase();
  const conPuntaje = lista.filter((it) => out[it.id][5]);
  const prom = (xs) => xs.length ? Math.round(xs.reduce((a, b) => a + out[b.id][5], 0) / xs.length / 1000) * 1000 : null;
  // El mismo modelo en otro color o memoria lleva el mismo puntaje: se estima una vez por modelo, con su precio más bajo
  const base = (n) => String(n || "").replace(/^celular\s+/i, "").split(/\s+(dual|nfc|de)\s|\s\d+\s*\/|\s\(|\s-\s/i)[0].trim().toLowerCase();
  const grupos = {};
  for (const it of lista) { const x = out[it.id]; if (x[5] || !x[0]) continue; (grupos[base(it.n)] ||= []).push(it); }
  for (const g of Object.values(grupos)) {
    const ram = out[g[0].id][0], precio = Math.min(...g.map((it) => it.precio || Infinity)), m = marca(g[0].n);
    let est = prom(conPuntaje.filter((o) => marca(o.n) === m && out[o.id][0] === ram));
    if (!est && isFinite(precio)) est = prom(conPuntaje.filter((o) => out[o.id][0] === ram && o.precio && Math.abs(o.precio - precio) <= precio * 0.25));
    if (est) for (const it of g) { const x = out[it.id]; x[5] = est; x[3] = nivelDe(est); x[7] = 1; }
  }
  return out;
}
