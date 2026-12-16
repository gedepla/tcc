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
  // 1) modelo de texto (traduce más natural)
  try {
    const r = await env.AI.run(MODELO_RESPALDO, {
      messages: [
        { role: "system", content: "Sos traductor. Traducí del portugués al español de Paraguay el texto que te pasan, con frases naturales y bien conjugadas. Respetá los saltos de línea, las medidas y los números. Devolvé solo la traducción, sin comentarios, sin títulos y sin comillas." },
        { role: "user", content: texto },
      ],
      max_tokens: 700, temperature: 0.1,
    });
    const res = String(r?.response || "").trim().replace(/^["“]|["”]$/g, "").replace(/^(aqu[ií] (est[aá]|tienes|ten[eé]s) la traducci[oó]n[^\n]*:)\s*/i, "");
    if (res && !esPortugues(res) && res.length < texto.length * 1.8) return res;
  } catch { /* probamos con el traductor */ }
  // 2) traductor línea por línea
  try {
    const salida = [];
    for (const l of String(texto).split("\n")) {
      if (!l.trim() || !/[a-zà-ú]{3}/i.test(l)) { salida.push(l); continue; }
      const r = await env.AI.run(MODELO_TRADUCTOR, { text: l, source_lang: "portuguese", target_lang: "spanish" });
      const t = String(r?.translated_text || "").trim();
      if (!t) return "";
      salida.push(t);
    }
    const res = salida.join("\n").trim();
    return res && !esPortugues(res) ? res : "";
  } catch { return ""; }
}

// Lo guardado: t = traducciones (código → { h, d }), rev = productos cuya página ya se miró.
export async function leerTraducciones(env) {
  const g = JSON.parse((await env.CATALOGO.get("traducciones.json")) || "{}");
  return g.v === 2 ? g : { v: 2, t: {}, rev: {} };
}

// Busca la traducción guardada; si no hay, traduce en el momento (no guarda: eso lo hace la revisión).
export async function enEspanol(env, id, d) {
  if (!d || !esPortugues(d)) return d;
  const g = (await leerTraducciones(env)).t[id];
  if (g && g.h === huella(d)) return g.d;
  return (await traducir(env, d)) || d;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

// Revisa el catálogo: mira las descripciones (las que vinieron con la lista y, de a poco, las páginas
// de los productos que no la traían), traduce las que están en portugués y guarda.
// "cupo" = cuántos pedidos a internet puede hacer esta vez (Cloudflare gratis deja 50 por vez).
export async function traducirPendientes(env, lista, cupo = 40) {
  const { descripcionDePagina } = await import("./descripcion.js");
  const g = await leerTraducciones(env);
  const activos = (lista || []).filter((k) => k.activo);
  let usados = 0, cambio = false;

  // 1) descripciones de cada producto: las que ya vinieron, y páginas nuevas mientras alcance el cupo
  const textos = {};
  const porMirar = [];
  for (const k of activos) {
    const d = limpiarDescripcion(k.desc, k.nombre);
    if (d) { textos[k.id] = d; continue; }
    if (g.rev[k.id] !== undefined) { if (g.rev[k.id]) textos[k.id] = g.rev[k.id]; continue; }
    if (k.link && porMirar.length < Math.floor(cupo / 2)) porMirar.push(k);
  }
  usados += porMirar.length;
  await Promise.all(porMirar.map(async (k) => {
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(k.link, { headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "es-PY,es;q=0.9" }, signal: ctl.signal });
      clearTimeout(tm);
      if (!r.ok) return;
      const dp = limpiarDescripcion(descripcionDePagina(await r.text()), k.nombre);
      // se guarda el texto solo si está en portugués (para no llenar la base); si no, un 0 = "ya se miró"
      g.rev[k.id] = dp && esPortugues(dp) ? dp : 0; cambio = true;
      if (g.rev[k.id]) textos[k.id] = dp;
    } catch { /* se intenta la próxima vez */ }
  }));

  // 2) las que están en portugués se traducen
  const enPt = Object.entries(textos).filter(([, d]) => esPortugues(d));
  const vivos = new Set(activos.map((k) => k.id));
  for (const id of Object.keys(g.t)) if (!vivos.has(id)) { delete g.t[id]; cambio = true; }
  for (const id of Object.keys(g.rev)) if (!vivos.has(id)) { delete g.rev[id]; cambio = true; }
  for (const [id, d] of enPt) {
    const h = huella(d);
    if (g.t[id]?.h === h) continue;
    const lineas = d.split("\n").length;
    if (usados + lineas + 1 > cupo) break;
    usados += lineas + 1;
    const t = await traducir(env, d);
    if (t) { g.t[id] = { h, d: t }; cambio = true; }
  }
  if (cambio) await env.CATALOGO.put("traducciones.json", JSON.stringify(g));

  const sinMirar = activos.filter((k) => !limpiarDescripcion(k.desc, k.nombre) && g.rev[k.id] === undefined && k.link).length;
  const traducidas = enPt.filter(([id, d]) => g.t[id]?.h === huella(d)).length;
  return {
    resumen: { productos: activos.length, revisados: activos.length - sinMirar, faltaRevisar: sinMirar, enPortugues: enPt.length, traducidas, faltanTraducir: enPt.length - traducidas },
    ejemplos: enPt.slice(0, 4).map(([id, d]) => ({ id, original: d.slice(0, 150), es: g.t[id]?.d?.slice(0, 150) || null })),
  };
}
