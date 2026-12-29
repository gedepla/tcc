// Chat propio de las tiendas (TCC, Decora Store y COPAVE), sin servicios de afuera.
//
// Cómo funciona:
//  - Cada tienda carga /charla/widget.js con data-tienda="tcc|decora|copave": aparece un globito de chat.
//  - El cliente escribe; queda guardado en la base D1 del motor (la misma de los pedidos, gratis).
//  - Gerardo responde desde /gestor/chat/ (misma clave y sesión que el gestor de pedidos).
//  - El cliente ve la respuesta en el mismo globito (la página pregunta cada pocos segundos mientras está abierto).
//  - Aviso al celular: notificación del navegador (Web Push con claves VAPID propias, guardadas en D1; sin terceros).
//
// Rutas públicas (sin clave, CORS abierto; cada visitante se identifica con un código al azar que guarda su navegador):
//  GET  /charla/widget.js
//  POST /charla/api/enviar     { t, tienda, texto, nombre?, pagina? }
//  GET  /charla/api/mensajes?t=…&desde=ID
// Rutas privadas (piden la sesión del gestor):
//  GET  /gestor/chat/                      panel
//  GET  /gestor/chat/api/lista
//  GET  /gestor/chat/api/conv?id=…&desde=ID   (marca como leída)
//  POST /gestor/chat/api/responder        { id, texto }
//  POST /gestor/chat/api/borrar           { id }
//  GET  /gestor/chat/api/aviso            (lo usa la notificación del celular)
//  GET  /gestor/chat/api/push-clave · POST /gestor/chat/api/push-alta · POST /gestor/chat/api/push-baja

import { sesionValida } from "./gestor.js";

export const TIENDAS = {
  tcc: { nombre: "Tu Centro de Compras", corto: "TCC", color: "#0f2544", url: "https://tucentrodecompras.gedepla.workers.dev" },
  decora: { nombre: "Decora Store", corto: "Decora", color: "#123f30", url: "https://decora-store.decoracionesyestructuras.workers.dev" },
  copave: { nombre: "COPAVE", corto: "COPAVE", color: "#0b2545", url: "https://copave-tienda.sacopave.workers.dev" },
};

const MIN = 60e3, HORA = 60 * MIN, DIA = 24 * HORA;
export const LIMITES = {
  largo: 1000,              // caracteres por mensaje
  porCharla: 12,            // mensajes del cliente cada 10 minutos
  charlasPorHora: 40,       // charlas nuevas por hora (todas las tiendas juntas)
  diasGuardado: 120,        // charlas sin movimiento se borran solas
  avisoCadaMin: 2,          // como mucho un aviso al celular cada 2 minutos por charla
};

const NO_INDEX = { "X-Robots-Tag": "noindex, nofollow, noarchive", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" };
const json = (o, status = 200, extra = {}) => Response.json(o, { status, headers: { ...NO_INDEX, ...extra } });
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

async function cuerpo(req) {
  try { const t = await req.text(); return t.length > 8000 ? {} : JSON.parse(t); } catch { return {}; }
}
const limpiar = (s, max) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);

