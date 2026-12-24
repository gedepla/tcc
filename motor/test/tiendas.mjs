// Prueba sin internet de las tiendas nuevas (tiendas.js): cada tienda con el formato que
// publica en su web (visto el 13/12/2026), filtros, códigos, rotación y lista de compras.
import assert from "node:assert/strict";
import { LISTADOS, DEFINIDOS, TIENDAS_NUEVAS, leerCatalogoTiendas, leerListado, clasificar, paginasPendientes, actualizarTiendas, catalogoTiendas, filasCSVTiendas, tarjetas, tiendaDeId, seccionCelular } from "../src/tiendas.js";
import { precioDeVenta, precioCelular, aCSV } from "../src/motor.js";
import { comprasTiendas } from "../src/compras.js";
import { CONFIG } from "../src/config.js";

const USD = CONFIG.cotizacionUSD;

// ---------- Formatos de cada tienda ----------
const CELLSHOP = JSON.stringify({ data: { products: { items: [
  { sku: "4641940", name: "Perfume Boucheron Homme EDT 100ml", stock_status: "IN_STOCK", small_image: { url: "https://cellshop.com.py/media/catalog/product/4/6/4641940_1.jpg?optimize=medium" }, price_range: { minimum_price: { final_price: { value: 756800, currency: "PYG" } } } },
  { sku: "5000001", name: "Perfume Juliette Has A Gun Not a Perfume EDP 100ml", stock_status: "OUT_OF_STOCK", small_image: { url: "x" }, price_range: { minimum_price: { final_price: { value: 818752, currency: "PYG" } } } },
  { sku: "5000002", name: "Perfume Arabiyat Oud Al Faris EDP 100ml", stock_status: "IN_STOCK", small_image: { url: "x" }, price_range: { minimum_price: { final_price: { value: 150000, currency: "PYG" } } } },
  { sku: "5000003", name: "Perfume Lattafa Asad EDP 100ml", stock_status: "IN_STOCK", small_image: { url: "x" }, price_range: { minimum_price: { final_price: { value: 180000, currency: "PYG" } } } },
] } } });
const CELLSHOP_NB = JSON.stringify({ data: { products: { items: [
  { sku: "2666167", name: "Notebook HP Envy 13-ba1047wm Intel i5/8GB/256GB SSD/13.3\" FHD/W10", stock_status: "IN_STOCK", small_image: { url: "x" }, price_range: { minimum_price: { final_price: { value: 3973184, currency: "PYG" } } } },
  { sku: "2666168", name: "Notebook Lenovo IdeaPad 3 i5/8GB/512GB 15.6\" Teclado Español", stock_status: "IN_STOCK", small_image: { url: "x" }, price_range: { minimum_price: { final_price: { value: 3500000, currency: "PYG" } } } },
] } } });

const SHOPPING = `<html><body><nav><a href="/perfumeria">Perfumería</a></nav>
<div class="item"><a href="https://www.shoppingchina.com.py/producto/perfume-issey-miyake-l-eau-d-issey-pure-petale-de-nectar-edt-90ml-712816">
<img data-src="https://shoppingchina.b-cdn.net/p/712816.jpg" src="data:image/gif;base64,R0" alt="PERFUME ISSEY MIYAKE L&#39;EAU D&#39;ISSEY PURE PETALE DE NECTAR EDT 90ML">
<span class="off">-28%</span><h3>PERFUME ISSEY MIYAKE L'EAU D'ISSEY PURE PETALE DE NECTAR EDT 90ML</h3>
<s>Gs. 358.000</s> <b>Gs. 257.000</b><small>12 cuotas de Gs. 23.000</small></a></div>
<div class="item"><a href="/producto/perfume-ferrari-scuderia-black-eau-de-toilette-125ml-499714"><img src="/p/499714.jpg" alt="Perfume Ferrari Scuderia Black Eau de Toilette 125ml">
<h3>Perfume Ferrari Scuderia Black Eau de Toilette 125ml</h3><b>Gs. 157.000</b></a></div>
<div class="item"><a href="/producto/perfume-al-wataniah-kenz-edp-100ml-900001"><img src="/p/900001.jpg" alt="Perfume Al Wataniah Kenz EDP 100ml"><b>Gs. 99.000</b></a></div>
<div class="item"><a href="/producto/perfume-dior-sauvage-edp-100ml-900002"><h3>Perfume Dior Sauvage EDP 100ml</h3><b>Gs. 890.000</b></a></div>
<ul class="pagination"><a href="/perfumeria?page=2">2</a><a href="/perfumeria?page=138">»</a></ul>
<footer>Atención Gs. 1.000 de regalo <a href="/contacto">Contacto</a></footer></body></html>`;

