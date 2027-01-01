// Fotos de celulares que no tienen foto (31/12/2026).
// Gerardo: "No puede haber un solo celular sin imagen" y "GSM Arena seguro tiene todo".
// Mega tiene caído su servidor de fotos, así que sus celulares quedaban sin foto y la tienda los esconde.
// Acá se busca la foto oficial del MISMO modelo en GSMArena (fdn2.gsmarena.com/vv/bigpic/<modelo>.jpg):
// se arman los nombres posibles del archivo y se guarda el primero que de verdad es una imagen.
// No se inventa nada: si ningún nombre abre, el celular sigue sin foto (y sigue escondido en la tienda).
import { esCelular } from "./desccelulares.js";

const BASE = "https://fdn2.gsmarena.com/vv/bigpic/";
const CLAVE_KV = "fotos-modelo.json";
const REINTENTO_SIN_FOTO = 7 * 864e5;   // un modelo sin foto se vuelve a probar a la semana

// Nombre del modelo, sin "Celular", colores, memorias ni códigos: "Celular Blackview WAVE 7C Dual SIM de 64GB..." → "blackview wave 7c"
export function modeloDe(nombre) {
  let s = String(nombre || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^celular\s+/, "").replace(/\(.*?\)/g, " ");
  s = s.split(/\s(?:dual|nfc|nano|sim|de\s+\d|\d+\s*\/\s*\d+\s*gb|\d+gb|xt\d|sm-|rmx\d|k0\d|lgn-|brp-|guj|x68\d|bundle|walkie|leica)/)[0];
  return s.replace(/\b4g\b/g, " ").replace(/[^a-z0-9+ ]/g, " ").replace(/\s+/g, " ").trim();
}

// Nombres posibles del archivo en GSMArena para un modelo (el primero que abre, gana)
export function candidatos(modelo) {
  const m = modelo.replace(/\+/g, " plus").replace(/\s+/g, " ").trim();
  if (/ 5g$/.test(m)) { const sin = candidatos(m.replace(/ 5g$/, "")); return [...sin.filter((u) => /-5g\.jpg$/.test(u)), ...sin.filter((u) => !/-5g\.jpg$/.test(u))].slice(0, 6); }
  const w = m.split(" ");
  const marca = w[0], resto = w.slice(1).join(" ");
  const g = (x) => x.replace(/\s+/g, "-");
  const out = [];
  const add = (x) => { const u = BASE + g(x) + ".jpg"; if (!out.includes(u)) out.push(u); };
  if (marca === "xiaomi" && /^(poco|redmi)\b/.test(resto)) { add(m); add(resto); }
  else if (marca === "poco" || marca === "redmi") { add("xiaomi " + m); add(m); }
  else if (marca === "motorola" || marca === "moto") { const r = resto.replace(/^moto\s+/, ""); add("motorola moto " + r); add("motorola " + r); }
  else if (marca === "samsung") { const r = resto.replace(/^galaxy\s+/, ""); add("samsung galaxy " + r); add("samsung galaxy " + r + " 5g"); }
  else if (marca === "honor") { add(m); add(m.replace(/play(\d)/, "play $1")); add(m.replace(/play (\d)/, "play$1")); }
  else { add(m); add(m.replace(/(\D)(\d)/g, "$1 $2")); }
  // Variantes con y sin 5G al final (GSMArena a veces las separa)
  out.slice().forEach((u) => { if (!/-5g\.jpg$/.test(u)) { const v = u.replace(/\.jpg$/, "-5g.jpg"); if (!out.includes(v)) out.push(v); } });
  return out.slice(0, 6);
}

export async function leerFotosModelo(env) {
  return JSON.parse((await env.CATALOGO.get(CLAVE_KV)) || "{}");
}

// Foto de reemplazo para un producto de tienda: solo si no tiene foto o es de Mega (servidor caído)
// Fotos oficiales de la marca, mismo modelo exacto (Gerardo, 31/12/2026: "Atrás, adelante, todo"). Van primero.
const SD = "https://smart.doogee.com/cdn/shop/files/";
const OFICIALES = {
  "doogee b10 pro": [SD + "b10-pro-010-blue.jpg?v=1792399164&width=1000", SD + "b10-pro-002-3.jpg?v=1792399093&width=1000",
    SD + "b10-pro-003-4.jpg?v=1792399102&width=1000", SD + "b10-pro-004-5.jpg?v=1792399110&width=1000"],
};
// Color que dice el nombre: "... 13MP/5MP - Stealth Gray (Anatel)" -> "stealth gray". Sin color -> "".
export function colorDe(nombre) {
  const s = String(nombre || "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const i = s.lastIndexOf(" - "); if (i < 0) return "";
  const c = s.slice(i + 3).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  return !c || c.length > 30 || /\d|gb\b/.test(c) ? "" : c;
}
// 1/1/2027 (Gerardo): "Me pusiste naranja en donde dice gray y red". La foto oficial o de GSMArena es de UN solo color,
// así que no se le pone a las variantes de color: cada color lleva la foto de su propio producto (Mega ya responde).
// Sin color en el nombre (ej. iPhone seminuevo) sí sirve la foto del modelo, detrás de la propia.
export function fotosDe(it, tabla) {
  if (!esCelular(it) || (it.f && !/megaeletronicos/.test(it.f))) return [it.f || ""];
  if (colorDe(it.n)) return [it.f || ""];
  const of = OFICIALES[modeloDe(it.n)], e = tabla[modeloDe(it.n)];
  const gen = of || (e && e.u ? [e.u] : []);
  return it.f ? [it.f, ...gen.filter((u) => u !== it.f)] : (gen.length ? gen : [""]);
}
export function fotoDe(it, tabla) { return fotosDe(it, tabla)[0]; }

// Una tanda: prueba los modelos que faltan (hasta "max" consultas) y guarda lo encontrado
export async function buscarFotos(env, items, fetchFn = fetch, max = 40) {
  const tabla = await leerFotosModelo(env), ahora = Date.now();
  const modelos = [...new Set(items.filter((it) => esCelular(it) && (!it.f || /megaeletronicos/.test(it.f))).map((it) => modeloDe(it.n)))].filter(Boolean);
  const pendientes = modelos.filter((m) => !tabla[m] || (!tabla[m].u && ahora - tabla[m].t > REINTENTO_SIN_FOTO));
  let consultas = 0, hallados = 0, probados = 0;
  for (const m of pendientes) {
    const cands = candidatos(m);
    if (consultas + cands.length > max) break;
    let u = null;
    for (const c of cands) {
      consultas++;
      try {
        const r = await fetchFn(c, { headers: { "User-Agent": "Mozilla/5.0" }, cf: { cacheTtl: 86400 } });
        const tipo = r.headers.get("content-type") || "";
        const largo = Number(r.headers.get("content-length") || 0);
        if (r.ok && /^image\//.test(tipo) && (!largo || largo > 2000)) { u = c; break; }
      } catch (e) {}
    }
    tabla[m] = { u, t: ahora }; probados++; if (u) hallados++;
  }
  await env.CATALOGO.put(CLAVE_KV, JSON.stringify(tabla));
  const conFoto = modelos.filter((m) => tabla[m] && tabla[m].u).length;
  return { modelos: modelos.length, probados, hallados, conFoto, faltan: modelos.filter((m) => !tabla[m] || !tabla[m].u).length, pendientes: pendientes.length - probados,
    sinFoto: modelos.filter((m) => tabla[m] && !tabla[m].u) };
}
