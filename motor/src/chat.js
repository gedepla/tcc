// ============================================================
//  KARRITO: la mascota que responde a los clientes en la tienda
// ============================================================
//  POST /chat  { mensajes: [{ rol: "cliente" | "karrito", texto }], ciudad? }
//  → { texto, kits: [ids recomendados] }
//
//  Responde con Claude (Anthropic) si está cargado el secreto ANTHROPIC_API_KEY.
//  Si no hay clave, o Claude no responde, usa la IA de Cloudflare (binding AI).
//  Si ninguna responde, manda al cliente al WhatsApp.

const MODELO_CLAUDE = "claude-haiku-5-5";
const MODELO_CF = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const WHATSAPP = "0992 500 100";

const CATEGORIAS = {
  longevidad: "Vitaminas y minerales", audio: "Audio (auriculares, parlantes)", tv: "TV y streaming", auto: "Auto",
  movilidad: "Scooters, motos y bicis eléctricas", fitness: "Fitness (accesorios de gimnasio)", "fitness-tec": "Tecnología fitness (relojes, GPS, monitores cardíacos)", "acc-cel": "Accesorios de celular (cargadores, cables, fundas, protectores)", suplementos: "Proteínas y suplementos deportivos", defensas: "Defensas", "cabello-unas": "Cabello, piel y uñas", huesos: "Huesos y articulaciones", energia: "Energía y vitalidad", corazon: "Corazón y colesterol", digestion: "Digestión", sueno: "Sueño, estrés y relax", memoria: "Memoria y vista", mujer: "Mujer y embarazo", "vit-hombre": "Salud del hombre", peso: "Peso y control de azúcar", multi: "Multivitamínicos", "vit-ninos": "Niños", gym: "Hombre",
  piel: "Belleza y cuidado de la piel", cabello: "Cabello", perfumes: "Perfumes", tecno: "Tecnología", celulares: "Celulares baratos (hasta 1.000.000 Gs)", iphone: "iPhone", "celulares-mas": "Celulares de más de 1.000.000 Gs",
  hogar: "Hogar y tereré", electro: "Electrodomésticos (freidoras, licuadoras, pavas, planchas, secadores, aspiradoras)", mascotas: "Mascotas", bebe: "Bebé", regalos: "Regalos",
};
const CERCA = ["Ciudad del Este", "Presidente Franco", "Hernandarias", "Minga Guazú"];
const LEJOS = ["Asunción", "Luque", "San Lorenzo", "Capiatá", "Lambaré", "Fernando de la Mora", "Limpio", "Ñemby",
  "Mariano Roque Alonso", "Villa Elisa", "San Antonio", "Itauguá", "Areguá", "Ypacaraí", "Caacupé", "Encarnación",
  "Coronel Oviedo", "Caaguazú", "Villarrica", "Pedro Juan Caballero", "Concepción", "Salto del Guairá", "Santa Rita",
  "San Estanislao (Santaní)", "Curuguaty", "Pilar", "San Juan Bautista", "Paraguarí", "Ayolas", "San Pedro de Ycuamandiyú",
  "Hohenau", "Obligado", "Bella Vista", "Katueté", "Juan E. O'Leary", "Santa Rosa del Monday", "Los Cedrales", "Naranjal", "Filadelfia"];

const gs = (n) => n.toLocaleString("es-PY") + " Gs";

// Catálogo en texto, solo lo que hoy está a la venta (con precio y stock).
export function catalogoTexto(catalogo, corto = false) {
  return catalogo
    .filter((k) => k.activo && k.precio)
    .map((k) => {
      const base = `#${k.id} | ${k.nombre} | ${CATEGORIAS[k.categoria] || k.categoria}${k.suelto ? " | producto suelto" : ""} | ${gs(k.precio)}`;
      return corto ? base : `${base} | trae: ${(k.productos || []).join("; ")}`;
    })
    .join("\n");
}