let esquemaListo = false;
export async function esquemaCharla(db) {
  if (esquemaListo) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_conv (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE, tienda TEXT, nombre TEXT,
      creado INTEGER, cambio INTEGER, ult_cliente INTEGER, sin_leer INTEGER DEFAULT 0, ultimo TEXT, ultimo_de TEXT, pagina TEXT, ult_aviso INTEGER DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_msj (id INTEGER PRIMARY KEY AUTOINCREMENT, conv_id INTEGER, de TEXT, texto TEXT, creado INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chat_msj_conv ON chat_msj(conv_id, id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chat_conv_cambio ON chat_conv(cambio)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_push (endpoint TEXT PRIMARY KEY, creado INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_ajustes (k TEXT PRIMARY KEY, v TEXT)`),
  ]);
  esquemaListo = true;
}

// ---------- Web Push (sin contenido cifrado: el aviso solo "despierta" al celular y este pregunta qué llegó) ----------
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uTexto = (s) => b64u(new TextEncoder().encode(s));

async function clavesVapid(db) {
  let fila = await db.prepare("SELECT v FROM chat_ajustes WHERE k = 'vapid'").first();
  if (!fila) {
    const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const v = JSON.stringify({ privada: await crypto.subtle.exportKey("jwk", par.privateKey), publica: b64u(await crypto.subtle.exportKey("raw", par.publicKey)) });
    await db.prepare("INSERT OR IGNORE INTO chat_ajustes (k, v) VALUES ('vapid', ?)").bind(v).run();
    fila = await db.prepare("SELECT v FROM chat_ajustes WHERE k = 'vapid'").first();
  }
  return JSON.parse(fila.v);
}

export async function firmaVapid(claves, endpoint, origen) {
  const aud = new URL(endpoint).origin;
  const sin = b64uTexto(JSON.stringify({ typ: "JWT", alg: "ES256" })) + "." +
    b64uTexto(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: origen }));
  const k = await crypto.subtle.importKey("jwk", claves.privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, new TextEncoder().encode(sin));
  return `vapid t=${sin}.${b64u(firma)}, k=${claves.publica}`;
}

const PUSH_PERMITIDOS = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|mozaws\.net|push\.apple\.com|notify\.windows\.com)(:\d+)?\//;

async function avisarCelular(env, origen) {
  const db = env.PEDIDOS;
  const { results } = await db.prepare("SELECT endpoint FROM chat_push LIMIT 10").all();
  if (!results.length) return;
  const claves = await clavesVapid(db);
  await Promise.all(results.map(async ({ endpoint }) => {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { TTL: "3600", Urgency: "high", Authorization: await firmaVapid(claves, endpoint, origen), "Content-Length": "0" } });
      if (r.status === 404 || r.status === 410) await db.prepare("DELETE FROM chat_push WHERE endpoint = ?").bind(endpoint).run();
    } catch { /* sin aviso esta vez */ }
  }));
}

// ---------- Lado cliente (tiendas) ----------
async function enviarCliente(req, env, ctx, url) {
  const db = env.PEDIDOS;
  const b = await cuerpo(req);
  const t = String(b.t || ""), texto = limpiar(b.texto, LIMITES.largo);
  const tienda = TIENDAS[b.tienda] ? b.tienda : null;
  if (!TOKEN.test(t) || !tienda) return json({ ok: false, error: "Datos incompletos" }, 400, CORS);
  if (!texto) return json({ ok: false, error: "Escribí tu consulta" }, 400, CORS);
  const ahora = Date.now();
  let conv = await db.prepare("SELECT id, ult_aviso FROM chat_conv WHERE token = ?").bind(t).first();
  if (!conv) {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM chat_conv WHERE creado > ?").bind(ahora - HORA).first();
    if ((n?.n || 0) >= LIMITES.charlasPorHora) return json({ ok: false, error: "Hay muchas consultas en este momento. Probá de nuevo en un rato." }, 429, CORS);
    await db.prepare(`INSERT OR IGNORE INTO chat_conv (token, tienda, nombre, creado, cambio, ult_cliente, sin_leer, ultimo, ultimo_de, pagina)
      VALUES (?, ?, '', ?, ?, ?, 0, '', '', '')`).bind(t, tienda, ahora, ahora, ahora).run();
    conv = await db.prepare("SELECT id, ult_aviso FROM chat_conv WHERE token = ?").bind(t).first();
  } else {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM chat_msj WHERE conv_id = ? AND de = 'cliente' AND creado > ?").bind(conv.id, ahora - 10 * MIN).first();
    if ((n?.n || 0) >= LIMITES.porCharla) return json({ ok: false, error: "Mandaste muchos mensajes seguidos. Esperá unos minutos." }, 429, CORS);
  }
  const nombre = limpiar(b.nombre, 60), pagina = limpiar(b.pagina, 300);
  const ins = await db.prepare("INSERT INTO chat_msj (conv_id, de, texto, creado) VALUES (?, 'cliente', ?, ?)").bind(conv.id, texto, ahora).run();
  const avisar = ahora - (conv.ult_aviso || 0) > LIMITES.avisoCadaMin * MIN;
  await db.prepare(`UPDATE chat_conv SET cambio = ?, ult_cliente = ?, sin_leer = sin_leer + 1, ultimo = ?, ultimo_de = 'cliente', tienda = ?,
      nombre = CASE WHEN ? <> '' THEN ? ELSE nombre END, pagina = CASE WHEN ? <> '' THEN ? ELSE pagina END,
      ult_aviso = CASE WHEN ? THEN ? ELSE ult_aviso END WHERE id = ?`)
    .bind(ahora, ahora, texto.slice(0, 160), tienda, nombre, nombre, pagina, pagina, avisar ? 1 : 0, ahora, conv.id).run();
  if (avisar) ctx.waitUntil(avisarCelular(env, url.origin));
  return json({ ok: true, id: ins.meta?.last_row_id, creado: ahora }, 200, CORS);
}

async function mensajesCliente(env, url) {
  const db = env.PEDIDOS;
  const t = url.searchParams.get("t") || "";
  if (!TOKEN.test(t)) return json({ ok: false, error: "Datos incompletos" }, 400, CORS);
  const conv = await db.prepare("SELECT id FROM chat_conv WHERE token = ?").bind(t).first();
  if (!conv) return json({ ok: true, mensajes: [] }, 200, CORS);
  const desde = Math.max(0, Number(url.searchParams.get("desde")) || 0);
  const { results } = await db.prepare("SELECT id, de, texto, creado FROM chat_msj WHERE conv_id = ? AND id > ? ORDER BY id LIMIT 200").bind(conv.id, desde).all();
  return json({ ok: true, mensajes: results }, 200, CORS);
}

// ---------- Panel ----------
async function lista(env) {
  const db = env.PEDIDOS;
  await db.batch([
    db.prepare("DELETE FROM chat_msj WHERE conv_id IN (SELECT id FROM chat_conv WHERE cambio < ?)").bind(Date.now() - LIMITES.diasGuardado * DIA),
    db.prepare("DELETE FROM chat_conv WHERE cambio < ?").bind(Date.now() - LIMITES.diasGuardado * DIA),
  ]);
  const { results } = await db.prepare(`SELECT id, tienda, nombre, creado, cambio, ult_cliente, sin_leer, ultimo, ultimo_de, pagina
    FROM chat_conv WHERE ult_cliente IS NOT NULL ORDER BY cambio DESC LIMIT 150`).all();
  return json({ ok: true, charlas: results, tiendas: TIENDAS });
}

async function rutasPanel(req, env, ctx, url, p) {
  const db = env.PEDIDOS;
  if (p === "/gestor/chat/api/lista") return lista(env);
  if (p === "/gestor/chat/api/conv") {
    const id = Number(url.searchParams.get("id")) || 0, desde = Math.max(0, Number(url.searchParams.get("desde")) || 0);
    const conv = await db.prepare("SELECT id, tienda, nombre, creado, cambio, sin_leer, pagina FROM chat_conv WHERE id = ?").bind(id).first();
    if (!conv) return json({ ok: false, error: "Esa charla ya no existe" }, 404);
    const { results } = await db.prepare("SELECT id, de, texto, creado FROM chat_msj WHERE conv_id = ? AND id > ? ORDER BY id LIMIT 500").bind(id, desde).all();
    if (conv.sin_leer) await db.prepare("UPDATE chat_conv SET sin_leer = 0 WHERE id = ?").bind(id).run();
    return json({ ok: true, charla: conv, mensajes: results });
  }
  if (p === "/gestor/chat/api/aviso") {
    const r = await db.prepare("SELECT COALESCE(SUM(sin_leer), 0) AS n, COUNT(CASE WHEN sin_leer > 0 THEN 1 END) AS charlas FROM chat_conv").first();
    const u = await db.prepare("SELECT tienda, nombre, ultimo FROM chat_conv WHERE sin_leer > 0 ORDER BY ult_cliente DESC LIMIT 1").first();
    const t = TIENDAS[u?.tienda]?.corto || "tus tiendas";
    return json({ ok: true, sinLeer: r?.n || 0, titulo: u ? `Consulta en ${t}${u.nombre ? " · " + u.nombre : ""}` : "Consultas", texto: u?.ultimo || "No hay consultas sin leer" });
  }
  if (p === "/gestor/chat/api/push-clave") return json({ ok: true, clave: (await clavesVapid(db)).publica });
  if (req.method !== "POST") return json({ ok: false, error: "Usá POST" }, 405);
  const b = await cuerpo(req);
  if (p === "/gestor/chat/api/responder") {
    const id = Number(b.id) || 0, texto = limpiar(b.texto, 2000);
    if (!texto) return json({ ok: false, error: "Escribí la respuesta" }, 400);
    const conv = await db.prepare("SELECT id FROM chat_conv WHERE id = ?").bind(id).first();
    if (!conv) return json({ ok: false, error: "Esa charla ya no existe" }, 404);
    const ahora = Date.now();
    const ins = await db.prepare("INSERT INTO chat_msj (conv_id, de, texto, creado) VALUES (?, 'yo', ?, ?)").bind(id, texto, ahora).run();
    await db.prepare("UPDATE chat_conv SET cambio = ?, sin_leer = 0, ultimo = ?, ultimo_de = 'yo' WHERE id = ?").bind(ahora, texto.slice(0, 160), id).run();
    return json({ ok: true, id: ins.meta?.last_row_id, creado: ahora });
  }
  if (p === "/gestor/chat/api/borrar") {
    const id = Number(b.id) || 0;
    await db.batch([db.prepare("DELETE FROM chat_msj WHERE conv_id = ?").bind(id), db.prepare("DELETE FROM chat_conv WHERE id = ?").bind(id)]);
    return json({ ok: true });
  }
  if (p === "/gestor/chat/api/push-alta" || p === "/gestor/chat/api/push-baja") {
    const endpoint = String(b.endpoint || "");
    if (!PUSH_PERMITIDOS.test(endpoint) || endpoint.length > 1000) return json({ ok: false, error: "Ese navegador no es compatible" }, 400);
    if (p.endsWith("baja")) await db.prepare("DELETE FROM chat_push WHERE endpoint = ?").bind(endpoint).run();
    else {
      await db.prepare("INSERT OR REPLACE INTO chat_push (endpoint, creado) VALUES (?, ?)").bind(endpoint, Date.now()).run();
      await db.prepare("DELETE FROM chat_push WHERE endpoint NOT IN (SELECT endpoint FROM chat_push ORDER BY creado DESC LIMIT 10)").run();
    }
    return json({ ok: true });
  }
  if (p === "/gestor/chat/api/push-prueba") { await avisarCelular(env, url.origin); return json({ ok: true }); }
  return json({ ok: false, error: "No existe" }, 404);
}

export async function rutasCharla(req, env, ctx, url) {
  const p = url.pathname;
  const publica = p.startsWith("/charla/");
  if (!publica && p !== "/gestor/chat" && !p.startsWith("/gestor/chat/")) return null;

  if (p === "/charla/widget.js") {
    return new Response(WIDGET.replace("__TIENDAS__", JSON.stringify(TIENDAS)), {
      headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" },
    });
  }
  if (p === "/gestor/chat") return Response.redirect(url.origin + "/gestor/chat/", 302);
  if (p === "/gestor/chat/") return new Response(PANEL.replace("__TIENDAS__", JSON.stringify(TIENDAS)), { headers: { ...NO_INDEX, "Content-Type": "text/html; charset=utf-8" } });
  if (p === "/gestor/chat/sw.js") return new Response(SW, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/gestor/chat/" } });
  if (p === "/gestor/chat/manifest.json") return Response.json(MANIFEST, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });
  if (p === "/gestor/chat/icono.svg") return new Response(ICONO, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });

  if (publica && req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const db = env.PEDIDOS;
  if (!db) return json({ ok: false, error: "Falta la base de datos" }, 503, publica ? CORS : {});
  await esquemaCharla(db);

  if (p === "/charla/api/enviar" && req.method === "POST") return enviarCliente(req, env, ctx, url);
  if (p === "/charla/api/mensajes") return mensajesCliente(env, url);
  if (publica) return json({ ok: false, error: "No existe" }, 404, CORS);

  if (!(await sesionValida(req, env.CLAVE))) return json({ ok: false, error: "Clave incorrecta", entrar: true }, 401);
  return rutasPanel(req, env, ctx, url, p);
}

// ======================================================================
// Globito de chat que se pone en cada tienda (Shadow DOM: no se mezcla con los estilos de la tienda)
// ======================================================================
const WIDGET = String.raw`(() => {
  if (window.__charla) return; window.__charla = 1;
  const TIENDAS = __TIENDAS__;
  const s = document.currentScript || document.querySelector('script[src*="/charla/widget.js"]');
  const API = new URL(s.src).origin;
  const tienda = TIENDAS[s.dataset.tienda] ? s.dataset.tienda : "tcc";
  const T = TIENDAS[tienda];
  const color = s.dataset.color || T.color;
  const abajo = Number(s.dataset.abajo || 86);
  const K = "charla_" + tienda, ls = (() => { try { return window.localStorage; } catch { return null; } })();
  const leer = (k, d) => { try { return JSON.parse(ls.getItem(K + k)) ?? d; } catch { return d; } };
  const guardar = (k, v) => { try { ls.setItem(K + k, JSON.stringify(v)); } catch {} };
  let token = leer("_t", "");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) {
    const a = new Uint8Array(24); crypto.getRandomValues(a);
    token = btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); guardar("_t", token);
  }
  let msjs = leer("_m", []), visto = leer("_v", 0), nombre = leer("_n", ""), ultCliente = leer("_u", 0);
  let abierto = false, timer = null, enviando = false;
  const ultId = () => msjs.reduce((m, x) => Math.max(m, x.id || 0), 0);

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;z-index:55";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = '<style>' +
  ':host{all:initial}*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
  '.bot{position:fixed;right:calc(16px + env(safe-area-inset-right,0px));bottom:calc(' + abajo + 'px + env(safe-area-inset-bottom,0px));width:58px;height:58px;border-radius:50%;border:3px solid #fff;background:' + color + ';color:#fff;display:grid;place-items:center;cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.28);transition:transform .15s;padding:0}' +
  '.bot:hover{transform:scale(1.06)}.bot svg{width:28px;height:28px}' +
  '.badge{position:absolute;top:-4px;right:-4px;min-width:21px;height:21px;padding:0 5px;border-radius:999px;background:#e11d48;color:#fff;font-size:12px;font-weight:800;display:none;place-items:center;border:2px solid #fff}' +
  '.tip{position:fixed;right:calc(16px + env(safe-area-inset-right,0px));bottom:calc(' + (abajo + 68) + 'px + env(safe-area-inset-bottom,0px));max-width:min(230px,calc(100vw - 32px));background:#fff;color:#1f2937;font-size:13px;font-weight:700;line-height:1.3;padding:8px 12px;border-radius:12px 12px 4px 12px;box-shadow:0 6px 18px rgba(0,0,0,.18);cursor:pointer;opacity:0;transform:translateY(6px);transition:opacity .3s,transform .3s;pointer-events:none}' +
  '@media (min-width:700px){.tip{right:calc(84px + env(safe-area-inset-right,0px));bottom:calc(' + (abajo + 14) + 'px + env(safe-area-inset-bottom,0px));max-width:none;white-space:nowrap;border-radius:12px;transform:translateX(8px)}}' +
  '.tip.si{opacity:1;transform:none;pointer-events:auto}' +
  '.caja{position:fixed;right:calc(16px + env(safe-area-inset-right,0px));bottom:calc(' + (abajo + 68) + 'px + env(safe-area-inset-bottom,0px));width:360px;height:min(540px,calc(100vh - ' + (abajo + 100) + 'px));background:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.3);display:none;flex-direction:column;overflow:hidden;color:#1f2937}' +
  '.caja.si{display:flex}' +
  '@media (max-width:520px){.caja{right:0;left:0;bottom:0;width:auto;height:min(82vh,600px);border-radius:18px 18px 0 0}.caja.si~.bot,.caja.si~.tip{display:none}}' +
  'header{background:' + color + ';color:#fff;padding:12px 14px;display:flex;align-items:center;gap:10px}' +
  'header b{display:block;font-size:15px}header small{display:block;font-size:12px;opacity:.85}' +
  'header button{margin-left:auto;background:rgba(255,255,255,.18);border:0;color:#fff;width:34px;height:34px;border-radius:50%;font-size:20px;line-height:1;cursor:pointer}' +
  '.lista{flex:1;overflow-y:auto;padding:14px 12px;background:#f3f4f6;display:flex;flex-direction:column;gap:8px}' +
  '.m{max-width:82%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.38;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere}' +
  '.m small{display:block;font-size:10.5px;opacity:.6;margin-top:3px}' +
  '.yo{align-self:flex-start;background:#fff;border:1px solid #e5e7eb;border-bottom-left-radius:4px}' +
  '.cli{align-self:flex-end;background:' + color + ';color:#fff;border-bottom-right-radius:4px}' +
  '.nota{align-self:center;font-size:12px;color:#6b7280;text-align:center;max-width:92%}' +
  'form{padding:10px;border-top:1px solid #e5e7eb;background:#fff;display:flex;flex-direction:column;gap:7px}' +
  'input,textarea{width:100%;border:1.5px solid #d1d5db;border-radius:12px;padding:9px 11px;font-size:16px;color:#111;background:#fff;outline:none;resize:none}' +
  'input:focus,textarea:focus{border-color:' + color + '}' +
  '.fila{display:flex;gap:8px;align-items:flex-end}.fila textarea{flex:1;max-height:110px}' +
  '.env{flex:0 0 auto;width:46px;height:46px;border-radius:50%;border:0;background:' + color + ';color:#fff;display:grid;place-items:center;cursor:pointer}.env:disabled{opacity:.5}.env svg{width:21px;height:21px}' +
  '.err{color:#b91c1c;font-size:12px;display:none}' +
  '</style>' +
  '<div class="caja" role="dialog" aria-label="Chat de consultas"><header><div><b></b><small>Te respondemos acá mismo</small></div><button type="button" class="x" aria-label="Cerrar">×</button></header>' +
  '<div class="lista"></div><form><input class="nom" maxlength="60" placeholder="Tu nombre (opcional)" autocomplete="name"><div class="fila"><textarea rows="1" maxlength="1000" placeholder="Escribí tu consulta…"></textarea>' +
  '<button class="env" aria-label="Enviar"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.2 15 12 3.4 13.8z"/></svg></button></div><div class="err"></div></form></div>' +
  '<div class="tip">Consultanos en línea todas tus dudas</div>' +
  '<button class="bot" type="button" aria-label="Abrir chat de consultas"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg><span class="badge"></span></button>';
  const $ = (q) => root.querySelector(q);
  const caja = $(".caja"), lista = $(".lista"), bot = $(".bot"), badge = $(".badge"), tip = $(".tip");
  const form = $("form"), ta = $("textarea"), nom = $(".nom"), err = $(".err"), env = $(".env");
  $("header b").textContent = T.nombre;
  nom.value = nombre;

  const hora = (ms) => { const d = new Date(ms); return d.toLocaleDateString() === new Date().toLocaleDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
  const burbuja = (cls, texto, ms) => { const d = document.createElement("div"); d.className = "m " + cls; d.textContent = texto; if (ms) { const sm = document.createElement("small"); sm.textContent = hora(ms); d.appendChild(sm); } lista.appendChild(d); };
  const nota = (t) => { const d = document.createElement("div"); d.className = "nota"; d.textContent = t; lista.appendChild(d); };
  function pintar() {
    lista.textContent = "";
    burbuja("yo", "¡Hola! 👋 Escribinos tu consulta y te respondemos acá mismo. Si cerrás la página, cuando vuelvas vas a ver la respuesta en este globito.");
    for (const m of msjs) burbuja(m.de === "yo" ? "yo" : "cli", m.texto, m.creado);
    if (msjs.length && msjs[msjs.length - 1].de !== "yo") nota("Recibimos tu consulta. Te respondemos acá en cuanto podamos.");
    nom.style.display = msjs.some((m) => m.de !== "yo") ? "none" : "";
    lista.scrollTop = lista.scrollHeight;
  }
  function contar() {
    const n = msjs.filter((m) => m.de === "yo" && m.id > visto).length;
    badge.textContent = n; badge.style.display = n && !abierto ? "grid" : "none";
  }
  function mezclar(nuevos) {
    let cambio = false;
    for (const m of nuevos) if (!msjs.some((x) => x.id === m.id)) { msjs.push(m); cambio = true; }
    if (cambio) { msjs.sort((a, b) => a.id - b.id); msjs = msjs.slice(-200); guardar("_m", msjs); }
    return cambio;
  }
  async function traer() {
    try {
      const r = await fetch(API + "/charla/api/mensajes?t=" + encodeURIComponent(token) + "&desde=" + ultId(), { cache: "no-store" });
      const j = await r.json();
      if (j.ok && mezclar(j.mensajes || [])) { if (abierto) { visto = ultId(); guardar("_v", visto); pintar(); } }
      contar();
    } catch {}
    programar();
  }
  function programar() {
    clearTimeout(timer);
    if (document.hidden) return;
    let ms = 0;
    if (abierto) ms = 4000;
    else if (ultCliente && Date.now() - ultCliente < 6 * 3600e3) ms = 30000;
    if (ms) timer = setTimeout(traer, ms);
  }
  function abrir(si) {
    abierto = si; caja.classList.toggle("si", si); tip.classList.toggle("si", !si);
    if (si) { visto = ultId(); guardar("_v", visto); pintar(); contar(); traer(); if (window.innerWidth > 520) setTimeout(() => ta.focus(), 50); }
    else { contar(); programar(); }
  }
  bot.onclick = () => abrir(!abierto); tip.onclick = () => abrir(true); $(".x").onclick = () => abrir(false);
  ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 110) + "px"; });
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 520) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const texto = ta.value.trim(); if (!texto || enviando) return;
    enviando = true; env.disabled = true; err.style.display = "none";
    nombre = nom.value.trim(); guardar("_n", nombre);
    try {
      const r = await fetch(API + "/charla/api/enviar", { method: "POST", headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ t: token, tienda, texto, nombre, pagina: (location.pathname + location.search).slice(0, 300) }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "No se pudo enviar");
      mezclar([{ id: j.id, de: "cliente", texto, creado: j.creado }]);
      ultCliente = Date.now(); guardar("_u", ultCliente); visto = ultId(); guardar("_v", visto);
      ta.value = ""; ta.style.height = "auto"; pintar();
    } catch (x) { err.textContent = x.message && x.message.length < 120 ? x.message : "No se pudo enviar. Revisá tu conexión y probá de nuevo."; err.style.display = "block"; }
    enviando = false; env.disabled = false; programar();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && (abierto || msjs.length)) traer(); else programar(); });
  const poner = () => {
    document.body.appendChild(host); contar();
    if (msjs.length) traer();
    setTimeout(() => { if (!abierto) tip.classList.add("si"); }, 600);
    if (window.innerWidth <= 520) setTimeout(() => tip.classList.remove("si"), 7000);
  };
  if (document.body) poner(); else document.addEventListener("DOMContentLoaded", poner);
})();`;

// ======================================================================
// Panel para responder (pensado para el celular; se puede "agregar a pantalla de inicio")
// ======================================================================
const ICONO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="22" fill="#0f2544"/><path d="M76 47a26 26 0 0 1-37.7 23.2L20 75l4.6-16A26 26 0 1 1 76 47z" fill="#ffd814"/><circle cx="37" cy="47" r="4" fill="#0f2544"/><circle cx="50" cy="47" r="4" fill="#0f2544"/><circle cx="63" cy="47" r="4" fill="#0f2544"/></svg>`;

