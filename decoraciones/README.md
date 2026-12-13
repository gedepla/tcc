# Decora Store

Tienda online de decoración barata, con el mismo método que TCC, pero aparte:
otra marca, **otra cuenta de Cloudflare** (para no sobrecargar la de TCC) y su propia carpeta.
No toca nada de TCC: todo está en la carpeta `decoraciones/` de la rama `decoraciones`.

- **WhatsApp de pedidos:** 0994 508 100 (se cambia en `src/config.js`, línea `whatsapp`).
- **Un solo Worker** (`decora-store`): la tienda (`publico/index.html`) y el motor de precios (`src/`).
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

---

## Cómo subirla a la cuenta nueva de Cloudflare (desde la computadora, unos 10 minutos)

Todo se hace en el navegador, en **dash.cloudflare.com**, con la sesión iniciada en la **cuenta nueva** (no la de TCC).
Arriba a la izquierda se ve el nombre de la cuenta: fijate que sea la nueva antes de empezar.

### Paso 1. Crear la base de datos del catálogo
1. Menú de la izquierda: **Storage & Databases → Workers KV** (en español: "Almacenamiento y bases de datos → KV").
2. Botón **Create** (Crear). Nombre: `CATALOGO`. Crear.
3. Copiá el **ID** que aparece al lado de `CATALOGO` (una tira larga de letras y números).
4. Mandame ese ID por el chat y yo lo pongo en el archivo `wrangler.toml` de la rama.
   (Si lo querés hacer vos: en GitHub abrí `decoraciones/wrangler.toml` en la rama `decoraciones`, tocá el lápiz,
   reemplazá `PEGAR_ID_DEL_KV` por el ID y guardá con "Commit changes".)

### Paso 2. Conectar el repositorio
1. Menú de la izquierda: **Compute (Workers) → Workers & Pages**. Botón **Create** → pestaña **Workers** → **Import a repository**.
2. Si pide conectar GitHub, elegí la cuenta `gedepla` y dale acceso al repositorio `tcc`.
3. Elegí el repositorio **tcc** y completá:
   - **Project name:** `decora-store`
   - **Production branch:** `decoraciones`
   - **Root directory** (en "Advanced settings" / "Configuración avanzada"): `decoraciones`
   - **Build command:** dejarlo vacío
   - **Deploy command:** `npx wrangler deploy`
4. **Save and Deploy**. En 1 o 2 minutos queda publicada en `decora-store.<tu-subdominio>.workers.dev`.

> Importante: el paso 1 tiene que estar hecho antes (con el ID ya puesto en `wrangler.toml`), si no la publicación falla.

### Paso 3. Poner la clave del panel
1. Entrá al Worker **decora-store** → **Settings** (Configuración) → **Variables and Secrets**.
2. **Add** → tipo **Secret**. Nombre: `CLAVE`. Valor: una clave que inventes (no la compartas con nadie, tampoco conmigo).
3. Guardar (**Deploy**).

### Paso 4. Primera lectura de precios
1. Abrí en el navegador: `https://decora-store.<tu-subdominio>.workers.dev/admin/actualizar?clave=TU_CLAVE`
   (tarda hasta un minuto; después corre solo cada 10 minutos).
2. Abrí `.../admin/reporte?clave=TU_CLAVE` y fijate cuántos productos quedaron visibles por proveedor.
   Pasame lo que dice la tabla de arriba (sin la clave) y yo ajusto lo que haga falta.
3. La tienda queda en `https://decora-store.<tu-subdominio>.workers.dev/`.

### Si la cuenta nueva tiene plan gratis
Funciona igual. Si en el reporte aparecen errores de "límite" o "subrequests", bajamos `paginasPorCorrida` en `src/config.js` de 40 a 25.

---

## Panel (con la clave)
- `/admin/reporte?clave=…`: qué se leyó, costo, precio, ganancia y por qué se oculta cada producto.
- `/admin/compras?clave=…`: pegás el pedido de WhatsApp y te dice qué comprar, en qué tienda y con el link.
- `/admin/actualizar?clave=…`: corre el motor ahora.

## Probar sin internet
`node test/prueba.mjs`
