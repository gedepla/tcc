// Prueba sin internet: simula Seiva, Mega y Nissei con su formato real y los 260 kits.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actualizar, leerSchemaOrg, redondear, precioDeVenta } from "../src/motor.js";
import { PRODUCTOS } from "../src/productos.js";
import { KITS } from "../src/kits.js";
import { CONFIG } from "../src/config.js";

// costos de referencia tomados de las tiendas (24/11/2026)
const costo = {};
for (const f of ["productos.txt", "productos2.txt"]) {
  const ruta = new URL(`../datos/${f}`, import.meta.url);
  for (const l of readFileSync(ruta, "utf8").split("\n")) {
    if (!l.trim() || l.startsWith("#")) continue;
    const [clave, , , , miles] = l.split("|"); costo[clave] = Number(miles) * 1000;
  }
}
const seiva = Object.entries(PRODUCTOS).filter(([, p]) => p.fuente === "seiva")
  .map(([c, p]) => ({ id: p.id, nombre: c, precio: costo[c], stock: 3, activo: true, imagen: "x.png" }));
const html = (precio, disp = "InStock") => `<script type="application/ld+json">{"@type":"Product","image":"https://img/x.jpg","offers":{"@type":"Offer","price":"${precio}","availability":"https://schema.org/${disp}"}}</script>`;
const porUrl = Object.fromEntries(Object.entries(PRODUCTOS).filter(([, p]) => p.fuente === "web").map(([c, p]) => [p.url, c]));
function crearFetch({ sinStock = [], subida = {} } = {}) {
  return async (url) => {
    if (url.startsWith("https://seiva.com.py/api/productos")) return new Response(JSON.stringify(seiva), { status: 200 });
    const c = porUrl[url]; if (!c) return new Response("no", { status: 404 });
    return new Response(html(costo[c] * (subida[c] || 1), sinStock.includes(c) ? "OutOfStock" : "InStock"), { status: 200 });
  };
}
const kv = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => m.set(k, v), m }; };

// 1. Cálculos y datos
assert.equal(redondear(141000), 149000);
assert.equal(precioDeVenta(150000, "longevidad"), redondear((150000 * 1.3 + CONFIG.costoDelivery) * (1 + CONFIG.iva)));   // costo < 300 mil: 30 %
assert.equal(precioDeVenta(1000000, "tecno"), redondear((1000000 * 1.2 + CONFIG.costoDelivery) * (1 + CONFIG.iva)));  // resto: 20 %
assert.ok(precioDeVenta(310000) >= precioDeVenta(299000), "sin salto hacia abajo en 300 mil");
assert.equal(leerSchemaOrg(html(94144)).precio, 94144);
const N = KITS.length;
assert.equal(N, 268);
import { TODOS, SUELTOS } from "../src/sueltos.js";
const KITS_TODOS = TODOS;
assert.equal(new Set(TODOS.map((k) => k.id)).size, TODOS.length, "ids únicos (kits y sueltos)");
assert.equal(SUELTOS.length, Object.keys(PRODUCTOS).length);
// Visão VIP: precio con IVA en product:sale_price y stock en og:availability
const vv = leerSchemaOrg('<meta property="og:availability" content="instock"/><meta property="product:original_price:amount" content="108900"/><meta property="product:sale_price:amount" content="71874"/><meta property="og:image" content="https://cdn.visaovip.com/a.jpg"/>');
assert.deepEqual(vv, { precio: 71874, stock: true, imagen: "https://cdn.visaovip.com/a.jpg" });
assert.equal(leerSchemaOrg('<meta property="og:availability" content="outofstock"/><meta property="product:sale_price:amount" content="5000"/>').stock, false);
for (const k of KITS) for (const [c] of k.items) assert.ok(PRODUCTOS[c], `kit ${k.id}: producto ${c} no existe`);
for (const [c, p] of Object.entries(PRODUCTOS)) if (!costo[c] && p.semilla) costo[c] = p.semilla;
for (const c of Object.keys(PRODUCTOS)) assert.ok(costo[c], `sin costo de referencia: ${c}`);
// Ganancia mínima: lo que queda limpio es al menos CONFIG.gananciaMinima del precio, para cualquier costo
for (let c = 5000; c < 20000000; c = Math.round(c * 1.37)) {
  const p = precioDeVenta(c, "tecno"), sinIva = p / (1 + CONFIG.iva), limpio = sinIva - c - CONFIG.costoDelivery;
  assert.ok(limpio >= CONFIG.gananciaMinima * sinIva, `costo ${c}: precio ${p} deja ${limpio}`);
}

