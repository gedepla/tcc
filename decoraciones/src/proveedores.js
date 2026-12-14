// ============================================================
//  PROVEEDORES: de dónde salen los productos y cómo se lee cada tienda
// ============================================================
//  Esto es solo para el motor y para el panel de Gerardo: el cliente nunca ve
//  el nombre de la tienda, sus links ni sus códigos.
//
//  Cada "página" es una lista de productos con precio. El motor las va leyendo
//  de a tandas (las más viejas primero) y arma el catálogo con lo que encontró.
//  Para sumar una tienda o una categoría, se agrega una línea acá.

const rango = (n) => Array.from({ length: n }, (_, i) => i + 1);

// Tiendas con catálogo propio en Rails (mismo sistema en las dos): lista con precio en el HTML.
const rails = (base, rutas, extra = {}) =>
  rutas.flatMap(([ruta, paginas, categoria]) =>
    rango(paginas).map((p) => ({ url: `${base}${ruta}${p > 1 ? `?page=${p}` : ""}`, categoria, ...extra })));

export const PROVEEDORES = {
  // Ciudad del Este. Precios en dólares en la web. Envía a todo el país por transportadora.
  casaamericana: {
    nombre: "Casa Americana",
    lector: "rails",
    moneda: "USD",
    nombreDesdeLink: true,   // el link trae el nombre en castellano (la lista a veces viene en portugués)
    contacto: "https://casaamericana.com.py",
    // Dónde queda y a quién llamar (de su web, página de sucursales, 14 dic 2026)
    ciudad: "Ciudad del Este",
    locales: [
      { nombre: "Shopping Americana", direccion: "Av. San Blas 146, Microcentro", horario: "07:00 a 16:00", telefono: "0972 400 375", whatsapp: "595972400375" },
      { nombre: "Shopping París", direccion: "Av. Luis María Argaña, Microcentro", horario: "08:00 a 19:00", telefono: "0983 444 958" },
    ],
    correo: "ecommerce@casaamericana.com.py",
    paginas: rails("https://casaamericana.com.py/categorias/", [
      ["decoracion-y-accesorios-para-el-hogar", 16],
      ["velas-e-inciensos", 4, "velas"],
      ["decoracion-navidena", 10, "navidad"],
      ["arboles-y-adornos-para-arbol", 10, "navidad"],
      ["figuras-y-escenarios-navidenos", 6, "navidad"],
      ["articulos-de-mesa-navidena", 4, "navidad"],
      // Más cosas para la casa (pedido de Gerardo, 13 dic)
      ["almohadas-y-almohadones", 1, "cojines"],
      ["frazadas-mantas-y-edredones", 1, "mantas"],
      ["alfombras-de-bano", 1, "bano"],
      ["alfombras-y-tapetes", 8, "alfombras"],
      ["manteles-y-caminos-de-mesa", 1, "mesa"],
      ["individuales-posaplatos-y-salvamanteles", 3, "mesa"],
      ["cajas-y-organizadores", 1, "organizacion"],
      ["organizacion-y-utilidad-del-hogar", 3, "organizacion"],
      // Iluminación, muebles chicos y más decoración (pedido de Gerardo, 13 dic)
      ["iluminacion-interior", 2, "luces"],
      ["veladores-y-lamparas-de-mesa", 2, "luces"],
      ["tiras-led-y-luces-decorativas", 1, "luces"],
      ["lamparas-de-techo", 1, "luces"],
      ["lamparas-y-faroles-solares", 1, "luces"],
      ["muebles", 1, "muebles"],
      ["zapateros", 1, "muebles"],
      ["figuras-decorativas", 6],
      ["portarretratos", 4, "cuadros"],
      ["textiles-de-hogar", 9],
    ]),
  },

  // Ciudad del Este. Precios en guaraníes. Envía a todo el país.
  shoppingchina: {
    nombre: "Shopping China",
    lector: "rails",
    moneda: "PYG",
    contacto: "https://www.shoppingchina.com.py",
    // Dónde queda y a quién llamar (de su web, página de locales, 14 dic 2026)
    ciudad: "Ciudad del Este",
    locales: [
      { nombre: "Tienda y retiro de compras online", direccion: "Av. Luis María Argaña", horario: "tienda todos los días 07:00 a 20:00 · retiro online lun a sáb 08:00 a 17:00", telefono: "061 597 7000", whatsapp: "595981701701" },
    ],
    paginas: rails("https://www.shoppingchina.com.py/", [
      ["casa-y-decoracion/decoracion", 4],
      ["casa-y-decoracion/figura", 3],
      ["casa-y-decoracion/florero", 2, "floreros"],
      ["casa-y-decoracion/macetero", 2, "floreros"],
      ["casa-y-decoracion/plantas-flores", 2, "floreros"],
      ["casa-y-decoracion/cuadro", 2, "cuadros"],
      ["casa-y-decoracion/porta-retrato", 2, "cuadros"],
      ["casa-y-decoracion/velas", 2, "velas"],
      ["casa-y-decoracion/candelabro", 1, "velas"],
      ["casa-y-decoracion/reloj", 2, "espejos"],
      ["casa-y-decoracion/espejo", 2, "espejos"],
      ["casa-y-decoracion/cojin", 1, "cojines"],
      ["casa-y-decoracion/manta", 1, "mantas"],
      ["casa-y-decoracion/alfombra", 2, "alfombras"],
      ["casa-y-decoracion/cristal", 2, "mesa"],
      ["casa-y-decoracion/porcelanas", 2, "mesa"],
      ["casa-y-decoracion/platos-de-porcelana", 2, "mesa"],
      ["casa-y-decoracion/accesorios-para-bar", 3, "mesa"],
      ["casa-y-decoracion/canasta", 1, "organizacion"],
      ["casa-y-decoracion/ratan", 1, "organizacion"],
      ["casa-y-decoracion/organizador", 1, "organizacion"],
      ["casa-y-decoracion/accesorios-para-bano", 1, "bano"],
      ["casa-y-decoracion/velador", 1, "luces"],
      ["navidenos", 4, "navidad"],
    ]),
  },

  // Ciudad del Este (WooCommerce). Precio y stock exactos por su lista pública de productos.
  hogarcenter: {
    nombre: "Hogar Center",
    lector: "woocommerce",
    moneda: "PYG",
    contacto: "https://www.hogarcenterpy.com",
    // Dónde queda y a quién llamar (de su web, 14 dic 2026). La dirección escrita no figura en su web: solo el mapa.
    ciudad: "Ciudad del Este",
    locales: [
      { nombre: "Local", direccion: "", nota: "su web no trae la dirección escrita, solo el mapa", mapa: "https://www.google.com/maps/place/Hogar+Center+Py/@-25.5122159,-54.6098681,17z", whatsapp: "595985515222", otrosWhatsapp: ["0983 207 595", "0983 208 280", "0983 320 848"] },
    ],
    paginas: [
      [44, null], [92, "floreros"], [441, "floreros"], [440, "floreros"], [447, "navidad"], [301, "navidad"],
      [363, "velas"], [313, "velas"], [331, "velas"], [282, "velas"],
      [152, "mantas"], [160, "cojines"], [122, "cojines"], [95, "bano"], [348, "bano"], [335, "mesa"], [336, "mesa"], [437, "mesa"], [315, "mesa"],
      [112, "organizacion"], [427, "bano"],
    ].map(([cat, categoria]) => ({ url: `https://www.hogarcenterpy.com/wp-json/wc/store/v1/products?category=${cat}&per_page=100`, categoria })),
  },

  // Asunción (Shopify). Precio y disponibilidad exactos por su lista pública de productos.
  casaparana: {
    nombre: "Casa Paraná",
    lector: "shopify",
    moneda: "PYG",
    contacto: "https://www.casaparana.com.py",
    // Dónde queda y a quién llamar (de su web, 14 dic 2026)
    ciudad: "Asunción",
    locales: [
      { nombre: "Casa Central", direccion: "Antequera 661 casi Herrera", telefono: "0971 182 100", whatsapp: "595971182100" },
    ],
    paginas: [
      ["decoracion-1", null], ["navidad", "navidad"],
    ].map(([col, categoria]) => ({ url: `https://www.casaparana.com.py/collections/${col}/products.json?limit=250`, categoria })),
  },
};

// Todas las páginas con un código corto y estable (para guardarlas en la base).
export function todasLasPaginas() {
  return Object.entries(PROVEEDORES).flatMap(([prov, p]) => p.paginas.map((pg) => ({ ...pg, prov, clave: `${prov}|${pg.url}` })));
}
