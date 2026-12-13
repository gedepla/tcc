// Correr con: node test/clientes.mjs — "Entrar con Google": tienda (tienda/src/cuenta.js) + base de clientes (src/clientes.js),
// con una base SQLite local que imita a D1 y un Google falso (sin internet).
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { entrar, cuenta, guardarDatos, pedidoDeCliente, borrarCuenta, listarClientes } from "../src/clientes.js";
import { rutasGestor } from "../src/gestor.js";
import { rutasCuenta, firmarSesion, leerSesion, datosDelToken } from "../../tienda/src/cuenta.js";

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return { prepare: (sql) => stmt(sql), batch: async (l) => { const out = []; for (const s of l) out.push(await s.run()); return out; } };
}

// ---- Base vieja (sin columna cliente_id) se actualiza sola ----
const vieja = d1();
await vieja.prepare(`CREATE TABLE pedidos (id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT UNIQUE, creado INTEGER, cambio INTEGER,
  estado TEXT, texto TEXT, total INTEGER, celular TEXT, nombre TEXT, origen TEXT, transporte TEXT, guia TEXT, avisado TEXT)`).run();
await vieja.prepare("INSERT INTO pedidos (codigo, creado, cambio, estado, texto) VALUES ('TCC-VIEJO', 1, 1, 'nuevo', 'x')").run();
const rv = await entrar(vieja, { sub: "1", correo: "a@gmail.com", nombre: "Ana" });
assert.equal(rv.ok, true);
assert.equal((await vieja.prepare("SELECT cliente_id FROM pedidos WHERE codigo = 'TCC-VIEJO'").first()).cliente_id, null);

// ---- Base de clientes ----
const db = d1();
let r = await entrar(db, { sub: "111", correo: "Juan@Gmail.com", nombre: "Juan Pérez", foto: "https://lh3.googleusercontent.com/a/x" });
assert.equal(r.ok, true); assert.equal(r.nuevo, true);
assert.equal(r.cliente.correo, "juan@gmail.com");
assert.equal(r.cliente.google, undefined, "el número de Google no se le muestra al cliente");
const juan = r.cliente.id;
r = await entrar(db, { sub: "111", correo: "juan@gmail.com", nombre: "Juan P.", foto: "https://otra-web.com/x.jpg" });
assert.equal(r.nuevo, false); assert.equal(r.cliente.id, juan); assert.equal(r.cliente.nombre, "Juan P.");
assert.equal(r.cliente.foto, "", "solo fotos de Google");
assert.equal((await entrar(db, { sub: "", correo: "x@y.com" })).ok, false);

await guardarDatos(db, juan, { celular: "0981 123-456<script>", ciudad: "Luque" });
await pedidoDeCliente(db, juan, { codigo: "TCC-AAAAA", texto: "🧾 Pedido TCC-AAAAA\n🛍️ N° 176 · Perfume — 229.000 Gs" });
await pedidoDeCliente(db, null, { codigo: "TCC-BBBBB", texto: "🧾 Pedido TCC-BBBBB\n🛍️ N° 5 · Otro — 99.000 Gs" });
let c = await cuenta(db, juan);
assert.equal(c.ok, true);
assert.equal(c.cliente.celular, "0981 123456");
assert.equal(c.pedidos.length, 1, "solo sus pedidos");
assert.equal(c.pedidos[0].codigo, "TCC-AAAAA"); assert.equal(c.pedidos[0].total, 229000);
assert.match(c.pedidos[0].resumen, /N° 176/);
const ped = await db.prepare("SELECT * FROM pedidos WHERE codigo = 'TCC-AAAAA'").first();
assert.equal(ped.cliente_id, juan); assert.equal(ped.nombre, "Juan P."); assert.equal(ped.celular, "0981 123456");

// ---- Panel /gestor: lista de clientes y beneficios ----
const env = { PEDIDOS: db, CLAVE: "secreta" };
const gestor = (ruta, body, clave = "secreta") => {
  const url = new URL("https://motor.test" + ruta);
  return rutasGestor(new Request(url, { method: body ? "POST" : "GET", headers: { "X-Clave": clave, "Content-Type": "application/json" }, body: body && JSON.stringify(body) }), env, url);
};
assert.equal((await gestor("/gestor/api/clientes", null, "mala")).status, 401, "la lista de clientes pide la clave");
await db.prepare("UPDATE pedidos SET estado = 'entregado' WHERE codigo = 'TCC-AAAAA'").run();
let j = await (await gestor("/gestor/api/clientes")).json();
assert.equal(j.clientes.length, 1);
assert.deepEqual([j.clientes[0].pedidos, j.clientes[0].entregados, j.clientes[0].comprado], [1, 1, 229000]);
await gestor("/gestor/api/beneficio", { general: "10 % de descuento en tu próxima compra" });
assert.equal((await cuenta(db, juan)).beneficio, "10 % de descuento en tu próxima compra");
await gestor("/gestor/api/beneficio", { id: juan, beneficio: "Envío gratis" });
assert.equal((await cuenta(db, juan)).beneficio, "Envío gratis", "el beneficio propio gana al general");
j = await (await gestor("/gestor/api/pedidos?ver=todos")).json();
assert.equal(j.pedidos.find((p) => p.codigo === "TCC-AAAAA").cliente_correo, "juan@gmail.com");
const html = await (await gestor("/gestor")).text();
assert.match(html, /Clientes registrados/);
new Function(html.match(/<script>([\s\S]*)<\/script>/)[1].replace(/^/, "const localStorage={getItem(){return ''},setItem(){},removeItem(){}};const document={querySelector:()=>({classList:{add(){},remove(){},toggle(){}},addEventListener(){}}),addEventListener(){}};function setInterval(){};return;"));

