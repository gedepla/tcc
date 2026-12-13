// ============================================================
//  CONFIGURACIÓN DE "DECORACIONES" – lo único que hace falta tocar seguido
// ============================================================

export const CONFIG = {
  // Número de WhatsApp que recibe los pedidos (con 595 adelante, sin el 0).
  // PROVISORIO: es el de TCC. Cambialo por el de Decoraciones cuando lo tengas.
  whatsapp: "595992500100",
  nombreTienda: "Decoraciones",

  // Ganancia sobre el costo (0.2 = 20 %). Nunca baja de esto.
  margen: 0.2,
  // Lo muy barato lleva un poco más, porque igual hay que armar el paquete (0.3 = 30 %).
  margenBarato: { hasta: 50000, margen: 0.3 },
  // IVA que se suma al final, para poder dar factura (0.1 = 10 %).
  iva: 0.1,
  // Redondeo hacia arriba: los precios terminan en 900 (12.900, 25.900…).
  redondeo: { paso: 1000, terminacion: 900 },

  // Decoración "no muy cara": solo productos cuyo costo está entre estos montos (guaraníes).
  costoMinimo: 8000,
  costoMaximo: 250000,

  // Solo paquetes chicos: se ocultan los productos con estas palabras o con medidas de 1 metro o más.
  productosGrandes: "mueble|mesa |mesita|silla|sill[oó]n|banqueta|estante|rack|biombo|alfombra|cortina|colch|edred[oó]n|s[aá]bana|espejo de pie|[aá]rbol de navidad|pino de navidad|inflable|pesebre grande",
  medidaMaximaCm: 99,

  // Tiendas que publican en dólares: se pasa a guaraníes con esta cotización
  // (un poco por encima del dólar real para no vender nunca por debajo del costo).
  cotizacionUSD: 6500,

  // Si un producto sube más de 20 % de una lectura a otra, se oculta hasta revisarlo.
  alertaSubida: 0.2,

  // Páginas de proveedores que se leen por corrida (el plan gratis de Cloudflare permite ~50 consultas).
  // Con la corrida cada 10 minutos, todo se vuelve a leer en menos de 6 horas.
  paginasPorCorrida: 40,
  // Si una página no se pudo leer en 12 horas, sus productos se ocultan (precio viejo = riesgo).
  horasMaximasSinLeer: 12,
};
