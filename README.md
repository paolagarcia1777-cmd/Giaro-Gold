# Giaro Gold · Catálogo web con pedidos por WhatsApp

**Stack:** sitio estático en HTML/CSS/JS, generado con scripts de Node.js. No usa base de datos ni servidor: carga muy rápido en el celular, se publica gratis en Cloudflare Pages y no hay nada que mantener.
Los datos viven en archivos JSON. Los scripts sacan los productos del catálogo de Canva y del mayorista, aplican la regla de precios y construyen el sitio en `dist/`.

## Estructura

```
config/
  negocio.json        ← marca, WhatsApp, ciudades, tiempos de entrega, dominio
  precios.json        ← PRIVADO · margen, envío y redondeo de la regla de precios
  privado.json        ← PRIVADO · dirección de la tienda del mayorista y datos que nunca se publican
data/
  fuente/tejidos.json     lo que se sacó del PDF de Canva
  fuente/mayorista.json   PRIVADO · lo que se sacó de la tienda del mayorista (con costo y URL de origen)
  ajustes.json            tus correcciones manuales (destacados, ocultar, renombrar…)
  productos.json          PRIVADO · todo unido, con precio_base y precio_venta
  reporte.md              PRIVADO · lo que hay que revisar
fuentes/catalogo-giaro-gold.pdf   el catálogo de Canva
fuentes/logo-giaro-gold.png       tu logo (encabezado, pie, favicon e imagen para compartir)
public/               imágenes optimizadas (webp)
  img/fotos/           tus fotos nuevas de tejidos (no se borran al volver a extraer el PDF)
fuentes/fotos-originales/  las fotos tal como las mandaste, antes de encuadrarlas
src/                  estilos.css y app.js del sitio; navidad.css y navidad.js son la decoración de Navidad
scripts/
  extraer-catalogo.mjs    PDF → tejidos.json + fotos
  extraer-mayorista.mjs   tienda del mayorista → mayorista.json + fotos
  precios.mjs             regla de precios (función configurable)
  precios.test.mjs        pruebas de la regla
  generar-json.mjs        une todo → data/productos.json
  imagenes.mjs            deja todas las fotos en 4:5 con la joya centrada (caché en .cache/)
  marca.mjs               recorta el logo y le quita el fondo
  construir.mjs           genera el sitio en dist/ (sin costos)
  servidor.mjs            servidor local
dist/                 el sitio listo para publicar (se genera, no se edita; sí se sube a GitHub)
```

### Archivos privados (no se suben a GitHub)

Los archivos marcados PRIVADO están en `.gitignore`: se quedan **solo en tu computador**, porque tienen tus costos, tu margen o los datos del mayorista. Haz una copia de ellos aparte (por ejemplo en tu OneDrive), porque GitHub no los guarda. Sin ellos no se pueden recalcular los precios, pero el sitio publicado (`dist/`) no los necesita.

## Comandos (en la carpeta del proyecto)

```bash
npm install                 # una sola vez
npm run dev                 # construye y abre http://localhost:3000
npm run actualizar-precios  # vuelve a leer al mayorista, recalcula precios y reconstruye
npm run datos               # todo desde cero (PDF + mayorista + precios + sitio)
npm test                    # pruebas de la regla de precios
npm run publicar -- "mensaje"   # construye, revisa y sube a GitHub (Cloudflare publica solo)
```

