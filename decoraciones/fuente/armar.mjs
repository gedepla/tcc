// Arma publico/index.html con el mismo método de la tienda TCC (base.html + tienda.js + zonas).
// Uso: node fuente/armar.mjs   (desde la carpeta decoraciones)
import { readFileSync, writeFileSync } from "node:fs";
const dir = new URL(".", import.meta.url);
const base = readFileSync(new URL("base.html", dir), "utf8");
const js = readFileSync(new URL("tienda.js", dir), "utf8").replace("__ZONAS__", readFileSync(new URL("zonas.json", dir), "utf8").trim());
writeFileSync(new URL("../publico/index.html", dir), base.replace("__TIENDA__", () => js));
console.log("ok", base.length + js.length);
