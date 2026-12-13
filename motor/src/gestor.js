// ============================================================
//  GESTOR DE PEDIDOS (panel privado, como un gestor de tareas)
// ============================================================
//  Todo se guarda en la base D1 "PEDIDOS" (no usa KV, así no suma al límite diario de KV).
//  Las fotos (boleta de envío, comprobantes) se achican en el celular antes de subirlas y
//  se guardan en la misma base: no hace falta R2 ni ningún servicio pago.
//
//  GET  /gestor                 → el panel (pide la clave; no está enlazado desde la tienda y no se indexa)
//  POST /pedido-nuevo           → la tienda avisa que el cliente tocó "Pedir ya" (código TCC-XXXXX y texto)
//  GET  /gestor/api/pedidos     → lista (header X-Clave)
//  POST /gestor/api/crear       → pedido cargado a mano
//  POST /gestor/api/editar      → celular, nombre, total, transportadora, guía
//  POST /gestor/api/estado      → cambia el estado
//  POST /gestor/api/aviso       → anota que se le avisó al cliente por WhatsApp
//  POST /gestor/api/nota        → nota de texto y/o foto
//  POST /gestor/api/borrar-nota → borra una nota
//  GET  /gestor/foto?n=…&t=…    → la foto de una nota (con su código secreto, para verla o mandarla)
//  GET  /gestor/api/clientes    → clientes que entraron con Google (nombre, correo, alta, pedidos, compras)
//  POST /gestor/api/beneficio   → beneficio de un cliente ({id, beneficio}) o de todos ({general})

export const ESTADOS = ["nuevo", "cobrado", "comprado", "enviado", "entregado", "cancelado"];
const ABIERTOS = ["nuevo", "cobrado", "comprado", "enviado"];
const HORA = 3600e3;
// Horas que puede quedar un pedido en cada estado antes de marcarlo como atrasado.
export const LIMITE_HORAS = { nuevo: 3, cobrado: 24, comprado: 48, enviado: 120 };
const MAX_FOTO = 1_400_000; // caracteres en base64 (~1 MB); el límite de D1 por fila es 2 MB

import { listarClientes, guardarBeneficioGeneral } from "./clientes.js";

