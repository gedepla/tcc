// ============================================================
//  BUSCADOR CON IA DE DECORA STORE ("Modo IA")
// ============================================================
//  POST /api/asistente  { mensajes: [{ rol: "cliente" | "ia", texto }] }
//  → { texto, productos: ["D123ABC", …] }
//
//  El cliente escribe como habla ("algo para la mesa de Navidad hasta 100 mil",
//  "regalo para mi mamá que le gustan las plantas") y la IA elige del catálogo de hoy.
//  Usa la IA de Cloudflare (binding AI), gratis en el plan Free y sin tarjeta:
//  si se pasa del límite diario no cobra, falla. Si falla, la tienda igual muestra
//  los productos que más se parecen a lo que escribió (búsqueda por palabras).
//  La IA solo ve código, nombre, categoría y precio: nunca costos ni proveedores.

import { CATEGORIAS } from "./motor.js";
import { CONFIG } from "./config.js";

const MODELO = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const POR_HORA = 30;   // consultas por cliente (IP) y por hora, para que nadie gaste el cupo gratis

const gs = (n) => Number(n).toLocaleString("es-PY") + " Gs";
const sinTilde = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const raiz = (w) => (w.length > 4 ? w.replace(/(es|s)$/, "") : w);

// Palabras que apuntan a una categoría aunque no estén en el nombre del producto
const PISTAS = {
  navidad: ["navidad", "navide", "arbol", "pesebre", "noel", "fiestas", "diciembre", "nochebuena", "christmas", "reno", "esfera", "bola"],
  velas: ["vela", "aroma", "olor", "perfum", "difusor", "romant", "relaj", "spa", "incienso"],
  floreros: ["flor", "planta", "verde", "jardin", "maceta", "natural", "balcon", "florero"],
  cuadros: ["cuadro", "foto", "pared", "retrato", "marco", "recuerdo", "familia"],
  espejos: ["espejo", "reloj", "hora"],
  adornos: ["adorno", "figura", "estatua", "mesa", "living", "estante", "repisa", "regalo", "decor", "centro"],
};
const VACIAS = new Set("para algo busco quiero tienen tenes tenés hasta como cuanto sale este esta esos unas unos algun alguna donde cual cuales porque pero tambien mucho poco favor hola buenas gracias necesito mas menos casa cosa cosas lindo linda bonito barato barata".split(" "));

export function presupuesto(texto) {
  const m = sinTilde(texto).match(/(\d{1,3}(?:[.,]\d{3})+|\d{2,7})\s*(mil|k|gs|guaranies)?/g) || [];
  const montos = m.map((x) => {
    const n = parseInt(x.replace(/[^\d]/g, ""), 10);
    return /mil|k/.test(x) || n < 1000 ? n * 1000 : n;
  }).filter((n) => n >= 5000 && n <= 10000000);
  return montos.length ? Math.max(...montos) : null;
}

// Los productos que más se parecen a lo que pidió el cliente (también sirve sin IA).
export function relacionados(productos, texto, max = 30) {
  const t = sinTilde(texto);
  const palabras = t.split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 3 && !VACIAS.has(w)).map(raiz);
  const tope = presupuesto(t);
  const cats = Object.entries(PISTAS).filter(([, ps]) => ps.some((p) => t.includes(p))).map(([c]) => c);
  const puntaje = (p) => {
    const n = sinTilde(p.n);
    let s = cats.includes(p.c) ? 2 : 0;
    for (const w of palabras) if (n.includes(w)) s += 3;
    if (tope && p.p > tope) s -= 6;
    return s;
  };
  let lista = productos.map((p) => [puntaje(p), p]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0] || a[1].p - b[1].p).map(([, p]) => p);
  if (lista.length < 8) {
    // Pregunta general o sin coincidencias: un poco de cada categoría, dentro del presupuesto.
    for (const c of Object.keys(CATEGORIAS)) {
      for (const p of productos.filter((x) => x.c === c && (!tope || x.p <= tope)).slice(0, 4)) if (!lista.includes(p)) lista.push(p);
    }
  }
  return lista.slice(0, max);
}

