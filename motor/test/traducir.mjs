import { esPortugues, traducirTanda, enEspanol, firma, limpiarTraduccion, traduccionValida } from "../src/traducir.js";
import { detalleTienda, descripcionDe } from "../src/motor.js";
import { PRODUCTOS } from "../src/productos.js";
let fallas = 0;
const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) fallas++; };

const PT1 = "O Perfume Lattafa Yara é uma fragrância feminina com notas de saída de orquídea e heliotrópio. Ideal para o dia a dia, deixa a pele perfumada por muitas horas. Não contém parabenos.";
const PT2 = "• Tela de 6,56 polegadas\n• Bateria de 5000 mAh com carregamento rápido\n• Câmera traseira de 13 MP e frontal de 5 MP\nGarantia de fábrica.";
const ES1 = "Crema corporal hidratante NIVEA Express de 100 ml. Se absorbe rápido y deja la piel suave e hidratada sin sensación grasosa. Ideal para usar todos los días después del baño.";
const ES2 = "Auriculares inalámbricos con Bluetooth 5.3, estuche de carga y micrófono. Batería de hasta 30 horas con el estuche.";
const ES3 = "Características:\n• Marca: Xiaomi\n• Modelo: Redmi 13C\n• Memoria: 128 GB\n• Color: negro";
ok(esPortugues(PT1), "detecta portugués (perfume)");
ok(esPortugues(PT2), "detecta portugués (celular con viñetas)");
ok(!esPortugues(ES1), "no confunde español (NIVEA)");
ok(!esPortugues(ES2), "no confunde español (auriculares)");
ok(!esPortugues(ES3), "no confunde una ficha de características en español");
ok(limpiarTraduccion("Aquí está la traducción:\n\nTexto en español") === "Texto en español", "saca lo que la IA agrega antes");
ok(!traduccionValida(PT1, PT1), "rechaza una 'traducción' que sigue en portugués");
ok(!traduccionValida(PT1, "Hola"), "rechaza una traducción cortada");

// Una tanda completa con KV y una IA de prueba
const claves = Object.keys(PRODUCTOS).filter((c) => PRODUCTOS[c].fuente === "web" && !PRODUCTOS[c].desc).slice(0, 4);
const kv = { descripciones: JSON.stringify({ [claves[0]]: PT1, [claves[1]]: PT2, [claves[2]]: ES1, [claves[3]]: ES2 }) };
let escrituras = 0, llamadas = 0;
const TRAD = { [PT1]: "El perfume Lattafa Yara es una fragancia femenina con notas de salida de orquídea y heliotropo. Ideal para el día a día, deja la piel perfumada por muchas horas. No contiene parabenos.",
  [PT2]: "• Pantalla de 6,56 pulgadas\n• Batería de 5000 mAh con carga rápida\n• Cámara trasera de 13 MP y frontal de 5 MP\nGarantía de fábrica." };
const env = {
  CATALOGO: { get: async (k) => kv[k] ?? null, put: async (k, v) => { kv[k] = v; escrituras++; } },
  AI: { run: async (modelo, { messages }) => { llamadas++; return { response: TRAD[messages[1].content] }; } },
};
let r = await traducirTanda(env, detalleTienda);
ok(r.ok && r.estaTanda === 2 && llamadas === 2, "traduce solo las 2 en portugués (" + llamadas + " llamadas a la IA)");
ok(escrituras === 2, "guarda con 2 escrituras (traducciones y detalle)");
const det = JSON.parse(kv["detalle.json"]);
ok(det.productos[claves[0]]?.d === TRAD[PT1], "la tienda muestra el perfume en español");
ok(det.productos[claves[1]]?.d === TRAD[PT2], "y el celular, con sus viñetas");
ok(det.productos[claves[2]]?.d === ES1, "las que ya estaban en español quedan igual");
ok(r.pendientes === 0 && r.enEspanol === 2, "resumen: 2 en español, 0 pendientes");
escrituras = 0; llamadas = 0;
r = await traducirTanda(env, detalleTienda);
ok(escrituras === 0 && llamadas === 0, "la tanda siguiente no hace nada (ni escribe ni llama a la IA)");
// Si la tienda cambia la descripción, se vuelve a traducir; mientras tanto se muestra la nueva (no la traducción vieja)
const d2 = JSON.parse(kv.descripciones); d2[claves[0]] = PT1 + " Frasco de 100 ml.";
const tr = JSON.parse(kv.traducciones);
ok(enEspanol(claves[0], d2[claves[0]], tr) === d2[claves[0]], "texto cambiado: no usa la traducción vieja");
ok(descripcionDe(claves[0], JSON.parse(kv.descripciones), tr) === TRAD[PT1], "descripcionDe usa la traducción al día");
// Si la IA falla (límite diario), no rompe nada y queda pendiente
kv.descripciones = JSON.stringify(d2);
env.AI.run = async () => { throw new Error("límite diario"); };
escrituras = 0;
r = await traducirTanda(env, detalleTienda);
ok(r.ok && r.estaTanda === 0 && r.pendientes === 1 && escrituras === 0, "si la IA no responde, queda pendiente y no escribe");
// Tope diario: con el tope alcanzado no llama a la IA (le deja lugar al chat de Karrito)
env.AI.run = async (modelo, { messages }) => { llamadas++; return { response: "El perfume Lattafa Yara es una fragancia femenina con notas de orquídea y heliotropo. Ideal para el día a día, deja la piel perfumada por muchas horas. No contiene parabenos. Frasco de 100 ml." }; };
const t3 = JSON.parse(kv.traducciones); t3.r = { ...t3.r, dia: new Date().toISOString().slice(0, 10), hoy: 400 }; kv.traducciones = JSON.stringify(t3);
llamadas = 0;
r = await traducirTanda(env, detalleTienda);
ok(llamadas === 0 && r.pendientes === 1, "con el tope del día alcanzado no llama a la IA");
t3.r.dia = "2000-01-01"; kv.traducciones = JSON.stringify(t3);
r = await traducirTanda(env, detalleTienda);
ok(llamadas === 1 && r.hoy === 1 && r.ultimas[0] === claves[0], "al día siguiente sigue, cuenta de nuevo y anota la última traducida");
// Palabras que la IA deja en portugués se corrigen al mostrar, sin tocar el español
const { pulirEspanol } = await import("../src/traducir.js");
ok(pulirEspanol("El Relógio Inteligente X5. Su batería garantiza un óptimo desempenho.\nPerfeito para quien busca un smartwatch.") === "El Reloj Inteligente X5. Su batería garantiza un óptimo rendimiento.\nPerfecto para quien busca un smartwatch.", "corrige restos en portugués (relógio, desempenho, perfeito)");
ok(pulirEspanol("Somos una tienda. Semana de ofertas, tela de algodón.") === "Somos una tienda. Semana de ofertas, tela de algodón.", "no toca palabras en español parecidas");
process.exit(fallas ? 1 : 0);
