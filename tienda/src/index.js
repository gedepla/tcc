// ============================================================
//  TIENDA: páginas estáticas + link propio de cada producto
// ============================================================
//  /p/123 → página para compartir: WhatsApp y Facebook muestran la foto, el nombre y el precio
//           del producto; la persona que lo abre entra directo a ese producto en la tienda.
//  Todo lo demás lo sirve la carpeta publico/.
const MOTOR = "https://motor-kits.gedepla.workers.dev";
const MINIMO_PEDIDO = 150000;   // igual que la tienda (index.html) y el motor (CONFIG.gestion.minimoPedido)
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const gs = (n) => Number(n).toLocaleString("es-PY") + " Gs";

// Fotos que pasan por el motor; las de plantilla de Tío Iphonero (logo abajo) se recortan (?r=0.76)
// Productos de Tío Iphonero (N° 1xxxxxxx): llevan "TI" adelante del número
// Productos que están en Asunción (dígito 1 = Tío Iphonero): el código termina en "-ASU"
const numero = (id) => "N° " + id;   // el cliente no ve de qué tienda sale (el origen queda en el panel)
const FOTO_PLANTILLA = /tioiphonero\.com\.py\/.*\/(semi)?nuevo-v\d+-[^/]*$/i;
const fotoMotor = (f) => `${MOTOR}/foto?${FOTO_PLANTILLA.test(f) ? "r=0.76&" : ""}u=${encodeURIComponent(f)}`;

