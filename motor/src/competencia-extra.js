// ============================================================
//  COMPETENCIA EXTRA (leída por DeepSeek el 31/12/2026, revisada por Claude)
// ============================================================
//  Precios de contado que DeepSeek leyó en Shopping China y Nissei para los 14 celulares en los que
//  TCC estaba más caro. Gerardo (31/12/2026, llamada): "Ok, procede nomás, tenemos que ser competitivos",
//  bajarlos "hasta donde todavía dejen 100.000 limpios, no más". La comparación es siempre contra el
//  precio contado ("Es más barato que el precio de crédito").
//  alPiso: si debajo de la competencia ganaríamos menos de 100.000 limpios, se baja hasta el mínimo
//  (no se saca de la tienda). Vence sola: después de "hasta" ya no cuenta y vuelve la fórmula.

const SC = "https://www.shoppingchina.com.py/electronicos/celulares";
const NISSEI = "https://nissei.com/py/electronica/celulares-accesorios-telecomunicaciones/celulares-accesorios/telefonos-inteligentes";

export const EXTRA = {
  leido: "2026-12-31",
  hasta: "2027-01-14",
  refs: [
    { ks: ["xiaomi|redmi note 17 pro max|512|n"], tienda: "Shopping China", precio: 3133000, url: SC },
    { ks: ["realme|c100i|128|n", "realme|c100i rmx5377|128|n"], tienda: "Shopping China", precio: 1162000, url: SC },
    { ks: ["samsung|a17|128|n"], tienda: "Shopping China", precio: 1232000, url: SC },
    { ks: ["xiaomi|poco x8s|512|n"], tienda: "Shopping China", precio: 3344000, url: SC },
    { ks: ["realme|p4 power rmx5107|512|n", "realme|p4 power|512|n"], tienda: "Shopping China", precio: 3133000, url: SC },
    { ks: ["xiaomi|poco x8s|256|n"], tienda: "Shopping China", precio: 2781000, url: SC },
    { ks: ["motorola|g06|64|n"], tienda: "Nissei", precio: 751000, url: NISSEI },
    { ks: ["samsung|a57|256|n"], tienda: "Shopping China", precio: 3203000, url: SC },
    { ks: ["xiaomi|redmi note 17 pro max|256|n"], tienda: "Shopping China", precio: 2851000, url: SC },
    { ks: ["samsung|z flip8|512|n"], tienda: "Shopping China", precio: 8342000, url: SC },
    { ks: ["samsung|z flip8|256|n"], tienda: "Shopping China", precio: 7110000, url: SC },
    { ks: ["xiaomi|poco f8 ultra|256|n"], tienda: "Shopping China", precio: 4836000, url: SC },
    { ks: ["realme|c100x rmx5366|128|n", "realme|c100x|128|n"], tienda: "Shopping China", precio: 1373000, url: SC },
    { ks: ["samsung|z fold8 ultra|512|n"], tienda: "Shopping China", precio: 13517000, url: SC },
  ],
};

// Las referencias que todavía valen (hasta el día "hasta" inclusive, hora de Asunción ≈ UTC-3)
export function extraVigente(ahora = Date.now(), extra = EXTRA) {
  const fin = Date.parse(extra.hasta + "T23:59:59-03:00");
  return ahora <= fin ? extra.refs : [];
}