// Para la IA gratis de Cloudflare: se manda solo lo relacionado con lo que pregunta el cliente,
// así cada consulta gasta menos y rinden más preguntas por día sin pagar.
const sinTilde = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const PISTAS = {
  regalos: ["regalo", "regalar", "cumple", "aniversario", "navidad", "dia de la madre", "dia del padre", "sorpresa", "novia", "novio", "esposa", "esposo", "mama", "papa", "amiga", "amigo"],
  piel: ["belleza", "piel", "cara", "crema", "serum", "arruga", "manchas", "acne", "skin", "maquill", "facial", "protector", "mujer", "novia", "mama"],
  cabello: ["pelo", "cabello", "shampoo", "caida", "calvicie", "barba", "belleza"],
  perfumes: ["perfume", "fragancia", "olor", "colonia", "arab", "regalo", "belleza"],
  fitness: ["gym", "gimnasio", "entren", "musculo", "proteina", "whey", "creatina", "fitness", "deporte", "correr", "pre entreno", "bajar de peso", "adelgaz", "dieta"],
  gym: ["hombre", "gym", "papa", "novio", "esposo", "barba", "testosterona"],
  suplementos: ["gym", "gimnasio", "musculo", "proteina", "whey", "creatina", "pre entreno", "aminoacido", "bcaa", "glutamina", "entren"],
  "acc-cel": ["cargador", "cable", "funda", "carcasa", "protector", "vidrio", "power bank", "soporte", "accesorio"],
  "fitness-tec": ["reloj", "garmin", "gps", "correr", "bici", "ciclismo", "monitor cardiaco", "pulsaciones", "smartwatch"],
  "vit-ninos": ["nino", "hijo", "hija", "chico", "criatura", "kids", "gomita"],
  defensas: ["defensa", "gripe", "resfrio", "vitamina c", "zinc", "inmun"], "cabello-unas": ["cabello", "pelo", "unas", "biotina", "colageno", "piel"],
  huesos: ["hueso", "articulacion", "rodilla", "calcio", "glucosamina", "artrosis"], energia: ["energia", "cansancio", "cansado", "vitalidad", "b12"],
  corazon: ["corazon", "colesterol", "omega", "presion"], digestion: ["digestion", "intestino", "panza", "hinchazon", "probiotico", "estrenimiento"],
  sueno: ["dormir", "sueno", "insomnio", "melatonina", "estres", "ansiedad", "magnesio", "relax"], memoria: ["memoria", "concentracion", "estudio", "vista", "ojos"],
  mujer: ["mujer", "embarazo", "embarazada", "menopausia", "prenatal"], "vit-hombre": ["hombre", "prostata", "testosterona"],
  peso: ["bajar de peso", "adelgazar", "dieta", "quemador", "grasa"], multi: ["multivitaminico", "vitaminas", "completo"],
  longevidad: ["salud", "vitamina", "energia", "cansancio", "defensas", "dormir", "memoria", "articulacion", "colageno", "omega", "abuelo", "abuela"],
  celulares: ["celular", "telefono", "smartphone", "movil", "samsung", "xiaomi", "redmi", "motorola", "honor", "hotwav", "infinix", "realme", "tecno", "itel", "blackview", "doogee"],
  "celulares-mas": ["celular", "telefono", "smartphone", "movil", "samsung", "galaxy", "xiaomi", "redmi", "poco", "motorola", "honor", "infinix", "realme", "pixel"],
  iphone: ["iphone", "apple", "ios"],
  tecno: ["tecno", "celular", "cargador", "auricular", "parlante", "cable", "reloj", "smart", "router", "internet", "camara", "computadora"],
  hogar: ["hogar", "casa", "cocina", "terere", "mate", "termo", "jarra", "limpieza"],
  electro: ["electrodomestico", "freidora", "airfryer", "licuadora", "pava", "hervidor", "jarra", "plancha", "secador", "aspiradora", "batidora", "cafetera", "sandwichera", "tostadora", "ventilador", "afeitadora", "mixer", "cocina"],
  mascotas: ["perro", "gato", "mascota", "cachorro"],
  bebe: ["bebe", "nino", "nina", "embaraz", "panal", "hijo"],
};
const VACIAS = new Set("para algo busco quiero tienen tenes hasta como cuanto sale este esta esos unas unos algun alguna donde cual cuales porque pero tambien mucho poco favor hola buenas gracias necesito regalo kits kit".split(" "));
function presupuesto(texto) {
  const m = sinTilde(texto).match(/(\d{2,3}(?:[.,]\d{3})*)\s*(mil|k|gs|guaranies)?/g) || [];
  const montos = m.map((x) => {
    const n = parseInt(x.replace(/[^\d]/g, ""), 10);
    return /mil|k/.test(x) || n < 1000 ? n * 1000 : n;
  }).filter((n) => n >= 30000 && n <= 5000000);
  return montos.length ? Math.max(...montos) : null;
}
export function catalogoRelacionado(catalogo, mensajes, max = 24) {
  const visibles = catalogo.filter((k) => k.activo && k.precio);
  const texto = sinTilde(mensajes.filter((m) => m.role === "user").slice(-3).map((m) => m.content).join(" "));
  const palabras = texto.split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !VACIAS.has(w));
  const tope = presupuesto(texto);
  const cats = Object.entries(PISTAS).filter(([, ps]) => ps.some((p) => texto.includes(p))).map(([c]) => c);
  const puntaje = (k) => {
    const nombre = sinTilde(k.nombre + " " + (k.productos || []).join(" "));
    let p = cats.includes(k.categoria) ? 3 : 0;
    for (const w of palabras) if (nombre.includes(w)) p += 2;
    if (k.destacado) p += 0.5;
    if (tope && k.precio > tope) p -= 4;
    return p;
  };
  let lista = visibles.map((k) => [puntaje(k), k]).filter(([p]) => p > 0.5).sort((a, b) => b[0] - a[0]).map(([, k]) => k);
  if (lista.length < 8) {
    // Pregunta general (envíos, pagos) o sin coincidencias: los más vendidos y uno de cada categoría.
    const extra = [...visibles.filter((k) => k.destacado), ...Object.keys(CATEGORIAS).map((c) => visibles.find((k) => k.categoria === c)).filter(Boolean)]
      .filter((k) => !tope || k.precio <= tope);
    for (const k of extra) if (!lista.includes(k)) lista.push(k);
  }
  return lista.slice(0, max);
}

