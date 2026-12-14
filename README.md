# Evhtian · Tienda online

Sitio de Evhtian, ambos médicos para mujer. Hecho con [Astro](https://astro.build): las páginas son estáticas y unas pocas funciones de Vercel (`src/pages/api/`) hacen lo que necesita un servidor: cotizar el envío con Andreani, cobrar con Mercado Pago y calcular el stock. No hay base de datos: los pedidos quedan en la cuenta de Mercado Pago. Cada página envía un solo archivo JavaScript chico y las fuentes se sirven desde el propio sitio.

## Cómo funciona la compra

1. La clienta elige modelo, color y talle y lo agrega al carrito. El carrito queda guardado en su navegador.
2. En el carrito elige cómo pagar. **Mercado Pago** (la primera opción, cuando está activado) la lleva a `/pagar/`: completa sus datos y el envío (Andreani a domicilio o a sucursal) y paga en Mercado Pago con tarjeta, dinero en cuenta o efectivo en Rapipago y Pago Fácil. Vuelve a `/pedido/` con la confirmación. Ver «Pago online (Mercado Pago)».
3. Con transferencia, efectivo en Tigre o cuotas con GOcuotas, el botón «Enviar pedido por WhatsApp» abre WhatsApp con el pedido completo ya escrito: ambos, total, forma de pago, nombre y localidad.

## Páginas

- `/`: presentación de la marca, los dos modelos (tarjetas que llevan a su página), la tela, pagos, envíos, asesor de talle y preguntas frecuentes.
- `/ambos/essential/` y `/ambos/terra/`: página de cada modelo con galería, selector de color y talle, carrito, cotizador de envío, detalle de chaqueta y pantalón, guía de talles y la sección de la tela (en ese orden). Aceptan `?color=bordo&talle=S` para abrir con una opción ya elegida.
- `/pagar/`: datos de la clienta, envío y botón de pago con Mercado Pago. No aparece en Google.
- `/pedido/`: a donde vuelve la clienta desde Mercado Pago: pago aprobado, pendiente (con el cupón de Rapipago o Pago Fácil) o rechazado (con el motivo y para reintentar).
- `/pedidos/`: **para la dueña**, con contraseña. Stock al día y pedidos pagados por la web con todo lo necesario para despachar: qué ambos, nombre, DNI, WhatsApp (con link para escribirle), email, dirección o sucursal y cuánto deja Mercado Pago. No aparece en Google.

## La tela

Sección `#tela` (inicio y páginas de modelo): bengalina elastizada contada con cuatro situaciones de la jornada (agacharse, estirarse, la textura y el final de la guardia). Los textos están en `fabric` dentro de `src/data/catalog.ts` y las fotos (generadas con IA) en `src/assets/fabric/`.

> **Al reemplazar una foto**, conviene guardarla con un nombre nuevo y actualizar el nombre en `catalog.ts` (campo `image`). Si se pisa el archivo con el mismo nombre, el servidor de desarrollo y el navegador pueden seguir mostrando la versión vieja guardada en caché. En el sitio publicado no pasa, porque cada compilación genera nombres nuevos.

## Uso local

Requiere Node 22.12 o superior.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

```bash
npm run preview
```

`dev` sirve el sitio en http://localhost:4321 con recarga automática. `build` genera la versión final en `dist/` y `preview` la sirve tal cual se publicará.

## Qué editar antes de publicar

Todo lo que cambia está en dos archivos:

| Archivo | Qué tiene |
|---|---|
| `src/config/site.ts` | Precio, promo (mínimo de ambos y %), **número de WhatsApp**, medios de pago y zona de efectivo (`cashZone`) |
| `src/data/catalog.ts` | Modelos Essential y Terra (descripción y características), tela (bengalina), colores, talles, tabla de medidas y **stock** |

Pendientes marcados con `TODO` en el código:

- [x] **Número de WhatsApp** (`site.ts` → `contact.whatsapp`): `5491160433866`.
- [x] **Instagram** (`site.ts` → `contact.instagram`): `evhtian.medicalwear`, enlazado en header, menú móvil y footer.
- [ ] **Promo**: confirmar si arranca en 3 o en 4 ambos (`promo.minItems`; hoy 4).
- [ ] **Tabla de medidas** (opcional): si completás `sizeChart` en `catalog.ts`, aparece sola una sección de talles con la tabla y el link «Guía de talles» en cada modelo. Mientras tanto, la consulta de talle va por WhatsApp.
- [ ] **Fotos de producto**: mientras no haya fotos, el sitio muestra ilustraciones dibujadas a partir de las fotos de referencia. Para pasar a fotos, copiá los archivos en `src/assets/products/` con los nombres que indica `src/assets/products/LEEME.md` (por ejemplo `essential-bordo.jpg`). Cada modelo pasa a fotos solo cuando tiene sus 5 colores. Se optimizan solas al compilar (AVIF/WebP en varios tamaños) y también se usan como miniaturas en el carrito.
- [ ] **Meta Ads** (`site.ts` → `meta`): `pixelId` (ID numérico del Pixel) y `domainVerification` (código de la etiqueta meta para verificar el dominio). Vacíos, no se carga nada de Meta. Con el Pixel cargado se envían PageView, ViewContent (ficha), AddToCart, InitiateCheckout (enviar pedido o abrir `/pagar/`), AddPaymentInfo (ir a pagar), Purchase (pago aprobado, desde `/pedido/` y desde el servidor) y Contact (cualquier link a WhatsApp), con los mismos SKU (`essential-bordo`, `terra-marino`…) que los datos estructurados, para armar el catálogo de Meta.
- **Promos** (`site.ts` → `sale`): en `null` no hay promo y el sitio muestra solo el precio de lista (`listPrice`). Para activar una, completar precio, nombre, `until` y `endsOn` (AAAA-MM-DD, lo que Google y Meta leen como vencimiento del precio). Al terminar, volver a `null`.
- **Cuotas** (`site.ts` → `installments`): 3 cuotas sin interés con débito vía GOcuotas. El valor de cada cuota se calcula solo (precio vigente ÷ 3). Si pasan a tener recargo, sacar «sin interés» y mostrar el total en cuotas.
- El dominio por defecto es `https://evhtian.com.ar`. Si publicás en otro, definí `SITE_URL`.

## Stock

`stock` en `src/data/catalog.ts`: cuántos ambos había de cada color en cada modelo el día `stockCountedAt`, sumando todos los talles (3 en cada uno al 14/12/2026). La ficha muestra «En stock: 3 disponibles en Bordó», las tarjetas «En stock en los 5 colores». El carrito no deja sumar más de lo que hay. En 0, ese color aparece «Sin stock» y no se puede agregar.

Con Mercado Pago activado, **el stock baja solo**: `/api/stock/` resta lo vendido por la web desde `stockCountedAt` (pagos aprobados, y los pendientes de Rapipago o Pago Fácil hasta que vence el cupón). La ficha, las tarjetas y el carrito lo leen al abrir, y `/api/pago/` lo vuelve a revisar antes de cobrar. Lo que se vende **por WhatsApp** (transferencia, efectivo, GOcuotas) **no** se descuenta solo: cuando pase, contá lo que queda, actualizá `stock` y `stockCountedAt` con la fecha y hora del conteo, y publicá. `/pedidos/` muestra el stock calculado; si un color da negativo (dos clientas pagaron el último a la vez), dice «vendido de más».

Sin Mercado Pago activado, el stock es el número fijo de `catalog.ts` y hay que bajarlo a mano.

## Cotizador de envíos (Andreani)

La ficha de cada modelo, la sección de envíos y el pedido tienen un cotizador por código postal. La función `/api/envio/` (`src/pages/api/envio.ts` y `src/lib/andreani.ts`) le pide la tarifa a la API oficial de Andreani (`GET https://apis.andreani.com/v1/tarifas`). Lo pide para 30 × 25 × 5 cm y 600 g por ambo, con seguro por el precio. En el pedido, la clienta elige domicilio o sucursal, el envío se suma al total y va en el mensaje de WhatsApp.

Necesita los datos de la cuenta Andreani de la tienda, cargados en Vercel → Settings → Environment Variables (y después volver a publicar):

| Variable | Qué es |
|---|---|
| `ANDREANI_CLIENTE` | Número de cliente (por ejemplo `CL0001234`) |
| `ANDREANI_CONTRATO_DOMICILIO` | Contrato del envío a domicilio |
| `ANDREANI_CONTRATO_SUCURSAL` | Contrato del envío a sucursal (opcional) |
| `ANDREANI_SUCURSAL_ORIGEN` | Sucursal de despacho, solo si el contrato no la trae (opcional) |

Ya están cargados en Vercel (14/12/2026) con la cuenta PyME de la tienda: contrato «estándar» para domicilio y «sucursal» para sucursal. La cuenta también tiene «llega hoy» y «bigger», que no se usan. Para verlo en tu computadora (`npm run dev`), las mismas variables tienen que estar en `.env.local`. Ese archivo no se sube a GitHub. `vercel env pull` las trae solas, porque también están cargadas para *development*. Las cuentas PyME no muestran estos números en pantalla: salen del login de la integración WooCommerce. En andreani.com → Integraciones → WooCommerce se genera el *Credential ID*. Con ese ID, `POST https://woocommerce-api-acom.andreani.com/api/v1/Login` con el encabezado `Authorization: <Credential ID>` devuelve `cl` (cliente) y `contratos`. El Credential ID no se guarda en ningún lado: la web no lo usa. **Sin cliente y al menos un contrato, el cotizador no aparece** y el envío se sigue cotizando por WhatsApp como antes. Cada cotización queda 6 horas en la CDN de Vercel, así Andreani recibe pocas consultas. Si un código postal no tiene tarifa, la web ofrece consultar por WhatsApp. El motivo exacto queda en los logs de Vercel.

## Pago online (Mercado Pago)

Checkout Pro de Mercado Pago, sin SDK: `src/lib/mercadopago.ts` habla con la API (`api.mercadopago.com`) con el Access Token de la cuenta.

1. `/pagar/` manda el pedido a `/api/pago/` (`src/pages/api/pago.ts`). Ahí se valida todo de nuevo (`src/lib/orders.ts`): los precios salen de `site.ts` (nunca de lo que manda el navegador), el envío se vuelve a cotizar con Andreani, la sucursal se verifica y se revisa el stock. Si está todo bien, se crea el cobro (una «preferencia») con un número de pedido `EVH-XXXXX` y la clienta pasa a Mercado Pago.
2. Mercado Pago la devuelve a `/pedido/`, que consulta el estado en `/api/pedido/` (solo con el número de pago y el de pedido juntos, y sin datos personales).
3. Mercado Pago avisa cada cambio de pago a `/api/mp/` (webhook). La dirección viaja en cada cobro: no hay que configurar nada en el panel. Con el pago aprobado, se manda la compra (Purchase) a la API de Conversiones de Meta con el mismo ID que el Pixel de `/pedido/`, para que Meta la cuente una vez.

Los datos del pedido (ambos, envío, clienta) viajan dentro del cobro, en `metadata`: la «base de datos» es la cuenta de Mercado Pago. Cada pago también se ve en la app de Mercado Pago, con el número `EVH-XXXXX` como referencia.

**Variables de entorno** (Vercel → Settings → Environment Variables, después volver a publicar):

| Variable | Qué es |
|---|---|
| `MP_ACCESS_TOKEN` | Access Token **de producción** de la aplicación de Mercado Pago (empieza con `APP_USR-`). Con él se cobra y se devuelve plata: nunca va en el código ni en el chat |
| `PEDIDOS_CLAVE` | Contraseña de `/pedidos/` (12 caracteres o más) |

**La entrega en mano en Tigre no se ofrece en el pago online hasta que tenga un costo: se pone en `src/config/shipping.ts` → `tigre.handDeliveryOnline` (pesos, o `0` si es sin costo). Mientras está en `null`, a los códigos postales de Tigre `/pagar/` les ofrece Andreani y un link para pedir la entrega en mano por WhatsApp.

Sin `MP_ACCESS_TOKEN` todo sigue como antes**: no aparecen `/pagar/` ni el botón, el carrito cierra por WhatsApp y el stock es el número fijo. Para activarlo:

1. En [mercadopago.com.ar/developers](https://www.mercadopago.com.ar/developers/panel/app) → «Crear aplicación» → tipo «Pagos online», producto «Checkout Pro». En la aplicación, «Credenciales de producción» → copiá el *Access Token*.
2. Cargá `MP_ACCESS_TOKEN` y `PEDIDOS_CLAVE` en Vercel, entorno *Production* (y *Preview* si querés probar en las vistas previas).
3. Volvé a publicar (push a `main`).
4. Probá una compra real chica (o con las credenciales de prueba de la aplicación y la tarjeta de prueba con titular `APRO`) y fijate que aparezca en `/pedidos/`.

En desarrollo (`npm run dev`) las direcciones de vuelta y el webhook no se mandan, porque Mercado Pago pide `https`: la clienta vuelve con el botón «Volver al sitio».

## SEO

- Título, descripción, canonical, Open Graph y etiquetas `product:*` de Meta en cada página (`src/layouts/Base.astro`). Las fichas usan la foto del producto como imagen al compartir.
- Datos estructurados schema.org en JSON-LD (`src/lib/seo.ts`): negocio (OnlineStore), sitio, política de cambios, lista de modelos y preguntas frecuentes en el inicio; ProductGroup con una variante por color (foto, SKU, precio, precio tachado y vencimiento de la promo) y migas de pan en cada ficha.
- `sitemap.xml` (con las fotos de cada color) y `robots.txt` se generan solos al compilar, con la URL de `SITE_URL`.
- Una sola URL por página: todas terminan en `/` y Vercel redirige la versión sin barra.

## Publicar

En Vercel, conectado a GitHub: cada push a `main` publica. Las funciones de `src/pages/api/` (Andreani, Mercado Pago, stock) necesitan Vercel o un hosting con funciones equivalentes.

- Comando de build: `npm run build`
- Variables de entorno: `SITE_URL` (por defecto `https://evhtian.com.ar`), las de Andreani, Mercado Pago y `META_CAPI_TOKEN` (ver cada sección)

Los encabezados de seguridad vienen configurados en `vercel.json` (Vercel). Si algún día se publica en Netlify o Cloudflare Pages, hay que copiar esas mismas cabeceras a su archivo `_headers`.

## Seguridad y rendimiento

- **Content-Security-Policy estricta** generada por Astro en cada página: solo se ejecutan los scripts propios (con hash), sin scripts ni estilos externos.
- Encabezados: `X-Frame-Options: DENY`, `frame-ancestors 'none'`, HSTS, `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- Sin servicios de terceros mientras el Pixel de Meta esté vacío. Si se configura, la CSP habilita solo `connect.facebook.net` y `www.facebook.com`. Desde el navegador nunca se mandan a Meta datos del pedido. Solo la compra pagada con Mercado Pago se informa desde el servidor a la API de Conversiones, con email, teléfono y nombre cifrados (SHA-256), como pide Meta.
- Los pagos: la tarjeta se carga en Mercado Pago, nunca en este sitio. Los precios y el envío se calculan en el servidor. Los avisos de Mercado Pago no se creen: se consulta el pago con el Access Token. `/pedidos/` compara la contraseña en tiempo constante y espera antes de responder un error.
- Los textos se insertan con `textContent` (nunca `innerHTML` con datos), así no hay riesgo de inyección.
- Dependencias con versión fija (`.npmrc` → `save-exact`). `npm audit` reporta un aviso de `picomatch` que solo se usa al compilar. No llega al sitio publicado y todavía no tiene versión corregida.
- Tipografía Montserrat autohospedada (woff2 variable, `font-display: swap`); logo como máscaras WebP de 17 KB y 5 KB. Página principal: unos 14 KB comprimida.

## Marca

- `brand/evhtian-logo-original.png`: logo original.
- `node scripts/brand-assets.mjs`: regenera desde el original las máscaras del logo, los íconos, el favicon y la imagen para redes (`public/og.png`).
