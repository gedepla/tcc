// Prueba del motor sin internet: tiendas falsas con el mismo formato que las reales.
//   node test/prueba.mjs
import assert from "node:assert/strict";
import { leerShopify, leerWoo, leerRails } from "../src/lectores.js";
import { precioDeVenta, gananciaDe, gestionDe, limpiarNombre, esGrande, categorizar, codigo, actualizar, paraPublico } from "../src/motor.js";
import { CONFIG } from "../src/config.js";
import { candidatas } from "../src/fotos.js";

let ok = 0;
const prueba = (nombre, fn) => { fn(); ok++; console.log("✓", nombre); };

prueba("Shopify: precio, stock y foto", () => {
  const r = leerShopify({ products: [
    { id: 1, title: "Colgante decorativo 25cm", handle: "colgante", variants: [{ price: "34900", available: true }], images: [{ src: "https://cdn.shopify.com/a.jpg" }] },
    { id: 2, title: "Bonsai plástico 51cm", handle: "bonsai", variants: [{ price: "59900.00", available: false }], images: [] },
  ] }, "https://x.com.py");
  assert.equal(r[0].costo, 34900); assert.equal(r[0].stock, true); assert.equal(r[1].costo, 59900); assert.equal(r[1].stock, false);
});

prueba("WooCommerce: precio en guaraníes y stock", () => {
  const r = leerWoo([{ id: 163493, name: "Colgante decorativo navide&ntilde;o", prices: { price: "26000", currency_minor_unit: 0 }, is_in_stock: true, images: [{ src: "https://i0.wp.com/a.png" }], permalink: "https://h/p/" }]);
  assert.equal(r[0].costo, 26000); assert.equal(r[0].nombre, "Colgante decorativo navideño"); assert.equal(r[0].stock, true);
});

const listaGs = `<div class="card"><a href="/producto/florero-de-vidrio-azul-815475"><img src="/rails/active_storage/f.jpg" alt="FLORERO DE VIDRIO AZUL"></a>
<a href="/producto/florero-de-vidrio-azul-815475"><h3>FLORERO DE VIDRIO AZUL LX-703536</h3></a><span>Gs. 36.000</span><span>U$ 5,00 TAX FREE</span></div>
<div class="card"><a href="https://www.tienda.com.py/producto/vela-aromatica-900001"><img data-src="https://cdn/v.webp"></a><h3>Vela aromática</h3><span class="precio">₲ <b>12.500</b></span><span>Agotado</span></div>`;
prueba("Lista en HTML (guaraníes): dos productos, precio, foto y agotado", () => {
  const r = leerRails(listaGs, "https://www.tienda.com.py", "PYG");
  assert.equal(r.length, 2);
  assert.equal(r[0].costo, 36000); assert.equal(r[0].foto, "https://www.tienda.com.py/rails/active_storage/f.jpg");
  assert.equal(r[1].costo, 12500); assert.equal(r[1].stock, false); assert.equal(r[1].foto, "https://cdn/v.webp");
});

const listaUSD = `<header>Cotación ₲ 6.500</header><div><a href="/producto/estrella-colgante-de-5-puntos-32-cm-44283"><img src="https://b-cdn.net/44283.jpg"></a>
<p>ESTRELA PENDURADA</p><s>U$ 5.30</s> <b>U$ 2.65</b></div><div><a href="/producto/porta-retrato-15x20cm-dorado-249006"><img src="https://b-cdn.net/2.jpg"></a><b>U$ 1,35</b></div>`;
prueba("Lista en HTML (dólares): toma el precio con descuento y el nombre del link", () => {
  const r = leerRails(listaUSD, "https://casa.com.py", "USD", true);
  assert.equal(r.length, 2);
  assert.equal(r[0].costo, Math.round(2.65 * CONFIG.cotizacionUSD));
  assert.equal(r[0].nombre, "Estrella colgante de 5 puntos 32 cm");
  assert.equal(r[1].costo, Math.round(1.35 * CONFIG.cotizacionUSD));
});

prueba("Precio: 30 % de ganancia, IVA y redondeo en 900", () => {
  for (const costo of [8000, 12500, 36000, 49999, 50000, 120000, 250000]) {
    const p = precioDeVenta(costo);
    assert.equal(p % 1000, 900, `${p} termina en 900`);
    assert.ok(gananciaDe(p, costo) >= costo * CONFIG.margen - 1, `${costo} → ${p} deja al menos 30 %`);
  }
  assert.equal(precioDeVenta(36000), 51900);   // 36.000 × 1,3 × 1,1 = 51.480 → 51.900
  assert.equal(precioDeVenta(100000), 143900); // 100.000 × 1,3 × 1,1 = 143.000 → 143.900
});

