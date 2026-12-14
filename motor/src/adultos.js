// ============================================================
//  SECCIÓN +18 (página aparte de la tienda): productos de Angeles Sex Shop (Ciudad del Este)
// ============================================================
//  Se lee una vez por hora desde la API pública de su tienda (WooCommerce) y se guarda en
//  "adultos.json". Solo entra lo que tiene stock; el precio se calcula igual que en la tienda
//  (ganancia + IVA). No se mezcla con /kits.csv, así no aparece en la tienda principal ni en Karrito.
import { precioDeVenta } from "./motor.js";

const ANGELES = "https://angelescdesexshop.com.py/wp-json/wc/store/v1/products";

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", times: "×" };
const texto = (s) => String(s || "")
  .replace(/<[^>]*>/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
  .replace(/\s+/g, " ").trim();

export async function leerAdultos(fetchFn = fetch) {
  const items = [];
  for (let pagina = 1; pagina <= 10; pagina++) {
    const r = await fetchFn(`${ANGELES}?per_page=100&page=${pagina}`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error("Angeles respondió " + r.status);
    const lista = await r.json();
    for (const p of lista) {
      if (!p.is_in_stock || p.type === "external") continue;
      const costo = Number(p.prices?.price || 0) / 10 ** Number(p.prices?.currency_minor_unit || 0);
      if (!costo) continue;
      items.push({
        id: "A" + p.id,
        nombre: texto(p.name),
        cat: texto(p.categories?.[0]?.name) || "Otros",
        precio: precioDeVenta(costo, "adultos", "angeles"),
        costo,
        foto: p.images?.[0]?.src || null,
        desc: texto(p.short_description || p.description).slice(0, 220),
      });
    }
    if (lista.length < 100) break;
  }
  return items;
}

export async function actualizarAdultos(env, fetchFn = fetch) {
  const items = await leerAdultos(fetchFn);
  if (items.length) await env.CATALOGO.put("adultos.json", JSON.stringify({ actualizado: new Date().toISOString(), items }));
  return items.length;
}