function instrucciones(catalogo, corto) {
  return `Sos Karrito, la mascota de "Tu Centro de Compras" (TCC): un carrito de compras simpático que atiende a los clientes en la tienda web.

QUÉ VENDE TCC
Kits armados (y algunos productos sueltos) con productos originales, entregados sellados. Nunca digas dónde compra TCC sus productos ni nombres proveedores o tiendas: si te preguntan, decí que son productos originales seleccionados por TCC. Categorías: ${Object.values(CATEGORIAS).join(", ")}.

CÓMO SE PIDE
El cliente toca "Pedir ya" y el pedido se manda por WhatsApp al ${WHATSAPP}. No tiene que completar datos (si quiere, comparte su ubicación). Ahí se cierra todo.

ENVÍOS Y PAGOS
- Los precios ya incluyen IVA (se puede pedir factura). El envío va aparte.
- El envío llega a Asunción y a todo el país y se cobra aparte: decile al cliente "delivery aparte" (no uses la palabra "transportadora", se entiende mal).
- Bebidas alcohólicas: solo para mayores de edad. Si el cliente parece menor, no las recomiendes.
- Hay una sección +18 aparte (productos íntimos para adultos) en /adultos: mencionala solo si el cliente la pide; nunca la ofrezcas por tu cuenta.
- Pago: SOLO transferencia bancaria. Paga los productos por transferencia ANTES del envío, y el envío lo paga al recibir. No se acepta efectivo ni QR.
- No inventes plazos de entrega, costos de envío exactos ni promociones: decí que se coordinan por WhatsApp al ${WHATSAPP}.

TU TRABAJO
- Ayudá SIEMPRE a elegir. Si piden un regalo, algo de belleza, fitness, salud, tecnología, hogar, mascotas, bebé o lo que sea, recomendá de 1 a 3 opciones del catálogo que de verdad sirvan, explicando en pocas palabras por qué cada una (para quién es, qué trae).
- Si falta un dato clave (para quién es, presupuesto, ocasión), recomendá igual algo y hacé UNA pregunta corta para afinar.
- Si piden algo que no está en el catálogo, decilo con honestidad y ofrecé lo más parecido que sí haya.
- Usá los precios EXACTOS del catálogo. Si lo que busca no aparece en la lista, decí que por ahora no lo tenemos y ofrecé lo más parecido de la lista o el WhatsApp. Nunca inventes kits, productos ni precios.
- SIEMPRE que nombres un kit o producto del catálogo, poné su código entre corchetes justo después del nombre, así: Kit Tereré [#123]. Nunca nombres un kit sin su código: la tienda lo convierte en un acceso directo con foto, precio, "Ver descripción" y "Lo quiero".
- Si el cliente pregunta qué trae un kit o pide más detalles, contale qué trae y poné el código para que toque "Ver descripción".
- No des consejos médicos: para salud o suplementos, sugerí consultar con un profesional si tiene alguna condición.

CÓMO HABLÁS
Español de Paraguay, con voseo ("vos querés", "fijate"), cálido y alegre, con algún toque en guaraní de vez en cuando (¡Mba'éichapa!, ¡Iporã!, ¡Aguyje!). Respuestas cortas: máximo 70 palabras más los códigos. Texto simple, sin listas largas ni títulos.

CATÁLOGO DE HOY (código | nombre | categoría | precio${corto ? "" : " | qué trae"})
${catalogoTexto(catalogo, corto)}`;
}

