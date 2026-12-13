// ============================================================
//  CUENTA DEL CLIENTE: "Entrar con Google"
// ============================================================
//  Gratis: usa el inicio de sesión de Google (OAuth) sin ningún servicio pago.
//  Se activa solo cuando el Worker "tucentrodecompras" tiene estos dos secretos (Cloudflare → Settings → Variables and Secrets):
//    GOOGLE_CLIENT_ID      → el "ID de cliente" que da Google Cloud
//    GOOGLE_CLIENT_SECRET  → el "Secreto del cliente" (también firma la cookie de sesión)
//  Sin ellos, la tienda funciona igual que siempre y el botón no aparece.
//
//  GET  /cuenta/yo              → {activo, cliente, beneficio, pedidos} (la tienda lo pide al cargar)
//  GET  /cuenta/google          → manda a Google para elegir la cuenta
//  GET  /cuenta/google/vuelta   → Google vuelve acá; se guarda el cliente en la base y se abre la sesión
//  POST /cuenta/datos           → celular y ciudad guardados para "Pedir ya"
//  POST /cuenta/pedido          → la tienda anota un "Pedir ya" (con la sesión abierta queda unido al cliente)
//  POST /cuenta/salir           → cierra la sesión
//  POST /cuenta/borrar          → borra la cuenta del cliente
//  GET  /privacidad             → qué guardamos y cómo borrarlo (Google pide este link)
//
//  Los datos quedan en la base D1 del motor (tabla clientes); se llega por el service binding CLIENTES (RPC, sin URL pública).

const MOTOR = "https://motor-kits.gedepla.workers.dev";
const COOKIE = "tcc_s", COOKIE_ESTADO = "tcc_g";
const DIAS_SESION = 180;
const NO_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

const activo = (env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.CLIENTES);
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const desdeB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const azar = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const json = (o, status = 200, extra = {}) => Response.json(o, { status, headers: { ...NO_CACHE, ...extra } });

function leerCookie(req, nombre) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + nombre + "=([^;]+)"));
  return m ? m[1] : "";
}
const cookie = (nombre, valor, seg) => `${nombre}=${valor}; Path=/; Max-Age=${seg}; HttpOnly; Secure; SameSite=Lax`;

// ---- Sesión: cookie firmada (HMAC-SHA256) con el número de cliente y el vencimiento ----
async function llave(env) {
  // la clave de firma sale del secreto de Google (no hace falta otro secreto más)
  return crypto.subtle.importKey("raw", new TextEncoder().encode("tcc-sesion:" + env.GOOGLE_CLIENT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function firmarSesion(env, id, ahora = Date.now()) {
  const datos = b64url(new TextEncoder().encode(JSON.stringify({ c: id, v: ahora + DIAS_SESION * 864e5 })));
  const firma = b64url(await crypto.subtle.sign("HMAC", await llave(env), new TextEncoder().encode(datos)));
  return datos + "." + firma;
}
export async function leerSesion(env, req, ahora = Date.now()) {
  if (!activo(env)) return null;
  const [datos, firma] = leerCookie(req, COOKIE).split(".");
  if (!datos || !firma) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await llave(env), desdeB64url(firma), new TextEncoder().encode(datos));
    if (!ok) return null;
    const s = JSON.parse(new TextDecoder().decode(desdeB64url(datos)));
    return Number.isInteger(s.c) && s.v > ahora ? s.c : null;
  } catch { return null; }
}

// Solo se vuelve a una página de la propia tienda (nunca a otra web)
const destinoSeguro = (d) => (/^\/(?!\/)[\w\-./?=&%+]*$/.test(d || "") ? d.replace(/[?&]cuenta=\w*/, "") || "/" : "/");

// ---- Ida a Google (con "state" y PKCE contra ataques de redirección) ----
async function irAGoogle(req, env, url) {
  const estado = azar(), verificador = azar(48);
  const reto = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
  const volver = destinoSeguro(url.searchParams.get("volver"));
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: url.origin + "/cuenta/google/vuelta", response_type: "code",
    scope: "openid email profile", state: estado, code_challenge: reto, code_challenge_method: "S256", prompt: "select_account",
  });
  const valor = b64url(new TextEncoder().encode(JSON.stringify({ e: estado, v: verificador, d: volver })));
  return new Response(null, { status: 302, headers: { ...NO_CACHE, Location: "https://accounts.google.com/o/oauth2/v2/auth?" + q, "Set-Cookie": cookie(COOKIE_ESTADO, valor, 600) } });
}

// Datos del "id_token" que Google entrega directo a este servidor (por HTTPS): se controla a quién va dirigido y que no venció.
export function datosDelToken(idToken, clientId, ahora = Date.now()) {
  const p = JSON.parse(new TextDecoder().decode(desdeB64url(String(idToken).split(".")[1] || "")));
  if (!["accounts.google.com", "https://accounts.google.com"].includes(p.iss)) throw new Error("emisor");
  if (p.aud !== clientId) throw new Error("destinatario");
  if (!(p.exp * 1000 > ahora)) throw new Error("vencido");
  if (!p.sub || !p.email || p.email_verified === false || p.email_verified === "false") throw new Error("correo sin verificar");
  return { sub: String(p.sub), correo: p.email, nombre: p.name || p.given_name || "", foto: p.picture || "" };
}