const NO_INDEX = { "X-Robots-Tag": "noindex, nofollow, noarchive", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const json = (o, status = 200) => Response.json(o, { status, headers: NO_INDEX });

const esquemaListo = new WeakSet();
export async function esquema(db) {
  if (esquemaListo.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS pedidos (id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT UNIQUE, creado INTEGER, cambio INTEGER,
      estado TEXT, texto TEXT, total INTEGER, celular TEXT, nombre TEXT, origen TEXT, transporte TEXT, guia TEXT, avisado TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS notas (id INTEGER PRIMARY KEY AUTOINCREMENT, pedido_id INTEGER, creado INTEGER, texto TEXT,
      foto TEXT, token TEXT, sistema INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS notas_pedido ON notas(pedido_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS pedidos_estado ON pedidos(estado, cambio)`),
    // Clientes que entraron a la tienda con su cuenta de Google (ver clientes.js)
    db.prepare(`CREATE TABLE IF NOT EXISTS clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, google TEXT UNIQUE, correo TEXT, nombre TEXT,
      foto TEXT, alta INTEGER, ultimo INTEGER, ingresos INTEGER DEFAULT 1, celular TEXT, ciudad TEXT, beneficio TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT)`),
  ]);
  // Cada pedido puede quedar unido a un cliente registrado (columna nueva: en una base vieja se agrega una sola vez).
  try { await db.prepare("ALTER TABLE pedidos ADD COLUMN cliente_id INTEGER").run(); } catch (e) {}
  await db.prepare("CREATE INDEX IF NOT EXISTS pedidos_cliente ON pedidos(cliente_id)").run();
  esquemaListo.add(db);
}

const azar = (n, abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789") => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => abc[x % abc.length]).join("");
};
export const nuevoCodigo = () => "TCC-" + azar(5);
const limpiarCel = (s) => String(s || "").replace(/[^\d+ ]/g, "").slice(0, 20).trim();

// Total del pedido sacado del texto que arma la tienda ("Total productos: 229.000 Gs" o "— 229.000 Gs").
export function totalDelTexto(t) {
  const m = String(t).match(/Total productos:\s*([\d.]+)/i) || String(t).match(/—\s*([\d.]+)\s*Gs/);
  return m ? parseInt(m[1].replace(/\./g, ""), 10) || null : null;
}

// Lo que falta hacer en cada pedido (lo que el panel le recuerda a quien opera).
export function queFalta(p, tieneFoto, ahora = Date.now()) {
  const f = [];
  if (!ABIERTOS.includes(p.estado)) return { tareas: f, atrasado: false, horas: 0 };
  if (!p.celular) f.push("Anotar el celular del cliente");
  if (p.avisado !== p.estado) f.push("Avisarle al cliente por WhatsApp");
  if (p.estado === "nuevo") f.push("Confirmar el pedido y cobrar la transferencia");
  if (p.estado === "cobrado") f.push("Comprar los productos");
  if (p.estado === "comprado") f.push("Despachar y subir la foto de la boleta de envío");
  if (p.estado === "enviado" && !tieneFoto) f.push("Subir la foto de la boleta de envío");
  if (p.estado === "enviado") f.push("Confirmar que el cliente recibió y cerrar");
  const horas = (ahora - p.cambio) / HORA;
  return { tareas: f, atrasado: horas > LIMITE_HORAS[p.estado], horas: Math.floor(horas) };
}

async function nota(db, pedidoId, texto, sistema = 1) {
  await db.prepare("INSERT INTO notas (pedido_id, creado, texto, sistema) VALUES (?, ?, ?, ?)").bind(pedidoId, Date.now(), texto, sistema).run();
}

// Guarda un pedido (desde la tienda, desde la web sin WhatsApp o cargado a mano).
export async function crearPedido(db, { codigo, texto, celular = "", nombre = "", origen = "web", clienteId = null }) {
  await esquema(db);
  texto = String(texto || "").slice(0, 4000).trim();
  if (!texto) return { ok: false, error: "Falta el pedido" };
  // El código viene de la tienda o del mensaje pegado ("🧾 Pedido TCC-XXXXX"); si no hay, se crea uno.
  if (!/^TCC-[A-Z0-9]{5}$/.test(codigo || "")) codigo = texto.match(/\bTCC-[A-Z0-9]{5}\b/)?.[0] || nuevoCodigo();
  const ahora = Date.now();
  // Freno contra abusos: como mucho 300 pedidos nuevos por hora.
  const r = await db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE creado > ?").bind(ahora - HORA).first();
  if ((r?.n || 0) > 300) return { ok: false, error: "Demasiados pedidos seguidos" };
  const res = await db.prepare(`INSERT OR IGNORE INTO pedidos (codigo, creado, cambio, estado, texto, total, celular, nombre, origen, cliente_id)
    VALUES (?, ?, ?, 'nuevo', ?, ?, ?, ?, ?, ?)`).bind(codigo, ahora, ahora, texto, totalDelTexto(texto), limpiarCel(celular), String(nombre).slice(0, 80), origen, clienteId || null).run();
  return { ok: true, codigo, nuevo: !!res.meta?.changes };
}

// El plan gratis de D1 deja 500 MB por base: las fotos de pedidos cerrados hace más de 60 días se borran solas
// (el pedido y sus notas de texto quedan). Corre como mucho una vez por día.
export const DIAS_FOTOS = 60;
let ultimaLimpieza = 0;
export async function limpiarFotosViejas(db, ahora = Date.now()) {
  if (ahora - ultimaLimpieza < 24 * HORA) return 0;
  ultimaLimpieza = ahora;
  const r = await db.prepare(`UPDATE notas SET foto = NULL, texto = texto || ' (foto borrada a los ${DIAS_FOTOS} días)'
    WHERE foto IS NOT NULL AND pedido_id IN (SELECT id FROM pedidos WHERE estado IN ('entregado','cancelado') AND cambio < ?)`)
    .bind(ahora - DIAS_FOTOS * 24 * HORA).run();
  return r.meta?.changes || 0;
}

async function listar(db, ver) {
  await esquema(db);
  try { await limpiarFotosViejas(db); } catch (e) {}
  const filtro = ver === "cerrados" ? "estado IN ('entregado','cancelado')" : ver === "todos" ? "1=1" : "estado IN ('nuevo','cobrado','comprado','enviado')";
  const { results: pedidos } = await db.prepare(`SELECT pedidos.*, clientes.nombre AS cliente_nombre, clientes.correo AS cliente_correo
    FROM pedidos LEFT JOIN clientes ON clientes.id = pedidos.cliente_id WHERE ${filtro} ORDER BY cambio ASC LIMIT 300`).all();
  if (!pedidos.length) return [];
  // (D1 acepta pocos parámetros por consulta: las notas se buscan con una subconsulta)
  const { results: notas } = await db.prepare(`SELECT id, pedido_id, creado, texto, token, sistema, foto IS NOT NULL AS hayfoto
    FROM notas WHERE pedido_id IN (SELECT id FROM pedidos WHERE ${filtro} ORDER BY cambio ASC LIMIT 300) ORDER BY id ASC`).all();
  const porPedido = {};
  for (const n of notas) (porPedido[n.pedido_id] ||= []).push({ ...n, hayfoto: !!n.hayfoto });
  const ahora = Date.now();
  return pedidos.map((p) => {
    const ns = porPedido[p.id] || [];
    return { ...p, notas: ns, ...queFalta(p, ns.some((n) => n.hayfoto), ahora) };
  });
}

async function cuerpo(req) { try { return await req.json(); } catch { return {}; } }

export async function rutasGestor(req, env, url) {
  const p = url.pathname;
  if (p !== "/gestor" && !p.startsWith("/gestor/") && p !== "/pedido-nuevo") return null;
  const db = env.PEDIDOS;

  // La tienda avisa el pedido con navigator.sendBeacon (texto plano, sin datos del cliente).
  if (p === "/pedido-nuevo") {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST") return new Response("Usá POST", { status: 405, headers: cors });
    if (!db) return Response.json({ ok: false, error: "Base de pedidos sin conectar" }, { status: 503, headers: cors });
    let b; try { b = JSON.parse(await req.text()); } catch { b = {}; }
    const r = await crearPedido(db, { codigo: b.codigo, texto: b.texto, origen: "whatsapp" });
    return Response.json(r, { status: r.ok ? 200 : 400, headers: { ...cors, "Cache-Control": "no-store" } });
  }

  if (p === "/gestor") return new Response(PANEL, { headers: { ...NO_INDEX, "Content-Type": "text/html; charset=utf-8" } });

  // Foto de una nota: se abre con su código secreto (así se puede ver en el panel o mandar el link al cliente).
  if (p === "/gestor/foto") {
    if (!db) return new Response("Sin base", { status: 503 });
    await esquema(db);
    const n = await db.prepare("SELECT foto, token FROM notas WHERE id = ?").bind(Number(url.searchParams.get("n")) || 0).first();
    if (!n?.foto || !n.token || n.token !== url.searchParams.get("t")) return new Response("No existe", { status: 404, headers: NO_INDEX });
    const bin = Uint8Array.from(atob(n.foto), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { ...NO_INDEX, "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  }

  // Todo lo demás pide la clave.
  if (!env.CLAVE || req.headers.get("X-Clave") !== env.CLAVE) return json({ ok: false, error: "Clave incorrecta" }, 401);
  if (!db) return json({ ok: false, error: "Falta conectar la base de pedidos (D1) al motor" }, 503);
  await esquema(db);

  if (p === "/gestor/api/pedidos") return json({ ok: true, pedidos: await listar(db, url.searchParams.get("ver")), limites: LIMITE_HORAS });
  if (p === "/gestor/api/clientes") return json({ ok: true, ...(await listarClientes(db)) });
  if (req.method !== "POST") return json({ ok: false, error: "Usá POST" }, 405);
  const b = await cuerpo(req);
  if (p === "/gestor/api/beneficio") {
    if (b.general !== undefined) await guardarBeneficioGeneral(db, b.general);
    else await db.prepare("UPDATE clientes SET beneficio = ? WHERE id = ?").bind(String(b.beneficio || "").slice(0, 300).trim(), Number(b.id) || 0).run();
    return json({ ok: true });
  }
  const id = Number(b.id) || 0;

  if (p === "/gestor/api/crear") {
    const r = await crearPedido(db, { texto: b.texto, celular: b.celular, nombre: b.nombre, origen: "manual" });
    return json(r, r.ok ? 200 : 400);
  }
  const ped = await db.prepare("SELECT * FROM pedidos WHERE id = ?").bind(id).first();
  if (!ped && p !== "/gestor/api/borrar-nota") return json({ ok: false, error: "No existe ese pedido" }, 404);

  if (p === "/gestor/api/editar") {
    const total = b.total === "" || b.total == null ? null : parseInt(String(b.total).replace(/\D/g, ""), 10) || null;
    await db.prepare("UPDATE pedidos SET celular = ?, nombre = ?, total = ?, transporte = ?, guia = ? WHERE id = ?")
      .bind(limpiarCel(b.celular), String(b.nombre || "").slice(0, 80), total, String(b.transporte || "").slice(0, 60), String(b.guia || "").slice(0, 60), id).run();
    return json({ ok: true });
  }
  if (p === "/gestor/api/estado") {
    if (!ESTADOS.includes(b.estado)) return json({ ok: false, error: "Estado desconocido" }, 400);
    if (b.estado !== ped.estado) {
      await db.prepare("UPDATE pedidos SET estado = ?, cambio = ? WHERE id = ?").bind(b.estado, Date.now(), id).run();
      await nota(db, id, `Pasó de "${ped.estado}" a "${b.estado}"`);
    }
    return json({ ok: true });
  }
  if (p === "/gestor/api/aviso") {
    await db.prepare("UPDATE pedidos SET avisado = ? WHERE id = ?").bind(ped.estado, id).run();
    await nota(db, id, `Aviso por WhatsApp (${ped.estado}): ${String(b.texto || "").slice(0, 600)}`);
    return json({ ok: true });
  }
  if (p === "/gestor/api/nota") {
    const texto = String(b.texto || "").slice(0, 2000).trim();
    let foto = null;
    if (b.foto) {
      const m = String(b.foto).match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return json({ ok: false, error: "La foto tiene que ser JPG" }, 400);
      if (m[1].length > MAX_FOTO) return json({ ok: false, error: "La foto es muy pesada" }, 413);
      foto = m[1];
    }
    if (!texto && !foto) return json({ ok: false, error: "Nota vacía" }, 400);
    await db.prepare("INSERT INTO notas (pedido_id, creado, texto, foto, token, sistema) VALUES (?, ?, ?, ?, ?, 0)")
      .bind(id, Date.now(), texto, foto, foto ? azar(20, "abcdefghijkmnpqrstuvwxyz23456789") : null).run();
    return json({ ok: true });
  }
  if (p === "/gestor/api/borrar-nota") {
    await db.prepare("DELETE FROM notas WHERE id = ? AND sistema = 0").bind(Number(b.nota) || 0).run();
    return json({ ok: true });
  }
  return json({ ok: false, error: "No existe" }, 404);
}

// ------------------------------------------------------------
//  El panel (una sola página; guarda la clave en este celular)
// ------------------------------------------------------------
const PANEL = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive">
<meta name="referrer" content="no-referrer"><title>Pedidos TCC</title>
<style>
*{box-sizing:border-box}body{font-family:system-ui,sans-serif;margin:0;background:#eef2f8;color:#14213d}
header{position:sticky;top:0;background:#1f4fd1;color:#fff;padding:10px 14px;z-index:5;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
header h1{font-size:1.1rem;margin:0;flex:1}header button,header select{border:0;border-radius:999px;padding:7px 12px;font-weight:700}
main{max-width:820px;margin:auto;padding:12px}.resumen{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}
.resumen span{background:#fff;border-radius:10px;padding:8px 10px;font-size:.9rem}.resumen b{font-size:1.1rem}
.card{background:#fff;border:1px solid #d9e0ec;border-left:6px solid #9aa7c2;border-radius:12px;padding:12px;margin:0 0 12px}
.card.atrasado{border-left-color:#d62828;background:#fff7f7}.card.e-nuevo{border-left-color:#f59e0b}.card.e-cobrado{border-left-color:#16a34a}
.card.e-comprado{border-left-color:#7c3aed}.card.e-enviado{border-left-color:#0ea5e9}.top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.cod{font-weight:800;font-size:1.05rem}.est{font-size:.8rem;font-weight:800;text-transform:uppercase;padding:3px 8px;border-radius:999px;background:#e6ebf5}
.tarde{color:#d62828;font-weight:700;font-size:.85rem}.falta{margin:8px 0;padding:0;list-style:none}.falta li{padding:3px 0}.falta li:before{content:"☐ "}
pre{white-space:pre-wrap;font:inherit;font-size:.92rem;background:#f6f8fc;border-radius:8px;padding:8px;margin:8px 0;max-height:9em;overflow:auto}
.btns{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.btns button,.btns a{border:0;border-radius:999px;padding:8px 12px;font-weight:700;background:#e6ebf5;color:#14213d;text-decoration:none;font-size:.9rem;cursor:pointer}
.btns .wa{background:#25d366;color:#0b2e17}.aviso{background:#effbf3;border-radius:10px;padding:8px;margin:6px 0}.btns .sig{background:#1f4fd1;color:#fff}
details{margin-top:6px}summary{cursor:pointer;font-weight:700;color:#1f4fd1}
.notas{margin:8px 0}.nota{border-top:1px solid #eef1f7;padding:6px 0;font-size:.9rem}.nota.sis{color:#6b7690;font-size:.82rem}
.nota img{max-width:160px;max-height:160px;border-radius:8px;display:block;margin-top:4px;cursor:pointer}
.fecha{color:#6b7690;font-size:.78rem;margin-right:6px}textarea,input{width:100%;border:1px solid #c9d2e3;border-radius:8px;padding:8px;font:inherit;margin:4px 0}
.reg{font-size:.72rem;font-weight:800;background:#e0f2fe;color:#075985;border-radius:999px;padding:2px 7px;vertical-align:middle}
.cli{display:flex;gap:10px;align-items:flex-start}.cli img{width:42px;height:42px;border-radius:50%;flex:none}.cli .sub{color:#6b7690;font-size:.85rem}
.fila{display:grid;grid-template-columns:1fr 1fr;gap:6px}.oculto{display:none}#login{max-width:360px;margin:20vh auto;background:#fff;padding:20px;border-radius:14px}
#login button{width:100%;padding:10px;border:0;border-radius:999px;background:#1f4fd1;color:#fff;font-weight:800}.err{color:#d62828}
</style></head><body>
<div id="login" class="oculto"><h2>Pedidos TCC</h2><p>Escribí la clave del motor.</p><input id="clave" type="password" autocomplete="current-password"><button id="entrar">Entrar</button><p id="lerr" class="err"></p></div>
<div id="app" class="oculto">
<header><h1>Pedidos TCC</h1><select id="ver"><option value="abiertos">Abiertos</option><option value="cerrados">Cerrados</option><option value="todos">Todos</option><option value="clientes">👥 Clientes registrados</option></select>
<button id="nuevoBtn">+ Pedido</button><button id="salir">Salir</button></header>
<main><div id="nuevoForm" class="card oculto"><b>Cargar un pedido a mano</b><textarea id="nTexto" rows="4" placeholder="Pegá el mensaje del cliente"></textarea>
<div class="fila"><input id="nCel" placeholder="Celular"><input id="nNom" placeholder="Nombre"></div><div class="btns"><button class="sig" id="nGuardar">Guardar</button></div></div>
<div class="resumen" id="resumen"></div><div id="lista">Cargando…</div></main></div>
<script>
const ESTADOS = ["nuevo","cobrado","comprado","enviado","entregado","cancelado"];
const SIG = {nuevo:"cobrado",cobrado:"comprado",comprado:"enviado",enviado:"entregado"};
const BOTON = {nuevo:"Ya cobré ✅",cobrado:"Ya compré 🛒",comprado:"Ya envié 🚚",enviado:"Recibió, cerrar 🎉"};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
const gs = (n) => n ? Number(n).toLocaleString("es-PY") + " Gs" : "";
const fecha = (t) => new Date(t).toLocaleString("es-PY",{timeZone:"America/Asuncion",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
let clave = localStorage.getItem("tccClave") || "", pedidos = [], abiertos = new Set(), avisoAbierto = 0;
const linkWa = (p, txt) => "https://wa.me/" + wa(p.celular) + "?text=" + encodeURIComponent(txt);
async function api(ruta, datos) {
  const r = await fetch("/gestor/api/" + ruta, datos ? {method:"POST",headers:{"Content-Type":"application/json","X-Clave":clave},body:JSON.stringify(datos)} : {headers:{"X-Clave":clave}});
  const j = await r.json().catch(() => ({ok:false,error:"Error"}));
  if (r.status === 401) { localStorage.removeItem("tccClave"); mostrarLogin("Clave incorrecta"); throw new Error("clave"); }
  if (!j.ok) { alert(j.error || "No se pudo"); throw new Error(j.error); }
  return j;
}
function mostrarLogin(e) { $("#app").classList.add("oculto"); $("#login").classList.remove("oculto"); $("#lerr").textContent = e || ""; }
$("#entrar").onclick = () => { clave = $("#clave").value.trim(); localStorage.setItem("tccClave", clave); $("#login").classList.add("oculto"); $("#app").classList.remove("oculto"); cargar(); };
$("#salir").onclick = () => { localStorage.removeItem("tccClave"); clave = ""; mostrarLogin(); };
$("#ver").onchange = cargar;
$("#nuevoBtn").onclick = () => $("#nuevoForm").classList.toggle("oculto");
$("#nGuardar").onclick = async () => { await api("crear",{texto:$("#nTexto").value,celular:$("#nCel").value,nombre:$("#nNom").value}); $("#nTexto").value=$("#nCel").value=$("#nNom").value=""; $("#nuevoForm").classList.add("oculto"); cargar(); };
function wa(cel) { const d = String(cel||"").replace(/\\D/g,""); return d ? (d.startsWith("595") ? d : "595" + d.replace(/^0/,"")) : ""; }
function mensaje(p) {
  const hola = "¡Hola" + (p.nombre ? " " + p.nombre.split(" ")[0] : "") + "!";
  if (p.estado === "nuevo") return hola + " Recibimos tu pedido " + p.codigo + " en Tu Centro de Compras 🛍️" + (p.total ? "\\nTotal de productos: " + gs(p.total) : "") + "\\nPara confirmarlo te pasamos los datos para la transferencia.";
  if (p.estado === "cobrado") return hola + " Confirmamos tu pago del pedido " + p.codigo + " ✅ Ya lo estamos preparando.";
  if (p.estado === "comprado") return hola + " Tu pedido " + p.codigo + " ya está listo y sale muy pronto 📦";
  if (p.estado === "enviado") return hola + " Tu pedido " + p.codigo + " ya salió 🚚" + (p.transporte ? "\\nTransportadora: " + p.transporte : "") + (p.guia ? "\\nN° de guía: " + p.guia : "") + "\\nTe mandamos la boleta de envío.";
  if (p.estado === "entregado") return hola + " ¡Gracias por tu compra en Tu Centro de Compras! Que lo disfrutes. Te esperamos de nuevo 🙌";
  return hola;
}
async function cargar() {
  if (!clave) return mostrarLogin();
  if ($("#ver").value === "clientes") return cargarClientes();
  const j = await api("pedidos?ver=" + $("#ver").value);
  pedidos = j.pedidos;
  const abiertosN = pedidos.filter((p) => p.tareas.length);
  const cuenta = (e) => pedidos.filter((p) => p.estado === e).length;
  const tarde = pedidos.filter((p) => p.atrasado).length, sinAviso = pedidos.filter((p) => p.tareas.includes("Avisarle al cliente por WhatsApp")).length;
  $("#resumen").innerHTML = $("#ver").value !== "abiertos" ? "" : '<span>⏰ Atrasados <b>' + tarde + '</b></span><span>📣 Sin avisar <b>' + sinAviso + '</b></span>' +
    '<span>💰 Por cobrar <b>' + cuenta("nuevo") + '</b></span><span>🛒 Por comprar <b>' + cuenta("cobrado") + '</b></span><span>🚚 Por enviar <b>' + cuenta("comprado") + '</b></span><span>📦 En camino <b>' + cuenta("enviado") + '</b></span>';
  document.title = (abiertosN.length ? "(" + abiertosN.length + ") " : "") + "Pedidos TCC";
  pedidos.sort((a, b) => (b.atrasado - a.atrasado) || (a.cambio - b.cambio));
  $("#lista").innerHTML = pedidos.map(tarjeta).join("") || "<p>No hay pedidos acá. 🎉</p>";
}
function tarjeta(p) {
  const fotos = p.notas.filter((n) => n.hayfoto);
  const notas = p.notas.map((n) => '<div class="nota' + (n.sistema ? " sis" : "") + '"><span class="fecha">' + fecha(n.creado) + '</span>' + esc(n.texto) +
    (n.hayfoto ? '<img src="/gestor/foto?n=' + n.id + '&t=' + n.token + '" loading="lazy" data-ver="' + n.id + '">' : "") +
    (!n.sistema ? ' <button data-borrar="' + n.id + '" style="border:0;background:none;color:#d62828">borrar</button>' : "") + '</div>').join("");
  const abierto = abiertos.has(p.id) ? " open" : "";
  return '<div class="card e-' + p.estado + (p.atrasado ? " atrasado" : "") + '" data-id="' + p.id + '">' +
    '<div class="top"><span class="cod">' + esc(p.codigo) + (p.nombre ? " · " + esc(p.nombre) : "") + (p.cliente_id ? ' <span class="reg" title="' + esc(p.cliente_correo || "") + '">👤 registrado</span>' : "") + '</span><span class="est">' + p.estado + '</span></div>' +
    '<div>' + (p.total ? "💰 " + gs(p.total) + " · " : "") + (p.celular ? "📱 " + esc(p.celular) + " · " : "") + "🕒 " + fecha(p.creado) +
    (p.tareas.length ? ' · <span class="' + (p.atrasado ? "tarde" : "") + '">' + p.horas + ' h en este paso' + (p.atrasado ? " (atrasado)" : "") + '</span>' : "") + '</div>' +
    (p.tareas.length ? '<ul class="falta">' + p.tareas.map((t) => "<li>" + esc(t) + "</li>").join("") + '</ul>' : "") +
    '<div class="btns">' + (SIG[p.estado] ? '<button class="sig" data-sig="' + p.id + '">' + BOTON[p.estado] + '</button>' : "") +
    '<button class="wa" data-wa="' + p.id + '">Avisar por WhatsApp</button>' + (fotos.length ? '<button class="wa" data-comp="' + p.id + '">Mandar boleta 📎</button>' : "") +
    (p.estado === "cobrado" ? '<a data-compras="' + p.id + '" href="#">Qué comprar</a>' : "") + '</div>' +
    '<div class="aviso' + (avisoAbierto === p.id ? "" : " oculto") + '" data-aviso="' + p.id + '"><textarea rows="4" data-avtxt>' + esc(mensaje(p)) + '</textarea>' +
    '<div class="btns"><a class="wa" data-avlink target="_blank" rel="noopener" href="' + linkWa(p, mensaje(p)) + '">Abrir WhatsApp y mandar</a><button data-avcerrar>Cancelar</button></div></div>' +
    '<details' + abierto + ' data-det="' + p.id + '"><summary>Detalle, fotos y notas (' + p.notas.filter((n) => !n.sistema).length + ')</summary>' +
    '<pre>' + esc(p.texto) + '</pre>' +
    '<div class="fila"><input data-c="celular" value="' + esc(p.celular) + '" placeholder="Celular"><input data-c="nombre" value="' + esc(p.nombre) + '" placeholder="Nombre"></div>' +
    '<div class="fila"><input data-c="transporte" value="' + esc(p.transporte) + '" placeholder="Transportadora"><input data-c="guia" value="' + esc(p.guia) + '" placeholder="N° de guía"></div>' +
    '<div class="fila"><input data-c="total" value="' + (p.total || "") + '" placeholder="Total (Gs)" inputmode="numeric"><select data-estado style="border-radius:8px;margin:4px 0">' + ESTADOS.map((e) => '<option' + (e === p.estado ? " selected" : "") + '>' + e + '</option>').join("") + '</select></div>' +
    '<div class="btns"><button data-guardar="' + p.id + '">Guardar datos</button></div>' +
    '<div class="notas">' + notas + '</div>' +
    '<textarea data-notatxt rows="2" placeholder="Escribí una nota (opcional)"></textarea><input type="file" accept="image/*" data-foto>' +
    '<div class="btns"><button class="sig" data-nota="' + p.id + '">Agregar nota / foto</button></div></details></div>';
}
// Achica la foto en el celular (máx. 1280 px, JPG de unos 150 a 350 KB) para que pese poco y entre gratis en la base.
function achicar(file) {
  return new Promise((ok, mal) => {
    const img = new Image(); img.onload = () => {
      let { width: w, height: h } = img; const k = Math.min(1, 1280 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h);
      let q = 0.7, d = c.toDataURL("image/jpeg", q); while (d.length > 500000 && q > 0.3) { q -= 0.1; d = c.toDataURL("image/jpeg", q); }
      URL.revokeObjectURL(img.src); ok(d);
    }; img.onerror = () => mal(new Error("No se pudo leer la foto")); img.src = URL.createObjectURL(file);
  });
}
document.addEventListener("toggle", (e) => { const id = Number(e.target.dataset?.det); if (id) e.target.open ? abiertos.add(id) : abiertos.delete(id); }, true);
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button,a,img"); if (!b) return;
  const card = b.closest(".card"), p = pedidos.find((x) => x.id === Number(card?.dataset.id));
  try {
    if (b.dataset.sig) {
      const s = SIG[p.estado];
      if (s === "enviado" && !p.notas.some((n) => n.hayfoto) && !confirm("Todavía no subiste la foto de la boleta. ¿Marcar como enviado igual?")) return;
      avisoAbierto = p.id; await api("estado", { id: p.id, estado: s }); await cargar();
    }
    else if (b.dataset.wa) { avisoAbierto = avisoAbierto === p.id ? 0 : p.id; card.querySelector(".aviso").classList.toggle("oculto", avisoAbierto !== p.id); }
    else if (b.dataset.avcerrar !== undefined) { avisoAbierto = 0; card.querySelector(".aviso").classList.add("oculto"); }
    else if (b.dataset.avlink !== undefined) { const txt = card.querySelector("[data-avtxt]").value; avisoAbierto = 0; api("aviso", { id: p.id, texto: txt }).then(cargar).catch(() => {}); }
    else if (b.dataset.comp) await mandarBoleta(p);
    else if (b.dataset.compras !== undefined) { e.preventDefault(); const cods = [...p.texto.matchAll(/N° (\\d+)[^\\n]*?x(\\d+)/g)].map((m) => "#" + m[1] + " x" + m[2]).join("\\n") || [...p.texto.matchAll(/N° (\\d+)/g)].map((m) => "#" + m[1] + " x1").join("\\n"); window.open("/compras?clave=" + encodeURIComponent(clave) + "&pedido=" + encodeURIComponent(cods), "_blank", "noopener"); }
    else if (b.dataset.guardar) {
      const d = { id: p.id }; card.querySelectorAll("[data-c]").forEach((i) => d[i.dataset.c] = i.value);
      await api("editar", d); const est = card.querySelector("[data-estado]").value;
      if (est !== p.estado) await api("estado", { id: p.id, estado: est });
      cargar();
    }
    else if (b.dataset.nota) {
      const txt = card.querySelector("[data-notatxt]").value, f = card.querySelector("[data-foto]").files[0];
      b.disabled = true; b.textContent = "Subiendo…";
      await api("nota", { id: p.id, texto: txt, foto: f ? await achicar(f) : null }); cargar();
    }
    else if (b.dataset.borrar) { if (confirm("¿Borrar esta nota?")) { await api("borrar-nota", { id: p.id, nota: Number(b.dataset.borrar) }); cargar(); } }
    else if (b.dataset.ver) window.open(b.src, "_blank", "noopener");
  } catch (err) { if (b.dataset.nota) { b.disabled = false; b.textContent = "Agregar nota / foto"; } }
});
// ---- Clientes registrados (entraron a la tienda con Google): para premiarlos con beneficios ----
let clientes = [];
async function cargarClientes() {
  const j = await api("clientes");
  clientes = j.clientes;
  const compraron = clientes.filter((c) => c.entregados > 0).length;
  $("#resumen").innerHTML = '<span>👥 Registrados <b>' + clientes.length + '</b></span><span>🛍️ Con compras entregadas <b>' + compraron + '</b></span>';
  document.title = "Clientes TCC";
  $("#lista").innerHTML = '<div class="card"><b>🎁 Beneficio para todos los registrados</b><p class="sub" style="margin:4px 0;color:#6b7690;font-size:.85rem">Lo ve cada cliente en "Mi cuenta" y sale en su mensaje de WhatsApp. Si un cliente tiene uno propio, ve el suyo.</p>' +
    '<textarea id="benGeneral" rows="2" maxlength="300" placeholder="Ej.: 10 % de descuento en tu próxima compra">' + esc(j.general) + '</textarea>' +
    '<div class="btns"><button class="sig" data-bengen>Guardar beneficio para todos</button>' + (clientes.length ? '<button data-correos>Copiar todos los correos</button>' : "") + '</div></div>' +
    (clientes.map(tarjetaCliente).join("") || "<p>Todavía no entró ningún cliente con Google.</p>");
}
function tarjetaCliente(c) {
  return '<div class="card" data-cli="' + c.id + '"><div class="cli">' + (c.foto ? '<img src="' + esc(c.foto) + '" alt="" referrerpolicy="no-referrer">' : "") +
    '<div><b>' + esc(c.nombre) + '</b><br><a href="mailto:' + esc(c.correo) + '">' + esc(c.correo) + '</a>' +
    '<div class="sub">Alta: ' + fecha(c.alta) + ' · Último ingreso: ' + fecha(c.ultimo) + ' · Entró ' + c.ingresos + ' veces</div>' +
    '<div class="sub">🧾 ' + c.pedidos + ' pedidos · ✅ ' + c.entregados + ' entregados' + (c.comprado ? ' · 💰 ' + gs(c.comprado) : "") + (c.celular ? ' · 📱 ' + esc(c.celular) : "") + (c.ciudad ? ' · 🏙️ ' + esc(c.ciudad) : "") + '</div></div></div>' +
    '<textarea data-ben rows="2" maxlength="300" placeholder="Beneficio solo para este cliente (vacío = el de todos)">' + esc(c.beneficio || "") + '</textarea>' +
    '<div class="btns"><button data-benguardar="' + c.id + '">Guardar beneficio</button>' + (c.celular ? '<a class="wa" target="_blank" rel="noopener" href="https://wa.me/' + wa(c.celular) + '">WhatsApp</a>' : "") + '</div></div>';
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  try {
    if (b.dataset.bengen !== undefined) { await api("beneficio", { general: $("#benGeneral").value }); b.textContent = "Guardado ✅"; }
    else if (b.dataset.benguardar) { await api("beneficio", { id: Number(b.dataset.benguardar), beneficio: b.closest(".card").querySelector("[data-ben]").value }); b.textContent = "Guardado ✅"; }
    else if (b.dataset.correos !== undefined) { const t = clientes.map((c) => c.correo).join(", "); try { await navigator.clipboard.writeText(t); b.textContent = "Copiados ✅"; } catch (x) { prompt("Correos:", t); } }
  } catch (err) {}
});
// El texto del aviso se puede cambiar antes de abrir WhatsApp.
document.addEventListener("input", (e) => { if (e.target.dataset?.avtxt !== undefined) { const c = e.target.closest(".card"), p = pedidos.find((x) => x.id === Number(c.dataset.id)); c.querySelector("[data-avlink]").href = linkWa(p, e.target.value); } });
// Manda la última foto (la boleta) con el texto: en el celular abre "Compartir" y elegís WhatsApp y el chat del cliente.
async function mandarBoleta(p) {
  const n = [...p.notas].reverse().find((x) => x.hayfoto); const txt = mensaje({ ...p, estado: "enviado" });
  const url = location.origin + "/gestor/foto?n=" + n.id + "&t=" + n.token;
  const blob = await fetch(url).then((r) => r.blob()); const file = new File([blob], "boleta-" + p.codigo + ".jpg", { type: "image/jpeg" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: txt }); await api("aviso", { id: p.id, texto: txt + " [con boleta]" }); cargar(); } catch (e) {}
  } else {
    window.open(linkWa(p, txt + "\\nBoleta: " + url), "_blank", "noopener");
    api("aviso", { id: p.id, texto: txt + " [link de la boleta]" }).then(cargar).catch(() => {});
  }
}
// Se actualiza solo cada minuto (menos mientras escribís o tenés un aviso abierto).
setInterval(() => { if (clave && !document.hidden && !avisoAbierto && !document.querySelector("textarea:focus, input:focus")) cargar().catch(() => {}); }, 60000);
clave ? ($("#app").classList.remove("oculto"), cargar().catch(() => {})) : mostrarLogin();
</script></body></html>`;