const MANIFEST = { name: "Consultas de mis tiendas", short_name: "Consultas", start_url: "/gestor/chat/", scope: "/gestor/chat/", display: "standalone", background_color: "#f3f4f6", theme_color: "#0f2544", icons: [{ src: "/gestor/chat/icono.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }] };

const SW = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    let a = null;
    try { a = await (await fetch("/gestor/chat/api/aviso", { credentials: "include", cache: "no-store" })).json(); } catch {}
    const abiertos = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    abiertos.forEach((c) => c.postMessage({ tipo: "nuevo" }));
    return self.registration.showNotification(a && a.ok ? a.titulo : "Consulta nueva en tus tiendas", {
      body: a && a.ok ? a.texto : "Entrá al panel para leerla", tag: "charla", renotify: true, icon: "/gestor/chat/icono.svg", data: { url: "/gestor/chat/" } });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const abiertos = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abiertos) if (c.url.includes("/gestor/chat/")) return c.focus();
    return self.clients.openWindow("/gestor/chat/");
  })());
});`;

const PANEL = String.raw`<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#0f2544"><link rel="manifest" href="/gestor/chat/manifest.json"><link rel="icon" href="/gestor/chat/icono.svg">
<title>Consultas</title>
<style>
[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f3f4f6;color:#111827;height:100dvh;display:flex;flex-direction:column}
.top{background:#0f2544;color:#fff;padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top,0px));display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.top h1{font-size:18px;margin:0}.top .n{background:#e11d48;border-radius:999px;padding:1px 8px;font-size:13px;font-weight:800;display:none}
.top a{color:#ffd814;font-size:13px;margin-left:auto;text-decoration:none}
button{font:inherit;cursor:pointer}
.aviso{background:#ffd814;color:#0f2544;border:0;border-radius:999px;padding:7px 12px;font-weight:800;font-size:13px}
.filtros{display:flex;gap:6px;padding:8px 10px;overflow-x:auto;background:#fff;border-bottom:1px solid #e5e7eb}
.filtros button{border:1.5px solid #d1d5db;background:#fff;border-radius:999px;padding:5px 12px;font-size:13px;white-space:nowrap}
.filtros button.si{background:#0f2544;border-color:#0f2544;color:#fff}
main{flex:1;display:flex;min-height:0}
#lista{width:100%;overflow-y:auto;background:#fff}
#charla{display:none;flex-direction:column;flex:1;min-width:0;background:#f3f4f6}
@media (min-width:820px){#lista{width:340px;border-right:1px solid #e5e7eb}#charla{display:flex}}
body.enCharla #lista{display:none}body.enCharla #charla{display:flex}
@media (min-width:820px){body.enCharla #lista{display:block}}
.item{display:flex;gap:10px;padding:12px 14px;border-bottom:1px solid #f1f5f9;cursor:pointer;align-items:flex-start}
.item:hover,.item.sel{background:#f8fafc}
.tag{font-size:11px;font-weight:800;color:#fff;border-radius:6px;padding:2px 6px;flex:0 0 auto;margin-top:2px}
.item .c{flex:1;min-width:0}.item b{display:block;font-size:14.5px}.item p{margin:2px 0 0;font-size:13px;color:#6b7280;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item.nuevo b::after{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:#e11d48;margin-left:6px}
.item .h{font-size:11.5px;color:#9ca3af;white-space:nowrap}
.vacio{padding:30px 20px;color:#6b7280;text-align:center;font-size:14px}
.cab{background:#fff;border-bottom:1px solid #e5e7eb;padding:10px 12px;display:flex;align-items:center;gap:10px}
.cab .volver{border:0;background:#eef2f7;border-radius:50%;width:36px;height:36px;font-size:18px}
@media (min-width:820px){.cab .volver{display:none}}
.cab .c{flex:1;min-width:0}.cab b{display:block}.cab small{display:block;color:#6b7280;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cab small a{color:#2563eb}
.borrar{border:1.5px solid #fecaca;color:#b91c1c;background:#fff;border-radius:10px;padding:6px 10px;font-size:12.5px}
#msjs{flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:8px}
.m{max-width:82%;padding:9px 12px;border-radius:14px;font-size:14.5px;line-height:1.4;white-space:pre-wrap;overflow-wrap:anywhere}
.m small{display:block;font-size:10.5px;opacity:.6;margin-top:3px}
.cli{align-self:flex-start;background:#fff;border:1px solid #e5e7eb;border-bottom-left-radius:4px}
.yo{align-self:flex-end;background:#0f2544;color:#fff;border-bottom-right-radius:4px}
form{display:flex;gap:8px;padding:10px;padding-bottom:calc(10px + env(safe-area-inset-bottom,0px));background:#fff;border-top:1px solid #e5e7eb;align-items:flex-end}
textarea{flex:1;border:1.5px solid #d1d5db;border-radius:12px;padding:10px 12px;font:inherit;font-size:16px;resize:none;max-height:140px;outline:none}
textarea:focus{border-color:#0f2544}
.env{border:0;background:#0f2544;color:#fff;border-radius:12px;padding:11px 16px;font-weight:800}
.env:disabled{opacity:.5}
#entrar{max-width:360px;margin:60px auto;padding:22px;background:#fff;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.08);display:none}
#entrar h2{margin:0 0 6px}#entrar p{color:#6b7280;font-size:14px;margin:0 0 14px}
#entrar input{width:100%;border:1.5px solid #d1d5db;border-radius:12px;padding:11px;font-size:16px;margin-bottom:10px}
#entrar button{width:100%;border:0;background:#0f2544;color:#fff;border-radius:12px;padding:12px;font-weight:800}
.err{color:#b91c1c;font-size:13px;margin-top:8px}
.toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#111827;color:#fff;padding:9px 16px;border-radius:999px;font-size:13px;opacity:0;transition:opacity .2s;pointer-events:none;z-index:9}
.toast.si{opacity:1}
</style></head><body>
<div class="top"><h1>Consultas</h1><span class="n" id="total"></span><button class="aviso" id="btnAviso" hidden>🔔 Activar avisos</button><a href="/gestor">Pedidos →</a></div>
<div id="entrar"><h2>Consultas de tus tiendas</h2><p>Entrá con la misma clave de tu panel de pedidos. El celular queda adentro 90 días.</p>
<form id="fEntrar" style="display:block;padding:0;border:0"><input type="password" id="clave" placeholder="Clave" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false"><button>Entrar</button><div class="err" id="errEntrar"></div></form></div>
<div class="filtros" id="filtros" hidden></div>
<main id="app" hidden><div id="lista"></div>
<section id="charla"><div class="cab" id="cab"></div><div id="msjs"></div>
<form id="fResp"><textarea id="resp" rows="1" maxlength="2000" placeholder="Escribí tu respuesta…"></textarea><button class="env" id="btnEnv">Enviar</button></form></section></main>
<div class="toast" id="toast"></div>
<script>
const TIENDAS = __TIENDAS__;
const $ = (q) => document.querySelector(q);
let charlas = [], abierta = null, mensajes = [], filtro = "", maxCliente = 0, primera = true, timer = null, reg = null;
const toast = (t) => { const e = $("#toast"); e.textContent = t; e.classList.add("si"); setTimeout(() => e.classList.remove("si"), 2200); };
const hora = (ms) => { const d = new Date(ms), hoy = new Date(); return d.toDateString() === hoy.toDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
async function api(ruta, datos) {
  const r = await fetch("/gestor/chat/api/" + ruta, datos ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) } : { cache: "no-store" });
  const j = await r.json().catch(() => ({ ok: false, error: "Sin conexión" }));
  if (r.status === 401) { mostrarEntrar(); throw new Error("entrar"); }
  return j;
}
function mostrarEntrar() { $("#entrar").style.display = "block"; $("#app").hidden = true; $("#filtros").hidden = true; clearTimeout(timer); }
$("#fEntrar").onsubmit = async (e) => {
  e.preventDefault(); $("#errEntrar").textContent = "";
  const r = await fetch("/gestor/api/entrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clave: $("#clave").value.trim() }) });
  if (!r.ok) { $("#errEntrar").textContent = "Clave incorrecta"; return; }
  $("#entrar").style.display = "none"; $("#clave").value = ""; iniciar();
};
function tag(t) { const s = document.createElement("span"); s.className = "tag"; const x = TIENDAS[t] || { corto: t, color: "#555" }; s.textContent = x.corto; s.style.background = x.color; return s; }
function pintarFiltros() {
  const f = $("#filtros"); f.textContent = "";
  for (const [k, n] of [["", "Todas"], ...Object.entries(TIENDAS).map(([k, v]) => [k, v.corto])]) {
    const b = document.createElement("button"); b.textContent = n; b.className = filtro === k ? "si" : "";
    b.onclick = () => { filtro = k; pintarFiltros(); pintarLista(); }; f.appendChild(b);
  }
}
function pintarLista() {
  const l = $("#lista"); l.textContent = "";
  const vis = charlas.filter((c) => !filtro || c.tienda === filtro);
  if (!vis.length) { const d = document.createElement("div"); d.className = "vacio"; d.textContent = "Todavía no hay consultas. Cuando alguien escriba en una tienda, aparece acá."; l.appendChild(d); }
  for (const c of vis) {
    const d = document.createElement("div"); d.className = "item" + (c.sin_leer ? " nuevo" : "") + (abierta === c.id ? " sel" : "");
    const cc = document.createElement("div"); cc.className = "c";
    const b = document.createElement("b"); b.textContent = c.nombre || "Cliente sin nombre";
    const p = document.createElement("p"); p.textContent = (c.ultimo_de === "yo" ? "Vos: " : "") + (c.ultimo || "");
    const h = document.createElement("span"); h.className = "h"; h.textContent = hora(c.cambio);
    cc.append(b, p); d.append(tag(c.tienda), cc, h); d.onclick = () => abrir(c.id); l.appendChild(d);
  }
  const n = charlas.reduce((s, c) => s + (c.sin_leer || 0), 0);
  $("#total").textContent = n; $("#total").style.display = n ? "inline-block" : "none";
  document.title = (n ? "(" + n + ") " : "") + "Consultas";
  if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
function beep() { try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.value = .08; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .18); } catch {} }
async function cargarLista() {
  try {
    const j = await api("lista"); if (!j.ok) return;
    charlas = j.charlas;
    const mx = charlas.reduce((m, c) => Math.max(m, c.ult_cliente || 0), 0);
    if (!primera && mx > maxCliente) {
      const u = charlas.find((c) => c.ult_cliente === mx);
      beep();
      if (document.hidden && reg && Notification.permission === "granted" && !(await reg.pushManager.getSubscription()))
        reg.showNotification("Consulta en " + (TIENDAS[u.tienda]?.corto || ""), { body: u.ultimo, tag: "charla", renotify: true, icon: "/gestor/chat/icono.svg" });
    }
    maxCliente = Math.max(maxCliente, mx); primera = false;
    pintarLista();
    if (abierta) traerCharla();
  } catch {}
}
function programar() { clearTimeout(timer); timer = setTimeout(async () => { await cargarLista(); programar(); }, document.hidden ? 30000 : 6000); }
async function abrir(id) {
  abierta = id; mensajes = []; document.body.classList.add("enCharla"); $("#msjs").textContent = ""; $("#cab").textContent = "";
  await traerCharla(true); pintarLista();
}
async function traerCharla(foco) {
  const id = abierta; const desde = mensajes.length ? mensajes[mensajes.length - 1].id : 0;
  const j = await api("conv?id=" + id + "&desde=" + desde); if (!j.ok || id !== abierta) return;
  const c = j.charla, enLista = charlas.find((x) => x.id === id); if (enLista) enLista.sin_leer = 0;
  if (!desde) {
    const cab = $("#cab"); cab.textContent = "";
    const v = document.createElement("button"); v.className = "volver"; v.textContent = "←"; v.onclick = () => { abierta = null; document.body.classList.remove("enCharla"); pintarLista(); };
    const cc = document.createElement("div"); cc.className = "c";
    const b = document.createElement("b"); b.textContent = c.nombre || "Cliente sin nombre";
    const sm = document.createElement("small"); const T = TIENDAS[c.tienda];
    sm.append((T ? T.nombre : c.tienda) + " · desde " + hora(c.creado));
    if (T && c.pagina) { const a = document.createElement("a"); a.href = T.url + c.pagina; a.target = "_blank"; a.rel = "noopener"; a.textContent = " · ver página"; sm.append(a); }
    cc.append(b, sm);
    const del = document.createElement("button"); del.className = "borrar"; del.textContent = "Borrar";
    del.onclick = async () => { if (!confirm("¿Borrar esta charla? El cliente deja de verla.")) return; await api("borrar", { id }); abierta = null; document.body.classList.remove("enCharla"); cargarLista(); };
    cab.append(v, tag(c.tienda), cc, del);
  }
  for (const m of j.mensajes) if (!mensajes.some((x) => x.id === m.id)) {
    mensajes.push(m);
    const d = document.createElement("div"); d.className = "m " + (m.de === "yo" ? "yo" : "cli"); d.textContent = m.texto;
    const sm = document.createElement("small"); sm.textContent = hora(m.creado); d.appendChild(sm); $("#msjs").appendChild(d);
  }
  if (j.mensajes.length) $("#msjs").scrollTop = $("#msjs").scrollHeight;
  if (foco && innerWidth > 820) $("#resp").focus();
}
$("#resp").addEventListener("input", (e) => { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 140) + "px"; });
$("#fResp").onsubmit = async (e) => {
  e.preventDefault(); const texto = $("#resp").value.trim(); if (!texto || !abierta) return;
  $("#btnEnv").disabled = true;
  try { const j = await api("responder", { id: abierta, texto }); if (j.ok) { $("#resp").value = ""; $("#resp").style.height = "auto"; await traerCharla(); cargarLista(); } else toast(j.error || "No se pudo enviar"); }
  catch (x) { if (x.message !== "entrar") toast("Sin conexión"); }
  $("#btnEnv").disabled = false;
};
const b64 = (s) => { const p = "=".repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
async function revisarAviso() {
  if (!("serviceWorker" in navigator) || !("Notification" in window)) return;
  reg = await navigator.serviceWorker.register("/gestor/chat/sw.js", { scope: "/gestor/chat/" }).catch(() => null);
  if (!reg || !reg.pushManager) return;
  const sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === "granted") { api("push-alta", sub.toJSON()).catch(() => {}); $("#btnAviso").hidden = true; }
  else $("#btnAviso").hidden = false;
}
$("#btnAviso").onclick = async () => {
  try {
    const p = await Notification.requestPermission();
    if (p !== "granted") { toast("El navegador no dio permiso para avisos"); return; }
    reg = reg || await navigator.serviceWorker.ready;
    const { clave } = await api("push-clave");
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(clave) });
    const j = await api("push-alta", sub.toJSON());
    if (!j.ok) { toast(j.error || "No se pudo activar"); return; }
    $("#btnAviso").hidden = true; toast("Avisos activados en este aparato");
    api("push-prueba", {}).catch(() => {});
  } catch (x) { if (x.message !== "entrar") toast(/iPhone|iPad/.test(navigator.userAgent) ? "En iPhone: primero Compartir → Agregar a inicio, y abrilo desde ahí" : "No se pudieron activar los avisos"); }
};
navigator.serviceWorker?.addEventListener("message", () => cargarLista());
document.addEventListener("visibilitychange", () => { if (!document.hidden) cargarLista(); programar(); });
async function iniciar() {
  try { await api("lista"); } catch { return; }
  $("#app").hidden = false; $("#filtros").hidden = false; pintarFiltros();
  await cargarLista(); programar(); revisarAviso();
}
iniciar();
</script></body></html>`;
