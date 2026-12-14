// Correr con: node --no-warnings test/donde.mjs — "Dónde comprar" y la sesión de 90 días del panel (sin internet).
import assert from "node:assert/strict";
import { dondeComprar, normalizar, FICHAS } from "../src/donde.js";
import { rutasGestor, sesionValida } from "../src/gestor.js";
import { TODOS as KITS } from "../src/sueltos.js";
import { TIENDAS_NUEVAS } from "../src/tiendas.js";

// códigos sueltos → líneas N°
assert.equal(normalizar("176, A55 21234567"), "N° 176\nN° A55\nN° 21234567");
assert.equal(normalizar("#46 x2"), "N° 46 x2");
assert.equal(normalizar("¡Hola! Quiero pedir N° 46"), "¡Hola! Quiero pedir N° 46");

// un kit real del catálogo, un +18 y uno de tienda nueva
const kit = KITS[0];
const lecturas = Object.fromEntries(kit.items.map(([c]) => [c, { precio: 10000, stock: true }]));
const datos = {
  lecturas,
  catalogo: [{ id: kit.id, precio: 99000, costo: 50000, activo: true }],
  adultos: [{ id: "A55", nombre: "Lubricante", precio: 60000, costo: 30000 }],
  tiendas: [{ id: 21234567, t: "cellshop", n: "Auriculares X", r: "SKU9", u: "https://cellshop.com.py/x", c: 100000, precio: 140000 }],
};
let d = dondeComprar(`${kit.id} x2 A55 21234567`, datos);
assert.equal(d.lineas.length, 3);
const l0 = d.lineas[0];
assert.equal(l0.codigo, "N° " + kit.id); assert.equal(l0.cant, 2); assert.equal(l0.precio, 99000);
assert.ok(l0.compras.every((c) => c.proveedor && c.costo === 10000));
assert.equal(d.lineas[1].compras[0].proveedor, "Angeles Sex Shop");
assert.equal(d.lineas[2].compras[0].proveedor, "Cellshop");
assert.equal(d.lineas[2].compras[0].link, "https://cellshop.com.py/x");
assert.equal(d.cobro, 99000 * 2 + 60000 + 140000);
// balance del pedido: lo que paga el cliente = compra + gestión de envío de CDE + IVA + ganancia
const b = d.balance;
assert.equal(b.cobro, d.cobro);
assert.equal(b.cobro, b.costo + b.gestion + b.iva + b.ganancia);
assert.ok(b.gestion >= 15000 * 2, "Cellshop y Angeles llevan gestión de 15.000 (cuestan menos de 150.000)");
assert.equal(b.incompleto, false);
assert.ok(b.porcentaje > 0);
const cs = d.tiendas.find((g) => g.proveedor === "Cellshop");
assert.equal(cs.ficha.whatsapp, "595994193150");
assert.match(cs.copiar, /Auriculares X/);
// código que hoy no está a la venta: se dice, no se inventa
d = dondeComprar("N° 29999999", datos);
assert.equal(d.lineas[0].aLaVenta, false);
assert.equal(d.lineas[0].compras[0].proveedor, "Cellshop");
// pedido pegado tal cual llega por WhatsApp
d = dondeComprar(`🧾 Pedido TCC-AB2CD\n¡Hola! Quiero pedir:\n🎁 N° ${kit.id} ${kit.nombre} x3 = 297.000 Gs\n🛍️ N° 21234567 Auriculares X x1`, datos);
assert.deepEqual(d.lineas.map((l) => [l.codigo, l.cant]), [["N° " + kit.id, 3], ["N° 21234567", 1]]);
// nada que buscar
assert.equal(dondeComprar("hola", datos).lineas.length, 0);
// todas las tiendas de donde sale algo tienen ficha
for (const t of [...Object.values(TIENDAS_NUEVAS).map((t) => t.nombre), "Seiva", "Mega Eletrônicos", "Nissei", "Visão VIP", "Angeles Sex Shop"]) assert.ok(FICHAS[t], "falta ficha de " + t);
// ninguna ficha tiene datos inventados: lo que no está, va en null
for (const f of Object.values(FICHAS)) for (const k of ["whatsapp", "telefono", "direccion"]) assert.ok(f[k] === null || typeof f[k] === "string");

// sesión: la clave entra una vez, el navegador recibe una cookie firmada (sin la clave) de 90 días
const env = { CLAVE: "secreta" };
const extra = { dondeComprar: (t) => dondeComprar(t, datos) };
const pedir = (ruta, { body, cookie, clave } = {}) => {
  const url = new URL("https://motor.test" + ruta);
  const h = { "Content-Type": "application/json" }; if (cookie) h.Cookie = cookie; if (clave) h["X-Clave"] = clave;
  return rutasGestor(new Request(url, { method: body ? "POST" : "GET", headers: h, body: body ? JSON.stringify(body) : undefined }), env, url, extra);
};
let r = await pedir("/gestor/api/entrar", { body: { clave: "mal" } });
assert.equal(r.status, 401); assert.equal(r.headers.get("Set-Cookie"), null);
r = await pedir("/gestor/api/entrar", { body: { clave: "secreta" } });
const sc = r.headers.get("Set-Cookie");
assert.match(sc, /^tcc_gestor=\d+\.[0-9a-f]{64}; Path=\/gestor; Max-Age=7776000; HttpOnly; Secure; SameSite=Strict$/);
assert.ok(!sc.includes("secreta"));
const galleta = sc.split(";")[0];
r = await pedir("/gestor/api/donde", { body: { texto: "A55" }, cookie: galleta });
assert.equal(r.status, 200); assert.equal((await r.json()).lineas[0].codigo, "N° A55");
// sin sesión, sesión trucha o vencida: no
assert.equal((await pedir("/gestor/api/donde", { body: { texto: "A55" } })).status, 401);
assert.equal((await pedir("/gestor/api/donde", { body: { texto: "A55" }, cookie: galleta.replace(/.$/, (c) => (c === "0" ? "1" : "0")) })).status, 401);
const [vence] = galleta.split("=")[1].split(".");
assert.equal(await sesionValida(new Request("https://x", { headers: { Cookie: galleta } }), "secreta", Number(vence) + 1), false);
// si cambia la clave del motor, la sesión deja de valer
assert.equal(await sesionValida(new Request("https://x", { headers: { Cookie: galleta } }), "otra"), false);
// el header X-Clave sigue andando
assert.equal((await pedir("/gestor/api/donde", { body: { texto: "A55" }, clave: "secreta" })).status, 200);
// salir borra la cookie
assert.match((await pedir("/gestor/api/salir", { body: {} })).headers.get("Set-Cookie"), /Max-Age=0/);
// /gestor/codigo es el mismo panel, sin indexar
r = await pedir("/gestor/codigo");
assert.equal(r.status, 200); assert.match(r.headers.get("X-Robots-Tag"), /noindex/);
const pagina = await r.text(); assert.match(pagina, /¿Dónde compro\?/); assert.match(pagina, /No se guarda nada/);
new Function(pagina.split("<script>")[1].split("</script>")[0]);   // el JavaScript de la página no tiene errores
console.log("dónde comprar y sesión: todo bien");
