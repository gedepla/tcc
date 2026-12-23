// Descripción de los celulares de las tiendas nuevas (pedido de Gerardo, 23/12/2026)
import assert from "node:assert/strict";
import { armarDescripcion, especificacionesTio, especificacionesMega, datosDelNombre, descripcionCelular } from "../src/desccelulares.js";

const TIO = { short_description: "<p>Pantalla 6,75″<br>4 GB RAM<br>64 GB<br>Dual SIM<br>Incluye funda y protector de pantalla</p><p>Colores disponibles: Gris. Consultá disponibilidad por WhatsApp.</p><p><strong>Nuevo en caja sellada · Garantía por escrito · IMEI verificado, sin blacklist</strong></p>",
  description: "<p>Hotwav X100 SE 4/64GB con funda y protector en Tío Iphonero, precios en guaraníes con factura legal.</p><h3>Lo más destacado</h3><ul><li>Pantalla 6,75″</li><li>4 GB RAM</li><li>Colores: Gris</li></ul><h3>Tu compra en Tío Iphonero</h3><ul><li>Producto nuevo, con garantía por escrito (ver plazos)</li><li>Delivery propio en Asunción y Central, o retiro en Los Laureles</li><li>Pagá en efectivo, transferencia o con tarjeta, o hasta 24 cuotas</li></ul>" };
const d1 = armarDescripcion("Hotwav X100 SE 4/64GB (Nuevo)", especificacionesTio(TIO));
assert.match(d1, /Pantalla: 6,75″/); assert.match(d1, /Memoria RAM: 4 GB/); assert.match(d1, /Almacenamiento: 64 GB/); assert.match(d1, /Color: Gris/);
assert.doesNotMatch(d1, /t[ií]o|iphonero|whats|delivery|laureles|cuotas|garant|imei|factura/i, "nada de la tienda de origen");
assert.equal((d1.match(/Color/g) || []).length, 1, "sin repetidos");
console.log("✓ Tío: solo especificaciones, sin datos de la tienda");

const MEGA = `<html><table><tr><th>Característica</th><th>Especificação</th></tr><tr><th>MODELO</th><td>Moto G04S XT2421-7</td></tr><tr><th>MEMÓRIA RAM</th><td>4GB</td></tr><tr><th>TELA</th><td>LCD de 6.56" HD+, com Tecnologia IPS</td></tr><tr><th>BATERIA</th><td>5000 mAh</td></tr><tr><th>CHIP</th><td>Dual SIM (Nano)</td></tr><tr><th>NFC</th><td>Sim</td></tr><tr><th>FREQUÊNCIAS</th><td>B1/B2/B3</td></tr></table></html>`;
const d2 = armarDescripcion('Celular Motorola Moto G04S XT2421-7 Dual SIM de 256GB/4GB RAM de 6.56" 50MP/5MP - Azul Satinado', especificacionesMega(MEGA));
assert.match(d2, /Pantalla: LCD de 6\.56" HD\+, con tecnología IPS/); assert.match(d2, /Batería: 5000 mAh/); assert.match(d2, /NFC: Sí/); assert.match(d2, /SIM: Dual SIM \(Nano\)/);
assert.match(d2, /Almacenamiento: 256 GB/, "lo que falta sale del nombre"); assert.doesNotMatch(d2, /B1\/B2/, "sin listas de bandas");
console.log("✓ Mega: tabla de especificaciones en castellano");

assert.deepEqual(datosDelNombre('CEL MOTOROLA EDGE70 FUSION 8GB+256 2605-3 DUAL 6.78" 5G 50MP/32MP VERD').almacenamiento, "256 GB");
const poco = datosDelNombre('Celular Xiaomi POCO X8 Pro NFC Dual SIM de 512GB/12GB RAM de 6.59" 50+8MP/20MP - Preto (Global)');
assert.equal(poco.ram, "12 GB"); assert.equal(poco.almacenamiento, "512 GB"); assert.equal(poco.camara, "50 MP + 8 MP"); assert.equal(poco.frontal, "20 MP");
assert.match(armarDescripcion("iPhone 13 128GB (Seminuevo)"), /Seminuevo: usado, revisado y funcionando/);
assert.match(armarDescripcion("Samsung Galaxy A07 4/128GB (Nuevo)"), /entregado sellado/);
console.log("✓ Desde el nombre: memoria, pantalla, cámaras y estado");

const r = await descripcionCelular({ t: "tio", r: "33484", n: "Hotwav X100 SE 4/64GB (Nuevo)" }, async (u) => { assert.match(u, /products\/33484$/); return new Response(JSON.stringify(TIO)); });
assert.equal(r.fuente, "tienda"); assert.match(r.d, /Incluye funda/);
const caida = await descripcionCelular({ t: "mega", u: "https://megaeletronicos.com/producto/1/x", n: "Celular X Dual SIM de 128GB/4GB RAM" }, async () => { throw new Error("caída"); });
assert.equal(caida.fuente, "nombre"); assert.match(caida.d, /Almacenamiento: 128 GB/);
const xr = especificacionesTio({ description: '<ul><li>Pantalla: 6,1" Liquid Retina LCD</li><li>Pantalla de 6,1"</li></ul><h3>Ficha técnica</h3><table><tr><th>Modelo</th><td>iPhone XR</td></tr><tr><th>Batería</th><td>2942 mAh</td></tr></table>' });
assert.deepEqual(xr, ['Pantalla: 6,1" Liquid Retina LCD', "Modelo: iPhone XR", "Batería: 2942 mAh"]);
console.log("✓ Si la tienda no responde, igual hay descripción");