const SAX = `<div class="produto"><a href="https://www.saxdepartment.com/produto/p-chanel-allure-homme-sport-ext-100ml"><img src="https://cdn.saxdepartment.com/x/2082035.jpg" alt="PERFUME CHANEL ALLURE HOMME SPORT EXT"></a>
<a href="https://www.saxdepartment.com/produto/p-chanel-allure-homme-sport-ext-100ml"><span>Chanel</span><span>PERFUME CHANEL ALLURE HOMME SPORT EXT</span><div><span>US$ 147.84</span><span>SKU: 2082035</span></div></a></div>
<div class="produto"><a href="https://www.saxdepartment.com/produto/rb3767-001-4c-54"><img src="/r.jpg" alt="RAY BAN RB3767"></a><a href="https://www.saxdepartment.com/produto/rb3767-001-4c-54">Ray Ban RAY BAN RB3767 US$ 180.55 SKU: 5316649</a></div>
<div class="produto"><a href="https://www.saxdepartment.com/produto/creme-lancome-renergie-50ml"><img src="/c.jpg" alt="LANCOME CREMA RENERGIE H.P.N. 50ML"></a><a href="https://www.saxdepartment.com/produto/creme-lancome-renergie-50ml">Lancome LANCOME CREMA RENERGIE H.P.N. 50ML US$ 95.00 SKU: 4100001</a></div>`;

const ATLANTICO = `<div class="product-thumb"><div class="image"><a href="https://atlanticoshop.com.py/perfumes?product_id=53541"><img src="https://atlanticoshop.com.py/image/cache/catalog/cream_beiru_angel-800x800.webp" alt="Body Cream Beirute Angel - 150g" title="Body Cream Beirute Angel - 150g"></a></div>
<div class="caption"><h4><a href="https://atlanticoshop.com.py/perfumes?product_id=53541">Body Cream Beirute Angel - 150g</a></h4><p class="price">$7.70 <span class="price-tax">Ex impuestos: $7.00</span></p></div></div>
<div class="product-thumb"><div class="image"><a href="https://atlanticoshop.com.py/perfumes?product_id=40185"><img src="/a.webp" alt="Perfume Armaf Odyssey Mandarin Sky EDP Masculino - 100mL"></a></div><h4><a href="https://atlanticoshop.com.py/perfumes?product_id=40185">Perfume Armaf Odyssey Mandarin Sky EDP Masc...</a></h4><p class="price">$19.80 <span>Ex Imp: $18.00</span></p></div>
<div class="product-thumb"><div class="image"><a href="https://atlanticoshop.com.py/perfumes?product_id=45001"><img src="/d.webp" alt="Perfume Dior Sauvage Elixir Masculino - 60mL"></a></div><h4><a href="https://atlanticoshop.com.py/perfumes?product_id=45001">Perfume Dior Sauvage Elixir Mas...</a></h4><p class="price">$1,150.00 <span>Ex Imp: $1,045.45</span></p></div>
<div class="pagination"><a href="https://atlanticoshop.com.py/index.php?route=extension/module/oclayerednavigation/category&amp;path=134&amp;page=2">2</a></div>`;

