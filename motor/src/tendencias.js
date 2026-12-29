// Tendencias de la tienda TCC: qué busca, abre, agrega, pide y consulta en cuotas la gente.
// Se guardan solo contadores por día (sin IP, sin nombres, sin nada del visitante) en la base D1 PEDIDOS.
//   POST /ev               la tienda manda [{t, k}] (t: b=búsqueda, v=vista, c=carrito, p=pedir ya, q=cuotas)
//   GET  /tendencia.json   lo más consultado de los últimos 7 días (la tienda arma "En tendencia" sola)
//   GET  /estadisticas     página privada con la misma clave del cerebro (?clave=…)
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const TIPOS = { b: "Búsquedas", v: "Productos abiertos", c: "Agregados al carrito", p: "Pedir ya (WhatsApp)", q: "Consultas de cuotas" };
const PESO = { v: 1, q: 2, c: 3, p: 5 };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// Día de Paraguay (UTC-3)
const diaPy = (t = Date.now()) => new Date(t - 3 * 3600e3).toISOString().slice(0, 10);

let listo = false;
async function tabla(db) {
  if (listo) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS tend (dia TEXT, tipo TEXT, clave TEXT, n INTEGER, PRIMARY KEY (dia, tipo, clave))").run();
  listo = true;
}
const limpiarBusqueda = (q) => String(q || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);

async function ranking(db, desde, tipos) {
  const ph = tipos.map(() => "?").join(",");
  const { results } = await db.prepare(`SELECT tipo, clave, SUM(n) AS n FROM tend WHERE dia >= ? AND tipo IN (${ph}) GROUP BY tipo, clave`).bind(desde, ...tipos).all();
  return results || [];
}

