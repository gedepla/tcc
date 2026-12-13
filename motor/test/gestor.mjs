// Correr con: node test/gestor.mjs — Prueba del gestor de pedidos con una base SQLite local que imita a D1 (sin internet).
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { rutasGestor, queFalta, totalDelTexto, limpiarFotosViejas } from "../src/gestor.js";

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return { prepare: (sql) => stmt(sql), batch: async (l) => Promise.all(l.map((s) => s.run())) };
}
const env = { PEDIDOS: d1(), CLAVE: "secreta" };
const llamar = (ruta, { body, clave = "secreta", metodo, crudo } = {}) => {
  const url = new URL("https://motor.test" + ruta);
  const req = new Request(url, { method: metodo || (body !== undefined ? "POST" : "GET"), headers: { "X-Clave": clave, "Content-Type": crudo ? "text/plain" : "application/json" }, body: body === undefined ? undefined : crudo ? body : JSON.stringify(body) });
  return rutasGestor(req, env, url);
};

// otras rutas no las toca
assert.equal(await llamar("/kits.csv"), null);

// el panel: sin clave en la página, no indexable
let r = await llamar("/gestor");
assert.equal(r.status, 200);
assert.match(r.headers.get("X-Robots-Tag"), /noindex/);
const html = await r.text();
assert.match(html, /name="robots" content="noindex/);
assert.ok(!html.includes("secreta"));
// el JavaScript del panel no tiene errores de sintaxis
const js = html.split("<script>")[1].split("</script>")[0];
new Function(js);

// la tienda anota un "Pedir ya" (texto plano, como sendBeacon)
const texto = "🧾 Pedido TCC-AB2CD\n¡Hola! Quiero pedir este kit:\n🛍️ N° 147 · Kit Ameerat Al Arab — 199.000 Gs";
r = await llamar("/pedido-nuevo", { body: JSON.stringify({ codigo: "TCC-AB2CD", texto }), crudo: true });
assert.equal((await r.json()).codigo, "TCC-AB2CD");
// el mismo código dos veces no duplica
await llamar("/pedido-nuevo", { body: JSON.stringify({ codigo: "TCC-AB2CD", texto }), crudo: true });

// sin clave no se ve nada
r = await llamar("/gestor/api/pedidos", { clave: "mal" });
assert.equal(r.status, 401);

r = await (await llamar("/gestor/api/pedidos")).json();
assert.equal(r.pedidos.length, 1);
let p = r.pedidos[0];
assert.equal(p.total, 199000);
assert.equal(p.estado, "nuevo");
assert.ok(p.tareas.includes("Anotar el celular del cliente"));
assert.ok(p.tareas.includes("Confirmar el pedido y cobrar la transferencia"));

// datos, cobro, aviso
await llamar("/gestor/api/editar", { body: { id: p.id, celular: "0981 123 456", nombre: "Ana", total: "199.000", transporte: "San Ignacio", guia: "12345" } });
await llamar("/gestor/api/estado", { body: { id: p.id, estado: "cobrado" } });
await llamar("/gestor/api/aviso", { body: { id: p.id, texto: "Confirmamos tu pago" } });
p = (await (await llamar("/gestor/api/pedidos")).json()).pedidos[0];
assert.equal(p.estado, "cobrado");
assert.deepEqual(p.tareas, ["Comprar los productos"]);

// comprado → enviado sin boleta: le recuerda subirla
await llamar("/gestor/api/estado", { body: { id: p.id, estado: "comprado" } });
await llamar("/gestor/api/estado", { body: { id: p.id, estado: "enviado" } });
p = (await (await llamar("/gestor/api/pedidos")).json()).pedidos[0];
assert.ok(p.tareas.includes("Subir la foto de la boleta de envío"));

// foto de la boleta + nota de texto
const jpg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");
r = await llamar("/gestor/api/nota", { body: { id: p.id, texto: "Boleta San Ignacio", foto: jpg } });
assert.equal(r.status, 200);
r = await llamar("/gestor/api/nota", { body: { id: p.id, foto: "data:image/png;base64,AAAA" } });
assert.equal(r.status, 400);
p = (await (await llamar("/gestor/api/pedidos")).json()).pedidos[0];
assert.ok(!p.tareas.includes("Subir la foto de la boleta de envío"));
const nf = p.notas.find((n) => n.hayfoto);
assert.ok(!("foto" in nf), "la lista no trae las fotos pesadas");
r = await llamar(`/gestor/foto?n=${nf.id}&t=${nf.token}`);
assert.equal(r.headers.get("Content-Type"), "image/jpeg");
assert.equal((await r.arrayBuffer()).byteLength, 4);
r = await llamar(`/gestor/foto?n=${nf.id}&t=otro`);
assert.equal(r.status, 404);

// cerrar: pasa a cerrados y ya no pide nada
await llamar("/gestor/api/estado", { body: { id: p.id, estado: "entregado" } });
assert.equal((await (await llamar("/gestor/api/pedidos")).json()).pedidos.length, 0);
p = (await (await llamar("/gestor/api/pedidos?ver=cerrados")).json()).pedidos[0];
assert.deepEqual(p.tareas, []);

// pedido a mano
r = await llamar("/gestor/api/crear", { body: { texto: "2 perfumes Yara", celular: "0991 000 111" } });
assert.match((await r.json()).codigo, /^TCC-[A-Z0-9]{5}$/);

// atrasos y total
const viejo = { estado: "nuevo", cambio: Date.now() - 5 * 3600e3, celular: "1", avisado: "nuevo" };
assert.equal(queFalta(viejo, false).atrasado, true);
assert.equal(totalDelTexto("💰 Total productos: 1.234.000 Gs (con IVA)"), 1234000);

// fotos de pedidos cerrados hace más de 60 días se borran (el texto queda)
assert.equal(await limpiarFotosViejas(env.PEDIDOS, Date.now() + 61 * 24 * 3600e3), 1);
p = (await (await llamar("/gestor/api/pedidos?ver=cerrados")).json()).pedidos.find((x) => x.estado === "entregado");
assert.ok(p.notas.every((n) => !n.hayfoto) && p.notas.some((n) => /foto borrada/.test(n.texto)));

console.log("gestor: todo bien");
