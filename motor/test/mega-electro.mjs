// Sección "Electrodomésticos" con productos de Mega (21/12/2026)
import assert from "node:assert/strict";
import { clasificar, DEFINIDOS, LISTADOS, leerListado, nombreElectro } from "../src/tiendas.js";
import { precioDeVenta } from "../src/motor.js";
import { CONFIG } from "../src/config.js";

const entra = [
  "Freidora Eléctrica Xiaomi Smart Air Fryer 6.5L MAF10 1.800 watts 220-240V ~ 50/60 Hz - Blanca",
  "Jarra Eléctrica Aiwa AW-JD1410 2.200 watts 1.7 litros 220 - 240 V ~ 50/60 Hz - Plata/Negro",
  "Licuadora Mondial Turbo Glass L-1400-GI 1.400 watts 2.2 Litros 220V 50/60 Hz - Negro",
  "Plancha MOX MO-DI12 1.500 watts 220V - Blanca",
  "Robot Aspirador Xiaomi Robot Vacuum H40 OV51 70 W 220-240 V",
  "Humidificador de Aire Prosper P-201 25 watts de 3.5 Litros Bivolt - Blanco",
  "Kit de Destornilladores de Precisión Xiaomi Mi 16-in-1 - Negro",
  "Horno Eléctrico Mondial 10 Litros 220V",
];
for (const n of entra) assert.equal(clasificar(n, "electro"), "electro", n);
const noEntra = [
  "Robot Aspirador Xiaomi Robot Vacuum H50 OV43GL 110-120 V",
  "Plancha a Vapor Mondial VIP Care VP-07 127V",
  "Aire Acondicionado Aiwa AW12INV50WF Inverter 12.000 BTUs 220V",
  "Frigobar Quanta QTFRI46 46 litros 220-240 V",
  "Lavadora y Secadora Xiaomi Mijia WD090MJA11CL 10 kg 220V",
  "Horno Eléctrico Mondial 48 Litros 220V",
  "Ventilador de Pie Audisat X110 18\" 5 aspas 70 watts",
  "Microondas Midea 20 litros 220V",
];
for (const n of noEntra) assert.equal(clasificar(n, "electro"), null, n);
// Cuidado personal: solo los aparatos
assert.equal(clasificar("Secador de Pelo Xiaomi Compact Hair Dryer H101", "electro-sel"), "electro");
assert.equal(clasificar("Afeitadora Aiwa AW-AB6004 Recargable - Gris", "electro-sel"), "electro");
assert.equal(clasificar("Balanza Digital Xiaomi Body Composition Scale S400", "electro-sel"), "electro");
assert.equal(clasificar("Suplemento NADDICT NAD+ SmartStrip Sublingual - 30 Unidades", "electro-sel"), null);
assert.equal(clasificar("Stick de Gelatina Foodology Coleology Cutting Jelly - 10 Unidades", "electro-sel"), null);

// Las páginas de Mega que se leen
assert.equal(DEFINIDOS["mega|cocina"].url(1), "https://megaeletronicos.com/producto/categoria/cocina/303");
assert.equal(DEFINIDOS["mega|cocina"].url(3), "https://megaeletronicos.com/producto/categoria/cocina/303?page=3");
const paginas = Object.values(LISTADOS).reduce((s, L) => s + L.paginas, 0);
// Corrida cada 6 minutos = 10 corridas por hora: todo tiene que releerse antes de que venza (vigenciaHoras).
const cupo = CONFIG.tiendas.paginasPorCorrida * 10 * CONFIG.tiendas.vigenciaHoras;
assert.ok(paginas <= cupo, `cupo de ${cupo} páginas cada ${CONFIG.tiendas.vigenciaHoras} horas: ${paginas}`);

// Lectura de una página de cocina (formato de tarjeta de Mega)
const card = (cod, nombre, precios) => `<div class="col"><a href="https://megaeletronicos.com/producto/${cod}/x"><span>Em estoque</span><img data-src="https://resource.megaeletronicos.com/${cod}.webp" alt="${nombre}"><span>Cód: ${cod}</span><span>${nombre}</span>${precios.map((p) => `<span>U$ ${p}</span>`).join("")}<span>R$ 300,00</span></a></div>`;
const html = card("1346039", "Freidora Eléctrica Xiaomi Smart Air Fryer 6.5L MAF10 220-240V - Blanca", ["65,00", "59,90"]) +
  card("1373707", "Freidora Eléctrica Xiaomi Smart Air Fryer 6.5L MAF10 110V - Preto", ["59,90"]);
const { leidos, items } = await leerListado(async () => new Response(html, { status: 200 }), "mega|cocina", 1);
assert.equal(leidos, 2);
assert.equal(items.length, 1);
assert.equal(items[0].id, 71346039);
assert.equal(items[0].k, "electro");
const precio = precioDeVenta(items[0].c, items[0].k, "mega");
console.log("Freidora Xiaomi 6,5 L (U$ 59,90) →", precio.toLocaleString("es-PY"), "Gs; páginas en total:", paginas);
// Nombres de Mega en portugués → castellano
assert.equal(nombreElectro("Jarra Elétrica Aiwa AW-JD1410 2.200 watts 1.7 litros 220 - 240 V ~ 50/60 Hz - Prata/Preto"), "Pava Eléctrica Aiwa AW-JD1410 2.200 watts 1.7 litros 220 - 240 V ~ 50/60 Hz - Prata/Preto");
assert.equal(nombreElectro("Fritadeira Elétrica Aiwa AWFK45 1.350 watts 4.5 Litros"), "Freidora Eléctrica Aiwa AWFK45 1.350 watts 4.5 litros");
assert.equal(nombreElectro("Secador de Cabelo Xiaomi Compact Hair Dryer H101"), "Secador de Pelo Xiaomi Compact Hair Dryer H101");
assert.equal(nombreElectro("Liquidificador Mondial Turbo Glass L-1400-GI"), "Licuadora Mondial Turbo Glass L-1400-GI");
assert.equal(nombreElectro("Celular TECNO Pop 20C K02 Dual SIM de 64GB"), "Celular TECNO Pop 20C K02 Dual SIM de 64GB");
console.log("mega-electro ok");