const ELEGANCIA = `<div class="card"><a href="https://www.eleganciacompany.com/productos/perfumes/205916"><img src="https://api.eleganciacompany.com/storage/products/205916_1.png" alt="AF ZIMAYA FARAH EDP 100ML"></a>
<p>Codigo: 205916</p><b>ZIMAYA</b><a href="https://www.eleganciacompany.com/productos/perfumes/205916">AF ZIMAYA FARAH EDP 100ML</a><p>No Disponible</p><a href="https://www.eleganciacompany.com/productos/perfumes/205916"><b>Veja Mais +</b></a></div>
<div class="card"><a href="https://www.eleganciacompany.com/productos/nicho/884828"><img src="https://api.eleganciacompany.com/storage/products/884828_1.png" alt="CREED VIKING EDP 100ML"></a>
<p>Codigo: 884828</p><b>CREED</b><a href="https://www.eleganciacompany.com/productos/nicho/884828">CREED VIKING EDP 100ML</a><p>US$ 330.00 SIN IVA</p><p>R$ 1,930.50</p><a href="https://www.eleganciacompany.com/productos/nicho/884828"><b>Veja Mais +</b></a></div>
<div class="card"><a href="https://www.eleganciacompany.com/productos/nicho/888001"><img src="/x.png" alt="GUERLAIN L'HOMME IDEAL EDP 100ML"></a><p>Codigo: 888001</p><a href="https://www.eleganciacompany.com/productos/nicho/888001">GUERLAIN L'HOMME IDEAL EDP 100ML</a><p>No Disponible</p></div>`;

const resp = (body, status = 200) => new Response(body, { status });
const fetchDe = (mapa) => async (url) => { for (const [k, v] of mapa) if (url.includes(k)) return typeof v === "function" ? v(url) : resp(v); return resp("", 404); };

// ---------- Cellshop (GraphQL: precio en guaraníes y stock) ----------
{
  const f = fetchDe([["category_id%3A%7Beq%3A%22556", CELLSHOP], ["category_id%3A%7Beq%3A%22526", CELLSHOP_NB]]);
  const { leidos, items } = await leerListado(f, "cellshop|perfumes", 1);
  assert.equal(leidos, 4);
  assert.equal(items.length, 1, "sin stock y árabes afuera");
  assert.deepEqual([items[0].id, items[0].c, items[0].k, items[0].f], [24641940, 756800, "perfumes", "https://cellshop.com.py/media/catalog/product/4/6/4641940_1.jpg"]);
  const nb = await leerListado(f, "cellshop|notebooks", 1);
  assert.deepEqual(nb.items.map((i) => i.r), ["2666168"], "solo la notebook con teclado en español");
  assert.match(DEFINIDOS["cellshop|perfumes"].url(3), /currentPage%3A3/);
}

// ---------- Shopping China (listado HTML, guaraníes) ----------
{
  const { leidos, items } = await leerListado(fetchDe([["shoppingchina", SHOPPING]]), "shopping|perfumeria", 1);
  assert.equal(leidos, 4, "4 productos: la paginación y el pie no cuentan");
  assert.equal(items.length, 2, "Ferrari no es alta gama y Al Wataniah es árabe");
  const issey = items.find((i) => i.r === "712816");
  assert.equal(issey.c, 257000, "precio con descuento, no el tachado ni la cuota");
  assert.equal(issey.n, "PERFUME ISSEY MIYAKE L'EAU D'ISSEY PURE PETALE DE NECTAR EDT 90ML");
  assert.equal(issey.f, "https://shoppingchina.b-cdn.net/p/712816.jpg", "la foto real, no la de carga");
  assert.equal(issey.id, 30712816);
  const dior = items.find((i) => i.r === "900002");
  assert.equal(dior.n, "Perfume Dior Sauvage EDP 100ml"); assert.equal(dior.c, 890000);
  assert.equal(dior.u, "https://www.shoppingchina.com.py/producto/perfume-dior-sauvage-edp-100ml-900002");
}

// ---------- SAX (dólares + SKU; anteojos afuera; cremas a "piel") ----------
{
  const { items } = await leerListado(fetchDe([["saxdepartment", SAX]]), "sax|perfumes-y-cosmeticos", 1);
  assert.deepEqual(items.map((i) => [i.r, i.k]), [["2082035", "perfumes"], ["4100001", "piel"]]);
  assert.equal(items[0].c, Math.round(147.84 * USD));
  assert.equal(items[0].n, "PERFUME CHANEL ALLURE HOMME SPORT EXT");
}

