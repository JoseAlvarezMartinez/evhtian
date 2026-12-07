/**
 * Datos del negocio. Todo lo que cambie (precio, promo, contacto) se edita acá.
 * Los campos marcados con TODO son provisorios y deben confirmarse antes de publicar.
 */
export const formatARS = (n: number) => '$' + Math.round(n).toLocaleString('es-AR');

/** Precio de lista de cada ambo (chaqueta + pantalón), en pesos argentinos. Es el que se cobra cuando no hay promo. */
const listPrice = 98700;

export interface Sale {
  /** Precio de cada ambo durante la promo. */
  price: number;
  /** Nombre de la promo: «Black Friday y Cyber Monday». */
  name: string;
  /** El nombre dentro de una frase: «Ahorrás con {phrase}», «a $65.000 con {phrase}». */
  phrase: string;
  /** Hasta cuándo dura, tal como se lee en la web: «6 de diciembre». */
  until: string;
  /** La misma fecha en formato AAAA-MM-DD: Google y Meta la leen como vencimiento del precio. Actualizar junto con `until`. */
  endsOn: string;
}

/**
 * Promo vigente, o `null` si no hay: sin promo, el sitio muestra solo el precio de lista y desaparecen la barra negra,
 * los sellos «% OFF», el precio tachado, el ahorro y la pregunta sobre la promo.
 * Para activar una, reemplazar `null` por, por ejemplo:
 * { price: 65000, name: 'Black Friday y Cyber Monday', phrase: 'la promo de Black Friday y Cyber Monday', until: '6 de diciembre', endsOn: '2026-12-06' }
 * El precio de la promo tiene que ser menor a `listPrice`, que es el que se muestra tachado.
 */
const sale = null as Sale | null;

/** Precio vigente de cada ambo: el de la promo si hay una, si no el de lista. */
const price = sale?.price ?? listPrice;

/**
 * Cuotas sin interés con tarjeta de débito, a través de GOcuotas. El total en cuotas es igual al precio de contado,
 * así que el valor de cada cuota sale del precio vigente y se actualiza solo. Si algún día tienen recargo, hay que
 * sacar «sin interés» y mostrar el total en cuotas.
 */
export const installments = { provider: 'GOcuotas', count: 3 };

/** Valor de cada cuota para una cantidad de ambos, redondeado al peso: «$32.900». */
export const installmentValue = (qty = 1) => formatARS((price * qty) / installments.count);
/** «3 cuotas sin interés de $32.900», para una cantidad de ambos. */
export const installmentsFor = (qty = 1) => `${installments.count} cuotas sin interés de ${installmentValue(qty)}`;

export const site = {
  name: 'Evhtian',
  tagline: 'Ambos médicos para mujer',
  /** Título de la página de inicio en Google y al compartir (ideal: menos de 60 caracteres). */
  homeTitle: 'Ambos médicos para mujer en bengalina elastizada | Evhtian',
  /** Descripción de la página de inicio en Google y al compartir (ideal: menos de 155 caracteres, se completa con el precio). */
  description:
    'Ambos médicos para mujer en bengalina elastizada, con moldería exclusiva. Essential y Terra en 5 colores, talles XS a L, a {precio}. Envíos a todo el país.',

  /** Precio vigente de cada ambo. Se cambia arriba, en `sale` y `listPrice`. */
  price,
  /** Precio de lista (sin descuento): durante una promo se muestra tachado junto al precio. */
  listPrice,
  sale,

  /**
   * Meta (Facebook / Instagram Ads).
   * - pixelId: el ID numérico del Pixel (Administrador de eventos → Orígenes de datos). Vacío = el Pixel no se carga.
   * - domainVerification: el código de verificación del dominio (Configuración del negocio → Seguridad de la marca →
   *   Dominios → «Etiqueta meta»), solo el valor de content. Vacío = no se agrega la etiqueta.
   */
  meta: {
    pixelId: '1171033125432619',
    domainVerification: '',
  },

  contact: {
    /**
     * Número de WhatsApp en formato internacional, solo dígitos. Celulares de Argentina llevan el 9 después del 54
     * (+54 11 6043-3866 → 5491160433866), si no wa.me no encuentra el número.
     */
    whatsapp: '5491160433866',
    /** Usuario de Instagram, sin @. */
    instagram: 'evhtian.medicalwear',
  },

  payments: [
    { id: 'transferencia', label: 'Transferencia bancaria', short: 'Transferencia', icon: 'bank', detail: 'Te pasamos los datos apenas confirmás tu pedido y listo.' },
    { id: 'mercadopago', label: 'Mercado Pago', short: 'Mercado Pago', icon: 'wallet', detail: 'Te mandamos el link y pagás en segundos, con el medio que prefieras.' },
    {
      id: 'efectivo',
      label: 'Efectivo al recibir',
      short: 'Efectivo (solo Tigre)',
      icon: 'cash',
      detail: 'Pagás cuando tenés tu ambo en las manos. Exclusivo para entregas en la zona de Tigre, Buenos Aires.',
    },
    {
      id: 'gocuotas',
      label: `${installments.count} cuotas sin interés con débito (${installments.provider})`,
      short: `${installments.count} cuotas sin interés (débito)`,
      icon: 'card',
      detail: `Pagás cada ambo en ${installmentsFor()} con tu tarjeta de débito, a través de ${installments.provider}.`,
    },
  ],
} as const;

/** Descuento de la promo vigente sobre el precio de lista, redondeado hacia abajo para no exagerar (130.000 → 65.000 = 50%). */
export const saleOff = Math.floor((1 - site.price / site.listPrice) * 100);
/** Cuánto se ahorra por ambo con la promo vigente. */
export const saleSaving = site.listPrice - site.price;

export type PaymentId = (typeof site.payments)[number]['id'];

/** Zona donde se acepta efectivo al recibir. */
export const cashZone = 'Tigre, Buenos Aires';

/** Descripción del inicio con el precio vigente. */
export const homeDescription = site.description.replace('{precio}', formatARS(site.price));

export const whatsappHref = (text: string) => {
  const base = site.contact.whatsapp ? `https://wa.me/${site.contact.whatsapp}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
};

export const instagramHref = `https://www.instagram.com/${site.contact.instagram}/`;
