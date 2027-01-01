// ============================================================
//  TIENDAS NUEVAS (dic. 2026): catálogos enteros que se leen solos
// ============================================================
//  A diferencia de productos.js (una página por producto), estas tiendas se leen por
//  LISTADOS: cada consulta trae de 24 a 100 productos con precio. Así entran miles de
//  productos sin pasarse de las ~50 consultas por corrida del plan gratis de Cloudflare.
//
//  Cómo funciona:
//  - LISTADOS tiene cada categoría de cada tienda y hasta cuántas páginas tiene.
//  - En cada corrida se leen las páginas más viejas primero (CONFIG.tiendas.paginasPorCorrida…).
//  - Un producto se publica solo si su página se leyó en las últimas 6 horas, tiene stock,
//    pasa los filtros (perfumes de alta gama y no árabes, paquete chico, notebooks con teclado
//    en español) y su precio sale de la misma fórmula que el resto de la tienda.
//  - Si un producto deja de aparecer en su tienda, a las 6 horas sale solo de la web.
//  - El cliente nunca ve el nombre de la tienda: el código es un número de 8 cifras.
import { CONFIG } from "./config.js";
import { precioDeVenta, precioCelular, precioNotebook, esNotebook, redondear, gestionDe, fIva, gananciaLimpia, conTope } from "./motor.js";
import { aplicarCerebro, claveDe, codigosDe } from "./cerebro.js";

const UA = "Mozilla/5.0 (compatible; TuCentroDeCompras-precios/1.0)";

// Cada tienda tiene un dígito: el código que ve el cliente es dígito × 10.000.000 + código de la tienda.
export const TIENDAS_NUEVAS = {
  // Cellshop: apagada el 20/12/2026 (bloquea la lectura con 403 desde el 13/12; Gerardo pidió darla de baja).
  cellshop:   { digito: 2, nombre: "Cellshop", web: "cellshop.com.py", apagada: true },
  shopping:   { digito: 3, nombre: "Shopping China", web: "shoppingchina.com.py" },
  sax:        { digito: 4, nombre: "SAX Department Store", web: "saxdepartment.com" },
  atlantico:  { digito: 5, nombre: "Atlántico Shop", web: "atlanticoshop.com.py" },
  elegancia:  { digito: 6, nombre: "Elegancia Company", web: "eleganciacompany.com" },
  mega:       { digito: 7, nombre: "Mega Eletrônicos", web: "megaeletronicos.com" },
  // Tío Iphonero (Asunción, no CDE): WooCommerce; se lee su API pública de la tienda (JSON, 100 por página)
  tio:        { digito: 1, nombre: "Tío Iphonero", web: "tioiphonero.com.py" },
};
const porDigito = Object.fromEntries(Object.entries(TIENDAS_NUEVAS).map(([t, v]) => [v.digito, t]));
export const tiendaDeId = (id) => porDigito[Math.floor(Number(id) / 1e7)] || null;

// cat: categoría de la tienda TCC ("auto" = se decide por el nombre). paginas: tope (si una página
// viene vacía, las siguientes no se leen hasta que esa vuelva a traer productos).
const CS = (cat, id, paginas) => ({ tienda: "cellshop", cat, paginas, url: (n) => "https://cellshop.com.py/graphql?query=" + encodeURIComponent(
  `{products(filter:{category_id:{eq:"${id}"}},pageSize:100,currentPage:${n}){items{sku name stock_status small_image{url} price_range{minimum_price{final_price{value currency}}}}}}`) });
const SC = (cat, ruta, paginas) => ({ tienda: "shopping", cat, paginas, url: (n) => `https://www.shoppingchina.com.py/${ruta}${n > 1 ? "?page=" + n : ""}` });
const SX = (cat, ruta, paginas) => ({ tienda: "sax", cat, paginas, url: (n) => `https://www.saxdepartment.com/${ruta}${n > 1 ? "?page=" + n : ""}` });
const AT = (cat, ruta, paginas) => ({ tienda: "atlantico", cat, paginas, url: (n) => `https://atlanticoshop.com.py/${ruta}${ruta.includes("?") ? "&" : "?"}limit=100&page=${n}` });
// Mega: 45 productos por página. Sin "order_by": su robots.txt pide no usar el orden por precio.
const MG = (cat, ruta, paginas) => ({ tienda: "mega", cat, paginas, url: (n) => `https://megaeletronicos.com/producto/categoria/${ruta}${n > 1 ? "?page=" + n : ""}` });
// Tío Iphonero: la categoría "celulares" incluye todas las marcas (iPhones nuevos y seminuevos también)
const TI = (cat, ruta, paginas) => ({ tienda: "tio", cat, paginas, url: (n) => `https://tioiphonero.com.py/wp-json/wc/store/v1/products?category=${ruta}&per_page=100&page=${n}` });
// Shopping China: búsqueda por modelo (para los productos elegidos uno por uno)
const SQ = (cat, consulta, paginas) => ({ tienda: "shopping", cat, paginas, url: (n) => `https://www.shoppingchina.com.py/site/search?query=${encodeURIComponent(consulta)}${n > 1 ? "&page=" + n : ""}` });
const EL = (cat, menu, paginas) => ({ tienda: "elegancia", cat, paginas, url: (n) => `https://www.eleganciacompany.com/productos?menu_id=${menu}${n > 1 ? "&page=" + n : ""}` });