// ---- Tienda: rutas de la cuenta ----
const CLIENT_ID = "123.apps.googleusercontent.com";
const fakeRpc = {   // imita el service binding (RPC) hacia el motor
  entrar: (g) => entrar(db, g), cuenta: (id) => cuenta(db, id), guardarDatos: (id, d) => guardarDatos(db, id, d),
  pedido: (id, d) => pedidoDeCliente(db, id, d), borrar: (id) => borrarCuenta(db, id),
};
const motorFalso = { fetch: async (req) => Response.json({ ok: true, anonimo: JSON.parse(await req.text()).codigo }) };
const apagada = { MOTOR: motorFalso, CLIENTES: fakeRpc };
const tienda = { MOTOR: motorFalso, CLIENTES: fakeRpc, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: "secreto-de-google" };
const ORIGEN = "https://tucentrodecompras.gedepla.workers.dev";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (p) => b64({ alg: "RS256" }) + "." + b64(p) + ".firma";
let googleVio;
const googleFalso = async (u, op) => {
  assert.equal(u, "https://oauth2.googleapis.com/token");
  googleVio = Object.fromEntries(new URLSearchParams(op.body));
  return Response.json({ id_token: token({ iss: "https://accounts.google.com", aud: CLIENT_ID, exp: Date.now() / 1000 + 3600, sub: "222", email: "maria@gmail.com", email_verified: true, name: "María López", picture: "https://lh3.googleusercontent.com/a/m" }) });
};
const pedir = (env, ruta, { cookie = "", metodo = "GET", body, origen } = {}) => {
  const url = new URL(ORIGEN + ruta);
  const h = { Cookie: cookie }; if (origen) h.Origin = origen;
  return rutasCuenta(new Request(url, { method: metodo, headers: h, body }), env, url, googleFalso);
};
const cookiesDe = (res) => (res.headers.getSetCookie?.() || [res.headers.get("Set-Cookie")]).filter(Boolean);
const valorCookie = (res, n) => cookiesDe(res).map((x) => x.match(new RegExp("^" + n + "=([^;]*)"))).find(Boolean)?.[1];

assert.equal(await pedir(tienda, "/carrito"), null, "otras rutas siguen como siempre");
assert.deepEqual(await (await pedir(apagada, "/cuenta/yo")).json(), { activo: false }, "sin secretos de Google no se muestra nada");
assert.equal((await pedir(apagada, "/cuenta/google")).status, 404);
assert.equal((await pedir(apagada, "/privacidad")).status, 200);
// sin Google activado, "Pedir ya" va al motor como siempre
assert.equal((await (await pedir(apagada, "/cuenta/pedido", { metodo: "POST", body: JSON.stringify({ codigo: "TCC-CCCCC", texto: "x" }) })).json()).anonimo, "TCC-CCCCC");