// 2. Lectura en tandas: nunca más de 45 consultas por corrida y en pocas corridas se lee todo
const env = { CATALOGO: kv() };
let corridas = 0, max = 0;
for (;;) {
  let n = 0; const f = crearFetch();
  const r = await actualizar(env, (u, o) => { n++; return f(u, o); });
  corridas++; max = Math.max(max, n);
  const leidas = Object.keys(JSON.parse(env.CATALOGO.m.get("estado")).lecturas || {}).length;
  const pend = Object.values(PRODUCTOS).filter((p) => p.fuente === "web").length - (leidas - Object.values(PRODUCTOS).filter((p) => p.fuente === "seiva").length);
  if (pend <= 0) { console.log(`Todo leído en ${corridas} corridas · máximo ${max} consultas por corrida · visibles ${r.kitsActivos} de ${TODOS.length} (kits + sueltos)`); break; }
  assert.ok(corridas * 6 / 60 < 6, `una vuelta completa tarda más de 6 horas (${corridas} corridas)`);
}
assert.ok(max <= 45, `consultas por corrida: ${max}`);
const todo = JSON.parse(env.CATALOGO.m.get("catalogo.json"));
const kits = todo.filter((k) => !k.suelto);
assert.equal(kits.filter((k) => k.activo).length, N, "con todo en stock se ven todos los kits");
// sueltos: solo los que cuestan desde el mínimo
const sueltos = todo.filter((k) => k.suelto);
assert.ok(sueltos.every((s) => s.activo === (!s.motivos.some((m) => m.startsWith("grande:"))) && (s.costo >= CONFIG.minimoSuelto || !!PRODUCTOS[KITS_TODOS.find((k) => k.id === s.id).items[0][0]].sinMinimo)), "sueltos según costo mínimo (Mega: todos)");
console.log(`Sueltos a la venta: ${sueltos.filter((s) => s.activo).length} de ${sueltos.length}`);
const malos = todo.filter((k) => k.activo && k.ganancia < CONFIG.gananciaMinima * k.precio / (1 + CONFIG.iva) - 1);
console.log(`Grandes que no se ofrecen: ${sueltos.filter((s) => s.motivos.some((m) => m.startsWith("grande:"))).length}`);
assert.equal(malos.length, 0, "ganancia menor al mínimo: " + malos.slice(0, 3).map((k) => k.id).join(","));
console.log(`Ganancia limpia mínima: ${Math.min(...todo.filter((k) => k.activo).map((k) => Math.round(100 * k.ganancia / k.precio)))} % del precio.`);
assert.ok(!CONFIG.precioMaximo || kits.every((k) => k.precio <= CONFIG.precioMaximo));

// 3. Un producto sin stock oculta solo sus kits
const unoWeb = "kshamp";
for (let i = 0; i < 40; i++) await actualizar(env, crearFetch({ sinStock: [unoWeb] }));
const k3 = JSON.parse(env.CATALOGO.m.get("catalogo.json")).filter((k) => !k.suelto);
const afectados = KITS.filter((k) => k.items.some(([c]) => c === unoWeb)).map((k) => k.id);
assert.ok(afectados.every((id) => !k3.find((k) => k.id === id).activo), "kits con el producto sin stock quedan ocultos");
assert.equal(k3.filter((k) => k.activo).length, N - afectados.length);
console.log(`Sin stock "${unoWeb}": se ocultan ${afectados.length} kits, el resto sigue visible.`);
console.log("Todas las pruebas pasaron.");

// Cada kit sale de UN solo proveedor (una sola persona va a buscarlo).
import { proveedorDe } from "../src/compras.js";
const mezclados = KITS.filter((k) => new Set(k.items.map(([c]) => proveedorDe(c).proveedor)).size > 1);
assert.equal(mezclados.length, 0, "Kits con más de un proveedor: " + mezclados.map((k) => "#" + k.id).join(" "));
console.log("Todos los kits son de un solo proveedor.");