// ---------- Atlántico Shop (OpenCart, dólares con impuestos; nombre completo del "alt") ----------
{
  const { leidos, items } = await leerListado(fetchDe([["atlanticoshop", ATLANTICO]]), "atlantico|perfumes", 1);
  assert.equal(leidos, 3);
  assert.deepEqual(items.map((i) => i.r), ["45001"], "la crema corporal no es perfume de alta gama y Armaf es árabe");
  assert.equal(items[0].c, Math.round(1150 * USD), "precio con impuestos, no el 'Ex Imp'");
  assert.equal(items[0].n, "Perfume Dior Sauvage Elixir Masculino - 60mL", "nombre del alt, no el cortado con ...");
  assert.match(LISTADOS["atlantico|perfumes"].url(2), /perfumes\?limit=100&page=2$/);
  assert.match(LISTADOS["atlantico|skincare"].url(1), /path=200&limit=100&page=1$/);
}

// ---------- Elegancia (dólares SIN IVA → se suma el IVA; "No Disponible" afuera) ----------
{
  const { leidos, items } = await leerListado(fetchDe([["eleganciacompany", ELEGANCIA]]), "elegancia|nicho", 1);
  assert.equal(leidos, 3);
  assert.deepEqual(items.map((i) => i.r), ["884828"]);
  assert.equal(items[0].c, Math.round(330 * USD * 1.1));
  assert.equal(items[0].n, "CREED VIKING EDP 100ML");
}

// ---------- Filtros ----------
assert.equal(clasificar("Perfume Lattafa Khamrah EDP 100ml", "perfumes"), null);
assert.equal(clasificar("Perfume Spirit of Dubai Majalis EDP 50ml", "perfumes"), null);
assert.equal(clasificar("TESTER Dior Sauvage EDT 100ml", "perfumes"), null);
assert.equal(clasificar("Perfume Carolina Herrera Good Girl EDP 80ml", "perfumes"), "perfumes");
assert.equal(clasificar("Monitor Samsung 27\" Curvo", "tecno"), null);
assert.equal(clasificar("Auricular Sony WH-1000XM5 Bluetooth", "tecno"), "audio");
assert.equal(clasificar("MacBook Air M2 13\" 256GB", "tecno"), null, "teclado en inglés");
assert.equal(clasificar("Mochila para Notebook Bopai 15.6", "tecno"), "tecno");
assert.equal(clasificar("Crema Hidratante CeraVe 340g", "piel"), "piel");

// ---------- Códigos: 8 cifras, sin chocar con kits (1–265), productos (1001…) ni +18 (A…) ----------
for (const [t, v] of Object.entries(TIENDAS_NUEVAS)) assert.equal(tiendaDeId(v.digito * 1e7 + 1234), t);

// ---------- Rotación: lo nunca leído primero; después de una página vacía no se sigue ----------
{
  const todas = paginasPendientes({});
  const total = todas.length;
  const porSeisHoras = 60 * CONFIG.tiendas.paginasPorCorrida;
  assert.ok(total <= porSeisHoras, `todas las páginas (${total}) se releen en menos de 6 horas (${porSeisHoras})`);
  assert.ok(todas.slice(0, Object.keys(LISTADOS).length).every((p) => p.n === 1), "primero la página 1 de cada listado");
  const vacia = paginasPendientes({ "elegancia|nicho|3": { ts: 5, vacia: true, items: [] } });
  // Una página que falló recién va al final de la fila, no al principio
  const fallo = paginasPendientes({ "shopping|perfumeria|1": { ts: 0, intento: Date.now(), error: "x", items: [] } });
  assert.notEqual(fallo[0].k, "shopping|perfumeria|1"); assert.equal(fallo.at(-1).k, "shopping|perfumeria|1");
  assert.ok(!todas.some((p) => p.clave.startsWith("cellshop|")), "Cellshop apagada: no se lee");
  assert.ok(vacia.some((p) => p.k === "elegancia|nicho|3") && !vacia.some((p) => p.k === "elegancia|nicho|4"));
}

