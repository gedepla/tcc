// ============================================================
//  CLIENTES REGISTRADOS (entraron a la tienda con su cuenta de Google)
// ============================================================
//  El ingreso con Google lo hace la tienda (tienda/src/cuenta.js), que guarda la sesión en una cookie firmada.
//  Los datos quedan acá, en la misma base D1 de pedidos (tcc-pedidos): tabla "clientes".
//  La tienda llama a estas funciones por RPC (la clase Clientes de index.js), que NO se puede
//  llamar desde internet: solo desde la tienda, por el "service binding" CLIENTES.
//
//  Qué gana el cliente: ve sus pedidos y en qué paso están, deja guardados su celular y su ciudad
//  (salen solos en cada "Pedir ya") y ve el beneficio que le pongas desde el panel /gestor.
import { esquema, crearPedido } from "./gestor.js";

const corto = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const limpiarCel = (s) => String(s || "").replace(/[^\d+ ]/g, "").slice(0, 20).trim();

// Lo que ve el propio cliente (nunca el id de Google)
const publico = (c) => c && { id: c.id, nombre: c.nombre, correo: c.correo, foto: c.foto, celular: c.celular || "", ciudad: c.ciudad || "", alta: c.alta };

export async function beneficioGeneral(db) {
  const r = await db.prepare("SELECT valor FROM ajustes WHERE clave = 'beneficio_general'").first();
  return r?.valor || "";
}
export async function guardarBeneficioGeneral(db, texto) {
  await esquema(db);
  await db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('beneficio_general', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor")
    .bind(corto(texto, 300)).run();
}

// Alta o ingreso. "g" son los datos que Google confirmó (sub = número de cuenta de Google, fijo para siempre).
export async function entrar(db, g) {
  await esquema(db);
  const sub = corto(g?.sub, 64), correo = corto(g?.correo, 120).toLowerCase();
  if (!sub || !correo) return { ok: false, error: "Faltan datos de Google" };
  const nombre = corto(g.nombre, 80) || correo.split("@")[0];
  const foto = /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//.test(g.foto || "") ? corto(g.foto, 400) : "";
  const ahora = Date.now();
  const r = await db.prepare(`INSERT INTO clientes (google, correo, nombre, foto, alta, ultimo, ingresos) VALUES (?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(google) DO UPDATE SET correo = excluded.correo, nombre = excluded.nombre, foto = excluded.foto, ultimo = excluded.ultimo, ingresos = ingresos + 1`)
    .bind(sub, correo, nombre, foto, ahora, ahora).run();
  const c = await db.prepare("SELECT * FROM clientes WHERE google = ?").bind(sub).first();
  return { ok: true, nuevo: c.alta === ahora && c.ingresos === 1, cliente: publico(c) };
}

// "Mi cuenta": datos, beneficio y los últimos pedidos con su estado
export async function cuenta(db, id) {
  await esquema(db);
  const c = await db.prepare("SELECT * FROM clientes WHERE id = ?").bind(Number(id) || 0).first();
  if (!c) return { ok: false, error: "No existe" };
  const { results } = await db.prepare("SELECT codigo, creado, estado, total, texto FROM pedidos WHERE cliente_id = ? ORDER BY creado DESC LIMIT 30").bind(c.id).all();
  const pedidos = results.map((p) => ({
    codigo: p.codigo, creado: p.creado, estado: p.estado, total: p.total,
    // primera línea con un producto (N° 123 …) para que el cliente lo reconozca
    resumen: corto((String(p.texto).match(/N° \d+[^\n]*/g) || []).slice(0, 2).join(" · "), 160),
  }));
  return { ok: true, cliente: publico(c), beneficio: c.beneficio || (await beneficioGeneral(db)), pedidos };
}

export async function guardarDatos(db, id, d) {
  await esquema(db);
  await db.prepare("UPDATE clientes SET celular = ?, ciudad = ? WHERE id = ?").bind(limpiarCel(d?.celular), corto(d?.ciudad, 60), Number(id) || 0).run();
  return cuenta(db, id);
}

// Pedido hecho con la sesión abierta: queda unido al cliente (y con su celular, si lo dejó guardado)
export async function pedidoDeCliente(db, id, { codigo, texto }) {
  await esquema(db);
  const c = id ? await db.prepare("SELECT id, nombre, celular FROM clientes WHERE id = ?").bind(Number(id) || 0).first() : null;
  return crearPedido(db, { codigo, texto, origen: "whatsapp", clienteId: c?.id || null, nombre: c?.nombre || "", celular: c?.celular || "" });
}

// El cliente pide borrar su cuenta: se borran sus datos; sus pedidos quedan (sin el nombre de la cuenta).
export async function borrarCuenta(db, id) {
  await esquema(db);
  id = Number(id) || 0;
  await db.batch([
    db.prepare("UPDATE pedidos SET cliente_id = NULL WHERE cliente_id = ?").bind(id),
    db.prepare("DELETE FROM clientes WHERE id = ?").bind(id),
  ]);
  return { ok: true };
}

// Para el panel /gestor: todos los registrados, con cuántos pedidos hicieron y cuánto compraron (entregados)
export async function listarClientes(db) {
  await esquema(db);
  const { results } = await db.prepare(`SELECT c.id, c.correo, c.nombre, c.foto, c.alta, c.ultimo, c.ingresos, c.celular, c.ciudad, c.beneficio,
      COUNT(p.id) AS pedidos,
      SUM(CASE WHEN p.estado = 'entregado' THEN 1 ELSE 0 END) AS entregados,
      SUM(CASE WHEN p.estado = 'entregado' THEN COALESCE(p.total, 0) ELSE 0 END) AS comprado,
      MAX(p.creado) AS ultimo_pedido
    FROM clientes c LEFT JOIN pedidos p ON p.cliente_id = c.id
    GROUP BY c.id ORDER BY c.alta DESC LIMIT 2000`).all();
  return { clientes: results.map((c) => ({ ...c, entregados: c.entregados || 0, comprado: c.comprado || 0 })), general: await beneficioGeneral(db) };
}
