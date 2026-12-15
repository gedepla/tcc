// ============================================================
//  DECORA STORE · el mismo código de la tienda TCC, conectado al motor de Decora
//  (mismo diseño y funciones; cambian colores, marca, categorías, pedido mínimo y envío aparte)
// ============================================================
const WHATSAPP = "595994508100";
const MOTOR = "";                           // el motor es el mismo sitio (worker decora-store)
const CATALOGO = "/api/kits.csv";            // solo lo que está a la venta hoy, con precio (30 % + IVA), en popurrí
const PEDIDO_MINIMO = 150000;                 // sin contar el envío
const RESPALDO = "";                         // (Decora no guarda copia: el catálogo sale siempre del motor)
const ZONAS = __ZONAS__;
                    // Todo con botones (sin listas desplegables): cada <select> queda oculto y se maneja con botones.
function botonera(sel) {
  const caja = document.createElement("div");
  caja.className = "botonera" + (sel.id === "f-neighborhood" ? " larga" : "");
  sel.hidden = true; sel.after(caja);
  const pintar = () => {
    const partes = [];
    for (const n of sel.children) {
      if (n.tagName === "OPTGROUP") partes.push(`<p class="bt-grupo">${esc(n.label)}</p><div class="bt-fila">${[...n.children].map(boton).join("")}</div>`);
      else if (n.value) partes.push(`<div class="bt-fila">${boton(n)}</div>`);
    }
    caja.innerHTML = partes.join("").replace(/<\/div><div class="bt-fila">/g, "");
    caja.hidden = sel.disabled || !partes.length || sel.hidden && sel.dataset.oculta === "1";
  };
  const boton = (o) => o.value ? `<button type="button" data-val="${esc(o.value)}" aria-pressed="${o.value === sel.value}">${esc(o.textContent)}</button>` : "";
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("[data-val]"); if (!b) return;
    sel.value = b.dataset.val;
    sel.dispatchEvent(new Event("change", { bubbles: true })); sel.dispatchEvent(new Event("input", { bubbles: true }));
    caja.querySelectorAll("[data-val]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.val === sel.value));
  });
  new MutationObserver(pintar).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  sel.addEventListener("change", () => caja.querySelectorAll("[data-val]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.val === sel.value)));
  sel._caja = caja; pintar();
}

// ciudades y barrios
const GRAN_ASUNCION = ["Asunción", "Luque", "San Lorenzo", "Capiatá", "Lambaré", "Fernando de la Mora", "Limpio", "Ñemby", "Mariano Roque Alonso", "Villa Elisa", "San Antonio", "Itauguá", "Areguá", "Ypané", "Guarambaré", "Villeta", "Itá"];
const CENTRO = { lat: -25.2637, lng: -57.5759 }, RADIO_KM = 0;   // en Decora el envío siempre se paga aparte
const PAGE_SIZE = 24;

const CATS = {
  adornos: ["🏺", "Adornos y figuras"], floreros: ["🌿", "Floreros y plantas"], velas: ["🕯️", "Velas y aromas"],
  cuadros: ["🖼️", "Cuadros y portarretratos"], espejos: ["🪞", "Espejos y relojes"],
  luces: ["💡", "Iluminación"], muebles: ["🪑", "Muebles chicos"], cojines: ["🛋️", "Cojines y almohadas"],
  mantas: ["🧣", "Mantas y frazadas"], alfombras: ["🟫", "Alfombras y felpudos"],
  mesa: ["🍽️", "Mesa y vajilla"], organizacion: ["🧺", "Cestos y organizadores"], bano: ["🛁", "Baño y toallas"],
  navidad: ["🎄", "Navidad"],   // al final del menú
};
const fotoUrl = (f) => f;   // las fotos ya vienen servidas por la tienda (/foto/D…)

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fmt = (n) => Number(n).toLocaleString("es-PY") + " Gs";
const normal = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
let KITS = [], byId = {}, detalle = null, descs = {};
let cat = "todos", query = "", visibleLimit = PAGE_SIZE, searchTimer = null, cart = {};
let gps = null, km = null;
try { cart = JSON.parse(localStorage.getItem("decora-pedido") || "{}") || {}; } catch (e) { cart = {}; }
const save = () => { try { localStorage.setItem("decora-pedido", JSON.stringify(cart)); } catch (e) {} };

// ---------- catálogo ----------
function parseCSV(txt) {
  const clean = txt.replace(/^﻿/, ""), rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) { if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && clean[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
function kitsDeCSV(txt) {
  const [head, ...rows] = parseCSV(txt); if (!head) return [];
  const h = head.map((x) => x.trim()), col = (r, n) => (r[h.indexOf(n)] || "").trim();
  return rows.map((r) => ({
    id: col(r, "id"), cat: col(r, "categoria"), name: col(r, "nombre"), price: Number(col(r, "precio")) || 0,
    items: col(r, "productos").split(/\s*\|\s*/).filter(Boolean), badge: col(r, "etiqueta"),
    fotos: ["foto1", "foto2", "foto3", "foto4"].map((n) => col(r, n)).filter((f) => /^https?:/.test(f)).map(fotoUrl),
    destacado: /^s[ií]/i.test(col(r, "destacado")), suelto: col(r, "tipo") === "producto", activo: /^s[ií]/i.test(col(r, "activo")),
  })).filter((k) => k.activo && k.price > 0 && k.id && k.name)
    .sort((a, b) => (b.destacado - a.destacado));   // el resto queda como viene: popurrí de todas las categorías
}
let datosEnVivo = false;
function setKits(list, enVivo = false) {
  if (!list.length) return;
  datosEnVivo = datosEnVivo || enVivo;
  KITS = list.map((k) => ({ ...k, _s: normal(k.id + " " + k.name + " " + k.items.join(" ") + " " + (CATS[k.cat]?.[1] || "")) }));
  byId = Object.fromEntries(KITS.map((k) => [String(k.id), k]));
  Object.keys(cart).forEach((id) => { if (!byId[id]) delete cart[id]; });
  if (cat !== "todos" && !listaDe(cat, "").length) cat = "todos";
  renderCats(); renderGrid(); renderCart();
  if (!$("#popLista")?.children.length) { popPintar(false); popArrancar(); }
  if (!enVivo) return;
  // con los precios y fotos del momento: se actualiza el detalle abierto o se abre el del link
  if (activeKit) { const id = activeKit.id; if (byId[id]) { activeKit = null; openDetail(id); } else { closeDetail(); toast("Ese producto se agotó y ya no está a la venta"); } }
  else abrirDesdeLink();
}
function cargarDetalle() { return Promise.resolve(null); }   // en Decora la descripción se pide por producto
function cargarDescripcion(id) {
  if (descs[id] != null) return Promise.resolve(descs[id]);
  return fetch("/api/producto/" + id).then((r) => r.json()).then((d) => (descs[id] = d.d || "")).catch(() => (descs[id] = ""));
}

// ---------- categorías, búsqueda y grilla ----------
function listaDe(c, q) {
  let l = c === "todos" ? KITS : c === "vendidos" ? KITS.filter((k) => k.destacado) : KITS.filter((k) => k.cat === c);
  q = normal(q).trim(); if (!q) return l;
  const cod = q.replace(/^#|^(c[oó]d(igo)?\.?|n°|nro\.?)\s*/, "").toUpperCase();
  if (/^D[0-9A-Z]{6}$/.test(cod)) return l.filter((k) => k.id === cod);
  const pal = q.split(/\s+/).filter((w) => w.length > 1).map((w) => w.length > 4 ? w.replace(/(es|s)$/, "") : w);
  const desc = (k) => normal(descs[k.id] || "");
  return l.map((k) => {
    let p = 0;
    for (const w of pal) { if (normal(k.name).includes(w)) p += 3; else if (k._s.includes(w)) p += 2; else if (desc(k).includes(w)) p += 1; else return [0, k]; }
    return [p, k];
  }).filter(([p]) => p > 0).sort((a, b) => b[0] - a[0]).map(([, k]) => k);
}
function renderCats() {
  const usadas = Object.keys(CATS).filter((c) => listaDe(c, "").length);
  $("#navCats").innerHTML = usadas.map((c) => `<a href="#kits" data-cat="${c}"${c === cat ? ' aria-current="true"' : ""}>${CATS[c][1]}</a>`).join("");
  $("#cats").innerHTML = [["todos", ["▦", "Todos"]], ...usadas.map((c) => [c, CATS[c]])].map(([k, [ic, n]]) =>
    `<button class="cat" type="button" data-cat="${k}" aria-pressed="${k === cat}"><span class="ic" aria-hidden="true">${ic}</span><span>${n} <small>${listaDe(k, "").length}</small></span></button>`).join("");
}
function dibujo(k) {
  const [ic] = CATS[k.cat] || ["🏺"];
  return `<div class="slide"><div class="dibujo" role="img" aria-label="${esc(k.name)}">${ic}</div></div>`;
}
function slides(k) {
  return k.fotos.length ? k.fotos.map((f) => `<div class="slide"><img src="${esc(f)}" alt="${esc(k.name)}" loading="lazy" referrerpolicy="no-referrer" onload="this.parentElement.classList.add('lista')" onerror="fotoFalla(this)"></div>`) : [dibujo(k)];
}
function fotoFalla(img) {
  const slide = img.parentElement, track = slide.parentElement;
  if (track.querySelectorAll("img").length > 1) { slide.remove(); return; }
  // Sin ninguna foto que cargue, la tarjeta no se muestra (todos los productos tienen que verse con foto).
  const tarjeta = track.closest("article");
  if (tarjeta && tarjeta.closest("#grid")) { tarjeta.style.display = "none"; return; }
  const k = byId[track.closest("[data-id]")?.dataset.id] || { cat: "adornos", name: "" };
  slide.outerHTML = dibujo(k);
}
function envioTexto() { return "IVA incluido · envío aparte"; }
function renderGrid() {
  const list = listaDe(cat, query), page = list.slice(0, visibleLimit);
  $("#grid").innerHTML = page.map((k) => {
    const sl = slides(k), n = sl.length, en = cart[k.id] || 0;
    return `
    <article class="card" data-id="${k.id}">
      <div class="car">
        <div class="track" data-n="${n}">${sl.join("")}</div>
        <span class="tcc-num">${k.id}</span>
        ${n > 1 ? `<span class="count">1/${n}</span>
          <button class="arr prev" type="button" data-go="-1" aria-label="Foto anterior">‹</button>
          <button class="arr next" type="button" data-go="1" aria-label="Foto siguiente">›</button>
          <div class="dots">${sl.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>` : ""}
      </div>
      <div class="body">
        ${k.badge && k.badge !== "Producto" ? `<span class="sticker">${esc(k.badge)}</span>` : `<span class="sticker">${k.suelto ? "Producto" : (k.items.length > 1 ? "Kit de " + k.items.length + " productos" : "Kit")}</span>`}
        <h3>${esc(k.name)}</h3>
        <p class="kit-description">${esc(CATS[k.cat]?.[1] || "Decoración")} · elegido para tu casa.</p>
        <button class="tcc-details-trigger" type="button" data-tcc-detail="${k.id}">${k.suelto ? "Ver descripción" : "Ver qué incluye y descripción"} <span aria-hidden="true">›</span></button>
        <div class="buy">
          <div class="tcc-price-stack">
            <span class="price">${fmt(k.price)}</span>
            <span class="tcc-shipping-hint">${envioTexto()}</span>
          </div>
          <div class="buy-actions">
            <button class="add" type="button" data-add="${k.id}">${en ? `✓ En tu pedido (${en})` : "Agregar"}</button>
            <button class="share-kit" type="button" data-share="${k.id}" aria-label="Compartir ${esc(k.name)}">Compartir</button>
          </div>
        </div>
      </div>
    </article>`;
  }).join("");
  $("#empty").hidden = list.length > 0;
  if (!list.length && query.trim()) $("#empty").innerHTML = `No encontramos “${esc(query.trim())}”. <button type="button" class="link-karrito" data-karrito-q="${esc(query.trim())}">Preguntale a la IA</button> o probá con otra palabra.`;
  const more = $("#loadMoreWrap");
  more.hidden = !list.length;
  $("#catalogCount").textContent = `Mostrando ${page.length} de ${list.length}`;
  $("#loadMoreBtn").hidden = list.length <= page.length;
  $("#loadMoreBtn").textContent = `Ver más (faltan ${list.length - page.length})`;
  document.querySelectorAll("#grid .track").forEach((tr) => {
    if (+tr.dataset.n < 2) return;
    tr.addEventListener("scroll", () => {
      const i = Math.round(tr.scrollLeft / Math.max(tr.clientWidth, 1)), car = tr.parentElement;
      car.querySelectorAll(".dots i").forEach((d, j) => d.classList.toggle("on", j === i));
      const c = car.querySelector(".count"); if (c) c.textContent = `${i + 1}/${tr.dataset.n}`;
    }, { passive: true });
  });
  arrancarCarruseles();
}
// Las fotos de cada tarjeta pasan solas (si la persona no está tocando esa tarjeta)
const sinMovimiento = matchMedia("(prefers-reduced-motion: reduce)").matches;
function arrancarCarruseles() {
  clearInterval(arrancarCarruseles.t); if (sinMovimiento) return;
  arrancarCarruseles.t = setInterval(() => {
    if (document.hidden || $("#tccDetailModal").getAttribute("aria-hidden") === "false") return;
    document.querySelectorAll("#grid .card").forEach((card) => {
      const tr = card.querySelector(".track"), n = +tr.dataset.n;
      if (n < 2 || card.matches(":hover") || card.contains(document.activeElement)) return;
      const r = card.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
      const i = Math.round(tr.scrollLeft / Math.max(tr.clientWidth, 1));
      tr.scrollTo({ left: ((i + 1) % n) * tr.clientWidth, behavior: "smooth" });
    });
  }, 3600);
}

// ---------- detalle del kit: fotos en slideshow + descripción de cada producto ----------
let activeKit = null, activeIndex = 0, detailTimer = null;
const track = $("#tccDetailTrack"), modal = $("#tccDetailModal");
function productosDe(k) { return [{ n: k.name, d: descs[k.id] }]; }
function pintarDetalle() {
  if (!activeKit) return;
  const k = activeKit, ps = productosDe(k);
  $("#tccDetailIncludes").innerHTML = ps.map((p) => `<li><b>${esc(p.n)}</b>${p.d ? `<p>${esc(p.d).replace(/\n/g, "<br>")}</p>` : `<p class="cargando">${p.d == null ? "Cargando descripción…" : "Pieza decorativa elegida para tu casa. Te confirmamos medidas y colores por WhatsApp."}</p>`}</li>
    <li class="envio-aparte"><b>🚚 El envío no está incluido</b><p>Delivery en Asunción y Gran Asunción, o transportadora al interior: te confirmamos el costo por WhatsApp. Pedido mínimo ${fmt(PEDIDO_MINIMO)}.</p></li>`).join("");
}
function updateDetailText() {
  const count = track.querySelectorAll(".slide").length;
  $("#tccDetailCounter").textContent = count > 1 ? `${activeIndex + 1} / ${count}` : "";
  $("#tccDetailDots").innerHTML = count > 1 ? Array.from({ length: count }, (_, i) => `<button type="button" data-detail-dot="${i}" aria-label="Ver foto ${i + 1}" aria-current="${i === activeIndex}"></button>`).join("") : "";
}
function goTo(i) {
  const n = track.querySelectorAll(".slide").length; if (!n) return;
  activeIndex = (i + n) % n;
  track.scrollTo({ left: activeIndex * track.clientWidth, behavior: sinMovimiento ? "auto" : "smooth" });
  updateDetailText();
}
function startDetailTimer() {
  clearInterval(detailTimer);
  if (sinMovimiento || track.querySelectorAll(".slide").length < 2) return;
  detailTimer = setInterval(() => { if (!document.hidden) goTo(activeIndex + 1); }, 3000);
}
function openDetail(id) {
  const k = byId[String(id)]; if (!k) return;
  activeKit = k; activeIndex = 0;
  track.innerHTML = slides(k).join("");
  $("#tccDetailTitle").textContent = k.name;
  $("#tccDetailKicker").textContent = `Código ${k.id} · ${CATS[k.cat]?.[1] || ""}`;
  $("#tccDetailPrice").innerHTML = `${fmt(k.price)}<small>${envioTexto()}</small>`;
  $("#tccDetailIncTitle").textContent = "Descripción";
  const many = track.querySelectorAll(".slide").length > 1;
  $("#tccDetailPrev").hidden = !many; $("#tccDetailNext").hidden = !many;
  pintarDetalle(); pintarBotonDetalle();
  modal.setAttribute("aria-hidden", "false"); document.body.classList.add("tcc-modal-open");
  track.scrollLeft = 0; updateDetailText(); startDetailTimer(); $("#tccDetailClose").focus();
  history.replaceState(null, "", "#" + k.id);
  prepararFoto(k.id);
  cargarDescripcion(k.id).then(() => { if (activeKit === k) pintarDetalle(); });
}
function pintarBotonDetalle() {
  const n = activeKit ? cart[activeKit.id] || 0 : 0;
  $("#tccDetailAdd").textContent = n ? `✓ En tu pedido (${n}) · Agregar otro` : "Agregar al pedido";
}
function closeDetail() {
  modal.setAttribute("aria-hidden", "true"); document.body.classList.remove("tcc-modal-open");
  clearInterval(detailTimer); activeKit = null;
  if (/^#k?D/i.test(location.hash)) history.replaceState(null, "", location.pathname);
}
function abrirDesdeLink() {
  const m = location.hash.match(/^#k?(D[0-9A-Z]{6})$/i); if (m) m[1] = m[1].toUpperCase(); if (!m || activeKit) return;
  if (byId[m[1]]) openDetail(m[1]);
  else { history.replaceState(null, "", location.pathname); toast("Ese producto se agotó por ahora. Mirá otros parecidos o preguntale a la IA."); }
}
modal.addEventListener("click", (e) => {
  if (e.target.closest("[data-tcc-close]")) closeDetail();
  const dot = e.target.closest("[data-detail-dot]"); if (dot) { goTo(+dot.dataset.detailDot); startDetailTimer(); }
});
$("#tccDetailPrev").onclick = () => { goTo(activeIndex - 1); startDetailTimer(); };
$("#tccDetailNext").onclick = () => { goTo(activeIndex + 1); startDetailTimer(); };
["pointerdown", "touchstart", "wheel"].forEach((ev) => track.addEventListener(ev, () => { clearInterval(detailTimer); clearTimeout(track.t); track.t = setTimeout(startDetailTimer, 6000); }, { passive: true }));
track.addEventListener("scroll", () => { const i = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1)); if (i !== activeIndex) { activeIndex = i; updateDetailText(); } }, { passive: true });
$("#tccDetailAdd").onclick = () => { if (activeKit) agregar(activeKit.id); pintarBotonDetalle(); };
$("#tccDetailShare").onclick = () => { if (activeKit) compartir(activeKit); };
$("#tccDetailVer").onclick = () => { closeDetail(); openCart(true); };

// ---------- pedido ----------
function agregar(id) {
  cart[id] = (cart[id] || 0) + 1; save(); renderCart(); toast("✅ Agregado a tu pedido");
  document.querySelectorAll(`[data-add="${id}"]`).forEach((b) => { b.textContent = `✓ En tu pedido (${cart[id]})`; });
  const cb = $("#openCart"); cb.classList.remove("bump"); void cb.offsetWidth; cb.classList.add("bump");
}
const ciudad = () => $("#f-zone").value === "Otra ciudad" ? $("#f-zone-custom").value.trim() : $("#f-zone").value;
const barrio = () => ($("#f-neighborhood").value === "__otro__" || $("#f-zone").value === "Otra ciudad") ? $("#f-neighborhood-custom").value.trim() : $("#f-neighborhood").value;
const cerca = () => ZONAS.cerca.includes($("#f-zone").value);
function lejos() { return true; }   // en Decora el envío siempre se paga aparte
function kmDesdeCDE(lat, lng) {
  const r = Math.PI / 180, dLat = (lat - CENTRO.lat) * r, dLng = (lng - CENTRO.lng) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(CENTRO.lat * r) * Math.cos(lat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}
function lineas() { return Object.keys(cart).filter((id) => byId[id] && cart[id] > 0); }
const subtotal = () => lineas().reduce((s, id) => s + byId[id].price * cart[id], 0);
function aplicarZona() {
  const l = lejos();
  const hayZona = !!$("#f-zone").value;
  $("#envioWrap").hidden = !hayZona && km == null;
  $("#envioCde").hidden = l;
  $("#carrierWrap").hidden = !l;
  const pay = $("#f-pay"), antes = pay.value;
  const ops = l ? ["Transferencia"] : ["Efectivo al recibir", "Transferencia", "QR"];
  pay.innerHTML = `<option value="">Elegí cómo pagás</option>` + ops.map((o) => `<option>${o}</option>`).join("");
  if (ops.includes(antes)) pay.value = antes; else if (l) pay.value = "Transferencia";
  $("#avisoZona").hidden = !l;
  $("#avisoZona").innerHTML = l
    ? `📦 <b>El envío no está incluido.</b><br>1) Pagás tus productos por <b>transferencia</b> antes del envío.<br>2) El <b>envío</b> (delivery en Gran Asunción o transportadora al interior) lo pagás aparte, al recibir.`
    : "";
  renderCart(); if (activeKit) $("#tccDetailPrice").innerHTML = `${fmt(activeKit.price)}<small>${envioTexto()}</small>`;
  document.querySelectorAll(".tcc-shipping-hint").forEach((e) => { e.textContent = envioTexto(); });
}
function message() {
  const nombre = $("#f-name").value.trim();
  return [
    "¡Hola! Quiero hacer este pedido:",
    ...lineas().map((id) => `🛍️ ${id} ${byId[id].name} x${cart[id]} = ${fmt(byId[id].price * cart[id])}`),
    `💰 Total productos: ${fmt(subtotal())}`,
    "🚚 Envío: no incluido, lo coordinamos por acá",
    nombre && `👤 Nombre: ${nombre}`,
    gps && `📍 Ubicación: https://maps.google.com/?q=${gps.lat},${gps.lng}`,
  ].filter(Boolean).join("\n");
}
// Pedido fácil (pedido de Gerardo): nombre y ubicación son opcionales; solo se pide el mínimo de compra.
function falta() {
  if (!lineas().length) return "Tu pedido está vacío: agregá al menos un producto.";
  if (subtotal() < PEDIDO_MINIMO) return `El pedido mínimo es ${fmt(PEDIDO_MINIMO)} (sin el envío): te faltan ${fmt(PEDIDO_MINIMO - subtotal())}.`;
  return "";
}
function renderCart() {
  const ids = lineas(), n = ids.reduce((s, id) => s + cart[id], 0);
  $("#count").textContent = n;
  $("#lines").innerHTML = ids.length ? ids.map((id) => {
    const k = byId[id];
    const th = k.fotos[0] ? `<img src="${esc(k.fotos[0])}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${CATS[k.cat]?.[0] || "🏺"}'))">` : (CATS[k.cat]?.[0] || "🏺");
    return `<div class="line"><div class="th">${th}</div><strong>${k.id} · ${esc(k.name)}</strong><span class="lp">${fmt(k.price * cart[id])}</span>
      <div class="qty"><button type="button" data-dec="${id}" aria-label="Quitar uno">−</button><output>${cart[id]}</output><button type="button" data-inc="${id}" aria-label="Agregar uno">+</button></div>
      <button class="rm" type="button" data-rm="${id}">Quitar</button></div>`;
  }).join("") : `<p class="emptycart">Todavía no agregaste nada. ¡Elegí tus favoritos!<br><b>Compra mínima ${fmt(PEDIDO_MINIMO)}.</b></p>`;
  $("#sum").innerHTML = ids.length ? `<div><span>Productos</span><span>${fmt(subtotal())}</span></div>
    <div><span>Envío</span><span>Aparte, lo pagás al recibir</span></div>
    <div class="tot"><span>Total productos</span><span>${fmt(subtotal())}</span></div>
    ${subtotal() < PEDIDO_MINIMO ? `<p class="falta-minimo">Compra mínima ${fmt(PEDIDO_MINIMO)}: te faltan <b>${fmt(PEDIDO_MINIMO - subtotal())}</b>. Por menos, el envío y la gestión salen más caros que el producto.</p><div class="barra-minimo"><i style="width:${Math.round(100 * subtotal() / PEDIDO_MINIMO)}%"></i></div>` : `<p class="falta-minimo ok">✓ Llegaste al pedido mínimo</p>`}` : "";
  $("#sum").hidden = !ids.length;
  $("#send").href = "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent(message());
  $("#send").setAttribute("aria-disabled", falta() ? "true" : "false");
}
function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800); }
function openCart(o) { $("#cart").hidden = !o; $("#scrim").hidden = !o; document.body.classList.toggle("tcc-modal-open", o); if (o) { aplicarZona(); $("#closeCart").focus(); } }
function mostrarError(t) { $("#err").textContent = "⚠️ " + t; $("#err").hidden = false; $("#err").scrollIntoView({ behavior: "smooth", block: "center" }); }

// Todo con botones (sin listas desplegables): cada <select> queda oculto y se maneja con botones.
function botonera(sel) {
  const caja = document.createElement("div");
  caja.className = "botonera" + (sel.id === "f-neighborhood" ? " larga" : "");
  sel.hidden = true; sel.after(caja);
  const pintar = () => {
    const partes = [];
    for (const n of sel.children) {
      if (n.tagName === "OPTGROUP") partes.push(`<p class="bt-grupo">${esc(n.label)}</p><div class="bt-fila">${[...n.children].map(boton).join("")}</div>`);
      else if (n.value) partes.push(`<div class="bt-fila">${boton(n)}</div>`);
    }
    caja.innerHTML = partes.join("").replace(/<\/div><div class="bt-fila">/g, "");
    caja.hidden = sel.disabled || !partes.length || sel.hidden && sel.dataset.oculta === "1";
  };
  const boton = (o) => o.value ? `<button type="button" data-val="${esc(o.value)}" aria-pressed="${o.value === sel.value}">${esc(o.textContent)}</button>` : "";
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("[data-val]"); if (!b) return;
    sel.value = b.dataset.val;
    sel.dispatchEvent(new Event("change", { bubbles: true })); sel.dispatchEvent(new Event("input", { bubbles: true }));
    caja.querySelectorAll("[data-val]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.val === sel.value));
  });
  new MutationObserver(pintar).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  sel.addEventListener("change", () => caja.querySelectorAll("[data-val]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.val === sel.value)));
  sel._caja = caja; pintar();
}

// ciudades y barrios
$("#f-zone").innerHTML = `<option value="">Elegí tu ciudad</option>
  <optgroup label="Asunción y Gran Asunción (delivery, se paga aparte)">${GRAN_ASUNCION.map((c) => `<option>${c}</option>`).join("")}</optgroup>
  <optgroup label="Resto del país (transportadora, se paga aparte)">${[...ZONAS.cerca, ...ZONAS.pais].filter((c) => !GRAN_ASUNCION.includes(c)).map((c) => `<option>${c}</option>`).join("")}<option>Otra ciudad</option></optgroup>`;
["#f-zone", "#f-neighborhood", "#f-carrier", "#f-pay"].forEach((s) => botonera($(s)));
$("#f-zone").addEventListener("change", () => {
  const z = $("#f-zone").value, otra = z === "Otra ciudad", bs = ZONAS.barrios[z];
  $("#f-zone-custom").hidden = !otra;
  $("#f-neighborhood").disabled = !bs || otra; $("#f-neighborhood")._caja.hidden = !bs || otra;
  $("#f-neighborhood").innerHTML = bs ? `<option value="">Elegí tu barrio</option>${bs.map((b) => `<option>${esc(b)}</option>`).join("")}<option value="__otro__">Otro barrio (escribir)</option>` : `<option value="">Primero elegí tu ciudad</option>`;
  $("#f-neighborhood-custom").hidden = !otra;
  $("#err").hidden = true; aplicarZona();
});
$("#f-neighborhood").addEventListener("change", () => { $("#f-neighborhood-custom").hidden = $("#f-neighborhood").value !== "__otro__"; if (!$("#f-neighborhood-custom").hidden) $("#f-neighborhood-custom").focus(); renderCart(); });
["#f-name", "#f-addr", "#f-zone-custom", "#f-neighborhood-custom", "#f-pay", "#f-carrier"].forEach((s) => $(s).addEventListener("input", () => { $("#err").hidden = true; renderCart(); }));
$("#gpsBtn").onclick = () => {
  const msg = $("#gpsMsg");
  if (!navigator.geolocation) { msg.textContent = "Tu navegador no deja mandar la ubicación. Escribinos por WhatsApp y mandala por ahí."; return; }
  $("#gpsTxt").textContent = "Buscando tu ubicación…";
  navigator.geolocation.getCurrentPosition((p) => {
    gps = { lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) };
    km = kmDesdeCDE(p.coords.latitude, p.coords.longitude);
    $("#gpsBtn").classList.add("ok"); $("#gpsTxt").textContent = "✅ Ubicación lista";
    msg.innerHTML = `Ubicación lista. <a href="https://maps.google.com/?q=${gps.lat},${gps.lng}" target="_blank" rel="noopener">Ver en el mapa</a>`;
    $("#err").hidden = true; aplicarZona();
  }, (err) => {
    $("#gpsTxt").textContent = "📍 Usar mi ubicación actual";
    msg.textContent = err.code === 1 ? "No diste permiso. Tocá el candado de arriba, activá “Ubicación” y probá de nuevo." : "No pudimos obtener tu ubicación. Activá el GPS y probá de nuevo.";
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
};
$("#send").addEventListener("click", (e) => {
  const f = falta(); if (f) { e.preventDefault(); mostrarError(f); return; }
  cart = {}; save(); setTimeout(() => { renderCart(); renderGrid(); }, 500);
  toast("¡Aguyje! Abrimos WhatsApp con tu pedido");
});
$("#copy").onclick = () => {
  const txt = message(), ok = () => toast("Mensaje copiado");
  const viejo = () => { const ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); ok(); } catch (e) {} ta.remove(); };
  navigator.clipboard?.writeText(txt).then(ok, viejo) ?? viejo();
};
// pedido sin WhatsApp (por ejemplo en la PC): se guarda en el motor y llega al correo
$("#porCorreo").onclick = () => { $("#cajaCorreo").hidden = false; $("#celular").focus(); };
["#celular", "#correo"].forEach((s) => $(s).addEventListener("input", () => { $("#errorCorreo").hidden = true; }));
$("#enviarCorreo").onclick = async () => {
  const f = falta(); if (f) { mostrarError(f); return; }
  const celular = $("#celular").value.trim(), correo = $("#correo").value.trim();
  const err = (t) => { $("#errorCorreo").textContent = "⚠️ " + t; $("#errorCorreo").hidden = false; };
  if (celular.replace(/\D/g, "").length < 6) { err("Escribí tu celular para que te confirmemos el pedido."); $("#celular").focus(); return; }
  if (correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) { err("Revisá tu correo, parece incompleto."); return; }
  const b = $("#enviarCorreo"); b.disabled = true; b.textContent = "Enviando tu pedido…";
  let numero = null;
  try { const r = await fetch(MOTOR + "/pedido", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: message(), celular, correo }) }).then((r) => r.json()); if (r.ok) numero = r.numero; } catch (e) {}
  b.disabled = false; b.textContent = "Enviar pedido desde acá";
  if (!numero) { err("No se pudo enviar. Revisá tu internet o escribinos al 0994 508 100."); return; }
  cart = {}; save(); renderCart(); renderGrid();
  $("#cajaCorreo").innerHTML = `<div class="listo-correo"><b>¡Aguyje! Recibimos tu pedido N° ${numero}.</b><p>Te llamamos o escribimos al ${esc(celular)} para confirmarlo. No pagás nada hasta que te confirmemos.</p></div>`;
  toast("✅ Pedido enviado");
};

// ---------- clics generales ----------
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button,a"); if (!b) return;
  if (b.dataset.cat) { cat = b.dataset.cat; visibleLimit = PAGE_SIZE; renderCats(); renderGrid(); }
  else if (b.dataset.go) { const tr = b.parentElement.querySelector(".track"); tr.scrollBy({ left: tr.clientWidth * +b.dataset.go }); }
  else if (b.dataset.add) agregar(b.dataset.add);
  else if (b.dataset.tccDetail) openDetail(b.dataset.tccDetail);
  else if (b.dataset.inc) { cart[b.dataset.inc]++; save(); renderCart(); }
  else if (b.dataset.dec) { cart[b.dataset.dec]--; if (cart[b.dataset.dec] <= 0) delete cart[b.dataset.dec]; save(); renderCart(); renderGrid(); }
  else if (b.dataset.rm) { delete cart[b.dataset.rm]; save(); renderCart(); renderGrid(); }
  else if (b.dataset.abrirKarrito !== undefined) { e.preventDefault(); kabrir(); }
  else if (b.dataset.karritoQ) { kabrir(); kpreguntar("Busco " + b.dataset.karritoQ); }
  else if (b.dataset.share) { const k = byId[b.dataset.share]; if (k) compartir(k); }
});
// La foto para la vista previa de WhatsApp se prepara antes (la primera conversión tarda unos segundos
// y WhatsApp no espera tanto). Después queda guardada y sale al instante para cualquiera.
const fotosListas = {};
function prepararFoto(id) {
  if (!/^https?:/.test(location.origin)) return Promise.resolve();
  return (fotosListas[id] ||= fetch(`/p/${id}.jpg`).then((r) => r.arrayBuffer()).catch(() => { delete fotosListas[id]; }));
}
async function compartir(k) {
  if (!fotosListas[k.id]) toast("Preparando la foto para compartir…");
  await Promise.race([prepararFoto(k.id), new Promise((r) => setTimeout(r, 4000))]);
  {
    const url = location.origin + "/p/" + k.id + "?f=1";   // link propio: en WhatsApp se ve la foto, el nombre y el precio
    const texto = `Mirá esto en Decora Store: ${k.name} — ${fmt(k.price)}\n${url}`;
    try {
      if (navigator.share) { await navigator.share({ title: k.name, text: `Mirá esto en Decora Store: ${k.name} — ${fmt(k.price)}`, url }); }
      else { await navigator.clipboard.writeText(texto); toast("Link copiado para compartir"); }
    } catch (err) { if (err?.name !== "AbortError") open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener"); }
  }
}
// al apoyar el dedo o el mouse sobre "Compartir" ya se empieza a preparar la foto
document.addEventListener("pointerdown", (e) => { const b = e.target.closest("[data-share]"); if (b) prepararFoto(b.dataset.share); }, { passive: true });
document.addEventListener("click", (e) => { if (e.target.closest("button")) return; const img = e.target.closest(".card .slide"); if (img) openDetail(img.closest(".card").dataset.id); });
$("#openCart").onclick = () => openCart(true);
$("#closeCart").onclick = $("#scrim").onclick = () => openCart(false);
$("#loadMoreBtn").onclick = () => { visibleLimit += PAGE_SIZE; renderGrid(); };
// ---------- buscador con sugerencias ----------
const NO_MARCA = new Set("florero maceta macetero vela velas cuadro adorno adornos decorativo decorativa decorativos decorativas figura ceramica cerámica vidrio madera metal resina porcelana cristal plastico plástico artificial artificiales led navideno navideño navidena navideña arbol árbol set juego cojin cojín manta alfombra plato bandeja canasta cesto organizador espejo reloj portarretrato marco jarra copa vaso taza mantel individual difusor aromatizador home casa kit set gift perfume perfumes femenino masculino unisex crema facial corporal para con de del la el los las y en mini body splash edp edt eau parfum ml gr kg unidades unidad negro negra blanco blanca azul rojo rosa gris verde dorado plateado plata pro max ultra plus mini smart auricular auriculares inalambrico inalámbrico inalámbricos speaker parlante cable cargador funda reloj serum sérum mascarilla shampoo acondicionador tónico tonico protector solar loción locion desodorante aceite gel cámara camara drone scooter moto monopatín monopatin bicicleta eléctrica eléctrico electrica electrico portátil portatil digital nuevo nueva original combo pack caja de sonido kit sérum hidratante al limpieza solapa maca acción accion led auto contorno voz sound feminino premium electric aaa aa alcalina retroceso nocturna box cuidado streaming inteligente remoto limpiadora articulado beauty black masajeador charge neo go flip tune buds xtreme endurance brand madagascar".split(" "));
let MARCAS = null;
function marcas() {
  if (MARCAS) return MARCAS;
  // La marca suele ir después del tipo de producto: "Perfume Femenino Lattafa Yara", "Auricular Inalámbrico JBL Tune".
  // Las palabras que abren muchos nombres (Perfume, Auricular, Crema…) o las siguen seguido (Femenino, Facial…) son el tipo, no la marca.
  const tok = (n) => n.split(/[\s,()+/]+/).filter(Boolean);
  const pos0 = {}, pos1 = {};
  for (const k of KITS) { const t = tok(k.name); pos0[normal(t[0])] = (pos0[normal(t[0])] || 0) + 1; if (t[1]) pos1[normal(t[1])] = (pos1[normal(t[1])] || 0) + 1; }
  const tipo = (w) => (pos0[normal(w)] || 0) >= 3 || (pos1[normal(w)] || 0) >= 6 || NO_MARCA.has(normal(w));
  const c = {};
  for (const k of KITS) {
    if (!k.suelto) continue;
    const m = tok(k.name).slice(0, 4).find((w) => !tipo(w) && /^[A-ZÁÉÍÓÚÑ&]/.test(w) && w.length >= 2 && !/\d{2,}/.test(w));
    if (m) c[m] = (c[m] || 0) + 1;
  }
  MARCAS = Object.entries(c).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).map(([w]) => w);
  return MARCAS;
}
const resaltar = (t, q) => {
  const ws = normal(q).split(/\s+/).filter(Boolean); if (!ws.length) return esc(t);
  return esc(t).split(" ").map((w) => ws.some((q) => normal(w).startsWith(q)) ? `<mark>${w}</mark>` : w).join(" ");
};
function populares(q) {
  const qn = normal(q).trim(), ult = qn.split(/\s+/).pop(), base = qn.split(/\s+/).slice(0, -1).join(" ");
  const c = {};
  for (const k of KITS) {
    const ws = normal(k.name).split(/[^a-z0-9ñ+]+/).filter(Boolean);
    for (let i = 0; i < ws.length; i++) {
      if (!ws[i].startsWith(ult)) continue;
      const sig = ws[i + 1];
      if (!sig || sig.length < 3 || /^\d+$/.test(sig) || ["de", "con", "para", "del"].includes(sig)) continue;
      const frase = [base, ws[i], sig].filter(Boolean).join(" ");
      c[frase] = (c[frase] || 0) + 1;
    }
  }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([f]) => f);
}
let sugIdx = -1;
function pintarSugerencias() {
  const q = $("#q").value.trim(), panel = $("#sugerencias");
  if (!q) { cerrarSug(); return; }
  const top = $("#q").getBoundingClientRect().bottom + 8; document.documentElement.style.setProperty("--sug-top", top + "px");
  const res = listaDe("todos", q);
  const pops = populares(q);
  const cats = Object.keys(CATS).filter((c) => c !== "vendidos").map((c) => [c, listaDe(c, q).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const ult = normal(q).split(/\s+/).pop();
  const enRes = (m) => res.slice(0, 200).filter((k) => k.name.includes(m)).length;
  const mrc = [...marcas().filter((m) => normal(m).startsWith(ult)), ...marcas().filter((m) => !normal(m).startsWith(ult) && enRes(m) >= 2).sort((a, b) => enRes(b) - enRes(a))].slice(0, 6);
  const caja = (tit, n, html) => `<div class="sug-caja"><h4>${tit}<span>${n}</span></h4>${html}</div>`;
  panel.innerHTML = `
    ${pops.length || cats.length ? `<div class="sug-cols">
      ${pops.length ? caja("🔥 Populares", pops.length, `<div class="sug-lista">${pops.map((p) => `<button type="button" data-sug-q="${esc(p)}"><span>${resaltar(p, q)}</span></button>`).join("")}</div>`) : ""}
      ${cats.length ? caja("📂 Categorías", cats.length, `<div class="sug-lista">${cats.map(([c, n]) => `<button type="button" data-sug-cat="${c}"><span><mark>${esc(q)}</mark> <small>en</small> ${esc(CATS[c][1])} <small>(${n})</small></span></button>`).join("")}</div>`) : ""}
    </div>` : ""}
    ${mrc.length ? caja("🏷️ Marcas", "", `<div class="sug-marcas">${mrc.map((m) => `<button type="button" data-sug-q="${esc(m)}">${esc(m)}</button>`).join("")}</div>`) : ""}
    ${res.length ? caja("📦 Productos", res.length, `<div class="sug-lista">${res.slice(0, 5).map((k) => `<button type="button" data-sug-id="${k.id}">${k.fotos[0] ? `<img src="${esc(k.fotos[0])}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=sug-dib>${CATS[k.cat]?.[0] || "🏺"}</span>'">` : `<span class="sug-dib">${CATS[k.cat]?.[0] || "🏺"}</span>`}<span class="sug-prod"><b>${resaltar(k.name, q)}</b><small>${k.id} · ${fmt(k.price)}</small></span></button>`).join("")}</div>`)
      : `<p class="sug-vacio">No encontramos “${esc(q)}”. Probá con otra palabra o tocá <b>✦ Modo IA</b> y preguntale a la IA.</p>`}
    ${res.length ? `<button type="button" class="sug-todos" data-sug-todos>Ver todos los resultados para “${esc(q)}” →</button>` : ""}`;
  panel.hidden = false; $("#q").setAttribute("aria-expanded", "true"); sugIdx = -1;
}
function cerrarSug() { $("#sugerencias").hidden = true; $("#q").setAttribute("aria-expanded", "false"); }
function irResultados(c = "todos") {
  query = $("#q").value; cat = c; visibleLimit = PAGE_SIZE; cerrarSug(); $("#q").blur();
  renderCats(); renderGrid();
  const y = document.getElementById("cats").getBoundingClientRect().top + scrollY - 120;
  scrollTo({ top: y, behavior: sinMovimiento ? "auto" : "smooth" });
}
$("#sugerencias").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  e.stopPropagation();
  if (b.dataset.sugQ) { $("#q").value = b.dataset.sugQ; irResultados(); }
  else if (b.dataset.sugCat) irResultados(b.dataset.sugCat);
  else if (b.dataset.sugId) { cerrarSug(); openDetail(b.dataset.sugId); }
  else if ("sugTodos" in b.dataset) irResultados();
});
$("#q").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(pintarSugerencias, 120);
  if (!e.target.value.trim()) { query = ""; renderGrid(); }
  if (e.target.value.trim().length > 2) cargarDetalle();
});
$("#q").addEventListener("focus", () => { if ($("#q").value.trim()) pintarSugerencias(); });
$("#q").addEventListener("keydown", (e) => {
  const bs = [...$("#sugerencias").querySelectorAll("button")];
  if (e.key === "Enter") { e.preventDefault(); if (sugIdx >= 0 && bs[sugIdx]) bs[sugIdx].click(); else irResultados(); }
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    if ($("#sugerencias").hidden || !bs.length) return; e.preventDefault();
    sugIdx = (sugIdx + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length;
    bs.forEach((b, i) => b.classList.toggle("activa", i === sugIdx)); bs[sugIdx].scrollIntoView({ block: "nearest" });
  } else if (e.key === "Escape") { cerrarSug(); e.stopPropagation(); }
});
$("#buscarYa").onclick = () => irResultados();
$("#modoIA").onclick = () => { const t = $("#q").value.trim(); cerrarSug(); kabrir(); if (t) kpreguntar(t); };
document.addEventListener("click", (e) => { if (!e.target.closest(".nav-search")) cerrarSug(); });
$("#q").form?.addEventListener("submit", (e) => e.preventDefault());
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") { if (modal.getAttribute("aria-hidden") === "false") { if (e.key === "ArrowRight") goTo(activeIndex + 1); if (e.key === "ArrowLeft") goTo(activeIndex - 1); } return; }
  if (!$("#kchat").hidden) kcerrar(); else if (modal.getAttribute("aria-hidden") === "false") closeDetail(); else openCart(false);
});
addEventListener("hashchange", () => { if (datosEnVivo) abrirDesdeLink(); });

