// ============================================================
//  VIDRIERA: el catálogo en el formato de la tienda TCC (kits.csv)
// ============================================================
//  La tienda de Decora usa el mismo código de la tienda TCC, que lee un CSV.
//  Acá se arma ese CSV con los productos visibles, en "popurrí": se van
//  intercalando las categorías para que la portada muestre de todo, y Navidad
//  aparece de vez en cuando (no domina la vista).
import { CATEGORIAS } from "./motor.js";

const csv = (v) => /[",\n]/.test(String(v ?? "")) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? "");

// Mezcla estable por día: cada día cambia el orden, pero no en cada recarga.
function mezclar(lista, semilla) {
  let s = semilla >>> 0;
  const azar = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const l = lista.slice();
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}

export function popurri(productos, dia = Math.floor(Date.now() / 864e5)) {
  const grupos = {};
  for (const p of productos) (grupos[p.c] ||= []).push(p);
  const orden = Object.keys(CATEGORIAS).filter((c) => c !== "navidad" && grupos[c]);
  const colas = Object.fromEntries(Object.entries(grupos).map(([c, l]) => [c, mezclar(l, dia * 31 + c.length * 7 + c.charCodeAt(0))]));
  const salida = [];
  for (let vuelta = 0; salida.length < productos.length; vuelta++) {
    for (const c of orden) if (colas[c].length) salida.push(colas[c].shift());
    if (colas.navidad?.length && (vuelta % 4 === 3 || orden.every((c) => !colas[c].length))) salida.push(colas.navidad.shift());
  }
  return salida;
}

export function kitsCSV(productos, origen) {
  const filas = [["id", "categoria", "nombre", "precio", "productos", "etiqueta", "foto1", "destacado", "tipo", "activo"]];
  for (const p of popurri(productos)) filas.push([p.id, p.c, p.n, p.p, p.n, "", `${origen}/foto/${p.id}`, "", "producto", "sí"]);
  return "﻿" + filas.map((f) => f.map(csv).join(",")).join("\n") + "\n";
}