// Foto del producto convertida a JPG de 600×600 con fondo blanco (servicio gratuito wsrv.nl),
// servida desde la propia tienda y guardada en caché un día.
async function fotoJPG(k, url, env) {
  let foto = (k.fotos || [])[0];
  if (!foto) return env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`));
  if (/(seiva|tioiphonero)\.com\.py/.test(foto)) foto = fotoMotor(foto);
  const conv = `https://wsrv.nl/?url=${encodeURIComponent(foto)}&w=600&h=600&fit=contain&cbg=white&output=jpg&q=85`;
  try {
    const r = await fetch(conv, { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (r.ok && /image\/jpeg/.test(r.headers.get("content-type") || "")) {
      return new Response(r.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
    }
  } catch (e) {}
  return env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    // Foto de un producto del buscador ("¿No lo encontraste?"), con el link en el dominio de la tienda
    const fb = url.pathname.match(/^\/p\/f\/([\w-]+\.[\w-]+)\.jpg$/);
    if (fb) {
      try {
        const r = await env.MOTOR.fetch(new Request(`${MOTOR}/buscar-foto?f=${fb[1]}`));
        if (r.ok) return new Response(r.body, { headers: { "Content-Type": r.headers.get("Content-Type") || "image/jpeg", "Cache-Control": "public, max-age=604800" } });
      } catch (e) {}
      return env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`));
    }
    // Panel privado (tccgo.com/panel): la misma tienda con proveedor, costo y ganancia, y el pedido a proveedores.
    // Usuario y contraseña del navegador; la contraseña es la misma clave del panel "cerebro" y la valida el motor.
    if (url.pathname === "/panel" || url.pathname.startsWith("/panel/")) return panel(req, env, url);
    const m = url.pathname.match(/^\/p\/(\d+)(\.jpg)?\/?$/);
    if (!m) return env.ASSETS.fetch(req);
    const id = m[1];
    let k = null;
    try {
      const r = await env.MOTOR.fetch(new Request(`${MOTOR}/item?id=${id}`));
      if (r.ok) k = await r.json();
    } catch (e) {}
    if (!k) return m[2] ? env.ASSETS.fetch(new Request(`${url.origin}/logo-compartir.jpg`)) : Response.redirect(`${url.origin}/`, 302);
    if (m[2]) {
      // la foto ya convertida queda guardada en la caché de Cloudflare: la segunda vez sale al instante
      const clave = new Request(`${url.origin}/p/${id}.jpg`);
      const guardada = await caches.default.match(clave);
      if (guardada) return guardada;
      const r = await fotoJPG(k, url, env);
      if (r.ok && /jpeg/.test(r.headers.get("Content-Type") || "")) {
        const copia = new Response(r.body, r);
        await caches.default.put(clave, copia.clone());
        return copia;
      }
      return r;
    }
    // Página propia del producto: la que se usa en los anuncios ("línea web"). Foto, precio y descripción arriba
    // y un botón grande "Lo quiero" que abre WhatsApp con el pedido ya escrito y el código de dónde vino.
    let desc = "";
    try {
      const r = await env.MOTOR.fetch(new Request(`${MOTOR}/detalle.json`));
      if (r.ok) { const d = await r.json(); desc = descripcionDe(d, k); }
    } catch (e) {}
    // Celulares de las tiendas nuevas: la descripción la arma el motor (/descripcion?id=N)
    if (!desc && Number(k.id) >= 1e7 && ["celulares", "iphone", "celulares-mas"].includes(k.categoria)) {
      try {
        const r = await env.MOTOR.fetch(new Request(`${MOTOR}/descripcion?id=${k.id}`));
        if (r.ok) desc = String((await r.json())?.d || "");
      } catch (e) {}
    }
    // Celulares: la misma ficha de la tienda (AnTuTu, procesador, RAM, almacenamiento, cámara y batería), del motor
    let ficha = null;
    if (["celulares", "iphone", "celulares-mas"].includes(k.categoria)) {
      try {
        const r = await env.MOTOR.fetch(new Request(`${MOTOR}/celulares-ideal.json`));
        if (r.ok) ficha = ((await r.json())?.c || {})[k.id] || null;
      } catch (e) {}
    }
    return new Response(paginaProducto(k, url, desc, ficha), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  },
};

const LIMPIAR = /,?\s*comprad[oa]s? en (las )?tiendas de Ciudad del Este/gi;
function descripcionDe(d, k) {
  const items = d?.kits?.[k.id]; if (!items) return "";
  return items.map(([c, cant]) => {
    const p = d.productos?.[c] || {}, t = String(p.d || "").replace(LIMPIAR, "").trim();
    return items.length > 1 ? `• ${cant > 1 ? cant + " x " : ""}${p.n || c}${t ? ": " + t : ""}` : t;
  }).filter(Boolean).join("\n");
}

// De dónde vino la visita: ?r=ig en el link del anuncio, o lo que agregan solas Meta (fbclid), TikTok (ttclid) y Google (gclid)
function origenDe(url) {
  const q = url.searchParams;
  const r = (q.get("r") || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);
  return r || (q.has("fbclid") ? "FB" : q.has("ttclid") ? "TT" : q.has("gclid") ? "GG" : "");
}

const CATS = { celulares: "Celulares baratos", iphone: "iPhone", "celulares-mas": "Celulares +1 millón", longevidad: "Vitaminas y minerales", defensas: "Defensas", "cabello-unas": "Cabello, piel y uñas", huesos: "Huesos y articulaciones", energia: "Energía y vitalidad", corazon: "Corazón y colesterol", digestion: "Digestión", sueno: "Sueño, estrés y relax", memoria: "Memoria y vista", mujer: "Mujer y embarazo", "vit-hombre": "Salud del hombre", peso: "Control de peso", multi: "Multivitamínicos", "vit-ninos": "Niños", suplementos: "Proteínas y suplementos", fitness: "Fitness", "fitness-tec": "Tecnología fitness", "acc-cel": "Accesorios de celular", gym: "Hombre", piel: "Skincare y belleza", cabello: "Cabello", perfumes: "Perfumes", audio: "Audio", tv: "TV y streaming", tecno: "Tecnología", auto: "Auto", movilidad: "Movilidad eléctrica", hogar: "Hogar y tereré", electro: "Electrodomésticos", mascotas: "Mascotas", bebe: "Bebé", regalos: "Regalos", bebidas: "Bebidas (+18)", consolas: "Consolas", notebooks: "Notebooks", gamer: "Gamer" };
const WA = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.7 14.9L2 22l5.3-1.3A10 10 0 1 0 12 2zm5.1 13.9c-.2.6-1.2 1.2-1.7 1.2-.4.1-1 .1-1.6-.1-.4-.1-.8-.3-1.4-.5-2.5-1.1-4.1-3.6-4.2-3.8-.1-.2-1-1.3-1-2.5s.6-1.8.9-2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.1.1.3 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.7 1.2 1.6 1.9 1.1 1 2 1.3 2.3 1.4.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3.1.2.1.7-.1 1.3z"/></svg>';

// Ficha de celular para la página propia: [ram, almacenamiento, cámara, nivel, procesador, antutu, batería]
function fichaCelular(x, nombre = "") {
  if (!x) return "";
  const [ram, alm, cam, , chip, antutu, bat, aprox] = x, mil = (n) => Number(n).toLocaleString("es-PY");
  const col = (() => { const t = String(nombre).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim(), i = t.lastIndexOf(" - "), c = i >= 0 ? t.slice(i + 3).trim() : ""; return c && c.length <= 30 && !/\d|gb\b/i.test(c) ? c : ""; })();
  const filas = [col && ["Color", esc(col)], ram && ["RAM", ram + " GB"], alm && ["Almacenamiento", alm >= 1024 ? alm / 1024 + " TB" : alm + " GB"], cam && ["Cámara", cam + " MP"], bat && ["Batería", mil(bat) + " mAh"]].filter(Boolean);
  const caja = antutu ? `<div class="antutu"><span>Puntaje AnTuTu${aprox ? " aprox." : ""}</span><b>${mil(antutu)}</b>${chip ? `<small>Procesador ${esc(chip)}</small>` : aprox ? `<small>Estimado por sus características</small>` : ""}</div>` : chip ? `<div class="antutu"><small>Procesador ${esc(chip)}</small></div>` : "";
  if (!caja && !filas.length) return "";
  return `<div class="ficha">${caja}${filas.length ? `<dl>${filas.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join("")}</dl>` : ""}</div>`;
}

function paginaProducto(k, url, desc, ficha) {
  const id = k.id, origen = origenDe(url), mas18 = k.categoria === "bebidas";
  const link = `${url.origin}/p/${id}`;
  const fotos = (k.fotos || []).filter((f) => /^https?:/.test(f)).map((f) => /(seiva|tioiphonero)\.com\.py/.test(f) ? fotoMotor(f) : /megaeletronicos\.com\//.test(f) ? `https://wsrv.nl/?url=${encodeURIComponent(f)}&w=800&h=800&fit=contain&cbg=white&output=jpg&q=85` : f);
  const titulo = `${k.nombre} — ${gs(k.precio)}`;
  const usado = /seminuevo/i.test(k.nombre || "");
  const resumen = k.suelto ? `${numero(id)} · ${usado ? "Seminuevo: usado, revisado y funcionando" : "Original, entregado sellado"}. Envío a todo el Paraguay.` : `N° ${id} · Incluye: ${(k.productos || []).join(", ")}. Envío a todo el Paraguay.`;
  const msg = [`¡Hola! Lo quiero:`, `🛍️ ${numero(id)} · ${k.nombre} — ${gs(k.precio)}`, `🔗 ${link}`, mas18 ? "🔞 Soy mayor de edad" : "", "¿Me confirmás el envío a mi zona?", `Ref. WEB${origen ? "-" + origen : ""}-${id}`].filter(Boolean).join("\n");
  const wa = "https://wa.me/595992500100?text=" + encodeURIComponent(msg);
  // Compra mínima de la tienda (150.000 Gs): si el producto solo no llega, "Lo quiero" lo suma al pedido en la tienda
  // para que agregue otros, igual que el "Pedir ya" de la portada.
  const minimo = 150000, chico = k.precio < minimo;   // compra mínima de vuelta (Gerardo, 31 dic: "la compra mínima de productos chicos es 150.000")
  const destino = chico ? `/?add=${encodeURIComponent(id)}${origen ? "&r=" + encodeURIComponent(origen) : ""}` : wa;
  const abre = chico ? "" : ' target="_blank" rel="noopener"';
  const nota = chico
    ? `Lo sumamos a tu pedido: la compra mínima es de ${gs(minimo)}, así que agregás otros productos y lo mandás por WhatsApp.`
    : "Te abre WhatsApp con el pedido ya escrito. Te confirmamos el envío antes de que pagues.";
  const tienda = "/" + (origen ? `?r=${encodeURIComponent(origen)}` : "");
  const incluye = !k.suelto && (k.productos || []).length ? `<h2>Este kit trae</h2><ul class="inc">${k.productos.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
  const texto = desc ? `<h2>Descripción</h2><p class="desc">${esc(desc).replace(/\n/g, "<br>")}</p>` : `<p class="desc">${esc(CATS[k.categoria] || "Producto")} · ${/seminuevo/i.test(k.nombre || "") ? "seminuevo: usado, revisado y funcionando" : "original, entregado sellado"}.</p>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(titulo)} · Tu Centro de Compras</title>
<meta name="description" content="${esc(resumen)}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="Tu Centro de Compras">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(resumen)}">
<meta property="og:image" content="${esc(link)}.jpg">
<meta property="og:image:secure_url" content="${esc(link)}.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="600"><meta property="og:image:height" content="600">
<meta property="og:image:alt" content="${esc(k.nombre)}">
<meta property="og:url" content="${esc(link)}">
<meta property="product:price:amount" content="${k.precio}"><meta property="product:price:currency" content="PYG">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${esc(link)}">
<link rel="icon" href="/favicon.ico">
${fotos[0] ? `<link rel="preload" as="image" href="${esc(fotos[0])}" referrerpolicy="no-referrer">` : ""}
<style>
:root{--navy:#0f2544;--blue:#2563eb;--yellow:#ffd814;--red:#dc2626;--wa:#16a34a;--ink:#0f172a;--muted:#64748b;--line:#e2e8f0}
*{box-sizing:border-box}html,body{margin:0}body{font:15px/1.5 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#f1f5f9;padding-bottom:84px}
a{color:inherit}.wrap{max-width:980px;margin:0 auto;padding:0 14px}
header{background:var(--navy);color:#fff}.top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;max-width:980px;margin:0 auto}
.marca{display:flex;align-items:center;gap:8px;text-decoration:none;font-weight:800;font-size:18px}.marca small{display:block;font-size:10px;font-weight:600;color:#cbd5e1;line-height:1}.marca b{color:var(--yellow)}
.vertodo{font-size:13px;font-weight:700;color:#fff;text-decoration:none;border:1.5px solid rgba(255,255,255,.35);border-radius:999px;padding:6px 12px;white-space:nowrap}
.prod{display:grid;gap:14px;padding:14px 0}@media(min-width:800px){.prod{grid-template-columns:1fr 1fr;align-items:start;padding-top:24px}}
.fotos{background:#fff;border-radius:16px;overflow:hidden;position:relative}
.ficha{margin:16px 0 4px}.antutu{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;padding:10px 12px;border-radius:12px;background:#eef4ff;border:1px solid #c9dbff;color:#0b3d91}.antutu span{font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.04em}.antutu b{font-size:24px;font-weight:800}.antutu small{flex-basis:100%;font-size:13px;color:#475569}.ficha dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:10px 2px 0;font-size:14px}.ficha dt{color:#64748b}.ficha dd{margin:0;font-weight:600}
.pista{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}.pista::-webkit-scrollbar{display:none}
.pista img{flex:0 0 100%;width:100%;aspect-ratio:1;object-fit:contain;padding:12px;scroll-snap-align:center;background:#fff}
.num{position:absolute;left:10px;top:10px;background:var(--navy);color:#fff;font-size:12px;font-weight:700;border-radius:8px;padding:3px 8px}
.puntos{position:absolute;bottom:8px;left:0;right:0;display:flex;justify-content:center;gap:5px}.puntos i{width:7px;height:7px;border-radius:50%;background:#cbd5e1}.puntos i.on{background:var(--blue)}
.info{background:#fff;border-radius:16px;padding:16px}
.cat{font-size:12px;font-weight:800;color:var(--blue);text-transform:uppercase;letter-spacing:.03em}
h1{margin:4px 0 8px;font-size:21px;line-height:1.25}
.precio{font-size:30px;font-weight:900;color:var(--navy);line-height:1.1}.precio small{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-top:4px}
.quiero{display:flex;align-items:center;justify-content:center;gap:10px;margin:14px 0 6px;background:var(--wa);color:#fff;text-decoration:none;border-radius:14px;height:58px;font-size:20px;font-weight:900;box-shadow:0 8px 20px rgba(22,163,74,.35)}
.quiero svg{width:24px;height:24px}.quiero:active{transform:scale(.98)}
.nota{margin:0;text-align:center;font-size:12.5px;color:var(--muted)}
.minimo{margin:10px 0 0;padding:8px 10px;background:#fff4d6;border:2px solid #f5b301;border-radius:10px;color:#7a4b00;font-size:13px;text-align:center}.minimo b{color:#5c3800}
.confia{list-style:none;padding:0;margin:14px 0 0;display:grid;gap:6px;font-size:13.5px}.confia li{background:#f8fafc;border:1px solid var(--line);border-radius:10px;padding:8px 10px}
h2{font-size:16px;margin:18px 0 6px;color:var(--navy)}.desc{margin:0;color:#334155;font-size:14.5px}.inc{margin:0;padding-left:18px}
.barra{position:fixed;left:0;right:0;bottom:0;z-index:5;background:#fff;border-top:1px solid var(--line);padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;gap:12px;box-shadow:0 -6px 18px rgba(15,23,42,.08)}
.barra b{font-size:18px;color:var(--navy);white-space:nowrap}.barra a{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;background:var(--wa);color:#fff;text-decoration:none;border-radius:12px;height:48px;font-weight:900;font-size:17px}.barra svg{width:20px;height:20px}
.mas{display:block;text-align:center;margin:6px 0 20px;font-weight:700;color:var(--blue)}
.edad{position:fixed;inset:0;z-index:20;background:rgba(9,23,44,.95);display:grid;place-items:center;padding:20px}.edad div{background:#fff;border-radius:18px;padding:24px 20px;max-width:380px;text-align:center}
.edad b{display:inline-block;background:var(--red);color:#fff;border-radius:12px;padding:8px 14px;font-size:20px}.edad h3{margin:12px 0 6px;color:var(--navy)}
.edad button{width:100%;border:0;border-radius:12px;padding:13px;background:var(--navy);color:#fff;font-weight:800;font-size:16px;margin-top:12px;cursor:pointer}.edad a{display:inline-block;margin-top:12px;color:var(--muted)}
</style></head><body>
${mas18 ? `<div class="edad" id="edad" role="dialog" aria-modal="true" aria-labelledby="edadT"><div><b>+18</b><h3 id="edadT">Solo para mayores de 18 años</h3><p>Es una bebida alcohólica. Para verla, confirmá que tenés 18 años o más.</p><button type="button" id="edadSi">Tengo 18 años o más</button><br><a href="${esc(tienda)}">Soy menor, ir a la tienda</a></div></div>` : ""}
<header><div class="top"><a class="marca" href="${esc(tienda)}">🛍️<span>T<b>C</b>C<small>Tu Centro de Compras</small></span></a><a class="vertodo" href="${esc(tienda)}">Ver toda la tienda</a></div></header>
<main class="wrap prod">
  <div class="fotos"><div class="pista" id="pista">${fotos.length ? fotos.map((f, i) => `<img src="${esc(f)}" alt="${esc(k.nombre)}" referrerpolicy="no-referrer"${i ? ' loading="lazy"' : ""} onerror="this.remove()">`).join("") : `<img src="${esc(link)}.jpg" alt="${esc(k.nombre)}">`}</div>
    <span class="num">${esc(numero(id))}</span>${fotos.length > 1 ? `<div class="puntos" id="puntos">${fotos.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>` : ""}</div>
  <section class="info">
    <span class="cat">${esc(CATS[k.categoria] || (k.suelto ? "Producto" : "Kit"))}</span>
    <h1>${esc(k.nombre)}</h1>
    <div class="precio">${gs(k.precio)}<small>IVA incluido · delivery aparte</small></div>
    <a class="quiero" id="quiero" href="${esc(destino)}"${abre}>${WA} Lo quiero</a>
    <p class="nota">${esc(nota)}</p>
    <ul class="confia"><li>${usado ? "✓ <b>Seminuevo</b>: usado, revisado y funcionando" : "✓ <b>Original</b>, entregado sellado"}</li><li>🚚 Envíos a <b>todo el Paraguay</b> · delivery aparte</li><li>🏦 Pagás por <b>transferencia</b>, con factura si la pedís</li></ul>
    ${fichaCelular(ficha, k.nombre)}${incluye}${texto}
  </section>
</main>
<a class="mas" href="${esc(tienda)}">Ver más productos de la tienda →</a>
<div class="barra"><b>${gs(k.precio)}</b><a href="${esc(destino)}"${abre}>${WA} Lo quiero</a></div>
<script>
${mas18 ? `(function(){var e=document.getElementById("edad");try{if(sessionStorage.getItem("tcc18")==="si"){e.remove();return}}catch(x){}document.getElementById("edadSi").onclick=function(){try{sessionStorage.setItem("tcc18","si")}catch(x){}e.remove()}})();` : ""}
// Cada "Lo quiero" lleva un código de pedido (TCC-XXXXX) y queda anotado en el gestor de pedidos, como en la portada
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest('a[href^="https://wa.me/"]');if(!a)return;try{var u=new URL(a.href),t=u.searchParams.get("text")||"";if(!t||/Pedido TCC-/.test(t))return;var abc="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",b=crypto.getRandomValues(new Uint8Array(5)),c="TCC-";for(var i=0;i<5;i++)c+=abc[b[i]%abc.length];t="🧾 Pedido "+c+"\\n"+t;a.href="https://wa.me"+u.pathname+"?text="+encodeURIComponent(t);navigator.sendBeacon&&navigator.sendBeacon(${JSON.stringify(MOTOR)}+"/pedido-nuevo",new Blob([JSON.stringify({codigo:c,texto:t})],{type:"text/plain"}))}catch(x){}},true);
try{${origen ? `sessionStorage.setItem("tcc-origen",${JSON.stringify(origen)})` : ""}}catch(e){}
(function(){var p=document.getElementById("pista"),d=document.getElementById("puntos");if(!p||!d)return;p.addEventListener("scroll",function(){var i=Math.round(p.scrollLeft/Math.max(p.clientWidth,1));[].forEach.call(d.children,function(x,j){x.className=j===i?"on":""})},{passive:true})})();
</script>
</body></html>`;
}

// ---------- Panel privado ----------
const PEDIR_CLAVE = () => new Response("Panel privado de TCC: entrá con tu usuario y contraseña.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Panel TCC", charset="UTF-8"', "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
async function datosPanel(req, env) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return null;
  let clave = "";
  try { const t = new TextDecoder().decode(Uint8Array.from(atob(h.slice(6)), (c) => c.charCodeAt(0))); clave = t.slice(t.indexOf(":") + 1); } catch (e) { return null; }
  if (!clave) return null;
  const r = await env.MOTOR.fetch(new Request(`${MOTOR}/panel-datos?clave=${encodeURIComponent(clave)}`));
  return r.ok ? r : null;
}
async function panel(req, env, url) {
  const datos = await datosPanel(req, env);
  if (!datos) return PEDIR_CLAVE();
  const priv = { "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow" };
  if (url.pathname === "/panel/datos.json") return new Response(datos.body, { headers: { ...priv, "Content-Type": "application/json; charset=utf-8" } });
  if (url.pathname !== "/panel" && url.pathname !== "/panel/") return Response.redirect(`${url.origin}/panel`, 302);
  const html = await (await env.ASSETS.fetch(new Request(`${url.origin}/`))).text();
  const marca = '<meta name="robots" content="noindex, nofollow"><script>window.TCC_PANEL = 1;</script>';
  return new Response(html.replace("<head>", "<head>" + marca).replace(/<title>[^<]*<\/title>/, "<title>Panel TCC · privado</title>"), { headers: { ...priv, "Content-Type": "text/html; charset=utf-8" } });
}