export async function rutasTendencias(req, env, ctx, url) {
  const p = url.pathname;
  if (p !== "/ev" && p !== "/tendencia.json" && p !== "/estadisticas") return null;
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const db = env.PEDIDOS;
  if (!db) return Response.json({ error: "sin base" }, { status: 503, headers: CORS });
  await tabla(db);

  if (p === "/ev") {
    if (req.method !== "POST") return new Response("Usá POST", { status: 405, headers: CORS });
    let lista = [];
    try { lista = JSON.parse(await req.text()); } catch (e) {}
    if (!Array.isArray(lista)) lista = [];
    const dia = diaPy(), cuenta = new Map();
    for (const e of lista.slice(0, 30)) {
      const t = e && e.t;
      if (!TIPOS[t]) continue;
      const k = t === "b" ? limpiarBusqueda(e.k) : String(e.k || "").replace(/\D/g, "").slice(0, 12);
      if (!k || (t === "b" && k.length < 2)) continue;
      cuenta.set(t + "|" + k, (cuenta.get(t + "|" + k) || 0) + 1);
    }
    if (cuenta.size) {
      const st = db.prepare("INSERT INTO tend (dia, tipo, clave, n) VALUES (?, ?, ?, ?) ON CONFLICT (dia, tipo, clave) DO UPDATE SET n = n + excluded.n");
      ctx.waitUntil(db.batch([...cuenta].map(([tk, n]) => { const [t, k] = tk.split("|"); return st.bind(dia, t, k, Math.min(n, 3)); })));
    }
    return new Response(null, { status: 204, headers: CORS });
  }

  if (p === "/tendencia.json") {
    const clave = new Request(`${url.origin}/tendencia.json?armado=1`);
    const guardado = await caches.default.match(clave);
    if (guardado) return guardado;
    const filas = await ranking(db, diaPy(Date.now() - 6 * 864e5), ["v", "c", "p", "q", "b"]);
    const puntos = {};
    for (const f of filas) if (PESO[f.tipo]) puntos[f.clave] = (puntos[f.clave] || 0) + PESO[f.tipo] * f.n;
    const productos = Object.entries(puntos).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([id, pts]) => ({ id, pts }));
    const busquedas = filas.filter((f) => f.tipo === "b").sort((a, b) => b.n - a.n).slice(0, 20).map((f) => ({ q: f.clave, n: f.n }));
    const resp = Response.json({ actualizado: Date.now(), productos, busquedas }, { headers: { ...CORS, "Cache-Control": "public, max-age=600" } });
    ctx.waitUntil(caches.default.put(clave, resp.clone()));
    return resp;
  }

  // /estadisticas: solo con la clave del panel cerebro
  if (!env.CLAVE || url.searchParams.get("clave") !== env.CLAVE) return new Response("Clave incorrecta", { status: 401 });
  const hoy = diaPy(), semana = diaPy(Date.now() - 6 * 864e5);
  const [filasHoy, filasSemana] = await Promise.all([ranking(db, hoy, Object.keys(TIPOS)), ranking(db, semana, Object.keys(TIPOS))]);
  const { results: porDia = [] } = await db.prepare("SELECT dia, tipo, SUM(n) AS n FROM tend WHERE dia >= ? GROUP BY dia, tipo ORDER BY dia DESC").bind(diaPy(Date.now() - 13 * 864e5)).all();
  const top = (filas, t) => filas.filter((f) => f.tipo === t).sort((a, b) => b.n - a.n).slice(0, 15);
  const tablaTop = (filas, t) => `<table><tr><th>${t === "b" ? "Lo que escribieron" : "Producto"}</th><th>Veces</th></tr>${top(filas, t).map((f) => `<tr><td>${t === "b" ? esc(f.clave) : `<span class="nom" data-id="${esc(f.clave)}">N° ${esc(f.clave)}</span>`}</td><td>${f.n}</td></tr>`).join("") || `<tr><td colspan="2" class="nada">Todavía nada</td></tr>`}</table>`;
  const bloque = (titulo, filas) => `<h2>${titulo}</h2><div class="grid">${Object.entries(TIPOS).map(([t, n]) => `<section><h3>${n}</h3>${tablaTop(filas, t)}</section>`).join("")}</div>`;
  const dias = [...new Set(porDia.map((f) => f.dia))];
  const tablaDias = `<table><tr><th>Día</th>${Object.values(TIPOS).map((n) => `<th>${n}</th>`).join("")}</tr>${dias.map((d) => `<tr><td>${d}</td>${Object.keys(TIPOS).map((t) => `<td>${porDia.find((f) => f.dia === d && f.tipo === t)?.n || 0}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="6" class="nada">Todavía nada</td></tr>`}</table>`;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Estadísticas TCC</title>
<style>body{font:15px/1.4 system-ui,sans-serif;margin:0;padding:16px;background:#f1f5f9;color:#0f172a}h1{margin:0 0 4px}h2{margin:26px 0 10px}h3{margin:0 0 8px;font-size:15px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}section{background:#fff;border-radius:12px;padding:12px}table{width:100%;border-collapse:collapse;background:#fff}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0;font-size:14px}td:last-child,th:last-child{text-align:right}.nada{color:#94a3b8}.wrap{overflow-x:auto;border-radius:12px}small{color:#64748b}</style></head><body>
<h1>Estadísticas de la tienda TCC</h1><small>Solo contadores por día, sin datos de los visitantes. Días en hora de Paraguay. La tienda usa esto sola para "En tendencia".</small>
${bloque("Hoy", filasHoy)}${bloque("Últimos 7 días", filasSemana)}<h2>Por día (últimas 2 semanas)</h2><div class="wrap">${tablaDias}</div>
<script>fetch("/kits.csv").then(r=>r.text()).then(t=>{const m={};for(const l of t.split("\\n").slice(1)){const c=l.match(/^(\\d+),[^,]*,[^,]*,("([^"]|"")*"|[^,]*)/);if(c)m[c[1]]=c[2].replace(/^"|"$/g,"").replace(/""/g,'"')}document.querySelectorAll(".nom").forEach(e=>{const n=m[e.dataset.id];if(n)e.textContent=n+" (N° "+e.dataset.id+")"})}).catch(()=>{})</script></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