// ---------- Karrito: la mascota que ayuda a elegir ----------
const KARRITO_SVG = '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="#123f30"/><path d="M48 26h24l-3 13c11 6 17 17 17 29 0 16-12 27-26 27S34 84 34 68c0-12 6-23 17-29z" fill="#b8572b"/><path d="M41 63h38" stroke="#c9a24a" stroke-width="5" stroke-linecap="round"/><circle cx="51" cy="74" r="4.5" fill="#fff"/><circle cx="69" cy="74" r="4.5" fill="#fff"/><path d="M53 84q7 6 14 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M92 18l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#c9a24a"/></svg>';
const K_CHIPS = ["🛋️ Algo para el living", "🌿 Floreros y plantas", "🕯️ Velas y aromas", "🎁 Un regalo hasta 100 mil", "🚚 ¿Envían a mi ciudad?", "💳 ¿Cómo pago?"];
const K_HOLA = "¡Mba'éichapa! Soy el asistente de Decora ✦ Contame qué querés decorar o qué buscás y te ayudo a elegir.";
let kconv = [];
try { kconv = JSON.parse(sessionStorage.getItem("decora-ia") || "[]"); } catch (e) {}
const kguardar = () => { try { sessionStorage.setItem("decora-ia", JSON.stringify(kconv.slice(-20))); } catch (e) {} };
document.querySelectorAll(".kico").forEach((e) => { e.innerHTML = KARRITO_SVG; });
$("#kchips").innerHTML = K_CHIPS.map((c) => `<button type="button">${c}</button>`).join("");
$("#kchips").querySelectorAll("button").forEach((b) => (b.onclick = () => kpreguntar(b.textContent.replace(/^\S+\s/, ""))));
function ktarjeta(id) {
  const k = byId[String(id)]; if (!k) return "";
  const foto = k.fotos[0] ? `<img src="${esc(k.fotos[0])}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : `<span class="kdib">${CATS[k.cat]?.[0] || "🏺"}</span>`;
  return `<div class="kkit">${foto}<div><b>${esc(k.name)}</b><span class="kp">${fmt(k.price)}</span>
    <span class="kacc"><button type="button" data-tcc-detail="${k.id}">Ver descripción</button><button type="button" class="kadd" data-add="${k.id}">${cart[k.id] ? `✓ En tu pedido (${cart[k.id]})` : "Agregar"}</button></span></div></div>`;
}
function kpintar() {
  const m = [{ rol: "karrito", texto: K_HOLA }, ...kconv];
  $("#kmsgs").innerHTML = m.map((x) => `<div class="kmsg ${x.rol === "cliente" ? "yo" : ""}">${esc(x.texto)}</div>${(x.kits || []).map(ktarjeta).join("")}`).join("");
  $("#kchips").hidden = kconv.length > 0;
  $("#kmsgs").scrollTop = $("#kmsgs").scrollHeight;
}
function kabrir() { $(".k-globo")?.remove(); kpintar(); $("#kchat").hidden = false; if (matchMedia("(min-width: 700px)").matches) $("#ktexto").focus(); }
function kcerrar() { $("#kchat").hidden = true; $("#karritoBtn").focus(); }
async function kpreguntar(texto) {
  texto = texto.trim(); if (!texto) return;
  if ($("#kchat").hidden) kabrir();
  kconv.push({ rol: "cliente", texto }); kguardar(); kpintar();
  $("#kmsgs").insertAdjacentHTML("beforeend", '<div class="kescribe" aria-label="El asistente está escribiendo"><i></i><i></i><i></i></div>');
  $("#kmsgs").scrollTop = $("#kmsgs").scrollHeight;
  let r;
  try {
    r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mensajes: kconv.map(({ rol, texto }) => ({ rol, texto })), ciudad: ciudad() }) }).then((x) => x.json());
  } catch (e) { r = { texto: "Uy, se cortó la conexión. Probá de nuevo o escribinos al WhatsApp 0994 508 100." }; }
  kconv.push({ rol: "karrito", texto: r.texto || "No te entendí bien, ¿me lo decís de otra forma?", kits: (r.kits || []).filter((id) => byId[String(id)]) });
  kguardar(); kpintar();
}
$("#karritoBtn").onclick = () => ($("#kchat").hidden ? kabrir() : kcerrar());
$("#kcerrar").onclick = kcerrar;
$("#kform").onsubmit = (e) => { e.preventDefault(); const t = $("#ktexto").value; $("#ktexto").value = ""; kpreguntar(t); };
setTimeout(() => {
  let visto = false; try { visto = sessionStorage.getItem("kglobo"); sessionStorage.setItem("kglobo", "1"); } catch (e) {}
  if (visto || !$("#kchat").hidden) return;
  $("#karritoBtn").insertAdjacentHTML("beforeend", '<span class="k-globo">¿Te ayudo a elegir?</span>');
  setTimeout(() => $(".k-globo")?.remove(), 7000);
}, 5000);

// ---------- vitrina que rota (como en TCC): productos al azar de toda la tienda, cambian solos ----------
const POP_N = 6, POP_SEG = 6;
let popVistos = new Set(), popPausa = 0, popTimer = null;
function popElegir(reintento) {
  const pool = KITS.filter((k) => k.fotos.length && k.price <= 900000 && !popVistos.has(k.id));
  if (pool.length < POP_N) { popVistos = new Set(); return reintento ? [] : popElegir(true); }
  // una por categoría (un popurrí de todo lo que hay), con un poco más de chance para lo destacado
  const porCat = {}; for (const k of pool) (porCat[k.cat] ||= []).push(k);
  const cats = Object.keys(porCat).sort(() => Math.random() - .5), res = [];
  for (let i = 0; res.length < POP_N && i < cats.length * 3; i++) {
    const g = porCat[cats[i % cats.length]]; if (!g.length) continue;
    const d = g.filter((k) => k.destacado), de = d.length && Math.random() < .5 ? d : g;
    const k = de[Math.floor(Math.random() * de.length)];
    g.splice(g.indexOf(k), 1); res.push(k);
  }
  res.forEach((k) => popVistos.add(k.id));
  return res;
}
function popTarjeta(k) {
  return `<article class="pop-item" data-id="${k.id}">
    <button type="button" class="pop-foto" data-tcc-detail="${k.id}" aria-label="Ver ${esc(k.name)}"><img src="${esc(k.fotos[0])}" alt="" onerror="this.closest('.pop-item').remove()"></button>
    <div class="pop-txt"><span class="pop-cat">${esc(CATS[k.cat]?.[1] || "Producto")}</span>
    <h3 class="pop-nom">${esc(k.name)}</h3><span class="pop-precio">${fmt(k.price)}</span>
    <button type="button" class="pop-pedir" data-add="${k.id}">${cart[k.id] ? `✓ En tu pedido (${cart[k.id]})` : "Agregar"}</button></div></article>`;
}
function popPintar(anim) {
  const lista = $("#popLista"); if (!lista || !KITS.length) return;
  const elegidos = popElegir(); if (!elegidos.length) return;
  const poner = () => { lista.innerHTML = elegidos.map(popTarjeta).join(""); lista.scrollLeft = 0; lista.classList.remove("cambiando"); };
  if (!anim || sinMovimiento) { poner(); return; }
  // las fotos nuevas se cargan antes de cambiar, así no queda un cuadro en blanco
  Promise.race([Promise.all(elegidos.map((k) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = k.fotos[0]; }))), new Promise((ok) => setTimeout(ok, 2500))])
    .then(() => { lista.classList.add("cambiando"); setTimeout(poner, 350); });
}
function popArrancar() {
  clearInterval(popTimer); if (sinMovimiento) return;
  popTimer = setInterval(() => {
    const lista = $("#popLista"); if (!lista || document.hidden || Date.now() < popPausa) return;
    if (modal.getAttribute("aria-hidden") === "false" || !$("#cart").hidden || !$("#kchat").hidden) return;
    const r = lista.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
    popPintar(true);
  }, POP_SEG * 1000);
}
["pointerdown", "touchstart", "wheel", "mouseenter", "focusin"].forEach((ev) => $("#popLista").addEventListener(ev, () => { popPausa = Date.now() + 12000; }, { passive: true }));
$("#popOtros").onclick = () => { popPausa = Date.now() + 8000; popPintar(true); };

// ---------- arranque: primero la copia de respaldo, después los precios del momento ----------
setKits(kitsDeCSV(RESPALDO));
aplicarZona();
fetch(CATALOGO, { cache: "no-store" }).then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => setKits(kitsDeCSV(t), true)).catch(() => abrirDesdeLink());
setTimeout(cargarDetalle, 5000);

// Por si una foto ya estaba cargada antes de tiempo: que nunca quede escondida.
setInterval(() => document.querySelectorAll(".slide:not(.lista) img").forEach((i) => { if (i.complete && i.naturalWidth) i.parentElement.classList.add("lista"); }), 1500);
