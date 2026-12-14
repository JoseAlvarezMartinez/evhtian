// @ts-check
import { defineConfig, envField } from 'astro/config';
import vercel from '@astrojs/vercel';
import { site as store } from './src/config/site.ts';

// URL pública del sitio (canonical, Open Graph, sitemap). Se puede cambiar con SITE_URL al desplegar.
const site = process.env.SITE_URL ?? 'https://evhtian.com.ar';

// Con un Pixel de Meta configurado, la CSP habilita solo los dominios que usa el Pixel.
const pixel = Boolean(store.meta.pixelId);
const meta = pixel ? ' https://www.facebook.com https://connect.facebook.net' : '';

export default defineConfig({
  site,
  // Todas las páginas siguen siendo estáticas. El adapter solo agrega las funciones de src/pages/api/ (API de
  // Conversiones de Meta, cotizador de Andreani y cobro con Mercado Pago), marcadas con `prerender = false`.
  output: 'static',
  adapter: vercel({ maxDuration: 10 }),
  // Una sola URL por página (/ambos/essential/): evita contenido duplicado. Vercel redirige la versión sin barra.
  trailingSlash: 'always',
  compressHTML: true,
  build: {
    format: 'directory',
    // Todo el CSS va en archivos propios: compatible con una CSP estricta.
    inlineStylesheets: 'never',
  },
  security: {
    // Astro genera la Content-Security-Policy con hashes de cada script/estilo propio.
    csp: {
      directives: [
        "default-src 'self'",
        `img-src 'self' data:${meta}`,
        "font-src 'self'",
        `connect-src 'self'${meta}`,
        "object-src 'none'",
        "base-uri 'self'",
        // El Pixel a veces manda los eventos con un formulario oculto dentro de un iframe a facebook.com/tr.
        `form-action 'self'${pixel ? ' https://www.facebook.com' : ''}`,
        ...(pixel ? ['frame-src https://www.facebook.com'] : []),
        'upgrade-insecure-requests',
      ],
      ...(pixel && { scriptDirective: { resources: ["'self'", 'https://connect.facebook.net'] } }),
    },
  },
  // Cuenta de Andreani para el cotizador de envíos (src/lib/andreani.ts). Se cargan en Vercel → Settings →
  // Environment Variables. Sin cliente y al menos un contrato, el cotizador no aparece y el envío se cotiza por WhatsApp.
  env: {
    schema: {
      ANDREANI_CLIENTE: envField.string({ context: 'server', access: 'secret', optional: true }),
      ANDREANI_CONTRATO_DOMICILIO: envField.string({ context: 'server', access: 'secret', optional: true }),
      ANDREANI_CONTRATO_SUCURSAL: envField.string({ context: 'server', access: 'secret', optional: true }),
      ANDREANI_SUCURSAL_ORIGEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Cobro online con Mercado Pago (src/lib/mercadopago.ts). Sin MP_ACCESS_TOKEN, la web sigue con el pedido por
      // WhatsApp. PEDIDOS_CLAVE es la contraseña de /pedidos/. MP_API_BASE solo sirve para probar con un Mercado Pago simulado.
      MP_ACCESS_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      PEDIDOS_CLAVE: envField.string({ context: 'server', access: 'secret', optional: true }),
      MP_API_BASE: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
  markdown: { syntaxHighlight: false },
  devToolbar: { enabled: false },
});