- **Cambió tu catálogo de Canva:** exporta el PDF, guárdalo como `fuentes/catalogo-giaro-gold.pdf` y corre `npm run datos`.
- **Cambió el margen o el envío:** edita `config/precios.json` (privado) y corre `npm run precios && npm run construir`.
- **Cambiar los productos destacados, ocultar uno o corregir un nombre:** edita `data/ajustes.json` y corre `npm run precios && npm run construir`.
- **Quitar una categoría completa:** en `data/ajustes.json` → `ocultar_categorias` agrega, por ejemplo, `"Joyas · Rosarios"`. Para que vuelva, bórrala de la lista. Luego corre `npm run precios && npm run construir`.
- **Poner a mano el precio final de una joya del mayorista:** en `data/ajustes.json` → `productos` pon, por ejemplo, `"EN-110180": { "precio_venta": 45000 }`. Ese precio reemplaza la regla y se mantiene aunque vuelvas a leer al mayorista. Para volver a la regla, borra esa línea. Luego corre `npm run precios && npm run construir`.
- **Publicar una joya que el mayorista muestra sin precio:** en `data/ajustes.json` → `productos` pon `"EN-24506003": { "a_consultar": true }` y sale con "Precio a consultar". Cuando tengas el precio, cámbialo por `{ "precio_venta": 85000 }`.
- **Cambiar la foto o el nombre de un tejido:** copia la foto en `public/img/fotos/` y en `data/ajustes.json` → `productos` pon, por ejemplo, `"GG-074": { "nombre": "Pulsera corazón vacío", "imagenes": ["img/fotos/GG-074-pulsera-corazon-vacio.jpg"] }`. Para quitar una joya del sitio, agrega su referencia a `ocultar`. Luego corre `npm run precios && npm run construir`.
- **Corregir el encuadre de una foto de tejido:** las fotos de los tejidos se recortan solas centrando la joya (se busca por sus cuentas doradas). Si alguna queda mal, en `data/ajustes.json` → `encuadre` pon dónde está la joya y cuánto acercar, por ejemplo `"GG-005": { "x": 0.6, "y": 0.5, "zoom": 1.2 }`, y corre `npm run construir`.
- **Foto nueva donde la joya queda muy arriba o muy abajo:** guarda la original en `fuentes/fotos-originales/` y corre `node scripts/encuadrar-foto.mjs <original> public/img/fotos/<nombre>.jpg <fila-del-centro-de-la-joya>`. La deja en 4:5 con la joya centrada, alargando el fondo difuminado por el lado que falta (así se hicieron GG-076 y GG-077). Después asígnala en `productos` como arriba.
- **Cambiar las fotos del inicio:** en `data/ajustes.json` → `portada.carrusel` van las joyas que se deslizan al comienzo del inicio (en ese orden), y en `portada.categorias` la joya de cada círculo de categoría (por ejemplo `"Tejidos · Pulseras": "GG-058"`).
- **Decoración de Navidad** (gorrito en el logo del encabezado en todas las páginas; en el inicio, saludo, esferas en Arma tu pulsera, cajas de regalo al final y copos de nieve): en `data/ajustes.json` → `navidad`. `hasta` es el último día en que se ve y después se quita sola, sin hacer nada. Para quitarla antes pon `"activa": false`, y para el próximo año cambia la fecha. Luego corre `npm run construir`.
- **Cambiar lo que se puede elegir en Arma tu pulsera** (se agotó un hilo, llegó un herraje, cambió un precio): edita `data/ajustes.json` → `arma_tu_pulsera.listas` y corre `npm run construir`. En Herraje el número es el precio. La foto de cada opción está en `public/img/opciones/` con el nombre `lista-grupo-opcion.webp` (por ejemplo `hilo-chino-1-0-mm-rojo.webp` o `herraje-santos-guadalupe.webp`): para una opción nueva, guarda ahí su foto con ese nombre. Sin foto se muestra un círculo de color. Las fotos actuales se sacaron del catálogo con `node scripts/extraer-opciones.mjs`, que vuelve a crear toda la carpeta.
- **Cambiar el logo:** reemplaza `fuentes/logo-giaro-gold.png` (fondo liso) y corre `npm run construir`.

## Páginas

- `/` Inicio: carrusel de fotos que se desliza, las categorías (Tejidos y Joyas mezcladas), Arma tu pulsera y qué es el oro laminado 18k.
- `/tejidos/` (tus tejidos) y `/joyas/` (las del mayorista, por encargo): las dos colecciones, separadas, con filtro de precio y orden.
- `/tejidos/pulseras/`, `/joyas/dijes/`… Una página propia para cada categoría.
- `/catalogo/` Resultados del buscador (la lupa del encabezado), separados por colección.
- `/arma-tu-pulsera/` La foto de cada hilo, balín, neopreno y herraje en recuadros: el cliente toca los que quiere (puede marcar varios), elige la talla, escribe algún detalle si quiere, elige su ciudad y se abre WhatsApp con todo en un solo mensaje. Las tallas salen de la tabla del catálogo (XS 12 cm … XL 20 cm); se cambian en `scripts/construir.mjs` → `TALLAS`.
- `/producto/...` Una ficha por joya, con una **nota opcional** (talla, color, balín…) que va en el mensaje de WhatsApp y en el pedido; la misma joya con notas distintas queda en líneas separadas del pedido. Los anillos, pulseras y sets de los Tejidos tienen el enlace **¿Cuál es mi talla?** con las tablas del catálogo (página 62); están en `scripts/construir.mjs` → `TALLAS` y `TALLAS_ANILLO`, y los ejemplos de la nota en `PISTA_NOTA`. También están Cómo comprar, Envíos y garantía, y Contacto.