// ---------- Corrida completa con KV simulado ----------
{
  const m = new Map(); const escrituras = []; const env = { CATALOGO: { get: async (k) => m.get(k) ?? null, put: async (k, v) => { escrituras.push(k); m.set(k, v); } } };
  const mapa = [["shoppingchina", SHOPPING], ["saxdepartment", SAX], ["atlanticoshop", (u) => (/page=1$/.test(u) ? resp(ATLANTICO) : resp("<html></html>"))],
    ["eleganciacompany", ELEGANCIA], ["cellshop", (u) => (u.includes("22526") ? resp(CELLSHOP_NB) : resp(CELLSHOP))], ["megaeletronicos", "<html></html>"], ["tioiphonero", "[]"]];
  let r = await actualizarTiendas(env, fetchDe(mapa), Object.keys(LISTADOS).length);
  assert.equal(r.errores.length, 0);
  assert.deepEqual(escrituras, ["tiendas"], "una sola escritura en Cloudflare por corrida");
  let cat = await leerCatalogoTiendas(env);
  const ids = cat.items.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length, "sin repetidos");
  for (const i of cat.items) assert.equal(i.precio, precioDeVenta(i.c, i.k, i.t), "con la gestión de CDE");
  // Atlántico: el Dior (perfumes) y la crema corporal, que en el listado de cuidado de la piel sí entra
  assert.ok(!cat.resumen.cellshop && cat.resumen.shopping.productos === 2 && cat.resumen.sax.productos === 2 && cat.resumen.atlantico.productos === 2 && cat.resumen.elegancia.productos === 1);

  // Si una tienda deja de responder, sus productos siguen con la última lectura… hasta 6 horas
  const caida = fetchDe([["saxdepartment", () => resp("error", 503)]]);
  const est = JSON.parse(m.get("tiendas"));
  for (const { k } of paginasPendientes({})) est.paginas[k] = { items: [], ...est.paginas[k], ts: Date.now() };   // todo leído recién…
  est.paginas["sax|perfumes-y-cosmeticos|1"].ts = Date.now() - 7 * 3600e3;                                          // …menos SAX, hace 7 horas
  m.set("tiendas", JSON.stringify(est));
  r = await actualizarTiendas(env, caida, 1);
  assert.equal(r.errores.length, 1); assert.match(r.errores[0], /SAX Department Store respondió 503/);
  cat = await leerCatalogoTiendas(env);
  assert.equal(cat.resumen.sax.productos, 0, "SAX sin leer hace más de 6 horas: sus productos salen de la web");
  const fresco = catalogoTiendas(JSON.parse(m.get("tiendas")).paginas, Date.now());
  assert.ok(fresco.items.every((i) => i.t !== "sax"));

  // /kits.csv: mismas columnas que el resto de la tienda
  const filas = filasCSVTiendas(cat.items).trim().split("\n");
  const cab = aCSV([]).trim().split(",");
  assert.equal(filas.length, cat.items.length);
  assert.ok(filas.every((f) => f.startsWith(String(f.split(",")[0])) && /,si,producto,(\d+)?$/.test(f)));
  assert.equal(cab.length, 14);
  const textos = cat.items.map((i) => filasCSVTiendas([i]).split(",").slice(0, 7).join(",")).join("\n");   // id, categoría, nombre y precio
  assert.ok(!/cellshop|shopping ?china|\bsax\b|atl[aá]ntico|elegancia|ciudad del este/i.test(textos), "el cliente no ve de qué tienda es en los textos");

  // Lista de compras: "N° 30712816 x2" → Shopping China, con su código
  const issey = cat.items.find((i) => i.id === 30712816);
  const c = comprasTiendas(`Hola! Quiero:\n1. N° 30712816 PERFUME ISSEY MIYAKE x2\n2. N° 59999999 algo viejo`, cat.items);
  assert.equal(c.grupos.find((g) => g.proveedor === "Shopping China").items[0].cant, 2);
  assert.equal(c.grupos.find((g) => g.proveedor === "Shopping China").total, issey.c * 2);
  assert.equal(c.grupos.find((g) => g.proveedor === "Atlántico Shop").items[0].stock, false, "un código que ya no está se avisa");
}

// El HTML de una tienda con links a otras secciones no mezcla productos
assert.equal(tarjetas('<a href="/producto/x-1">A Gs. 1</a><a href="/otra">B Gs. 9.999</a>', "https://www.shoppingchina.com.py/", (u) => (u.match(/-(\d+)$/) || [])[1])[0].texto, "A Gs. 1");