prueba("Gestión de envío: +15.000 / +35.000 en tiendas de Ciudad del Este, nada en Asunción", () => {
  assert.equal(precioDeVenta(36000, "casaamericana"), 51900 + 15000);
  assert.equal(precioDeVenta(149999, "shoppingchina"), precioDeVenta(149999) + 15000);
  assert.equal(precioDeVenta(150000, "hogarcenter"), 214900 + 35000);   // 150.000 × 1,43 = 214.500 → 214.900
  assert.equal(precioDeVenta(150000, "casaparana"), 214900);            // Asunción: sin gestión
  assert.equal(gestionDe(150000, "casaparana"), 0);
  for (const costo of [8000, 80000, 150000, 250000]) {
    const p = precioDeVenta(costo, "casaamericana");
    assert.equal(p % 1000, 900);
    assert.ok(gananciaDe(p, costo, "casaamericana") >= costo * CONFIG.margen - 1, "la gestión no se cuenta como ganancia");
  }
});

prueba("Fotos: se descartan las de relleno y se guardan hasta 3", () => {
  assert.deepEqual(candidatas("https://x.com/a.jpg"), ["https://x.com/a.jpg"]);
  assert.deepEqual(candidatas(["https://x.com/placeholder.png", "https://x.com/b.jpg"]), ["https://x.com/b.jpg"]);
  assert.deepEqual(candidatas("https://x.com/assets/no-image.png"), []);
  assert.deepEqual(candidatas(null), []);
  const r = leerShopify({ products: [{ id: 1, title: "Florero", handle: "f", variants: [{ price: "10000", available: true }], images: [{ src: "https://x/1.jpg" }, { src: "https://x/2.jpg" }, { src: "https://x/3.jpg" }, { src: "https://x/4.jpg" }] }] }, "https://t");
  assert.deepEqual(r[0].fotos, ["https://x/1.jpg", "https://x/2.jpg", "https://x/3.jpg"]);
});

prueba("Nombres sin códigos de la tienda", () => {
  assert.equal(limpiarNombre("MANTEQUERA LUXOR LX-703536"), "Mantequera luxor");
  assert.equal(limpiarNombre("PORTA RETRATO (209831)"), "Porta retrato");
  assert.equal(limpiarNombre("Farol de luz decorativo 30cm REF=CP260508"), "Farol de luz decorativo 30cm");
});

prueba("Paquetes chicos: fuera lo grande", () => {
  assert.equal(esGrande("Farol de luz decorativo 185cm"), true);
  assert.equal(esGrande("Árbol de navidad 60 cm"), true);
  assert.equal(esGrande("Espiga plateada 90cm"), false);
  assert.equal(esGrande("Pasto artificial 1,2 m"), true);
  assert.equal(esGrande("Mesita de luz nórdica 45 cm"), false);
  assert.equal(esGrande("Banqueta de madera"), false);
  assert.equal(esGrande("Sillón de living"), true);
  assert.equal(esGrande("Lámpara de mesa con pantalla"), false);
  assert.equal(esGrande("Manta de sofá 130x170"), false);
  assert.equal(esGrande("Cojín para silla"), false);
  assert.equal(esGrande("Sofá cama"), true);
});

prueba("Categorías", () => {
  assert.equal(categorizar("Reno navideño con luces"), "navidad");
  assert.equal(categorizar("Portavela de vidrio"), "velas");
  assert.equal(categorizar("Maceta de cerámica"), "floreros");
  assert.equal(categorizar("Porta retrato 10x15"), "cuadros");
  assert.equal(categorizar("Estatuilla de vidrio tenista"), "adornos");
  assert.equal(categorizar("Velador de cerámica"), "luces");
  assert.equal(categorizar("Lámpara de mesa con pantalla"), "luces");
  assert.equal(categorizar("Mesita de luz nórdica"), "muebles");
  assert.equal(categorizar("Zapatero de 3 niveles"), "muebles");
  assert.equal(categorizar("Cojín de terciopelo 45x45"), "cojines");
  assert.equal(categorizar("Manta polar"), "mantas");
  assert.equal(categorizar("Alfombra de baño"), "bano");
  assert.equal(categorizar("Felpudo coco"), "alfombras");
  assert.equal(categorizar("Toallón de algodón"), "bano");
  assert.match(codigo("hogarcenter", "163493"), /^D[0-9A-Z]{6}$/);
});