assert.deepEqual(await (await pedir(tienda, "/cuenta/yo")).json(), { activo: true, cliente: null });
// ida a Google
let res = await pedir(tienda, "/cuenta/google?volver=" + encodeURIComponent("/?cat=perfumes"));
assert.equal(res.status, 302);
const ida = new URL(res.headers.get("Location"));
assert.equal(ida.origin + ida.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
assert.equal(ida.searchParams.get("redirect_uri"), ORIGEN + "/cuenta/google/vuelta");
assert.equal(ida.searchParams.get("scope"), "openid email profile");
assert.equal(ida.searchParams.get("code_challenge_method"), "S256");
const estado = valorCookie(res, "tcc_g");
assert.ok(estado);
assert.match(cookiesDe(res)[0], /HttpOnly; Secure; SameSite=Lax/);
// vuelta con "state" cambiado: no entra
res = await pedir(tienda, `/cuenta/google/vuelta?code=abc&state=otro`, { cookie: "tcc_g=" + estado });
assert.match(res.headers.get("Location"), /cuenta=error/);
// tocó Cancelar en Google
res = await pedir(tienda, `/cuenta/google/vuelta?error=access_denied&state=${ida.searchParams.get("state")}`, { cookie: "tcc_g=" + estado });
assert.match(res.headers.get("Location"), /cuenta=cancelado/);
// vuelta buena
res = await pedir(tienda, `/cuenta/google/vuelta?code=abc&state=${ida.searchParams.get("state")}`, { cookie: "tcc_g=" + estado });
assert.equal(res.headers.get("Location"), "/?cat=perfumes&cuenta=nueva");
assert.equal(googleVio.client_secret, "secreto-de-google"); assert.equal(googleVio.code, "abc"); assert.ok(googleVio.code_verifier.length > 40);
const sesion = valorCookie(res, "tcc_s");
assert.ok(sesion);
assert.match(cookiesDe(res).find((x) => x.startsWith("tcc_s=")), /Max-Age=15552000; HttpOnly; Secure; SameSite=Lax/);
// "Mi cuenta"
let yo = await (await pedir(tienda, "/cuenta/yo", { cookie: "tcc_s=" + sesion })).json();
assert.equal(yo.cliente.nombre, "María López"); assert.equal(yo.beneficio, "10 % de descuento en tu próxima compra");
// cookie cambiada a mano: no vale
const [datos, firma] = sesion.split(".");
const trucha = b64({ c: juan, v: Date.now() + 9e9 }) + "." + firma;
assert.equal((await (await pedir(tienda, "/cuenta/yo", { cookie: "tcc_s=" + trucha })).json()).cliente, null);
assert.equal(await leerSesion({ ...tienda, GOOGLE_CLIENT_SECRET: "otro" }, new Request(ORIGEN, { headers: { Cookie: "tcc_s=" + sesion } })), null);
assert.equal(await leerSesion(tienda, new Request(ORIGEN, { headers: { Cookie: "tcc_s=" + (await firmarSesion(tienda, 5, Date.now() - 200 * 864e5)) } })), null, "vencida");
// pedido con la sesión abierta: queda unido a María
await pedir(tienda, "/cuenta/pedido", { cookie: "tcc_s=" + sesion, metodo: "POST", body: JSON.stringify({ codigo: "TCC-DDDDD", texto: "🧾 Pedido TCC-DDDDD\nN° 9 · Algo — 59.000 Gs" }) });
yo = await (await pedir(tienda, "/cuenta/yo", { cookie: "tcc_s=" + sesion })).json();
assert.deepEqual(yo.pedidos.map((p) => p.codigo), ["TCC-DDDDD"]);
// datos: solo desde la propia tienda
assert.equal((await pedir(tienda, "/cuenta/datos", { cookie: "tcc_s=" + sesion, metodo: "POST", origen: "https://otra-web.com", body: "{}" })).status, 403);
res = await pedir(tienda, "/cuenta/datos", { cookie: "tcc_s=" + sesion, metodo: "POST", origen: ORIGEN, body: JSON.stringify({ celular: "0991 000 111", ciudad: "Asunción" }) });
assert.equal((await res.json()).cliente.ciudad, "Asunción");
assert.equal((await pedir(tienda, "/cuenta/datos", { metodo: "POST", origen: ORIGEN, body: "{}" })).status, 401, "sin sesión");
// volver solo a páginas de la tienda
for (const malo of ["//otra-web.com", "https://otra-web.com", "/\\otra-web.com", "javascript:alert(1)"]) {
  res = await pedir(tienda, "/cuenta/google?volver=" + encodeURIComponent(malo));
  const g = JSON.parse(Buffer.from(valorCookie(res, "tcc_g"), "base64url").toString());
  assert.equal(g.d, "/", malo);
}
// el token de Google se controla
assert.throws(() => datosDelToken(token({ iss: "https://accounts.google.com", aud: "otro", exp: Date.now() / 1000 + 60, sub: "1", email: "a@b.c" }), CLIENT_ID));
assert.throws(() => datosDelToken(token({ iss: "https://malo.com", aud: CLIENT_ID, exp: Date.now() / 1000 + 60, sub: "1", email: "a@b.c" }), CLIENT_ID));
assert.throws(() => datosDelToken(token({ iss: "accounts.google.com", aud: CLIENT_ID, exp: Date.now() / 1000 - 1, sub: "1", email: "a@b.c" }), CLIENT_ID));
assert.throws(() => datosDelToken(token({ iss: "accounts.google.com", aud: CLIENT_ID, exp: Date.now() / 1000 + 60, sub: "1", email: "a@b.c", email_verified: false }), CLIENT_ID));
// cerrar sesión y borrar cuenta
res = await pedir(tienda, "/cuenta/salir", { cookie: "tcc_s=" + sesion, metodo: "POST", origen: ORIGEN });
assert.match(cookiesDe(res)[0], /^tcc_s=; .*Max-Age=0/);
res = await pedir(tienda, "/cuenta/borrar", { cookie: "tcc_s=" + sesion, metodo: "POST", origen: ORIGEN });
assert.equal((await res.json()).ok, true);
assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM clientes WHERE correo = 'maria@gmail.com'").first()).n, 0);
assert.equal((await db.prepare("SELECT cliente_id FROM pedidos WHERE codigo = 'TCC-DDDDD'").first()).cliente_id, null, "el pedido queda, sin la cuenta");
yo = await pedir(tienda, "/cuenta/yo", { cookie: "tcc_s=" + sesion });
assert.equal((await yo.json()).cliente, null, "cuenta borrada: sesión cerrada");

console.log("clientes: todo bien ✅");