console.log("✓ tiendas nuevas: Cellshop, Shopping China, SAX, Atlántico Shop y Elegancia leen productos, precios y stock");

// ---------- Estado anónimo: sin nombres de tiendas ----------
{
  const { estadoAnonimo } = await import("../src/tiendas.js");
  const m = new Map([["tiendas", JSON.stringify({ paginas: { "sax|perfumes-y-cosmeticos|1": { ts: 0, intento: Date.now(), error: "SAX Department Store respondió 403 (saxdepartment.com)", items: [] } }, corrida: { ts: Date.now(), leidas: 1, errores: 1 } })]]);
  const e = await estadoAnonimo({ CATALOGO: { get: async (k) => m.get(k) ?? null } });
  const txt = JSON.stringify(e);
  for (const v of Object.values(TIENDAS_NUEVAS)) { assert.ok(!txt.includes(v.nombre) && !txt.includes(v.web), "sin " + v.nombre); }
  assert.match(e.errores[0], /tienda 4 respondió 403/);
  console.log("✓ estado anónimo sin nombres de tiendas");
}

// ---------- Una web que redirige no gasta el cupo de pedidos ----------
{
  let pedidos = 0, opciones;
  const fetchRedirige = async (u, o) => { pedidos++; opciones = o; return { ok: false, status: 302, headers: { get: (h) => h === "location" ? "https://cellshop.com.py/graphql?query=x&y=1" : null } }; };
  await assert.rejects(leerListado(fetchRedirige, "cellshop|perfumes", 1), /redirige \(302\) a https:\/\/cellshop\.com\.py\/graphql$/);
  assert.equal(opciones.redirect, "manual", "no se siguen redirecciones");
  assert.equal(pedidos, 1);
  console.log("✓ una web que redirige gasta un solo pedido y el error dice adónde");
}

// ---------- Mega (tarjeta entera en el link, dólares SIN IVA, ordenado por precio) ----------
{
  const card = (cod, nombre, precios, extra = "") => `<div class="col"><a href="https://megaeletronicos.com/producto/${cod}/${nombre.toLowerCase().replace(/[^a-z0-9]+/g, "-")}">
<span class="badge">Em estoque</span><button><i class="fa fa-heart"></i></button><img data-src="https://resource.megaeletronicos.com/uploads/Product/new/${cod}.webp" src="data:image/gif;base64,R0" alt="${nombre.replace(/"/g, "&quot;")}">
<span>Cód: ${cod}</span>${extra}<h3>${nombre}</h3><div>${precios.map((p) => `<span>U$ ${p}</span>`).join("")}<span>R$ 587,41</span></div></a></div>`;
  const MEGA = `<nav><a href="https://megaeletronicos.com/producto/categoria/celular/110101?brand_id=1159">Tecno</a></nav>`
    + card("1447200", "Mochila Xiaomi Casual Daypack 2076 - Dark Blue", ["6,00"])
    + card("1628623", "Celular Blackview WAVE 7C Dual SIM de 64GB/4GB RAM de 6.56\" 32MP/13MP - Arctic Blue", ["85,00"])
    + card("1690309", "Celular TECNO Pop 20C K02 Dual SIM de 64GB/4GB RAM de 6.78\" 8MP/8MP - Preto", ["102,00", "99,90"], "<span>Mega Ofertas de Natal</span><span>-2%</span>")
    + card("1455731", "Celular Samsung Galaxy A16 SM-A165F Dual SIM de 128GB/4GB RAM de 6.7\" - Preto", ["165,00"])
    + card("1601312", "Capinha para Celular Samsung A16 - Preto", ["9,00"]);
  let pedida;
  const { leidos, items } = await leerListado(async (u) => { pedida = u; return resp(MEGA); }, "mega|celulares", 2);
  assert.equal(pedida, "https://megaeletronicos.com/producto/categoria/celular/110101?page=2");
  assert.equal(leidos, 5, "el filtro de marca no es un producto");
  assert.deepEqual(items.map((i) => i.r), ["1628623", "1690309", "1455731"], "afuera: mochila y funda; el Samsung que pasa el millón entra (va a Celulares +1 millón)");
  const tecno = items.find((i) => i.r === "1690309");
  assert.equal(tecno.c, Math.round(Math.round(99.9 * USD) * 1.1), "precio de oferta + IVA");
  assert.equal(tecno.k, "celulares", "sección Celulares baratos");
  assert.equal(tecno.id, 71690309);
  assert.match(tecno.n, /^Celular TECNO Pop 20C .* - Negro$/, "color en castellano");
  assert.equal(tecno.f, "https://resource.megaeletronicos.com/uploads/Product/new/1690309.webp");
  const samsung = Math.round(Math.round(165 * USD) * 1.1);
  assert.ok(precioDeVenta(samsung, "tecno") > CONFIG.tiendas.topeCelular);
  console.log("✓ Mega: todos los celulares con IVA, sin accesorios");
}