function instrucciones(lista) {
  return `Sos el asistente de compras de "Decora Store", una tienda online paraguaya de decoración linda y a buen precio (adornos, floreros, velas, cuadros, espejos y Navidad).

TU TRABAJO
- El cliente te cuenta qué busca. Recomendale de 1 a 4 productos de la LISTA DE HOY que de verdad le sirvan, explicando en pocas palabras por qué (dónde queda lindo, para quién, combinación).
- Siempre que nombres un producto, poné su código entre corchetes justo después del nombre, así: Florero de vidrio [D12AB3C]. La tienda convierte el código en una tarjeta con foto, precio y botón para pedir.
- Usá solo productos y precios EXACTOS de la lista. Nunca inventes productos, medidas, colores ni precios. Si no hay lo que busca, decilo con honestidad y ofrecé lo más parecido.
- Si dice un presupuesto, no pases de ese monto. Si falta un dato clave, recomendá igual y hacé UNA pregunta corta.
- Nunca digas de dónde salen los productos ni nombres otras tiendas.

PEDIDOS, ENVÍOS Y PAGOS
- Se pide sumando productos al pedido y mandándolo por WhatsApp. Pedido mínimo: ${gs(CONFIG.pedidoMinimo)} (sin el envío).
- Envíos a Asunción y todo el país; el costo del envío se confirma por WhatsApp según la zona. Pago por transferencia, después de confirmar stock y envío.
- No inventes plazos, costos de envío ni promociones.

CÓMO HABLÁS
Español de Paraguay, con voseo ("vos querés", "fijate"), cálido y con buen gusto, como una decoradora amiga. Máximo 70 palabras más los códigos. Texto simple, sin títulos ni listas largas.

LISTA DE HOY (código | nombre | categoría | precio)
${lista.map((p) => `${p.id} | ${p.n} | ${CATEGORIAS[p.c] || p.c} | ${gs(p.p)}`).join("\n")}`;
}

function limpiarMensajes(mensajes) {
  const lista = (Array.isArray(mensajes) ? mensajes : []).slice(-8)
    .map((m) => ({ role: /^(ia|karrito|asistente|assistant)$/.test(m.rol) ? "assistant" : "user", content: String(m.texto || "").slice(0, 500).trim() }))
    .filter((m) => m.content);
  while (lista.length && lista[0].role !== "user") lista.shift();
  return lista;
}

// Saca los [D123ABC] del texto: la tienda los muestra como tarjetas.
export function separarProductos(texto, productos) {
  const visibles = new Set(productos.map((p) => p.id));
  const ids = [];
  for (const m of String(texto).matchAll(/\[#?(D[0-9A-Z]{6})\]/gi)) {
    const id = m[1].toUpperCase();
    if (visibles.has(id) && !ids.includes(id)) ids.push(id);
  }
  const limpio = String(texto).replace(/\s*\[#?D[0-9A-Z]{6}\]/gi, "").replace(/\*\*/g, "").replace(/[ \t]+\n/g, "\n").trim();
  return { texto: limpio, productos: ids.slice(0, 4) };
}

async function demasiadas(req) {
  const ip = req.headers.get("CF-Connecting-IP") || "x";
  const hora = Math.floor(Date.now() / 3600000);
  const clave = new Request(`https://limite.decora/${encodeURIComponent(ip)}/${hora}`);
  const cache = caches.default;
  const n = parseInt((await (await cache.match(clave))?.text()) || "0", 10) + 1;
  await cache.put(clave, new Response(String(n), { headers: { "Cache-Control": "max-age=3600" } }));
  return n > POR_HORA;
}

export async function responderAsistente(req, env) {
  let cuerpo;
  try { cuerpo = await req.json(); } catch { return { texto: "No te entendí, ¿me escribís de nuevo?", productos: [] }; }
  const mensajes = limpiarMensajes(cuerpo.mensajes);
  if (!mensajes.length) return { texto: "¡Hola! Contame qué querés decorar y te ayudo a elegir.", productos: [] };

  const { productos = [] } = JSON.parse((await env.CATALOGO.get("publico.json")) || "{}");
  const pedido = mensajes.filter((m) => m.role === "user").slice(-3).map((m) => m.content).join(" ");
  const lista = relacionados(productos, pedido);
  // Respaldo sin IA: los que más se parecen por palabras
  const respaldo = (motivo) => ({
    texto: lista.length ? "Esto es lo que más se parece a lo que buscás:" : `No encontré algo así. Escribinos por WhatsApp y te ayudamos.`,
    productos: lista.slice(0, 4).map((p) => p.id), motor: "palabras", motivo,
  });

  if (!env.AI) return respaldo("sin IA");
  try { if (await demasiadas(req)) return respaldo("límite por hora"); } catch { /* si la caché falla, se sigue */ }
  try {
    const r = await env.AI.run(MODELO, { messages: [{ role: "system", content: instrucciones(lista) }, ...mensajes], max_tokens: 350 });
    const texto = String(r?.response || "").trim();
    if (!texto) return respaldo("respuesta vacía");
    const salida = separarProductos(texto, productos);
    return { ...salida, motor: "ia" };
  } catch (e) {
    console.log("IA:", String(e));
    return respaldo("la IA no respondió");
  }
}