## Fotos

`construir` prepara cada foto en formato 4:5, el mismo para todo el sitio:
- Si la joya está sobre un fondo liso, se recorta el sobrante y se centra con un margen parejo.
- Si la foto es cuadrada, se recorta un poco por los lados, centrando la joya.
- Si es muy alargada, se muestra completa sobre un fondo suave.

La primera vez tarda alrededor de un minuto; después usa la caché guardada en `.cache/`.

## Regla de precios (colección "Joyas", del mayorista)

`precio_venta = (precio_mayorista × (1 + margen)) + envío`, redondeado hacia arriba al múltiplo de `redondeo`. Los tres valores están en `config/precios.json` (privado).
El costo y la URL del mayorista **nunca** se publican. `construir.mjs` solo copia una lista blanca de campos, y al final revisa que nada de `dist/` contenga costos ni los datos de `config/privado.json`. Si encuentra algo, se detiene.

## Subir cambios a GitHub (y publicarlos)

El repositorio es https://github.com/paolagarcia1777-cmd/Giaro-Gold. Después de cualquier cambio, revisa en `npm run dev` y luego:

```bash
npm run publicar -- "Describe aquí lo que cambiaste"
```

Ese atajo (`scripts/publicar.mjs`) aplica tus ajustes, revisa la regla de precios, construye `dist/`, comprueba que no se suba ningún archivo privado ni dato del mayorista, guarda el cambio y lo sube. Cloudflare lo publica en 1–2 minutos. Si algo falla, no sube nada.
- Sin mensaje (`npm run publicar`) usa uno con la fecha.
- `npm run publicar -- --prueba` hace todo menos subir y te muestra qué archivos se subirían.
- Para traer precios nuevos del mayorista, corre antes `npm run actualizar-precios`.

A mano sería: `npm run precios`, `npm run construir`, `git add -A`, `git commit -m "…"` y `git push`.

## Publicar en Cloudflare Pages (gratis, sin límite de visitas)

**Una sola vez:**
1. Crea una cuenta en https://dash.cloudflare.com (gratis).
2. *Workers & Pages → Create → Pages → Connect to Git* → autoriza GitHub y elige el repositorio **Giaro-Gold**.
3. Configuración:
   - *Production branch:* `main`
   - *Framework preset:* None
   - *Build command:* déjalo **vacío** (el sitio ya va construido en `dist/`)
   - *Build output directory:* `dist`
   - En *Environment variables* agrega `SKIP_DEPENDENCY_INSTALL` = `1` (así no instala nada que no necesita).
4. *Save and Deploy*. En uno o dos minutos queda en `https://giaro-gold.pages.dev` (o un nombre parecido).

**Después:** cada `git push` publica la nueva versión sola. Las reglas de caché van en `dist/_headers` (las genera `construir`).

**Conectar tu dominio (por ejemplo giarogold.com):**
1. En el proyecto de Pages → *Custom domains → Set up a custom domain* → escribe tu dominio.
2. Lo más fácil es que tu dominio use los *nameservers* de Cloudflare (Cloudflare te dice cuáles; se cambian en GoDaddy, Hostinger, etc.). Así Cloudflare crea los registros y el HTTPS solo.
   Si solo quieres `www.giarogold.com` sin mover los nameservers, crea en tu proveedor un `CNAME` de `www` → `giaro-gold.pages.dev`.
3. Pon tu dominio en `config/negocio.json` → `url_sitio`, corre `npm run construir` y sube el cambio. Así quedan bien los enlaces y las vistas previas al compartir.

**Alternativa (Netlify):** arrastra la carpeta `dist` a https://app.netlify.com/drop. Ojo: el plan gratis de Netlify para cuentas nuevas funciona con créditos y pausa el sitio si se acaban en el mes.