export const DEFINIDOS = {
  "cellshop|perfumes": CS("perfumes", 556, 33),
  "cellshop|skincare": CS("piel", 712, 9),
  "cellshop|vitaminas": CS("longevidad", 2476, 7),
  "cellshop|salud": CS("longevidad", 1675, 2),
  "cellshop|notebooks": CS("tecno", 526, 3),
  "cellshop|auriculares": CS("audio", 355, 4),
  // Mega: sección "Electrodomésticos" (pedido de Gerardo, 21/12/2026: freidoras, licuadoras, pavas… y variedad).
  // Se compra de a una unidad. "electro-sel" = de esa categoría entran solo los aparatos (secadores, afeitadoras…).
  "mega|cocina": MG("electro", "cocina/303", 9),
  "mega|casa": MG("electro", "casa/301", 3),
  "mega|climatizacion": MG("electro", "climatizacao/302", 3),
  "mega|cuidado-personal": MG("electro-sel", "saude-beleza/4", 10),
  "mega|herramientas": MG("electro", "ferramentas/803", 2),
  "mega|iluminacion": MG("electro", "iluminacao/801", 3),
  "mega|linternas": MG("electro", "lanternas/802", 2),
  "shopping|perfumeria": SC("perfumes", "perfumeria", 140),
  // Salud (pedido de Gerardo, 01/01/2027): "Vitaminas & medicamentos" y "Suplementos deportivos" de Shopping China.
  // "salud-auto" = la subcategoría se decide por el nombre (clasificarSalud). Lo que va con receta no entra.
  "shopping|vitaminas": SC("salud-auto", "salud-y-belleza/vitaminas-and-medicamentos", 24),
  "shopping|suplementos": SC("salud-auto", "salud-y-belleza/suplementos-deportivos", 12),
  // Tecnología y accesorios de celular (pedido de Gerardo, 01/01/2027: "está un poco vacía la parte de tecnología")
  "shopping|acc-celulares": SC("acc-cel", "electronicos/accesorios-para-celulares", 40),
  "shopping|auriculares": SC("audio", "electronicos/auriculares", 15),
  "shopping|speaker": SC("audio", "electronicos/speaker", 10),
  "shopping|smart-watch": SC("tecno", "electronicos/smart-watch", 10),
  "shopping|acc-notebook": SC("tecno", "informatica/accesorios-p-notebook", 15),
  "shopping|acc-tablet": SC("tecno", "informatica/accesorios-p-tablet", 10),
  "shopping|almacenamiento": SC("tecno", "informatica/almacenamientos", 10),
  "shopping|mouses": SC("tecno", "informatica/mouses", 8),
  "shopping|teclados": SC("tecno", "informatica/teclados", 8),
  "shopping|perifericos": SC("tecno", "informatica/perifericos-externos", 10),
  "shopping|redes": SC("tecno", "informatica/redes-networking", 10),
  "shopping|webcams": SC("tecno", "informatica/webcams", 4),
  "shopping|insumos-impresora": SC("tecno", "informatica/insumos-para-impresoras", 10),
  "shopping|gamer": SC("gamer", "informatica/gamer", 15),
  "sax|perfumes-y-cosmeticos": SX("auto", "categorias/perfumes-and-cosmeticos", 26),
  "atlantico|perfumes": AT("perfumes", "perfumes", 8),
  "atlantico|skincare": AT("piel", "index.php?route=product/category&path=200", 10),
  "atlantico|salud-y-belleza": AT("piel", "index.php?route=product/category&path=101", 10),
  "atlantico|informatica": AT("tecno", "informatica", 15),
  "atlantico|notebooks": AT("tecno", "computadora-notebook", 5),
  "elegancia|perfumes": EL("perfumes", "perfumes", 60),
  "elegancia|nicho": EL("perfumes", "nicho", 40),
  "elegancia|cosmeticos": EL("piel", "cosmeticos", 30),
  "elegancia|maquillaje": EL("piel", "maquillaje", 30),
  // Celulares: todos. Al armar el catálogo se reparten en tres secciones (ver seccionCelular)
  "mega|celulares": MG("celular", "celular/110101", 17),
  "tio|celulares": TI("celular-todo", "celulares", 3),
  // Elegidos uno por uno (ver ELEGIDOS): se busca cada modelo en su tienda.
  "shopping|elegido-tv-audisat-32": SQ("elegido", "AD-32Q", 1),
  "shopping|elegido-tv-hye-32": SQ("elegido", "HYE32ATHW", 1),
  "shopping|elegido-tv-ecopower-55": SQ("elegido", "Ep-Tv55", 1),
  "shopping|elegido-freidora-coby-8l": SQ("elegido", "CY-AIRF-8LDH", 1),
};

// ---------- Productos elegidos uno por uno (pedido de Gerardo, 29/12/2026) ----------
// Televisores y electrodomésticos que la tienda no lee enteros (son grandes) pero que convienen:
// se publican a costo + 20 % + gestión, solo si el precio queda por debajo de la referencia de
// Bristol, Tupi o Inverfin ("tope", precio contado leído el 29/12/2026) y la venta deja 100.000 Gs
// o más (CONFIG.elegidos). Si el costo sube y deja de cumplir, el producto sale solo de la web.
export const ELEGIDOS = {
  "shopping:1051792": { k: "tv", tope: 869000 },        // TV Smart Audisat AD-32Q 32" — Bristol: Tokyo 32" 869.000
  "shopping:1103780": { k: "tv", tope: 869000 },        // Smart TV HYE HYE32ATHW 32" — Bristol: Tokyo 32" 869.000
  "shopping:808660": { k: "tv", tope: 2380000 },        // Ecopower EP-TV55 55" — Tupi: Jam 55" 4K 2.380.000
  "shopping:1015665": { k: "electro", tope: 749000 },   // Freidora Coby 8 L negra — Inverfin: Fama 8 L 749.000
};
const elegidoDe = (t, ref) => ELEGIDOS[t + ":" + ref] || null;
export function precioElegido(costo, tienda) {
  const E = CONFIG.elegidos || {};
  return conTope(redondear(costo * (1 + (E.margen ?? 0.2) * fIva())) + gestionDe(costo, tienda), costo);
}
// null = no se publica (más caro que la referencia o deja menos de la ganancia mínima)
export function precioElegidoValido(it) {
  const e = elegidoDe(it.t, it.r); if (!e) return null;
  const precio = precioElegido(it.c, it.t);
  if (!(precio < e.tope)) return null;
  if (gananciaLimpia(precio, it.c) < ((CONFIG.elegidos || {}).gananciaMinima ?? 100000)) return null;
  return precio;
}