// ---------- Tres secciones de celulares + Tío Iphonero (API de WooCommerce) ----------
{
  const prod = (id, name, price, extra = {}) => ({ id, name, permalink: `https://tioiphonero.com.py/comprar/${id}/`, is_in_stock: true, is_purchasable: true,
    prices: { price: String(price), regular_price: String(price), currency_code: "PYG", currency_minor_unit: 0 },
    images: [{ src: `https://tioiphonero.com.py/wp-content/uploads/${id}.webp`, thumbnail: `https://tioiphonero.com.py/wp-content/uploads/${id}-300x300.webp` }], ...extra });
  const TIO = JSON.stringify([
    prod(33485, "Realme C100i 4/128GB &#8211; Nuevo", 1220000),
    prod(31000, "Hotwav A17 Pro Max 3/128GB &#8211; Nuevo", 719000),
    prod(32000, "iPhone 13 128GB &#8211; Seminuevo", 2990000),
    prod(32001, "Samsung Galaxy A07 4/128GB &#8211; Nuevo", 1069000, { is_in_stock: false }),
  ]);
  let pedida, opciones;
  const { leidos, items } = await leerListado(async (u, o) => { pedida = u; opciones = o; return resp(TIO); }, "tio|celulares", 2);
  assert.equal(pedida, "https://tioiphonero.com.py/wp-json/wc/store/v1/products?category=celulares&per_page=100&page=2");
  assert.match(opciones.headers.Accept, /json/);
  assert.equal(leidos, 4);
  assert.deepEqual(items.map((i) => i.r), ["33485", "31000", "32000"], "sin stock no entra");
  const hot = items.find((i) => i.r === "31000");
  assert.deepEqual([hot.id, hot.c, hot.t, hot.n, hot.f], [10031000, 719000, "tio", "Hotwav A17 Pro Max 3/128GB (Nuevo)", "https://tioiphonero.com.py/wp-content/uploads/31000.webp"]);
  assert.equal(tiendaDeId(10031000), "tio");
  const cat = catalogoTiendas({ "tio|celulares|1": { ts: Date.now(), items } });
  const sec = Object.fromEntries(cat.items.map((i) => [i.r, i.k]));
  assert.deepEqual(sec, { 31000: "celulares", 33485: "celulares-mas", 32000: "iphone" });
  for (const i of cat.items) assert.equal(i.precio, precioCelular(i.c, "tio"), "Asunción: sin gestión de CDE");
  // Celulares: costo + 20 % y nada más (sin IVA encima), con el redondeo de siempre (Gerardo, 23/12/2026)
  assert.equal(precioCelular(660000, "tio"), 799000, "Hotwav X100 SE: 660.000 → 799.000");
  assert.equal(precioCelular(1000000, "mega"), 1309000 + 35000, "CDE: + 30 % y la gestión escondida");
  assert.equal(precioDeVenta(1000, "celulares", "tio"), precioDeVenta(1000, "celulares"));
  // El millón es el precio que ve el cliente, y va inclusive
  assert.equal(seccionCelular({ k: "celulares", n: "Celular X" }, 1000000), "celulares");
  assert.equal(seccionCelular({ k: "celulares", n: "Celular X" }, 1004000), "celulares-mas");
  assert.equal(seccionCelular({ k: "celulares-mas", n: "Apple iPhone 15" }, 900000), "iphone");
  assert.equal(seccionCelular({ k: "perfumes", n: "iPhone perfume" }, 1), "perfumes");
  console.log("✓ Tío Iphonero y tres secciones: baratos hasta 1.000.000 inclusive, iPhone, +1 millón");
}

