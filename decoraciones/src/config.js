// ============================================================
//  CONFIGURACIÓN DE "DECORA STORE" – lo único que hace falta tocar seguido
// ============================================================

export const CONFIG = {
  // Número de WhatsApp que recibe los pedidos (con 595 adelante, sin el 0).
  // Decora Store: 0994 508 100.
  whatsapp: "595994508100",
  nombreTienda: "Decora Store",
  // Pedido mínimo en guaraníes (sin contar el envío). El carrito no deja pedir por menos.
  pedidoMinimo: 150000,

  // Ganancia sobre el costo (0.3 = 30 %), igual en todos los productos.
  margen: 0.3,
  // IVA que se suma al final, para poder dar factura (0.1 = 10 %).
  iva: 0.1,
  // Redondeo hacia arriba: los precios terminan en 900 (12.900, 25.900…).
  redondeo: { paso: 1000, terminacion: 900 },
  // Gestión de envío escondida en el precio (como Mega en TCC), solo para tiendas de estas ciudades.
  // Se suma al precio final ya con IVA: si en la tienda cuesta "desde" o más, lleva "monto";
  // si cuesta menos, lleva "montoBarato". El cliente no la ve como cargo aparte.
  gestion: { ciudades: ["Ciudad del Este"], monto: 35000, desde: 150000, montoBarato: 15000 },

  // Decoración "no muy cara": solo productos cuyo costo está entre estos montos (guaraníes).
  costoMinimo: 8000,
  costoMaximo: 250000,

  // Muebles chicos (mesitas, banquetas, repisas, zapateros) sí entran, siempre que midan menos de 1 metro.
  // Solo paquetes chicos: se ocultan los productos con estas palabras o con medidas de 1 metro o más.
  productosGrandes: "mesa de (comedor|jard[ií]n|exterior|cocina)|juego de comedor|silla|sill[oó]n|sof[aá]|rack|biombo|ropero|placard|c[oó]moda|escritorio|cama |cortina|colch|edred[oó]n|s[aá]bana|espejo de pie|[aá]rbol de navidad|pino de navidad|inflable|pesebre grande",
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
