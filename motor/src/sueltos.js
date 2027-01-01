// ============================================================
//  PRODUCTOS SUELTOS: cada producto también se vende solo
// ============================================================
//  Solo se muestra si su costo es de CONFIG.minimoSuelto para arriba (el envío
//  tiene que entrar en el precio). Código: 1001, 1002… en el orden de productos.js,
//  por eso los productos nuevos se agregan siempre al final de esa lista.
import { KITS } from "./kits.js";
import { PRODUCTOS } from "./productos.js";
import { clasificarSalud } from "./salud.js";

// Suplementos de Seiva (1/1/2027, Gerardo: "Sí, poné nomás"): cada uno en Salud según para qué sirve
const SALUD_KITS = ["longevidad", "fitness", "gym"];
const categoriaDe = (clave) => PRODUCTOS[clave].cat ||
  // Los de a uno se leen ahora enteros de su catálogo (tiendas.js, "seiva"); acá quedan solo los combos de dos frascos,
  // con la foto de cada producto (sin carteles de promo). Los demás van a "oculto-seiva" para no repetirlos.
  (PRODUCTOS[clave].fuente === "seiva" ? (PRODUCTOS[clave].fotoComo ? (clasificarSalud(PRODUCTOS[clave].muestra || "") || "longevidad") : "oculto-seiva") : null) || KITS.find((k) => k.items.some(([c]) => c === clave))?.categoria || "regalos";

export const SUELTOS = Object.keys(PRODUCTOS).map((clave, i) => ({
  id: 1001 + i, categoria: categoriaDe(clave), nombre: PRODUCTOS[clave].muestra, items: [[clave, 1]],
  destacado: false, etiqueta: "Producto", fotos: [], suelto: true,
}));

// Todo lo que se vende: kits + productos sueltos
export const TODOS = [...KITS, ...SUELTOS];
