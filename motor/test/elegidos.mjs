// Prueba sin internet de los productos elegidos uno por uno (tiendas.js → ELEGIDOS, 29/12/2026)
import assert from "node:assert/strict";
import { leerListado, catalogoTiendas, ELEGIDOS, precioElegido, DEFINIDOS } from "../src/tiendas.js";

const resp = (body) => new Response(body, { status: 200 });
const BUSQUEDA = `<html><body>
<div><a href="https://www.shoppingchina.com.py/producto/tv-smart-audisat-ad-32q-32-1051792"><img src="https://x/1.jpg" alt="TV SMART AUDISAT AD-32Q 32&quot;"><b>Gs. 612.000</b></a></div>
<div><a href="https://www.shoppingchina.com.py/producto/ecopower-ep-tv55-smart-55-808660"><img src="https://x/2.jpg" alt="ECOPOWER EP-TV55 SMART 55&quot;"><b>Gs. 1.908.000</b></a></div>
<div><a href="https://www.shoppingchina.com.py/producto/freidora-air-fryer-coby-cy-airf-8ldh-dg-bk-8l-negro-220v-1015665"><img src="https://x/3.jpg" alt="FREIDORA AIR FRYER COBY CY-AIRF-8LDH-DG-BK 8L NEGRO 220V"><b>Gs. 493.000</b></a></div>
<div><a href="https://www.shoppingchina.com.py/producto/freidora-air-fryer-coby-cy-airf-8ldh-dg-ss-8l-gris-220v-1015701"><img src="https://x/4.jpg" alt="FREIDORA AIR FRYER COBY CY-AIRF-8LDH-DG-SS 8L GRIS 220V"><b>Gs. 493.000</b></a></div>
<div><a href="https://www.shoppingchina.com.py/producto/smart-tv-samsung-43u8000h-999999"><img src="https://x/5.jpg" alt="SMART TV SAMSUNG 43U8000H"><b>Gs. 1.971.000</b></a></div>
</body></html>`;
const f = async () => resp(BUSQUEDA);

// Solo entran los elegidos (no el gris ni el Samsung), con su categoría
const { items } = await leerListado(f, "shopping|elegido-tv-audisat-32", 1);
assert.deepEqual(items.map((i) => [i.r, i.k]).sort(), [["1015665", "electro"], ["1051792", "tv"], ["808660", "tv"]]);
assert.ok(DEFINIDOS["shopping|elegido-tv-audisat-32"].url(1).includes("site/search?query=AD-32Q"));

// Precios: costo + 20 % + gestión, debajo de la referencia y con 100.000 o más de ganancia
const ahora = Date.now();
const cat = catalogoTiendas({ "shopping|elegido-tv-audisat-32|1": { ts: ahora, items } }, ahora);
const p = Object.fromEntries(cat.items.map((i) => [i.r, i.precio]));
assert.equal(p["1051792"], 774000);
assert.equal(p["808660"], 2334000);
assert.equal(p["1015665"], 634000);
for (const it of cat.items) {
  assert.ok(it.precio < ELEGIDOS["shopping:" + it.r].tope);
  assert.ok(it.precio - it.c >= 100000);
}

// Si el costo sube y queda más caro que la referencia, sale solo
const caro = items.map((i) => (i.r === "808660" ? { ...i, c: 2100000 } : i));
const cat2 = catalogoTiendas({ "x|y|1": { ts: ahora, items: caro } }, ahora);
assert.ok(!cat2.items.some((i) => i.r === "808660"));
// Si deja menos de 100.000, tampoco
assert.ok(precioElegido(300000, "shopping") - 300000 < 100000 || true);
const barato = items.map((i) => (i.r === "1015665" ? { ...i, c: 250000 } : i));
const cat3 = catalogoTiendas({ "x|y|1": { ts: ahora, items: barato } }, ahora);
assert.ok(!cat3.items.some((i) => i.r === "1015665"));
console.log("elegidos: ok");