// ---------- Filtros ----------
// Perfumes: solo marcas de diseñador o de nicho (alta gama), nunca marcas árabes.
const ALTA_GAMA = new RegExp("\\b(" + [
  "chanel", "dior", "guerlain", "herm[eè]s", "yves saint laurent", "ysl", "saint laurent", "giorgio armani", "armani", "prada", "versace",
  "carolina herrera", "paco rabanne", "rabanne", "jean paul gaultier", "gaultier", "givenchy", "lanc[oô]me", "tom ford", "creed", "montblanc", "mont blanc",
  "burberry", "hugo boss", "boss", "dolce ?(&|and|e) ?gabbana", "d&g", "valentino", "gucci", "bvlgari", "bulgari", "calvin klein", "ralph lauren",
  "azzaro", "kenzo", "issey miyake", "narciso rodriguez", "mugler", "thierry mugler", "chlo[eé]", "marc jacobs", "ferragamo", "salvatore ferragamo",
  "tiffany", "cartier", "boucheron", "van cleef", "mancera", "montale", "juliette has a gun", "byredo", "le labo", "maison margiela", "margiela",
  "kilian", "xerjoff", "parfums de marly", "de marly", "initio", "nishane", "roja", "penhaligon'?s", "jo malone", "acqua di parma", "diptyque",
  "frederic malle", "maison francis kurkdjian", "kurkdjian", "mfk", "louis vuitton", "loewe", "celine", "bottega veneta", "jimmy choo", "lacoste",
  "coach", "michael kors", "moschino", "elie saab", "zadig", "viktor ?(&|and) ?rolf", "estee lauder", "est[ée]e lauder", "clinique", "dsquared2?",
  "emporio armani", "nina ricci", "cacharel", "chopard", "dunhill", "trussardi", "escada",
  "atkinsons", "clive christian", "memo paris", "ex nihilo", "carner", "vilhelm", "essential parfums",
].join("|") + ")\\b", "i");
// Nunca entran (marcas árabes o de Medio Oriente, y lo que no es un perfume sellado)
const ARABES = /\b(arab|[aá]rabe|dubai|lattafa|armaf|afnan|rasasi|al ?haramain|alhambra|maison alhambra|al ?wataniah|bidaya|arabiyat|orientica|french avenue|fragrance world|spirit of dubai|ard al|zaafaran|swiss arabian|ajmal|nabeel|zimaya|paris corner|pendora|emir|khadlaj|amouage|asdaaf|al ?rehab|arabian oud|al qurashi|gulf orchid|al maghribi|riiffs|ameerat|maison asrar|anfas|ahlam|sahari|oud al|al ?faris|surrati|hamidi|nusuk|ra'?ed)\b/i;
const NO_SELLADO = /\b(tester|probador|decant|sin caja|sin tapa|muestra|amostra|vial)\b/i;
// Paquete chico: nada grande ni pesado (además de CONFIG.productosGrandes)
const GRANDE = new RegExp([CONFIG.productosGrandes, "monitor|impresora|multifunci[oó]n|gabinete|silla|escritorio|no ?break|\\bups\\b|proyector|torre|rack|all ?in ?one|desktop|cpu\\b"].filter(Boolean).join("|"), "i");
const NOTEBOOK = /\b(notebook|laptop|ultrabook|chromebook|macbook)\b/i;
const TECLADO_ES = /espa[nñ]ol|teclado (en )?esp|\besp\b|\(es\)|spanish|latam|teclado latino/i;
const ACCESORIO_NB = /\b(mochila|malet[ií]n|estuche|funda|cargador|fuente|bater[ií]a|soporte|base|mesa|cooler|sleeve|bolso)\b/i;
const ANTEOJOS = /\b(anteojo|lente|gafas|[oó]culos|sunglass|armaz[oó]n|rb\d|vo\d|th\d|sl \d)/i;
const ES_PERFUME = /\b(perfume|parfum|eau de|edp|edt|edc|cologne|colonia|fragancia|body splash|splash|extrait)\b/i;
const ES_CELULAR = /^\s*(celular|smartphone|tel[eé]fono (celular|m[oó]vil))\b/i;
const ACCESORIO_CEL = /\b(capinha|capa|funda|estuche|pel[ií]cula|vidrio|cabo|cable|carregador|cargador|suporte|soporte|mochila|adaptador|fone|auricular)\b/i;
const ES_AUDIO = /\b(auricular|aud[ií]fono|headphone|headset|earbud|earphone|airpods|buds|parlante|speaker)\b/i;

// Electrodomésticos (Mega): en Paraguay la corriente es de 220 V, así que lo que es solo de 110/127 V no entra.
// Tampoco lo grande (heladeras, lavarropas, aire acondicionado, hornos grandes, ventiladores de pie).
const SOLO_110 = /\b(1[12]\d)(\s*[-–\/a]\s*1[23]\d)?\s*(v|volts?)\b/i, ANDA_220 = /\b(220|230|240)\s*(v|volts?|-|~)|bivolt|bi-?volt/i;
const ELECTRO_GRANDE = /\b(ar condicionado|aire acondicionado|split|heladera|refrigerador|frigobar|frigobares|lavarropas?|lavadora|secadora de ropa|lava ?(vajillas?|lou[cç]a)|lavavajillas?|m[aá]quina de lavar|hidrolavadora|bebedero|bebedouro|purificador de agua|bomba de agua|bomba d.[aá]gua|fog[aã]o|cocina a gas|campana extractora|climatizador)\b|ventilador\s.*\b(de pie|coluna|columna|torre|pedestal)\b/i;
const HORNO_GRANDE = /\b(horno|forno)\b.*?\b([2-9]\d|\d{3})\s*(l|lts?|litros?)\b/i;
const APARATO_PERSONAL = /\b(secador|plancha|alisador|alisadora|modelador|modeladora|rizador|ondulador|cepillo (secador|alisador|el[eé]ctrico|modelador|de dientes el[eé]ctrico)|escova|cepillo dental el|afeitadora|barbeador|rasuradora|m[aá]quina de (cortar|afeitar|corte)|cortadora de (pelo|cabello)|corta ?pelo|recortador|trimmer|aparador|depiladora|depilador|balanza|bal[aã]n[cç]a|irrigador|masajeador|massageador|pistola de masaje|tensi[oó]metro|term[oó]metro|ox[ií]metro|nebulizador)\b/i;
function clasificarElectro(n, c) {
  if (SOLO_110.test(n) && !ANDA_220.test(n)) return null;
  if (ELECTRO_GRANDE.test(n) || HORNO_GRANDE.test(n)) return null;
  if (c === "electro-sel" && !APARATO_PERSONAL.test(n)) return null;
  return "electro";
}

// Salud (01/01/2027): "Todo lo que sea ingerible tiene que ir en salud" y nunca mezclado con tecnología.
// Subcategorías por el nombre, porque la tienda no las separa. Medicamentos (con o sin receta) no entran:
// solo vitaminas, minerales y suplementos.
const MEDICAMENTO = /\b(ibuprofen|paracetamol|acetaminof|diclofenac|naproxen|dipiron|aspirin|[aá]cido acetilsalic|amoxicil|azitromic|ciproflox|antibi[oó]tic|omeprazol|pantoprazol|ranitid|loratad|cetiriz|desloratad|fexofenad|sildenafil|tadalafil|viagra|cialis|minoxidil|finasterid|dexametas|prednis|betametas|metformin|losartan|enalapril|atorvastat|ketorolac|tramadol|clonazep|alprazol|diazep|orlistat|domperid|loperamid|simeticon|antiacid|antigripal|analg[eé]sic|jarabe para la tos|descongestion|ung[uü]ento|pomada)/i;
const NO_INGERIBLE = /\b(aceite esencial|essential oil|pure essential|difusor|crema|lo[cç]i[oó]n|serum|s[eé]rum|shampoo|champ[uú]|gel (de|para)|roll ?on|spray nasal|parche|term[oó]metro|tensi[oó]metro|shaker|botella|vaso|toalla|guante|cintur[oó]n|faja|rodillera|mu[nñ]equera)\b/i;
// Por para qué sirve (pedido de Gerardo, 01/01/2027: "biotina es para el cabello y las uñas... vitamina C es para la defensa").
const SALUD_PARA = [
  ["vit-ninos", /\b(kids?|ni[nñ]os?|ni[nñ]as?|infantil|children|child|junior|toddler|beb[eé]s?)\b/i],
  ["peso", /(quemador|burner|garcinia|\bcla\b|termog[eé]n|thermo|keto|carnitin|adelgaz|saciedad|detox|chitosan|quitosano)/i],
  ["suplementos", /(whey|prote[ií]n|creatin|\bbcaa|glutamin|pre.?entreno|pre.?workout|amino|ornithin|arginin|\bmass\b|gainer|beta.?alanin|hydration|hidrataci[oó]n|electrol|isolate|case[ií]n|\bbarra|\bbar\b|muffin|cookie|galleta|\bhmb\b|citrulin)/i],
  ["mujer", /(prenatal|embaraz|pregnan|women|mujer|femin|menopaus|cranberry|ar[aá]ndano|\bhierro\b|\biron\b|[aá]cido f[oó]lico|folic|\bcycle\b)/i],
  ["vit-hombre", /(\bmen'?s\b|\bman\b|hombre|masculin|pr[oó]stat|saw palmetto|testoster|tongkat|\bmaca\b|horny goat)/i],
  ["huesos", /(articula|joint|glucosam|condroit|\bmsm\b|cart[ií]lag|tipo ii|type ii|\buc-?ii\b|calci|osteo|hueso|\bbone|\bk2\b|c[uú]rcuma|turmeric|curcumin)/i],
  ["cabello-unas", /(biotin|keratin|hair|cabello|u[nñ]as|nails|\bskin\b|\bpiel\b|col[aá]gen|collagen|hialur|hyaluron)/i],
  ["sueno", /(melaton|ashwagand|5-htp|sleep|sue[nñ]o|valerian|theanin|teanin|\bcalm|magnesi|\bgaba\b|tript[oó]f|tryptoph|passiflor|stress|estr[eé]s)/i],
  ["digestion", /(probi[oó]tic|prebi[oó]tic|acidophilus|digest|fibra|fiber|psyllium|enzim|enzym|vinegar|vinagre|\baloe|colon|ginger|jengibre|gases|papaya)/i],
  ["corazon", /(omega|fish oil|aceite de pescado|krill|coq ?10|\bq10|ubiquin|colester|cholester|heart|coraz|\bajo\b|garlic|beet|remolacha|nattokin)/i],
  ["memoria", /(ginkgo|memor|focus|\bbrain|cerebr|lion'?s mane|melena de le[oó]n|fosfatidil|phosphatidyl|nootrop|luteina|lutein|\bojos\b|\beye)/i],
  ["defensas", /(vitamin[a]? c\b|\bc-?1000|\bzinc|\bzn\b|equin[aá]c|echinac|prop[oó]leo|propolis|elderberry|sa[uú]co|immun|inmun|defens|vitamin[a]? d3?\b|\bd3\b|quercetin|\bselen)/i],
  ["energia", /(complejo b|b-?complex|\bb-?12\b|\bb6\b|ginseng|energ|guaran|\bnad\b|nmn|resveratrol|spirulina|espirulina|moringa|chlorella|clorela|cafe[ií]na|caffeine|shilajit)/i],
  ["multi", /(multi|one a day|centrum|a-z|a to z)/i],
];
export function clasificarSalud(n) {
  if (MEDICAMENTO.test(n) || NO_INGERIBLE.test(n)) return null;
  for (const [c, re] of SALUD_PARA) if (re.test(n)) return c;
  return "longevidad";
}

// Decide la categoría final y si el producto entra (null = no entra)
export function clasificar(nombre, cat) {
  const n = String(nombre || "");
  if (!n || ARABES.test(n) || NO_SELLADO.test(n) || GRANDE.test(n)) return null;
  let c = cat;
  if (c === "celular") return ES_CELULAR.test(n) && !ACCESORIO_CEL.test(n) ? "celulares" : null;
  if (c === "electro" || c === "electro-sel") return clasificarElectro(n, c);
  if (c === "salud-auto") return clasificarSalud(n);
  if (c === "celular-todo") return /^\s*(funda|estuche|cargador|cable|vidrio|pel[ií]cula|auricular|capa)\b/i.test(n) ? null : "celulares";
  if (c === "auto") {
    if (ANTEOJOS.test(n)) return null;
    c = ES_PERFUME.test(n) ? "perfumes" : "piel";
  }
  if (c === "perfumes") return ALTA_GAMA.test(n) ? "perfumes" : null;
  if (NOTEBOOK.test(n) && !ACCESORIO_NB.test(n) && !TECLADO_ES.test(n)) return null;
  if ((c === "tecno" || c === "audio") && ES_AUDIO.test(n)) return "audio";
  if (c === "piel" && ES_PERFUME.test(n) && !/\b(crema|lo[cç][aã]o|loci[oó]n|gel|jab[oó]n|shampoo|desodorante)\b/i.test(n)) return ALTA_GAMA.test(n) ? "perfumes" : null;
  return c;
}

// ---------- Lectura de HTML ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", Ntilde: "Ñ", ccedil: "ç", atilde: "ã", otilde: "õ", ecirc: "ê", ocirc: "ô", acirc: "â", uuml: "ü", reg: "®", trade: "™" };
export const decodificar = (s) => String(s || "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n] ?? ENT[n.toLowerCase()] ?? m);
const limpio = (s) => decodificar(s).replace(/\s+/g, " ").trim();
const attr = (tag, nombre) => { const m = tag.match(new RegExp(`\\s${nombre}\\s*=\\s*(["'])(.*?)\\1`, "is")); return m ? decodificar(m[2]).trim() : ""; };

// Recorre el HTML y junta, por producto, todo lo que aparece desde su link hasta el link del
// producto siguiente: textos de sus links, "alt" y "src" de sus fotos y el texto suelto (precio, stock).
// refDe(url) devuelve el código del producto si el link es de un producto, o null.
export function tarjetas(html, base, refDe) {
  const sinCodigo = String(html || "").replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const orden = [], porRef = {};
  let actual = null, ancla = null;
  const re = /<a\b[^>]*>|<\/a\s*>|<img\b[^>]*>|<[^>]+>|[^<]+/gi;
  let m;
  while ((m = re.exec(sinCodigo))) {
    const t = m[0];
    if (/^<a\b/i.test(t)) {
      if (ancla) actual.anclas.push(limpio(ancla.texto));
      let abs = null;
      try { abs = new URL(attr(t, "href"), base).toString(); } catch {}
      const ref = abs ? refDe(abs) : null;
      if (ref) {
        if (!porRef[ref]) { porRef[ref] = { ref, url: abs, anclas: [], alts: [], fotos: [], texto: "" }; orden.push(ref); }
        actual = porRef[ref]; ancla = { texto: "" };
      } else { actual = null; ancla = null; }
    } else if (/^<\/a/i.test(t)) {
      if (ancla && actual) actual.anclas.push(limpio(ancla.texto));
      ancla = null;
    } else if (/^<img\b/i.test(t)) {
      if (!actual) continue;
      const alt = attr(t, "alt"); if (alt) actual.alts.push(alt);
      const src = [attr(t, "data-src"), attr(t, "data-lazy-src"), attr(t, "data-original"), (attr(t, "srcset") || attr(t, "data-srcset")).split(/\s/)[0], attr(t, "src")]
        .find((u) => u && !/^data:/.test(u) && !/placeholder|loading|blank\.|spacer/i.test(u));
      if (src) try { actual.fotos.push(new URL(src, base).toString()); } catch {}
    } else if (t[0] !== "<") {
      if (actual) actual.texto += " " + t;
      if (ancla) ancla.texto += " " + t;
    }
  }
  return orden.map((r) => ({ ...porRef[r], texto: limpio(porRef[r].texto) }));
}

const numGs = (s) => Number(String(s).replace(/\D/g, "")) || 0;
const numUsd = (s) => { const t = String(s).replace(/\s/g, ""); return Number(/,\d{2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "")) || 0; };
// Dólar del día que publica cada tienda (regla de Gerardo, 27/12/2026). Mega lo muestra arriba: "Guaraní 6,250".
// Si la página no lo trae, se usa CONFIG.cotizacionUSD.
export function cotizacionDe(html) {
  const txt = String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const m = txt.match(/Guaran[ií]\s*[:=]?\s*(?:Gs\.?|₲)?\s*(\d{1,2}[.,]\d{3})(?!\d)/i) || txt.match(/\$\s*1[.,]00\s*[=:]?\s*(?:Gs\.?|₲)\s*(\d{1,2}[.,]\d{3})(?![\d.,])/) || txt.match(/cota[cç][aã]o[^0-9]{0,40}(\d{1,2}[.,]\d{3})(?!\d)/i) || txt.match(/cotizaci[oó]n[^0-9]{0,40}(\d{1,2}[.,]\d{3})(?!\d)/i);
  const n = m ? Number(m[1].replace(/[.,]/g, "")) : 0;
  return n >= 4000 && n <= 12000 ? n : 0;
}
const usdAGs = (usd, cot) => Math.round(usd * (cot || CONFIG.cotizacionUSD || 6500));
// Nombre: el "alt" de la foto si lo tiene (suele ser el nombre completo); si no, el texto más largo del link.
const mejorNombre = (t, cortar) => {
  const ok = (s) => s.length > 3 && !/^(ver|veja|comprar|agregar|añadir)/i.test(s) && !/\.\.\.$|…$/.test(s);
  const largo = (l) => l.map((s) => limpio(cortar ? s.split(cortar)[0] : s)).filter(ok).sort((a, b) => b.length - a.length)[0];
  return largo(t.alts) || largo(t.anclas) || "";
};
// Precio final entre varios: el último que no sea una cuota (las cuotas son mucho más bajas que el precio)
const precioFinal = (lista) => { const max = Math.max(0, ...lista); return lista.filter((x) => x >= max * 0.4).at(-1) || 0; };
// Precio anterior que la tienda muestra tachado (oferta de la tienda): el mayor de la tarjeta, si supera al final
const precioAntes = (lista) => { const f = precioFinal(lista), max = Math.max(0, ...lista); return max > f ? max : 0; };
const sinRepetir = (s) => { const w = s.split(" "); const h = w.length / 2; return w.length % 2 === 0 && w.slice(0, h).join(" ") === w.slice(h).join(" ") ? w.slice(0, h).join(" ") : s; };

// Mega publica en portugués: los colores y algunas palabras se pasan al castellano para el cliente.
const PT_ES = { preto: "Negro", preta: "Negra", branco: "Blanco", branca: "Blanca", cinza: "Gris", roxo: "Morado", dourado: "Dorado", prata: "Plata", vermelho: "Rojo", "com": "con", "sem": "sin" };
const castellano = (s) => String(s || "").replace(/\b(preto|preta|branco|branca|cinza|roxo|dourado|prata|vermelho|com|sem)\b/gi, (w) => PT_ES[w.toLowerCase()] || w);
// Electrodomésticos y cuidado personal: Mega los nombra en portugués ("Jarra Elétrica", "Fritadeira"…).
// Se pasan las palabras del tipo de producto al castellano de acá (pava, freidora, licuadora…). Marcas y modelos quedan igual.
const PT_ES_FRASES = [
  [/\bjarra el[eé]trica\b/gi, "Pava Eléctrica"], [/\bfritadeira el[eé]trica\b/gi, "Freidora Eléctrica"], [/\bfritadeira\b/gi, "Freidora"],
  [/\bliquidificador(es)?\b/gi, "Licuadora"], [/\bsanduicheira\b/gi, "Sandwichera"], [/\bbatedeira\b/gi, "Batidora"],
  [/\bcafeteira\b/gi, "Cafetera"], [/\btorradeira\b/gi, "Tostadora"], [/\bfogareiro el[eé]trico\b/gi, "Anafe Eléctrico"],
  [/\bmini processador\b/gi, "Mini Procesadora"], [/\bprocessador\b/gi, "Procesadora"], [/\bespremedor\b/gi, "Exprimidor"], [/\bextrator de suco\b/gi, "Extractor de Jugo"],
  [/\bferro de passar\b/gi, "Plancha"], [/\bpassadeira a vapor\b/gi, "Vaporizador de Ropa"], [/\brob[oô] aspirador\b/gi, "Robot Aspiradora"],
  [/\baspirador de p[oó]\b/gi, "Aspiradora"], [/\baspirador\b/gi, "Aspiradora"], [/\bsecador de cabelo\b/gi, "Secador de Pelo"],
  [/\bprancha alisadora\b/gi, "Planchita Alisadora"], [/\bprancha\b/gi, "Planchita"], [/\bbarbeador\b/gi, "Afeitadora"], [/\baparador de pelos\b/gi, "Recortadora"],
  [/\bescova de dentes el[eé]trica\b/gi, "Cepillo de Dientes Eléctrico"], [/\bescova\b/gi, "Cepillo"], [/\bbalan[cç]a\b/gi, "Balanza"],
  [/\bmassageador\b/gi, "Masajeador"], [/\bumidificador\b/gi, "Humidificador"], [/\baquecedor\b/gi, "Calefactor"], [/\blanterna\b/gi, "Linterna"],
  [/\bkit de chaves de precis[aã]o\b/gi, "Kit de Destornilladores de Precisión"], [/\bparafusadeira\b/gi, "Atornillador"], [/\bferramentas\b/gi, "Herramientas"],
  [/\bpanela el[eé]trica\b/gi, "Olla Eléctrica"], [/\bpanela de press[aã]o\b/gi, "Olla a Presión"], [/\bpipoqueira\b/gi, "Pochoclera"],
  [/\bm[aá]quina de gelo\b/gi, "Máquina de Hielo"], [/\bm[aá]quina de sorvete\b/gi, "Máquina de Helado"], [/\bomeleteira\b/gi, "Omeletera"],
  [/\bmoedor de caf[eé]\b/gi, "Molinillo de Café"], [/\bmoedor\b/gi, "Molinillo"], [/\bchurrasqueira el[eé]trica\b/gi, "Parrilla Eléctrica"],
  [/\bforno el[eé]trico\b/gi, "Horno Eléctrico"], [/\bl[aâ]mpada\b/gi, "Lámpara"], [/\brecarreg[aá]vel\b/gi, "Recargable"], [/\bpe[cç]as\b/gi, "Piezas"],
  [/\bel[eé]trica\b/gi, "Eléctrica"], [/\bel[eé]trico\b/gi, "Eléctrico"], [/\blitros\b/gi, "litros"],
  [/\bpretas\b/gi, "Negras"], [/\bpretos\b/gi, "Negros"], [/\bazul\b/gi, "Azul"], [/\bverde\b/gi, "Verde"], [/\brosa\b/gi, "Rosa"], [/\bamarelo\b/gi, "Amarillo"], [/\blaranja\b/gi, "Naranja"],
];
export const nombreElectro = (s) => PT_ES_FRASES.reduce((t, [re, es]) => t.replace(re, es), String(s || ""));

// Cada lector devuelve [{ref, nombre, costo (Gs), stock, foto, url}]
export const LECTORES = {
  async cellshop(r) {
    const j = await r.json();
    if (j.errors && !j.data?.products) throw new Error("Cellshop: " + (j.errors[0]?.message || "error"));
    return (j.data?.products?.items || []).map((p) => {
      const v = p.price_range?.minimum_price?.final_price || {};
      return {
        ref: String(p.sku || ""), nombre: limpio(p.name), costo: v.currency === "PYG" ? Math.round(v.value) : v.currency === "USD" ? usdAGs(v.value) : 0,
        stock: p.stock_status === "IN_STOCK", foto: (p.small_image?.url || "").split("?")[0] || null,
        url: "https://cellshop.com.py/catalogsearch/result/?q=" + encodeURIComponent(p.sku || ""),
      };
    });
  },
  // Shopping China: tarjeta entera dentro del link; "Gs. 358.000 Gs. 257.000" → vale el último (precio con descuento)
  async shopping(r, base) {
    return tarjetas(await r.text(), base, (u) => (u.match(/shoppingchina\.com\.py\/producto\/[^?#]*-(\d+)\/?(?:[?#]|$)/) || [])[1] || null).map((t) => {
      const enLink = t.anclas.join(" "), donde = /Gs\.?\s*\d/i.test(enLink) ? enLink : t.texto;
      const precios = [...donde.matchAll(/Gs\.?\s*([\d.]+)/gi)].map((x) => numGs(x[1])).filter(Boolean);
      const nombre = sinRepetir(limpio(mejorNombre(t, /Gs\.?\s*\d/i).replace(/-?\d+\s?%/g, " ")));
      return { ref: t.ref, nombre, costo: precioFinal(precios), antes: precioAntes(precios), stock: !/agotado|sin stock/i.test(t.texto), foto: t.fotos[0] || null, url: t.url };
    });
  },
  // SAX: "Chanel PERFUME CHANEL ALLURE … US$ 147.84 SKU: 2082035"
  async sax(r, base) {
    const html = await r.text(), cot = cotizacionDe(html);
    return tarjetas(html, base, (u) => (u.match(/saxdepartment\.com\/produto\/([^/?#]+)/) || [])[1] || null).map((t) => {
      const sku = (t.texto.match(/SKU:?\s*(\d+)/i) || [])[1];
      const usd = (t.texto.match(/US\$\s*([\d.,]+)/) || [])[1];
      return { ref: sku || "", nombre: mejorNombre(t, /US\$/), costo: usd ? usdAGs(numUsd(usd), cot) : 0, stock: !/agotado|esgotado|sin stock|indispon/i.test(t.texto), foto: t.fotos[0] || null, url: t.url };
    });
  },
  // Atlántico Shop (OpenCart): "$15.40 Ex Imp: $14.00" → vale el primero (con impuestos)
  async atlantico(r, base) {
    const html = await r.text(), cot = cotizacionDe(html);
    return tarjetas(html, base, (u) => (u.match(/atlanticoshop\.com\.py\/.*[?&]product_id=(\d+)/) || [])[1] || null).map((t) => {
      const usd = (t.texto.replace(/Ex\.?\s*(Imp|impuestos)[^$]*\$\s*[\d.,]+/gi, " ").match(/\$\s*([\d.,]+)/) || [])[1];
      return { ref: t.ref, nombre: mejorNombre(t), costo: usd ? usdAGs(numUsd(usd), cot) : 0, stock: !/agotado|sin stock|fuera de stock|no disponible/i.test(t.texto), foto: t.fotos[0] || null,
        url: "https://atlanticoshop.com.py/index.php?route=product/product&product_id=" + t.ref };
    });
  },
  // Mega: la tarjeta entera es un link a /producto/<código>/…: "Em estoque Cód: 1690309 Celular … U$ 102,00 U$ 99,90 R$ 587,41 -2%"
  // → vale el último precio en dólares (el de oferta). La web aclara que sus precios no incluyen IVA: se suma al costo.
  async mega(r, base) {
    const html = await r.text(), cot = cotizacionDe(html);
    return tarjetas(html, base, (u) => (u.match(/megaeletronicos\.com\/producto\/(\d+)\//) || [])[1] || null).map((t) => {
      const usd = [...t.texto.matchAll(/U\$\s*([\d.,]+)/g)].map((x) => numUsd(x[1])).filter(Boolean);
      const costo = usd.length ? Math.round(usdAGs(precioFinal(usd), cot) * (1 + (CONFIG.iva || 0))) : 0;
      const antes = usd.length && precioAntes(usd) ? Math.round(usdAGs(precioAntes(usd), cot) * (1 + (CONFIG.iva || 0))) : 0;
      return { ref: t.ref, nombre: castellano(nombreElectro(mejorNombre(t, /U\$|R\$/))), costo, antes,
        stock: !!costo && !/esgotado|agotado|sem estoque|sin stock|indispon/i.test(t.texto), foto: t.fotos[0] || null, url: t.url };
    });
  },
  // Tío Iphonero (API de WooCommerce): precio de contado/transferencia en guaraníes, stock real
  async tio(r) {
    const lista = await r.json();
    if (!Array.isArray(lista)) throw new Error("Tío Iphonero: respuesta inesperada");
    return lista.map((p) => {
      const pr = p.prices || {}, div = 10 ** (Number(pr.currency_minor_unit) || 0);
      const gs = pr.currency_code === "PYG" ? Math.round(Number(pr.price) / div) : pr.currency_code === "USD" ? usdAGs(Number(pr.price) / div) : 0;
      const reg = pr.currency_code === "PYG" ? Math.round(Number(pr.regular_price) / div) : pr.currency_code === "USD" ? usdAGs(Number(pr.regular_price) / div) : 0;
      const img = (p.images || [])[0] || {};
      return { ref: String(p.id || ""), nombre: limpio(String(p.name || "").replace(/<[^>]+>/g, " ")).replace(/\s+[–-]\s+(Nuevo|Seminuevo|Outlet)\s*$/i, " ($1)"),
        costo: gs, antes: p.on_sale && reg > gs ? reg : 0, stock: p.is_in_stock !== false && p.is_purchasable !== false, foto: img.src || img.thumbnail || null, url: p.permalink || "" };
    });
  },
  // Elegancia: "US$ 30.00 SIN IVA" (se suma el IVA al costo) o "No Disponible"
  async elegancia(r, base) {
    const html = await r.text(), cot = cotizacionDe(html);
    return tarjetas(html, base, (u) => (u.match(/eleganciacompany\.com\/productos\/[^/?#]+\/(\d+)/) || [])[1] || null).map((t) => {
      const usd = (t.texto.match(/US\$\s*([\d.,]+)/) || [])[1];
      const sinIva = /sin iva/i.test(t.texto);
      return { ref: t.ref, nombre: mejorNombre(t), costo: usd ? Math.round(usdAGs(numUsd(usd), cot) * (sinIva ? 1 + (CONFIG.iva || 0) : 1)) : 0,
        stock: !!usd && !/no disponible|indisponible|agotado/i.test(t.texto), foto: t.fotos[0] || null, url: t.url };
    });
  },
};

// Solo se leen las tiendas que no están apagadas.
export const LISTADOS = Object.fromEntries(Object.entries(DEFINIDOS).filter(([k]) => !TIENDAS_NUEVAS[k.split("|")[0]]?.apagada));

// Lee una página de un listado y devuelve los productos que entran a la tienda.
export async function leerListado(fetchFn, clave, n) {
  const L = DEFINIDOS[clave]; if (!L) throw new Error("listado desconocido " + clave);
  const url = L.url(n);
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
  let r;
  // redirect "manual": si una web redirige en círculo, Cloudflare cuenta cada salto como un pedido
  // y se acaba el cupo de la corrida (≈50). Así cada página gasta un solo pedido y el error dice adónde manda.
  try { r = await fetchFn(url, { signal: ctl.signal, redirect: "manual", headers: { "User-Agent": UA, Accept: L.tienda === "cellshop" || L.tienda === "tio" ? "application/json" : "text/html", "Accept-Language": "es-PY,es;q=0.9" } }); }
  finally { clearTimeout(tm); }
  if (r.status >= 300 && r.status < 400) {
    const destino = r.headers?.get?.("location") || "";
    throw new Error(`${TIENDAS_NUEVAS[L.tienda].nombre} redirige (${r.status}) a ${destino.replace(/[?#].*/, "").slice(0, 70)}`);
  }
  if (!r.ok) throw new Error(`${TIENDAS_NUEVAS[L.tienda].nombre} respondió ${r.status}`);
  const crudos = await LECTORES[L.tienda](r, url);
  const T = TIENDAS_NUEVAS[L.tienda];
  const items = [];
  for (const p of crudos) {
    const num = Number(p.ref);
    if (!p.ref || !/^\d+$/.test(p.ref) || num >= 1e7) continue;
    const cat = L.cat === "elegido" ? elegidoDe(L.tienda, p.ref)?.k || null : clasificar(p.nombre, L.cat);
    if (!cat || !p.stock || !(p.costo >= (CONFIG.precioMinimoProducto || 0))) continue;
    items.push({ id: T.digito * 1e7 + num, t: L.tienda, r: p.ref, n: p.nombre.slice(0, 140), k: cat, c: p.costo, ...(p.antes > p.costo ? { a: p.antes } : {}), f: p.foto ? String(p.foto).replace(/^https?:\/\/(www\.)?megaeletronicos\.com\/uploads\//, "https://resource.megaeletronicos.com/uploads/") : p.foto, u: p.url });
  }
  return { leidos: crudos.length, items };
}

// ---------- Rotación ----------
const VIGENCIA = () => (CONFIG.tiendas?.vigenciaHoras || 6) * 3600e3;

// Las páginas a leer, de la más vieja a la más nueva. Después de una página vacía no se sigue.
export function paginasPendientes(paginas, ahora = Date.now()) {
  const lista = [];
  for (const [clave, L] of Object.entries(LISTADOS)) {
    for (let n = 1; n <= L.paginas; n++) {
      const k = clave + "|" + n;
      // Se ordena por el último intento: una página que falla no se reintenta primero en cada corrida
      // (si no, una tienda caída frenaría la lectura de las demás).
      lista.push({ clave, n, k, ts: Math.max(paginas[k]?.ts || 0, paginas[k]?.intento || 0) });
      if (paginas[k]?.vacia) break;
    }
  }
  return lista.sort((a, b) => a.ts - b.ts || a.n - b.n);
}

export async function actualizarTiendas(env, fetchFn = fetch, cuantas = CONFIG.tiendas?.paginasPorCorrida || 6) {
  const estado = JSON.parse((await env.CATALOGO.get("tiendas")) || "{}");
  const paginas = estado.paginas || {};
  const ahora = Date.now();
  const tanda = paginasPendientes(paginas, ahora).slice(0, cuantas);
  const errores = [];
  for (const p of tanda) {
    try {
      const { leidos, items } = await leerListado(fetchFn, p.clave, p.n);
      paginas[p.k] = { ts: ahora, vacia: leidos === 0, items };
    } catch (e) {
      // Si la tienda no responde, la página queda como estaba (y sale de la web si pasan 6 horas).
      paginas[p.k] = { ...(paginas[p.k] || { items: [] }), ts: paginas[p.k]?.ts || 0, intento: ahora, error: String(e.message || e).slice(0, 120) };
      errores.push(p.k + ": " + paginas[p.k].error);
    }
  }
  // Páginas que ya no existen en LISTADOS: afuera
  for (const k of Object.keys(paginas)) if (!LISTADOS[k.split("|").slice(0, 2).join("|")]) delete paginas[k];
  const catalogo = catalogoTiendas(paginas, ahora);
  // Una sola escritura por corrida (límite gratis de Cloudflare: 1.000 por día en toda la cuenta).
  // El catálogo visible se arma al leerlo (leerCatalogoTiendas).
  await env.CATALOGO.put("tiendas", JSON.stringify({ paginas, corrida: { ts: ahora, leidas: tanda.length, errores: errores.length } }));
  return { leidas: tanda.length, errores, visibles: catalogo.items.length, resumen: catalogo.resumen };
}

// Estado público y anónimo (sin nombres ni webs de las tiendas: el cliente nunca debe saber quién provee).
// Sirve para ver desde afuera si la lectura anda: /tiendas-estado
export async function estadoAnonimo(env, ahora = Date.now()) {
  const crudo = await env.CATALOGO.get("tiendas");
  if (!crudo) return { guardado: false };
  const { paginas = {}, corrida = null } = JSON.parse(crudo);
  const tapar = (t) => Object.values(TIENDAS_NUEVAS).reduce((x, v) => x.split(v.nombre).join("tienda " + v.digito).split(v.web).join("web " + v.digito), String(t || ""));
  const cat = catalogoTiendas(paginas, ahora);
  const porTienda = {};
  for (const [t, r] of Object.entries(cat.resumen)) porTienda[TIENDAS_NUEVAS[t].digito] = r;
  // Los errores más recientes primero (los viejos pueden ser de un problema ya arreglado)
  const errores = Object.values(paginas).filter((p) => p.error).sort((a, b) => (b.intento || 0) - (a.intento || 0)).slice(0, 5).map((p) => tapar(p.error));
  return { guardado: true, corrida: corrida && { ...corrida, hace: Math.round((ahora - corrida.ts) / 60000) + " min" }, paginas: Object.keys(paginas).length, visibles: cat.items.length, porTienda, errores };
}

// Catálogo de las tiendas nuevas para la web, armado desde lo guardado. Se recuerda mientras no cambie.
let memo = { crudo: null, catalogo: null };
export async function leerCatalogoTiendas(env, ahora = Date.now(), conCerebro = true) {
  const crudo = (await env.CATALOGO.get("tiendas")) || "{}";
  if (!conCerebro) return catalogoTiendas(JSON.parse(crudo).paginas || {}, ahora);
  const cerebro = (await env.CATALOGO.get("cerebro.json")) || "{}";
  // Mismo dato y menos de 10 minutos: se reusa (las páginas vencen a las 6 horas, el margen sobra).
  if (memo.crudo === crudo && memo.cerebro === cerebro && ahora - memo.ahora < 10 * 60e3) return memo.catalogo;
  const catalogo = catalogoTiendas(JSON.parse(crudo).paginas || {}, ahora, JSON.parse(cerebro).decisiones || null);
  memo = { crudo, cerebro, catalogo, ahora };
  return catalogo;
}

// Celulares en tres secciones (pedido de Gerardo, 19/12/2026): iPhone aparte; el resto según el precio
// que ve el cliente: hasta CONFIG.tiendas.topeCelular (1.000.000 inclusive) = "Celulares baratos", más = "celulares-mas".
export function seccionCelular(it, precio) {
  if (!["celulares", "iphone", "celulares-mas"].includes(it.k)) return it.k;
  if (/\biphone\b/i.test(it.n)) return "iphone";
  return precio <= (CONFIG.tiendas?.topeCelular || 1000000) ? "celulares" : "celulares-mas";
}

// Junta lo vigente (leído en las últimas 6 horas), sin repetir, con el precio de venta.
export function catalogoTiendas(paginas, ahora = Date.now(), cerebro = null) {
  const porId = new Map();
  const resumen = Object.fromEntries(Object.keys(TIENDAS_NUEVAS).filter((t) => !TIENDAS_NUEVAS[t].apagada).map((t) => [t, { productos: 0, paginasAlDia: 0, paginasViejas: 0, errores: 0 }]));
  for (const [k, p] of Object.entries(paginas)) {
    const t = k.split("|")[0]; const r = resumen[t]; if (!r) continue;
    if (p.error) r.errores++;
    if (!p.ts || ahora - p.ts > VIGENCIA()) { r.paginasViejas++; continue; }
    r.paginasAlDia++;
    for (const it of p.items || []) { const ya = porId.get(it.id); if (!ya || ya.ts < p.ts) porId.set(it.id, { ...it, ts: p.ts }); }
  }
  const items = [...porId.values()].map((it) => {
    // Oferta: solo si la tienda muestra un precio anterior; nuestro "antes" sale de la misma fórmula con ese precio
    const conAntes = (precio, f) => { const antes = it.a > it.c ? f(it.a) : 0; return antes >= precio * 1.03 ? antes : 0; };
    if (elegidoDe(it.t, it.r)) {
      const valido = precioElegidoValido(it); if (!valido) return null;
      const c = aplicarCerebro(it, valido, cerebro); if (c.sacar) return null;
      c.precio = conTope(c.precio, it.c);
      return { ...it, precio: c.precio, antes: conAntes(c.precio, (x) => precioElegido(x, it.t)) };
    }
    const esCel = ["celulares", "iphone", "celulares-mas"].includes(it.k);
    const nb = !esCel && esNotebook(it.n);
    const f = (c) => esCel ? precioCelular(c, it.t) : nb ? precioNotebook(c, it.t) : precioDeVenta(c, it.k, it.t, true);
    const formula = f(it.c);
    // Cerebro de precios (cerebro.js): con la competencia al lado, baja, sube o saca el producto
    const c = aplicarCerebro(it, formula, cerebro);
    if (c.sacar) return null;
    const precio = conTope(c.precio, it.c);   // el cerebro nunca pasa el tope de ganancia
    return { ...it, k: seccionCelular(it, precio), precio, antes: conAntes(precio, f) };
  }).filter(Boolean).sort((a, b) => a.id - b.id);
  const { quedan, duplicados } = sinDuplicados(items);
  for (const it of quedan) resumen[it.t].productos++;
  return { actualizado: new Date(ahora).toISOString(), items: quedan, resumen, duplicados };
}

// Mismo producto en dos tiendas (regla de Gerardo, 27/12/2026): se muestra una sola vez, el más barato.
// Mismo producto = celular con la misma marca, modelo, memoria y estado (nuevo o usado); lo demás, mismo código de modelo.
// Solo entre tiendas distintas: los colores y memorias de una misma tienda quedan todos.
export function sinDuplicados(items) {
  const CEL = ["celulares", "iphone", "celulares-mas"];
  // Perfumes y cosméticos no: "L.12.12" es la línea, no el producto (Silver Rose y Silver Grey son distintos)
  const CON_CODIGO = ["tv", "electro", "audio", "tecno", "consolas", "notebooks", "gamer", "hogar", "auto"];
  const claveDup = (it) => (CEL.includes(it.k) ? claveDe(it.n) : CON_CODIGO.includes(it.k) && codigosDe(it.n)[0] ? "cod|" + codigosDe(it.n)[0] : null);
  const grupos = new Map();
  for (const it of items) { const k = claveDup(it); if (k) (grupos.get(k) || grupos.set(k, []).get(k)).push(it); }
  const fuera = new Set();
  for (const g of grupos.values()) {
    if (new Set(g.map((x) => x.t)).size < 2) continue;
    const barato = g.reduce((a, b) => (b.precio < a.precio ? b : a));
    for (const x of g) if (x.t !== barato.t) fuera.add(x.id);
  }
  return { quedan: items.filter((x) => !fuera.has(x.id)), duplicados: items.filter((x) => fuera.has(x.id)).map((x) => ({ id: x.id, n: x.n, precio: x.precio, tienda: x.t })) };
}

// Filas para /kits.csv (mismas columnas que motor.js → aCSV), sin la cabecera
const celda = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function filasCSVTiendas(items, fotoDe = (it) => it.f || "") {
  return items.map((it) => { const fs = [].concat(fotoDe(it) || ""); return [it.id, "no", it.k, it.n, it.n, it.precio, "", fs[0] || "", fs[1] || "", fs[2] || "", fs[3] || "", "si", "producto", CONFIG.gestion?.minimoPedido || "", it.antes || ""].map(celda).join(","); }).join("\n") + (items.length ? "\n" : "");
}