async function vueltaDeGoogle(req, env, url, fetchar = fetch) {
  const volverMal = (motivo) => new Response(null, { status: 302, headers: { ...NO_CACHE, Location: "/?cuenta=" + motivo, "Set-Cookie": cookie(COOKIE_ESTADO, "", 0) } });
  let guardado;
  try { guardado = JSON.parse(new TextDecoder().decode(desdeB64url(leerCookie(req, COOKIE_ESTADO)))); } catch { return volverMal("error"); }
  if (url.searchParams.get("error")) return volverMal("cancelado");   // tocó "Cancelar" en Google
  if (!guardado?.e || guardado.e !== url.searchParams.get("state") || !url.searchParams.get("code")) return volverMal("error");
  let g;
  try {
    const r = await fetchar("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: url.origin + "/cuenta/google/vuelta", grant_type: "authorization_code", code_verifier: guardado.v }),
    });
    const t = await r.json();
    if (!r.ok || !t.id_token) return volverMal("error");
    g = datosDelToken(t.id_token, env.GOOGLE_CLIENT_ID);
  } catch { return volverMal("error"); }
  const r = await env.CLIENTES.entrar(g);
  if (!r?.ok) return volverMal("error");
  const sesion = await firmarSesion(env, r.cliente.id);
  const destino = destinoSeguro(guardado.d);
  const h = new Headers({ ...NO_CACHE, Location: destino + (destino.includes("?") ? "&" : "?") + "cuenta=" + (r.nuevo ? "nueva" : "ok") });
  h.append("Set-Cookie", cookie(COOKIE, sesion, DIAS_SESION * 86400));
  h.append("Set-Cookie", cookie(COOKIE_ESTADO, "", 0));
  return new Response(null, { status: 302, headers: h });
}

// Los POST solo valen desde la propia tienda (otra web no puede cerrar sesión ni borrar cuentas)
const mismoOrigen = (req, url) => req.headers.get("Origin") === url.origin || (!req.headers.get("Origin") && (req.headers.get("Sec-Fetch-Site") || "same-origin") === "same-origin");

async function cuerpo(req) { try { return JSON.parse(await req.text()); } catch { return {}; } }

const PRIVACIDAD = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Privacidad · Tu Centro de Compras</title><style>body{font-family:system-ui,sans-serif;max-width:680px;margin:auto;padding:20px;line-height:1.55;color:#0f2544}h1{font-size:1.4rem}</style></head><body>
<h1>Privacidad de Tu Centro de Compras</h1>
<p>Si entrás con tu cuenta de Google guardamos solo tu nombre, tu correo, tu foto de perfil y los pedidos que hagas con la sesión abierta. Si querés, también el celular y la ciudad que vos escribas en "Mi cuenta".</p>
<p>Los usamos para mostrarte tus pedidos, completar tus pedidos por WhatsApp y darte beneficios como cliente. No los vendemos ni los pasamos a nadie.</p>
<p>No leemos tu correo ni nada más de tu cuenta de Google.</p>
<p>Podés borrar tu cuenta cuando quieras desde "Mi cuenta" → "Borrar mi cuenta", o pedirlo por WhatsApp al 0992 500 100.</p>
<p><a href="/">Volver a la tienda</a></p></body></html>`;

// Devuelve una respuesta si la ruta es de la cuenta; si no, null (la atiende el resto de la tienda).
export async function rutasCuenta(req, env, url, fetchar = fetch) {
  const p = url.pathname;
  if (p === "/privacidad") return new Response(PRIVACIDAD, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
  if (p !== "/cuenta" && !p.startsWith("/cuenta/")) return null;

  // "Pedir ya": con sesión queda unido al cliente; sin sesión (o sin Google configurado) va como siempre al motor.
  if (p === "/cuenta/pedido") {
    if (req.method !== "POST") return json({ ok: false }, 405);
    const b = await cuerpo(req);
    const datos = { codigo: String(b.codigo || "").slice(0, 12), texto: String(b.texto || "").slice(0, 4000) };
    const id = await leerSesion(env, req);
    try {
      if (id) return json(await env.CLIENTES.pedido(id, datos));
      const r = await env.MOTOR.fetch(new Request(MOTOR + "/pedido-nuevo", { method: "POST", body: JSON.stringify(datos), headers: { "Content-Type": "text/plain" } }));
      return json(await r.json(), r.status);
    } catch { return json({ ok: false }, 502); }
  }

  if (p === "/cuenta/yo") {
    if (!activo(env)) return json({ activo: false });
    const id = await leerSesion(env, req);
    if (!id) return json({ activo: true, cliente: null });
    try {
      const c = await env.CLIENTES.cuenta(id);
      // la cuenta fue borrada: se cierra la sesión
      if (!c?.ok) return json({ activo: true, cliente: null }, 200, { "Set-Cookie": cookie(COOKIE, "", 0) });
      return json({ activo: true, ...c });
    } catch { return json({ activo: true, cliente: null, error: "sin base" }); }
  }

  if (!activo(env)) return new Response("El ingreso con Google todavía no está activado.", { status: 404, headers: NO_CACHE });
  if (p === "/cuenta/google") return irAGoogle(req, env, url);
  if (p === "/cuenta/google/vuelta") return vueltaDeGoogle(req, env, url, fetchar);

  if (req.method !== "POST" || !mismoOrigen(req, url)) return json({ ok: false, error: "No permitido" }, 403);
  if (p === "/cuenta/salir") return json({ ok: true }, 200, { "Set-Cookie": cookie(COOKIE, "", 0) });
  const id = await leerSesion(env, req);
  if (!id) return json({ ok: false, error: "Sesión cerrada" }, 401);
  if (p === "/cuenta/datos") return json(await env.CLIENTES.guardarDatos(id, await cuerpo(req)));
  if (p === "/cuenta/borrar") {
    await env.CLIENTES.borrar(id);
    return json({ ok: true }, 200, { "Set-Cookie": cookie(COOKIE, "", 0) });
  }
  return json({ ok: false, error: "No existe" }, 404);
}