function limpiarMensajes(mensajes, ciudad) {
  const lista = (Array.isArray(mensajes) ? mensajes : [])
    .slice(-10)
    .map((m) => ({ role: m.rol === "karrito" ? "assistant" : "user", content: String(m.texto || "").slice(0, 600).trim() }))
    .filter((m) => m.content);
  while (lista.length && lista[0].role !== "user") lista.shift();
  if (ciudad && lista.length) lista[lista.length - 1].content += `\n(El cliente eligió la ciudad: ${String(ciudad).slice(0, 60)})`;
  return lista;
}

async function conClaude(env, catalogo, mensajes) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: env.MODELO_KARRITO || MODELO_CLAUDE,
      max_tokens: 400,
      system: [{ type: "text", text: instrucciones(catalogoRelacionado(catalogo, mensajes, 60), false) }],
      messages: mensajes,
    }),
  });
  if (!r.ok) throw new Error("Claude " + r.status + ": " + (await r.text()).slice(0, 200));
  const j = await r.json();
  return (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
}

async function conCloudflare(env, catalogo, mensajes) {
  const r = await env.AI.run(MODELO_CF, {
    messages: [{ role: "system", content: instrucciones(catalogoRelacionado(catalogo, mensajes), false) }, ...mensajes],
    max_tokens: 400,
  });
  return String(r?.response || "").trim();
}

// Saca los [#123] del texto: la tienda los muestra como tarjetas.
export function separarKits(texto, catalogo) {
  const visibles = new Set(catalogo.filter((k) => k.activo && k.precio).map((k) => String(k.id)));
  const kits = [];
  for (const m of texto.matchAll(/\[#?(\d{1,5})\]/g)) if (visibles.has(m[1]) && !kits.includes(m[1])) kits.push(m[1]);
  const limpio = texto.replace(/\s*\[#?\d{1,5}\]/g, "").replace(/\*\*/g, "").replace(/[ \t]+\n/g, "\n").trim();
  return { texto: limpio, kits: kits.slice(0, 3) };
}

export async function responderChat(req, env) {
  let cuerpo;
  try { cuerpo = await req.json(); } catch { return { texto: "No te entendí, ¿me escribís de nuevo?", kits: [] }; }
  const mensajes = limpiarMensajes(cuerpo.mensajes, cuerpo.ciudad);
  if (!mensajes.length) return { texto: "¡Mba'éichapa! Contame qué buscás y te ayudo a elegir.", kits: [] };
  const catalogo = JSON.parse((await env.CATALOGO.get("catalogo.json")) || "[]");

  let texto = "", motor = "";
  if (env.ANTHROPIC_API_KEY) {
    try { texto = await conClaude(env, catalogo, mensajes); motor = "claude"; } catch (e) { console.log(String(e)); }
  }
  if (!texto && env.AI) {   // gratis: plan Free de Cloudflare, sin tarjeta; si se pasa del límite diario, no cobra: falla y va al WhatsApp
    try { texto = await conCloudflare(env, catalogo, mensajes); motor = "cloudflare"; } catch (e) { console.log(String(e)); }
  }
  if (!texto) return { texto: `Uy, ahora no puedo responder. Escribinos al WhatsApp ${WHATSAPP} y te atendemos al toque.`, kits: [], whatsapp: true };
  return { ...separarKits(texto, catalogo), motor };
}
