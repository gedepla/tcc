import assert from "node:assert/strict";
import { claveDe, decidir, precioBristol, aplicarCerebro } from "../src/cerebro.js";
// Mismo modelo con nombres de cada tienda
assert.equal(claveDe("Samsung Galaxy A17 4/128GB – Nuevo"), "samsung|a17|128|n");
assert.equal(claveDe("Celular Samsung Galaxy A17 128GB/4GB - Gris"), "samsung|a17|128|n");
assert.equal(claveDe("CELULAR SAMSUNG A17 DUOS 256GB"), "samsung|a17|256|n");
assert.equal(claveDe("celular samsung galaxy a17 8gb 256gb gris"), "samsung|a17|256|n");
assert.equal(claveDe("Motorola Moto G06 4/256GB NFC – Nuevo"), "motorola|g06|256|n");
assert.equal(claveDe("celular motorola g06 256gb 4gb verde"), "motorola|g06|256|n");
assert.equal(claveDe("Xiaomi Redmi Note 15 8/256GB – Nuevo"), "xiaomi|redmi note 15|256|n");
assert.equal(claveDe("CELULAR XIAOMI REDMI NOTE 15 256GB"), "xiaomi|redmi note 15|256|n");
assert.equal(claveDe("iPhone 15 128GB – Nuevo"), "apple|iphone 15|128|n");
assert.equal(claveDe("IPHONE 15 128GB NEGRO"), "apple|iphone 15|128|n");
assert.equal(claveDe("iPhone 13 Pro 128GB – Seminuevo"), "apple|iphone 13 pro|128|u");
assert.equal(claveDe("celular iphone 13 pro 128gb cpo negro"), "apple|iphone 13 pro|128|u");
assert.equal(claveDe("CELULAR HONOR X5B 4GB+128GB"), "honor|x5b|128|n");
assert.equal(claveDe("Funda para Samsung"), null);
assert.equal(claveDe('Celular Samsung Galaxy S25 Ultra SM-S938B NFC Dual SIM de 256GB/12GB RAM de 6.9" - Titanium Black'), "samsung|s25 ultra|256|n");
assert.equal(claveDe("Samsung Galaxy S25 Ultra 12/256GB – Nuevo"), "samsung|s25 ultra|256|n");
// Decisiones
const it = (c, precio) => ({ id: 1, c, precio });
const B = (precio, hay = true) => ({ tienda: "Bristol", precio, hay, url: "u" });
assert.equal(decidir(it(3140000, 3459000), [B(3326000)]).precio, 3309000, "baja justo debajo de la competencia");
assert.equal(decidir(it(909000, 1009000), [B(699000)]).accion, "sacar", "costo más alto que la competencia: fuera");
assert.equal(decidir(it(1529000, 1689000), [B(1854000)]).accion, "dejar", "ya más baratos");
assert.equal(decidir(it(1000000, 1109000), [B(1500000)]).precio, 1219000, "muy por debajo: sube, como mucho 10 %");
assert.equal(decidir(it(1000000, 1109000), [B(900000, false)]).accion, "dejar", "agotado en la competencia no cuenta");
assert.equal(decidir(it(289000, 389000), []).accion, "dejar");
// Bristol: precio de contado del texto de la página
assert.equal(precioBristol('<div>Compra contado</div><div><strong>Gs. 1.249.000</strong></div>'), 1249000);
// Se aplica con la competencia guardada y el costo de ahora
const dec = { 7: { clave: "x|y|128|n", refs: [B(1220000)] }, 8: { clave: "x|y|128|n", refs: [B(1000000)] } };
assert.deepEqual(aplicarCerebro({ id: 7, k: "celulares-mas", c: 1100000 }, 1219000, dec), { precio: 1209000 }, "baja debajo de Bristol");
assert.deepEqual(aplicarCerebro({ id: 8, k: "celulares-mas", c: 1000000 }, 1109000, dec), { sacar: true }, "no llega a 100.000: fuera");
assert.deepEqual(aplicarCerebro({ id: 9, k: "tv", c: 1000 }, 2000, dec), { precio: 2000 }, "sin decisión: fórmula");
console.log("cerebro: ok");
import { cotizacionDe } from "../src/tiendas.js";
assert.equal(cotizacionDe('<div class="cot"><span>Real 5.81</span> <span>Guaraní 6,250</span> <span>Peso 2,000</span></div>'), 6250);
assert.equal(cotizacionDe("<p>sin cotización</p>"), 0);
console.log("dólar del día: ok");
import { decidirTodo } from "../src/cerebro.js";
const op = decidirTodo([{ id: 71694963, k: "celulares", n: "Celular Hotwav X100 SE Dual SIM de 64GB/4GB RAM", c: 549313, a: 653125, precio: 754000 }], {});
assert.equal(op[71694963].oportunidad, true, "Hotwav X100 SE: baja real de Mega + ganancia de 200.000 → oportunidad");
console.log("oportunidades: ok");
assert.equal(decidir({ id: 2, c: 3250000, precio: 3579000, clave: "apple|iphone 14 pro|128|u" }, [{ tienda: "Inverfin", precio: 5895000, hay: true }]).accion, "dejar", "usado: nunca sube contra un nuevo");
assert.equal(decidir({ id: 3, c: 1000000, precio: 1109000, clave: "x|y|128|n" }, [{ tienda: "Bristol", precio: 2000000, hay: true }]).precio, 1219000, "sube como mucho 10 %");
console.log("topes al subir: ok");
import { codigosDe, pisoDe } from "../src/cerebro.js";
assert.deepEqual(codigosDe('Smart TV Audisat 32" AD-32Q HD 1500W 8L 128GB'), ["AD32Q"]);
assert.equal(pisoDe({ k: "tv", c: 2000000 }), 60000, "fuera de celulares: 60.000");
assert.equal(pisoDe({ k: "electro", c: 200000 }), 40000, "barato: 20 % del costo");
assert.equal(pisoDe({ k: "celulares", c: 200000 }), 100000);
const tv = decidirTodo([{ id: 31051792, k: "tv", n: "Smart TV Audisat 32 AD-32Q", c: 700000, precio: 774000 }], { "cod|AD32Q": [{ tienda: "Inverfin", precio: 760000, hay: true, url: "i" }] });
assert.equal(tv[31051792].accion, "sacar", "TV por código: debajo de Inverfin ganaría 49.000, menos que el piso de 60.000");
console.log("toda la tienda: ok");
import { sinDuplicados } from "../src/tiendas.js";
const L = [
  { id: 1, t: "tio", k: "celulares", n: "Hotwav X100 SE 4/64GB – Nuevo", precio: 799000 },
  { id: 2, t: "mega", k: "celulares", n: "Celular Hotwav X100 SE Dual SIM de 64GB/4GB RAM - Stealth Gray", precio: 754000 },
  { id: 3, t: "mega", k: "celulares", n: "Celular Hotwav X100 SE Dual SIM de 64GB/4GB RAM - Pearl White", precio: 754000 },
  { id: 4, t: "tio", k: "celulares-mas", n: "Samsung Galaxy S25 12/256GB – Nuevo", precio: 4909000 },
  { id: 5, t: "tio", k: "celulares-mas", n: "Samsung Galaxy S25 12/512GB – Nuevo", precio: 5849000 },
];
const sd = sinDuplicados(L);
assert.deepEqual(sd.quedan.map((x) => x.id), [2, 3, 4, 5], "queda el de Mega (más barato), con sus dos colores; las dos memorias del S25 quedan");
assert.deepEqual(sd.duplicados.map((x) => x.id), [1]);
console.log("sin duplicados: ok");
import { precioDeVenta, precioNotebook } from "../src/motor.js";
assert.equal(cotizacionDe('<select><option>$1.00</option><option>₲6,200</option></select>'), 6200, "Atlántico: su dólar");
assert.equal(precioNotebook(Math.round(621.5 * 6200), "atlantico"), 4239000 + 35000, "Acer Aspire Go 15: costo + 10 % y la gestión");
assert.equal(precioDeVenta(1000000, "electro", "mega", true), 1209000 + 35000, "costo con IVA: no se suma de nuevo");
assert.equal(pisoDe({ k: "tecno", n: "Notebook Acer Aspire Go 15", c: 3000000 }), 100000, "notebooks: piso 100.000");
console.log("IVA una sola vez y notebooks: ok");
