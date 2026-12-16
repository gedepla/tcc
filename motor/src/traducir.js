// ============================================================
//  Descripciones en español
// ============================================================
//  Algunas tiendas (sobre todo Mega Eletrônicos) publican la descripción en portugués.
//  Acá se detectan y se traducen al español con la IA de Cloudflare (la misma que usa Karrito,
//  plan gratis: si se pasa del límite diario no cobra, falla y se reintenta en la próxima tanda).
//  La traducción se guarda aparte ("traducciones"), atada a la firma del texto original:
//  si la tienda cambia la descripción, se vuelve a traducir sola. No toca precios ni nombres.

export const MODELO_TRADUCCION = "@cf/meta/llama-3.1-8b-instruct-fast";
export const firma = (t) => String(t).length + ":" + String(t).slice(0, 40);

// Palabras sueltas (con límites que entienden acentos) y pedazos de palabra típicos de cada idioma
const palabras = (l) => new RegExp("(?<!\\p{L})(" + l.join("|") + ")(?!\\p{L})", "giu");
const PT = palabras(["não", "nao", "você", "voce", "são", "está", "também", "tambem", "é", "com", "uma", "um", "em", "ao", "aos", "pelo", "pela",
  "pelos", "pelas", "isso", "isto", "seu", "sua", "seus", "suas", "mais", "ou", "até", "dos", "das", "nos", "nas", "o", "os", "à", "às", "tem",
  "têm", "possui", "recursos", "tela", "garantia", "perfeito", "deixa", "pele", "cabelo", "cabelos", "fragrância", "saída", "fundo", "corpo", "e"]);
const ES = palabras(["no", "usted", "son", "también", "es", "con", "una", "un", "en", "al", "del", "por", "para", "el", "los", "las", "la", "su",
  "sus", "más", "o", "hasta", "tiene", "posee", "pantalla", "perfecto", "deja", "piel", "cabello", "fragancia", "salida", "fondo", "cuerpo", "y"]);
const PT_FUERTE = /ção|ções|ã|õ|ç/gu, PT_FUERTE_P = palabras(["não", "você", "é", "com", "uma", "em", "são", "está", "e"]);
const ES_PEDAZOS = /ción|ciones|ñ/gu;

// true si el texto está (sobre todo) en portugués
export function esPortugues(t) {
  const s = String(t || "").toLowerCase();
  if (s.length < 20) return false;
  const pt = (s.match(PT) || []).length + (s.match(PT_FUERTE) || []).length;
  const es = (s.match(ES) || []).length + (s.match(ES_PEDAZOS) || []).length;
  const fuertes = (s.match(PT_FUERTE) || []).length + (s.match(PT_FUERTE_P) || []).length;
  return fuertes >= 2 && pt > es;
}

const INSTRUCCION = "Sos traductor. Traducí del portugués al español (Paraguay) el texto de un producto. " +
  "Devolvé SOLO el texto traducido, sin títulos, comillas ni comentarios. Mantené los saltos de línea, las viñetas (•), " +
  "los números, las medidas, las marcas y los modelos tal cual. Si una parte ya está en español, dejala igual. " +
  "No dejes ninguna palabra en portugués (por ejemplo: relógio → reloj, desempenho → rendimiento, perfeito → perfecto, tela → pantalla).";

// Palabras sueltas en portugués que la IA chica a veces deja sin traducir.
// Se corrigen al mostrar, así también quedan bien las ya traducidas (sin volver a gastar IA).
const RESTOS = {
  "relógio": "reloj", "relógios": "relojes", "relogio": "reloj", "desempenho": "rendimiento", "perfeito": "perfecto", "perfeita": "perfecta",
  "pedômetro": "podómetro", "pedometer": "podómetro", "você": "usted", "também": "también", "além": "además", "não": "no",
  "então": "entonces", "melhor": "mejor", "melhores": "mejores", "qualidade": "calidad", "garantia": "garantía", "bateria": "batería",
  "fone": "auricular", "fones": "auriculares", "ouvido": "oído", "cabelo": "cabello", "cabelos": "cabellos", "pele": "piel",
  "fragrância": "fragancia", "sabonete": "jabón", "diário": "diario", "diária": "diaria", "durável": "duradero", "resistência": "resistencia",
  "função": "función", "funções": "funciones", "configuração": "configuración", "conexão": "conexión", "até": "hasta", "sem": "sin",
  "mais": "más", "muito": "muy", "potência": "potencia", "áudio": "audio", "som": "sonido", "proteção": "protección",
  "informação": "información", "informações": "informaciones", "carregamento": "carga", "carregador": "cargador", "também,": "también,",
  "prático": "práctico", "prática": "práctica", "confortável": "cómodo", "possui": "tiene", "ótimo": "óptimo", "ótima": "óptima",
  "ideal para quem": "ideal para quien", "seu": "su", "sua": "su", "seus": "sus", "suas": "sus", "uma": "una", "com": "con",
};
const RE_RESTOS = new RegExp("(?<!\\p{L})(" + Object.keys(RESTOS).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?!\\p{L})", "giu");
export function pulirEspanol(t) {
  return String(t || "").replace(RE_RESTOS, (w) => {
    const es = RESTOS[w.toLowerCase()];
    if (!es) return w;
    if (w === w.toUpperCase() && w.length > 1) return es.toUpperCase();
    return w[0] === w[0].toUpperCase() ? es[0].toUpperCase() + es.slice(1) : es;
  });
}

