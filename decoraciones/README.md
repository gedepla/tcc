# Decoraciones

Tienda online de decoración barata, con el mismo método que TCC, pero aparte:
otra marca, otra cuenta de Cloudflare y su propia carpeta. No toca nada de TCC.

- **Un solo Worker** (`decoraciones`): la tienda (`publico/index.html`) y el motor de precios (`src/`).
- **Proveedores** (`src/proveedores.js`): Casa Americana, Shopping China y Hogar Center (Ciudad del Este) y Casa Paraná (Asunción).
  Solo tiendas que publican el precio en su web: se compra a precio de público.
- **Se actualiza solo**: cada 10 minutos lee hasta 40 páginas de proveedores (las más viejas primero).
  Todo el catálogo se vuelve a leer en mucho menos de 6 horas. Si una página no se puede leer en 12 horas, sus productos se ocultan.
- **Precio** (`src/config.js`): costo + 20 % de ganancia como mínimo (30 % en lo de menos de Gs. 50.000) + IVA 10 %, redondeado hacia arriba a ...900.
- **Filtros**: solo decoración "no muy cara" (costo entre Gs. 8.000 y 250.000), con stock, con foto y que entre en un paquete chico
  (nada de muebles, alfombras, árboles de Navidad ni cosas de 1 metro o más). Si un costo sube más de 20 % de golpe, el producto se oculta.
- **El cliente nunca ve al proveedor**: la tienda muestra un código propio (D…), el nombre sin códigos de la tienda, el precio y
  la foto servida desde la propia tienda (`/foto/D…`). Costos, proveedores y links quedan solo en el panel.
- **Pedido**: botón "Pedir ya" (directo a WhatsApp) o carrito con "+"; ubicación opcional; se cierra por WhatsApp.

## Panel (con la clave)
- `/admin/reporte?clave=…`: qué se leyó, costo, precio, ganancia y por qué se oculta cada producto.
- `/admin/compras?clave=…`: pegás el pedido de WhatsApp y te dice qué comprar, en qué tienda y con el link.
- `/admin/actualizar?clave=…`: corre el motor ahora.

## Subirla a la cuenta de Cloudflare de Decoraciones
1. En esa cuenta: Workers y Pages → Crear → Importar un repositorio → `gedepla/tcc`, rama `decoraciones`, carpeta raíz `decoraciones`.
2. Crear la base: Workers KV → Crear `CATALOGO`, y pegar su id en `wrangler.toml` (donde dice `PEGAR_ID_DEL_KV`).
3. En el Worker → Configuración → Variables: agregar el secreto `CLAVE` (la clave del panel).
4. Abrir `/admin/actualizar?clave=…` una vez para la primera lectura (o esperar 10 minutos).

## Probar sin internet
`node test/prueba.mjs`