// Corrida completa con tiendas falsas y una base de datos en memoria.
const kv = new Map();
const env = { CATALOGO: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
const fetchFalso = async (url) => {
  const json = (d) => ({ ok: true, status: 200, json: async () => d, text: async () => JSON.stringify(d) });
  if (url.includes("casaparana") && url.includes("decoracion")) return json({ products: [{ id: 9, title: "Colgante decorativo 30cm", handle: "c", variants: [{ price: "29900", available: true }], images: [{ src: "https://cdn.shopify.com/c.jpg" }] }] });
  if (url.includes("casaparana")) return json({ products: [] });
  if (url.includes("hogarcenter") && url.includes("category=44&")) return json([{ id: 5, name: "Maceta", prices: { price: "22000", currency_minor_unit: 0 }, is_in_stock: true, images: [{ src: "https://i0.wp.com/m.png" }], permalink: "https://h/maceta" }]);
  if (url.includes("hogarcenter")) return json([]);
  if (url.includes("shoppingchina.com.py/casa-y-decoracion/florero") && !url.includes("page=")) return { ok: true, status: 200, text: async () => listaGs };
  if (url.includes("casaamericana.com.py/categorias/decoracion-y-accesorios-para-el-hogar") && !url.includes("page=")) return { ok: true, status: 200, text: async () => listaUSD };
  if (url.includes("tardona")) throw Object.assign(new Error("x"), { name: "AbortError" });
  return { ok: true, status: 200, text: async () => "<html>sin productos</html>", json: async () => ({}) };
};
CONFIG.paginasPorCorrida = 500;
const reporte = await actualizar(env, fetchFalso);
const publico = JSON.parse(kv.get("publico.json"));
prueba("Corrida completa: catálogo público sin costo, proveedor ni links", () => {
  assert.ok(reporte.visibles >= 4, "al menos 4 visibles, hay " + reporte.visibles);
  const texto = kv.get("publico.json");
  for (const prohibido of ["costo", "casaparana", "hogarcenter", "shoppingchina", "casaamericana", "http", "prov"]) assert.ok(!texto.includes(prohibido), "el público no muestra " + prohibido);
  assert.ok(publico.productos.every((p) => /^D[0-9A-Z]{6}$/.test(p.id) && p.p > 0 && p.n));
  const fotos = JSON.parse(kv.get("fotos.json"));
  assert.ok(publico.productos.every((p) => fotos[p.id]), "cada visible tiene foto");
});
prueba("Lo agotado no se muestra", () => {
  assert.ok(!publico.productos.some((p) => /vela arom/i.test(p.n)));
});
prueba("Si un costo sube más de 20 %, se oculta", () => {
  const interno = JSON.parse(kv.get("interno.json"));
  const maceta = interno.lista.find((k) => k.nombre === "Maceta");
  const estado = JSON.parse(kv.get("estado"));
  estado.costos[maceta.id] = 10000;   // antes costaba 10.000, hoy 22.000
  kv.set("estado", JSON.stringify(estado));
  return maceta;
});
await actualizar(env, fetchFalso);
prueba("…y queda oculta con el motivo", () => {
  const interno = JSON.parse(kv.get("interno.json"));
  const maceta = interno.lista.find((k) => k.nombre === "Maceta");
  assert.equal(maceta.activo, false); assert.match(maceta.motivos.join(), /subió/);
});
const { presupuesto, relacionados, separarProductos, responderAsistente } = await import("../src/asistente.js");
const muestra = [
  { id: "D000001", n: "Florero de vidrio tallado 18 cm", p: 25900, c: "floreros" },
  { id: "D000002", n: "Set 3 bolas navideñas rojas", p: 11900, c: "navidad" },
  { id: "D000003", n: "Vela aromática vainilla", p: 18900, c: "velas" },
  { id: "D000004", n: "Estatua de resina ave 46 cm", p: 270900, c: "adornos" },
];
prueba("Buscador IA: entiende presupuestos", () => {
  assert.equal(presupuesto("algo hasta 100 mil"), 100000);
  assert.equal(presupuesto("hasta 150.000 gs"), 150000);
  assert.equal(presupuesto("un florero lindo"), null);
});
prueba("Buscador IA: elige lo relacionado y respeta el presupuesto", () => {
  assert.equal(relacionados(muestra, "un florero para la mesa")[0].id, "D000001");
  assert.equal(relacionados(muestra, "adornos para el árbol de navidad")[0].id, "D000002");
  assert.ok(!relacionados(muestra, "estatua hasta 50 mil").slice(0, 1).some((p) => p.id === "D000004"));
});
prueba("Buscador IA: los códigos se vuelven tarjetas y no se inventan", () => {
  const r = separarProductos("Te queda lindo el Florero [D000001] y la Vela [D000003]. Otro [DZZZZZZ].", muestra);
  assert.deepEqual(r.productos, ["D000001", "D000003"]);
  assert.ok(!/\[D/.test(r.texto));
});
const kvIA = new Map([["publico.json", JSON.stringify({ productos: muestra })]]);
const pedirIA = (texto) => new Request("https://x/api/asistente", { method: "POST", body: JSON.stringify({ mensajes: [{ rol: "cliente", texto }] }) });
const conIA = await responderAsistente(pedirIA("velas que huelan rico"), { CATALOGO: { get: async (k) => kvIA.get(k) }, AI: { run: async (_m, o) => {
  assert.ok(!/casaparana|hogarcenter|shoppingchina|casaamericana|http|costo:/i.test(o.messages[0].content), "la IA no ve costos ni proveedores");
  return { response: "Para perfumar el living, la Vela aromática vainilla [D000003] es ideal." };
} } });
const sinIA = await responderAsistente(pedirIA("velas que huelan rico"), { CATALOGO: { get: async (k) => kvIA.get(k) }, AI: { run: async () => { throw new Error("límite"); } } });
prueba("Buscador IA: responde con IA y, si la IA falla, busca por palabras", () => {
  assert.deepEqual(conIA.productos, ["D000003"]); assert.equal(conIA.motor, "ia");
  assert.equal(sinIA.motor, "palabras"); assert.equal(sinIA.productos[0], "D000003");
});
const { limpiarDescripcion, descripcionDePagina, plantilla } = await import("../src/descripcion.js");
prueba("Descripción: sin proveedor, links, teléfonos ni envíos", () => {
  const d = limpiarDescripcion("Florero de vidrio soplado a mano.\nIdeal para flores secas o frescas.\nVisitá Casa Paraná en www.casaparana.com.py\nEnvíos a todo el país\nWhatsApp 0981 123 456", "Florero");
  assert.match(d, /vidrio soplado/); assert.match(d, /flores secas/);
  assert.ok(!/paran|www|env[ií]o|0981/i.test(d));
});
prueba("Descripción: se lee de la página del producto", () => {
  const html = `<html><head><meta name="description" content="Corto"></head><body><script type="application/ld+json">{"@type":"Product","name":"X","description":"Portarretrato de madera natural para fotos de 10x15 cm, con apoyo trasero."}</script></body></html>`;
  assert.match(descripcionDePagina(html), /madera natural/);
  assert.match(plantilla("Vela de soja", "velas"), /Vela de soja/);
});
prueba("Descripción: texto cortado, con comas raras o en mayúsculas", () => {
  const a = limpiarDescripcion("Descripción corta, Florero de vidrio tallado de 18 cm, sin plomo., , Especificaciones, , Tipo de producto: Florero, Modelo: Langxu, Material:...", "x");
  assert.ok(!/\.\.\.|…|Descripci[oó]n corta|, ,/.test(a), a);
  assert.match(a, /^Florero de vidrio/); assert.match(a, /Modelo: Langxu$/);
  const b = limpiarDescripcion("PELOTAS DE ADORNO PARA ÁRBOL. SON INDISPENSABLES PARA CUALQUIER DECORACIÓN, HACIENDO QUE SEA MÁS ...", "x");
  assert.equal(b, "Pelotas de adorno para árbol.");
});
prueba("Rails: un botón 'Agregar a favoritos' no se toma como nombre", () => {
  const html = `<div><a href="/producto/florero-ceramica-blanco-123"><img src="/f.jpg"></a><button title="Agregar a favoritos"></button><span>Gs. 20.000</span></div>`;
  const [p] = leerRails(html, "https://x", "PYG");
  assert.equal(p.nombre.toLowerCase(), "florero ceramica blanco");
});
console.log(`\n${ok} pruebas bien.`);

{
  const { AIRE_LIBRE } = await import("../src/motor.js");
  const fuera = ["Lampara solar portatil para camping negro", "Lampara para camping bat azul pila", "Luz flotante bestway carga solar para piscinas", "Lámpara led solar kpm 49.5 cm", "Luces decorativas kpm 10 led solar"];
  const quedan = ["Lampara de mesa ceramica beige pantalla textil 36cm", "Velador nautika cairo", "Lustre chino de madera 7704", "Globo de levitacion smartfy gb02p led negro bivolt 10 6 cm", "Lámpara de mesa luxor lx-3c504b recargable negro"];
  if (!fuera.every((n) => AIRE_LIBRE.test(n)) || quedan.some((n) => AIRE_LIBRE.test(n))) throw new Error("filtro de aire libre");
  console.log("aire libre ok");
}