// Limpia lo que la IA a veces agrega antes o después de la traducción
export function limpiarTraduccion(out) {
  let t = String(out || "").trim().replace(/^["“]|["”]$/g, "").trim();
  t = t.replace(/^(aquí|aqui|esta es|ésta es|traducci[oó]n|texto traducido|here)[^\n]*:\s*\n+/i, "").trim();
  return t;
}

// ¿La traducción sirve? (no vacía, largo parecido, y ya no está en portugués)
export function traduccionValida(original, t) {
  if (!t) return false;
  const r = t.length / Math.max(1, original.length);
  return r > 0.5 && r < 1.8 && !esPortugues(t);
}

export async function traducirTexto(env, texto) {
  const r = await env.AI.run(MODELO_TRADUCCION, {
    messages: [{ role: "system", content: INSTRUCCION }, { role: "user", content: texto }],
    max_tokens: 1200,
  });
  return limpiarTraduccion(r?.response);
}

// La descripción que se muestra: la traducida si está al día con el texto original
export function enEspanol(clave, texto, traducciones = {}) {
  const tr = (traducciones.m || {})[clave];
  return texto && tr?.es && tr.f === firma(texto) ? pulirEspanol(tr.es) : texto;
}

// Una tanda: revisa qué descripciones faltan, traduce hasta `max` y guarda solo si hubo cambios.
// armarDetalle(descripciones, traducciones) devuelve el detalle.json de la tienda.
// Tope diario: la IA gratis de Cloudflare tiene un límite por día que comparte con Karrito;
// con ~400 traducciones por día (unos 7.000 de los 10.000 "neurons" gratis) le queda lugar al chat.
export const TOPE_DIARIO = 400;

export async function traducirTanda(env, armarDetalle, { max = 25, revisar = 600, tope = TOPE_DIARIO } = {}) {
  if (!env.AI) return { ok: false, error: "sin IA" };
  const descripciones = JSON.parse((await env.CATALOGO.get("descripciones")) || "{}");
  const tr = JSON.parse((await env.CATALOGO.get("traducciones")) || "{}");
  const m = tr.m || {};
  const dia = new Date().toISOString().slice(0, 10);
  const hoy = tr.r?.dia === dia ? tr.r.hoy || 0 : 0;
  max = Math.max(0, Math.min(max, tope - hoy));
  const ultimas = [];
  let revisadas = 0, traducidas = 0, cambios = 0, error = "";
  for (const [c, d] of Object.entries(descripciones)) {
    if (!d || typeof d !== "string") continue;
    const f = firma(d), hay = m[c];
    if (hay && hay.f === f && (hay.es || hay.no)) continue;      // al día
    if (revisadas++ >= revisar) break;
    if (!esPortugues(d)) { m[c] = { f, no: 1 }; cambios++; continue; }
    if (traducidas >= max || error) continue;
    try {
      const es = await traducirTexto(env, d);
      if (traduccionValida(d, pulirEspanol(es))) { m[c] = { f, es }; traducidas++; cambios++; ultimas.push(c); }
      else { const n = (hay?.f === f ? hay.n || 0 : 0) + 1; m[c] = n >= 3 ? { f, no: 1, fallo: 1 } : { f, n }; cambios++; }
    } catch (e) { error = String(e?.message || e).slice(0, 160); }
  }
  const todas = Object.entries(descripciones).filter(([, d]) => typeof d === "string" && d);
  const enPt = todas.filter(([c, d]) => { const x = m[c]; return !(x && x.f === firma(d) && x.no); });
  const r = {
    actualizado: new Date().toISOString(),
    total: todas.length,
    enEspanol: todas.filter(([c, d]) => m[c]?.es && m[c].f === firma(d)).length,
    pendientes: enPt.filter(([c, d]) => !(m[c]?.es && m[c].f === firma(d))).length,
    estaTanda: traducidas, error, dia, hoy: hoy + traducidas, tope,
    ultimas: ultimas.length ? ultimas.slice(-5) : tr.r?.ultimas || [],
  };
  if (cambios) {
    await env.CATALOGO.put("traducciones", JSON.stringify({ m, r }));
    await env.CATALOGO.put("detalle.json", JSON.stringify(armarDetalle(descripciones, { m })));
  }
  return { ok: true, ...r };
}