// ---------- Gestión de Mega: precio final con IVA + 35.000 (o + 15.000 en lo que cuesta menos de 150.000) ----------
{
  const { precioDeVenta } = await import("../src/motor.js");
  assert.equal(precioDeVenta(285000, "auto", "mega"), precioDeVenta(285000, "auto") + 35000, "caro: +35.000");
  assert.equal(precioDeVenta(150000, "auto", "mega"), precioDeVenta(150000, "auto") + 35000, "desde 150.000: +35.000");
  assert.equal(precioDeVenta(63333, "auto", "mega"), precioDeVenta(63333, "auto") + 15000, "barato: +15.000");
  assert.equal(precioDeVenta(285000, "auto", "shopping"), precioDeVenta(285000, "auto") + 35000, "todas las tiendas de CDE");
  assert.equal(precioDeVenta(63333, "piel", "nissei"), precioDeVenta(63333, "piel") + 15000);
  assert.equal(precioDeVenta(285000, "longevidad", "seiva"), precioDeVenta(285000, "longevidad"), "Seiva no cambia");
  const { tiendaDe } = await import("../src/motor.js");
  assert.equal(tiendaDe("cxgelm"), "mega"); assert.equal(tiendaDe("nadres"), "seiva");
  console.log("✓ Mega: precio final con IVA + 35.000 (+15.000 en lo barato)");
}

// ---------- Compra mínima de Mega en el catálogo de la web (columna "minimo", sin nombrar la tienda) ----------
{
  const { aCSV } = await import("../src/motor.js");
  const { filasCSVTiendas } = await import("../src/tiendas.js");
  const cab = aCSV([]).split("\n")[0].split(",");
  assert.equal(cab.at(-1), "minimo");
  const fila = filasCSVTiendas([{ id: 71690309, t: "mega", k: "tecno", n: "Celular X", precio: 984000 }]).trim().split(",");
  assert.equal(fila.length, cab.length); assert.equal(fila.at(-1), "150000");
  const otra = filasCSVTiendas([{ id: 31, t: "shopping", k: "belleza", n: "Crema", precio: 99000 }]).trim().split(",");
  assert.equal(otra.at(-1), "150000", "la compra mínima vale para todo");
  assert.ok(!/mega/i.test(cab.join(",") + fila.join(",")), "no nombra la tienda");
  console.log("✓ Mega: compra mínima de 150.000 marcada en el catálogo");
}

// ---------- Lista para la web: se arma aparte y reemplaza a la anterior solo si está completa ----------
{
  const { partirTiendas, listaNuevaSirve } = await import("../src/tiendas.js");
  const fila = (i, c) => `${i},no,${c},X,X,100,,,,,,si,producto,\n`;
  const viejo = "id\n" + Array.from({ length: 100 }, (_, i) => fila(i, i < 30 ? "celulares" : "perfumes")).join("");
  const sinCelus = "id\n" + Array.from({ length: 100 }, (_, i) => fila(i, "perfumes")).join("");
  assert.equal(listaNuevaSirve(sinCelus, viejo, Date.now()), false, "una lista sin celulares no reemplaza a la anterior");
  assert.equal(listaNuevaSirve(viejo.slice(0, viejo.length / 2), viejo, Date.now()), false, "una lista a medias no reemplaza a la anterior");
  assert.equal(listaNuevaSirve(viejo, viejo, Date.now()), true);
  const kv = { d: { tiendas: "TCC-CSV 5\n" + viejo + "\u001e{\"paginas\":{}}", "catalogo.json": "[]" }, async get(k) { return this.d[k] ?? null; }, async put(k, v) { this.d[k] = v; } };
  await actualizarTiendas({ CATALOGO: kv }, async () => { throw new Error("sin red"); }, 2);
  assert.equal(partirTiendas(kv.d.tiendas).csv, viejo, "si la lectura falla, la web sigue con la lista anterior completa");
  console.log("lista para la web ok");
}
