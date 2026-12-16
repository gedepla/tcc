// ============================================================
//  DESCRIPCIONES EN PORTUGUÉS → ESPAÑOL
// ============================================================
//  Algunas tiendas escriben la descripción en portugués. Antes de mostrarla se traduce al español
//  con la IA gratis de Cloudflare (sin tarjeta: si se pasa del límite diario no cobra, falla,
//  y se vuelve a intentar en la próxima corrida).
//  Las traducciones quedan guardadas en "traducciones.json" (código → { h, d }), así cada
//  descripción se traduce una sola vez. h es una huella del texto original: si la tienda cambia
//  la descripción, se vuelve a traducir.

import { limpiarDescripcion } from "./descripcion.js";

const MODELO_TRADUCTOR = "@cf/meta/m2m100-1.2b";
const MODELO_RESPALDO = "@cf/meta/llama-3.1-8b-instruct-fast";

// Palabras que solo (o casi solo) usa el portugués
const PT = /(?<!\p{L})(n[ãa]o|voc[eê]s?|tamb[eé]m|muito|muita|s[ãa]o|est[ãa]o|ser[ãa]o|em|ao|aos|pelo|pela|pelos|pelas|seu|sua|seus|suas|isso|essa|esse|mais|cor|cores|tamanho|largura|comprimento|profundidade|embalagem|produto|produtos|quantidade|pe[çc]as?|vidro|madeira|ferro|cer[âa]mica|resina|feito|feita|perfeito|perfeita|ideal para dar|ambiente|ambientes|sala de estar|quarto|cozinha|banheiro|decora[çc][ãa]o|decorativ[oa]s?|cont[ée]m|acompanha|possui|garrafa|copo|x[íi]cara|toalha|almofada|tapete|cortina|vaso|vasos|enfeite|enfeites|natal|árvore|lâmpada|luminária|pilhas?|bateria|um|uma|uns|umas|com|sem|na|nas|do|da|das)(?!\p{L})/giu;
// Señales del español
const ES = /(?<!\p{L})(el|los|las|del|al|y|con|sin|una|unos|unas|es|son|est[áa]|para el|para la|tama[ñn]o|ancho|largo|alto|profundidad|madera|hierro|vidrio|cer[áa]mica|decoraci[óo]n|decorativ[oa]s?|cantidad|piezas?|color|colores|ideal|ambiente|sala|cocina|ba[ñn]o|dormitorio|incluye|tiene|posee|botella|vaso|taza|toalla|almohad[oó]n|coj[ií]n|alfombra|florero|adorno|adornos|navidad|[áa]rbol|l[áa]mpara|pilas?)(?!\p{L})/giu;
// Letras que el español no tiene
const LETRAS_PT = /[ãõç]/giu;

// ¿Está en portugués? Compara las señales de cada idioma.
export function esPortugues(texto) {
  const t = String(texto || "").toLowerCase();
  if (t.length < 20) return false;
  const letras = (t.match(LETRAS_PT) || []).length;
  // palabras que existen en los dos idiomas no cuentan: se sacan las que también reconoce ES
  const pt = (t.match(PT) || []).filter((w) => !/^(con|sin|ambiente|ambientes|ideal|color|colores|vaso|vasos)$/.test(w)).length;
  const es = (t.match(ES) || []).length + (t.match(/ñ|ción(?!\p{L})|ciones(?!\p{L})/gu) || []).length * 2;
  const puntos = pt + letras * 2;
  return puntos >= 3 && puntos > es * 1.3;
}

// Huella corta del texto (para saber si la tienda cambió la descripción)
export function huella(t) {
  let h = 5381;
  for (const c of String(t)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

// Traduce una descripción (varias líneas) al español. Devuelve "" si la IA no anda.
export async function traducir(env, texto) {
  if (!env.AI || !texto) return "";
  const lineas = String(texto).split("\n");
  try {
    const salida = [];
    for (const l of lineas) {
      if (!l.trim() || !/[a-zà-ú]{3}/i.test(l)) { salida.push(l); continue; }
      const r = await env.AI.run(MODELO_TRADUCTOR, { text: l, source_lang: "portuguese", target_lang: "spanish" });
      const t = String(r?.translated_text || "").trim();
      if (!t) throw new Error("vacía");
      salida.push(t);
    }
    const res = salida.join("\n").trim();
    if (res && !esPortugues(res)) return res;
  } catch { /* probamos con el respaldo */ }
  try {
    const r = await env.AI.run(MODELO_RESPALDO, {
      messages: [
        { role: "system", content: "Traducí del portugués al español de Paraguay. Respetá los saltos de línea, las medidas y los números. Devolvé solo la traducción, sin comentarios ni comillas." },
        { role: "user", content: texto },
      ],
      max_tokens: 600,
    });
    const res = String(r?.response || "").trim().replace(/^["“]|["”]$/g, "");
    return res && !esPortugues(res) ? res : "";
  } catch { return ""; }
}

export async function leerTraducciones(env) {
  return JSON.parse((await env.CATALOGO.get("traducciones.json")) || "{}");
}

// Busca la traducción guardada; si no hay, traduce en el momento (no guarda: eso lo hace la corrida).
export async function enEspanol(env, id, d, guardadas) {
  if (!d || !esPortugues(d)) return d;
  const g = (guardadas || (await leerTraducciones(env)))[id];
  if (g && g.h === huella(d)) return g.d;
  return (await traducir(env, d)) || d;
}

// Recorre el catálogo, traduce hasta "max" descripciones nuevas en portugués y guarda.
// Devuelve el resumen: cuántas hay en portugués, cuántas ya están traducidas y cuántas faltan.
export async function traducirPendientes(env, lista, max = 12) {
  const guardadas = await leerTraducciones(env);
  const activos = (lista || []).filter((k) => k.activo);
  const enPt = [];
  for (const k of activos) {
    const d = limpiarDescripcion(k.desc, k.nombre);
    if (d && esPortugues(d)) enPt.push({ id: k.id, d });
  }
  let nuevas = 0, cambio = false;
  const vivos = new Set(enPt.map((x) => x.id));
  for (const id of Object.keys(guardadas)) if (!vivos.has(id)) { delete guardadas[id]; cambio = true; }
  for (const { id, d } of enPt) {
    const h = huella(d);
    if (guardadas[id]?.h === h) continue;
    if (nuevas >= max) continue;
    const t = await traducir(env, d);
    nuevas++;
    if (t) { guardadas[id] = { h, d: t }; cambio = true; }
  }
  const traducidas = enPt.filter((x) => guardadas[x.id]?.h === huella(x.d)).length;
  const resumen = { conDescripcion: activos.filter((k) => k.desc).length, enPortugues: enPt.length, traducidas, faltan: enPt.length - traducidas, ts: Date.now() };
  if (cambio) await env.CATALOGO.put("traducciones.json", JSON.stringify(guardadas));
  return { resumen, ejemplos: enPt.slice(0, 3).map((x) => ({ id: x.id, original: x.d.slice(0, 160), es: guardadas[x.id]?.d?.slice(0, 160) || null })) };
}
