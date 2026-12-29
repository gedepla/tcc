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
// Decisiones
const it = (c, precio) => ({ id: 1, c, precio });
const B = (precio, hay = true) => ({ tienda: "Bristol", precio, hay, url: "u" });
assert.equal(decidir(it(3140000, 3459000), [B(3326000)]).precio, 3309000, "baja justo debajo de la competencia");
assert.equal(decidir(it(909000, 1009000), [B(699000)]).accion, "sacar", "costo más alto que la competencia: fuera");
assert.equal(decidir(it(1529000, 1689000), [B(1854000)]).accion, "dejar", "ya más baratos");
assert.equal(decidir(it(1000000, 1109000), [B(1500000)]).precio, 1419000, "muy por debajo: sube quedando 5 % abajo");
assert.equal(decidir(it(1000000, 1109000), [B(900000, false)]).accion, "dejar", "agotado en la competencia no cuenta");
assert.equal(decidir(it(289000, 389000), []).accion, "dejar");
// Bristol: precio de contado del texto de la página
assert.equal(precioBristol('<div>Compra contado</div><div><strong>Gs. 1.249.000</strong></div>'), 1249000);
// Solo se aplica si el costo y la fórmula siguen iguales
const dec = { 7: { costo: 100, guia: 200, precio: 180, accion: "bajar" }, 8: { costo: 100, guia: 200, precio: null, accion: "sacar" } };
assert.deepEqual(aplicarCerebro({ id: 7, c: 100 }, 200, dec), { precio: 180 });
assert.deepEqual(aplicarCerebro({ id: 7, c: 120 }, 230, dec), { precio: 230 });
assert.deepEqual(aplicarCerebro({ id: 8, c: 100 }, 200, dec), { sacar: true });
console.log("cerebro: ok");
import { cotizacionDe } from "../src/tiendas.js";
assert.equal(cotizacionDe('<div class="cot"><span>Real 5.81</span> <span>Guaraní 6,250</span> <span>Peso 2,000</span></div>'), 6250);
assert.equal(cotizacionDe("<p>sin cotización</p>"), 0);
console.log("dólar del día: ok");
import { decidirTodo } from "../src/cerebro.js";
const op = decidirTodo([{ id: 71694963, k: "celulares", n: "Celular Hotwav X100 SE Dual SIM de 64GB/4GB RAM", c: 549313, a: 653125, precio: 754000 }], {});
assert.equal(op[71694963].oportunidad, true, "Hotwav X100 SE: baja real de Mega + ganancia de 200.000 → oportunidad");
console.log("oportunidades: ok");
assert.equal(decidir({ id: 2, c: 3250000, precio: 3579000, k: "apple|iphone 14 pro|128|u" }, [{ tienda: "Inverfin", precio: 5895000, hay: true }]).accion, "dejar", "usado: nunca sube contra un nuevo");
assert.equal(decidir({ id: 3, c: 1000000, precio: 1109000, k: "x|y|128|n" }, [{ tienda: "Bristol", precio: 2000000, hay: true }]).precio, 1219000, "sube como mucho 10 %");
console.log("topes al subir: ok");
