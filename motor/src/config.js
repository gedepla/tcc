// ============================================================
//  CONFIGURACIÓN DEL MOTOR – lo único que hace falta tocar seguido
// ============================================================

export const CONFIG = {
  // Ganancia sobre el costo de los productos (0.2 = 20 %).
  margenPorDefecto: 0.2,
  // Productos baratos llevan más margen: si el costo es menor a "hasta", se usa "margen".
  // Arriba de ese costo vale el margen por defecto, pero el precio nunca baja del de un producto de "hasta" (sin saltos raros).
  margenBarato: { hasta: 300000, margen: 0.3 },

  // Ganancia distinta por categoría, si algún día la querés (ej. perfumes: 0.5).
  // Si una categoría no está acá, usa la de por defecto.
  margenPorCategoria: {},

  // Celulares: precio = costo + este porcentaje, sin IVA encima (pedido de Gerardo, 23/12/2026).
  // Los de Asunción (Tío Iphonero) llevan 20 %; los de Ciudad del Este, 30 %.
  margenCelular: 0.1,                // Asunción (Tío Iphonero), celulares de más de 1.000.000: + 10 % sobre el costo (Gerardo, 29/12/2026)
  gananciaMinimaCelular: 100000,     // Asunción, todos los celulares: nunca menos de 100.000 Gs de ganancia ("menos de 100.000 no es negocio")
  margenCelularBarato: 0.2,          // Asunción, celulares baratos (hasta 1.000.000 de venta): + 20 % ("con los celulares baratos, un 20%")
  escalaCelular: 0.1,               // celulares: ganancia limpia hasta el 10 % del precio (mín. 100.000, máx. 500.000) (Gerardo, 31/12/2026)
  margenCelularCDE: 0.2,             // Ciudad del Este (Mega y demás): + 20 % de ganancia limpia (Gerardo, 31/12/2026: "Bajale al 20%"), nunca menos de 100.000
  tiendasAsuncion: ["tio"],

  // Ganancia mínima garantizada: lo que queda limpio (precio − costo − delivery − caja − publicidad)
  // nunca es menos que este porcentaje del precio que paga el cliente (0.2 = 20 %).
  // En 0.1 solo protege a los productos muy baratos; el resto queda con el 20 % de arriba.
  gananciaMinima: 0.1,

  // IVA que se suma al final (0.1 = 10 %): el precio que ve el cliente es con IVA, para poder dar factura.
  iva: 0.1,
  gananciaMaxima: 500000,   // tope de ganancia limpia por producto (Gerardo, 31/12/2026)

  // Montos fijos que se suman al precio de cada kit (en guaraníes).
  costoDelivery: 0,       // el delivery va aparte (se envía a todo el país), no entra en el precio
  costoCaja: 0,           // caja, cinta, tarjeta (poné un monto si querés cobrarla aparte)
  costoPublicidad: 0,     // publicidad promedio por venta

  // Frenos automáticos
  // Productos sueltos: se venden solos si cuestan desde este monto. En 0 se vende todo suelto:
  // el precio ya incluye el delivery y la ganancia mínima, así que ninguno deja pérdida.
  minimoSuelto: 0,

  // Solo cosas que entran en un paquete chico (hasta el tamaño de una notebook):
  // estas categorías y productos grandes o pesados no se ofrecen por ahora.
  categoriasOcultas: ["movilidad", "oculto-seiva"],
  // Seiva (suplementos): precio = su precio + 30 % (Gerardo, 1/1/2027: "Y ahí le recargamos el 30%")
  margenSeiva: 0.3,
  productosGrandes: "monopat|scooter|patinete|bicicleta|moto el[eé]ctrica|e-moto|smart ?tv|televisor|soundbar|barra de sonido|caja de sonido jbl partybox|lavarropa|microondas|aire acondicionado|colch[oó]n|freezer|cinta de correr",

  precioMaximo: 0,        // 0 = sin tope. Si ponés un monto (ej. 300000), los kits más caros se ocultan
  alertaSubida: 0.2,      // si un producto sube más de 20 % de un día a otro, el kit se oculta ese día

  // Tiendas que publican en dólares (ej. Mega desde dic. 2026): se pasa a guaraníes con esta cotización.
  // Va un poco por encima del dólar real para no vender nunca por debajo del costo.
  cotizacionUSD: 6500,
  // Si un producto se lee por debajo de este monto, el precio es sospechoso: el kit se oculta.
  precioMinimoProducto: 5000,

  // Redondeo: los precios terminan en 9.000 (139.000, 149.000…)
  terminacion: 9000,

  // Páginas de tiendas que se leen por corrida (el plan gratis de Cloudflare permite ~50 consultas).
  // Con la corrida cada 6 minutos, los ~1.350 productos se vuelven a leer en unas 3,5 horas
  // (siempre menos de 6 horas, como pediste).
  lecturasPorCorrida: 35,

  // Tiendas nuevas (tiendas.js): se leen por listados (24 a 100 productos por consulta).
  // Tienen su propia corrida cada 6 minutos (minutos 3, 9, 15…), separada del motor, porque Cloudflare
  // gratis permite ~50 consultas por corrida y el motor ya usa casi todas.
  // 10 páginas por corrida = ~600 cada 6 horas para ~430 páginas de listados: todo se relee en menos de 6 horas.
  // Un producto cuya página no se leyó en las últimas "vigenciaHoras" sale solo de la web.
  // Productos elegidos uno por uno (tiendas.js → ELEGIDOS): costo + margen + gestión, y solo si la venta deja "gananciaMinima" o más.
  elegidos: { margen: 0.2, gananciaMinima: 100000 },
  notebooks: { margen: 0.1, gananciaMinima: 100000 },   // notebooks: + 10 % y al menos 100.000 (Gerardo, 29/12/2026)
  tiendas: { paginasPorCorrida: 10, vigenciaHoras: 12, topeCelular: 1000000 },   // celulares: hasta este precio final (inclusive) van a "Celulares baratos"; más caros, a "Celulares +1 millón"

  // Gestión de las tiendas de Ciudad del Este: cada compra allá lleva gestión y envío, que el cliente no ve aparte.
  // Se suma al precio final (ya con IVA): lo que en la tienda cuesta "desde" o más lleva "monto" (35.000);
  // lo más barato lleva "montoBarato" (18.000). Toda compra en la web tiene que llegar a "minimoPedido".
  // "proveedores": las tiendas a las que se aplica (claves de tiendas.js y de los productos del motor).
  gestion: {
    monto: 35000, desde: 150000, montoBarato: 18000, minimoPedido: 150000,   // 1/1/2027 (Gerardo): envío del proveedor 18.000 en lo barato, 35.000 en lo demás
    proveedores: ["mega", "nissei", "visao", "cellshop", "shopping", "sax", "atlantico", "elegancia", "angeles", "seiva", "tio"],
  },

  // Fotos: si un kit no tiene fotos propias, usa las fotos de los productos de cada tienda.
  fotosDeProveedores: true,
};
