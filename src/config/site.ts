/**
 * Datos del negocio. Todo lo que cambie (precio, promo, contacto) se edita acá.
 * Los campos marcados con TODO son provisorios y deben confirmarse antes de publicar.
 */
import type { ModelId } from '../data/catalog';

export const formatARS = (n: number) => '$' + Math.round(n).toLocaleString('es-AR');

/** Precio de lista de cada ambo (chaqueta + pantalón) según el modelo, en pesos argentinos. Es el que se cobra cuando no hay promo. */
const listPrices: Record<ModelId, number> = {
  essential: 98700,
  terra: 105400,
};

export interface Sale {
  /** Precio de cada ambo durante la promo, por modelo. */
  prices: Record<ModelId, number>;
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
 * { prices: { essential: 65000, terra: 70000 }, name: 'Black Friday y Cyber Monday', phrase: 'la promo de Black Friday y Cyber Monday', until: '6 de diciembre', endsOn: '2026-12-06' }
 * Cada precio de la promo tiene que ser menor al de lista de su modelo (`listPrices`), que es el que se muestra tachado.
 */
const sale = null as Sale | null;

/** Precio vigente de un ambo del modelo: el de la promo si hay una, si no el de lista. */
export const priceOf = (model: ModelId) => sale?.prices[model] ?? listPrices[model];
/** Precio de lista (sin descuento) del modelo: durante una promo se muestra tachado junto al precio. */
export const listPriceOf = (model: ModelId) => listPrices[model];
/** Cuánto se ahorra por ambo del modelo con la promo vigente. */
export const savingOf = (model: ModelId) => listPriceOf(model) - priceOf(model);
/** Descuento de la promo sobre el precio de lista del modelo, redondeado hacia abajo para no exagerar (130.000 → 65.000 = 50%). */
export const saleOffOf = (model: ModelId) => Math.floor((1 - priceOf(model) / listPriceOf(model)) * 100);
/** Total de un pedido ({ model, qty } por renglón) con el precio vigente de cada modelo. */
export const totalOf = (items: readonly { model: ModelId; qty: number }[]) => items.reduce((s, i) => s + i.qty * priceOf(i.model), 0);

const modelIds = Object.keys(listPrices) as ModelId[];
/** El modelo más barato: su precio es el «desde» de la portada, la colección, la barra de promo y Google. */
const cheapest = modelIds.reduce((a, b) => (priceOf(b) < priceOf(a) ? b : a));
/** Precio «desde» (el del modelo más barato) y su precio de lista. */
export const fromPrice = priceOf(cheapest);
export const fromListPrice = listPriceOf(cheapest);
/** El ambo más caro: se usa como valor declarado (seguro) al cotizar el envío, que solo conoce la cantidad de ambos. */
export const maxPrice = Math.max(...modelIds.map(priceOf));
/** Descuento de la promo vigente: el menor de los dos modelos, para no exagerar. */
export const saleOff = Math.min(...modelIds.map(saleOffOf));
/** Ahorro mínimo por ambo con la promo vigente («ahorrás desde»). */
export const minSaving = Math.min(...modelIds.map(savingOf));

/**
 * Cuotas sin interés con tarjeta de débito, a través de GOcuotas. El total en cuotas es igual al precio de contado,
 * así que el valor de cada cuota sale del precio vigente y se actualiza solo. Si algún día tienen recargo, hay que
 * sacar «sin interés» y mostrar el total en cuotas.
 */
export const installments = { provider: 'GOcuotas', count: 3 };

/** Valor de cada cuota para un monto (un ambo o el total del pedido), redondeado al peso: «$32.900». */
export const installmentValue = (amount: number) => formatARS(amount / installments.count);
/** «3 cuotas sin interés de $32.900», para un monto (un ambo o el total del pedido). */
export const installmentsFor = (amount: number) => `${installments.count} cuotas sin interés de ${installmentValue(amount)}`;

export const site = {
  name: 'Evhtian',
  tagline: 'Ambos médicos para mujer',
  /** Título de la página de inicio en Google y al compartir (ideal: menos de 60 caracteres). */
  homeTitle: 'Ambos médicos para mujer en bengalina elastizada | Evhtian',
  /** Descripción de la página de inicio en Google y al compartir (ideal: menos de 155 caracteres, se completa con el precio). */
  description:
    'Ambos médicos para mujer en bengalina elastizada, con moldería exclusiva. Essential y Terra en 5 colores, talles XS a L, desde {precio}. Envíos a todo el país.',

  /** Promo vigente (o `null`). Los precios se cambian arriba, en `listPrices` y `sale`, y se leen con `priceOf(modelo)`. */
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
      detail: `Pagás cada ambo en ${installments.count} cuotas sin interés de igual valor con tu tarjeta de débito, a través de ${installments.provider}: desde ${installmentValue(fromPrice)} por cuota.`,
    },
  ],
} as const;

export type PaymentId = (typeof site.payments)[number]['id'];

/** Zona donde se acepta efectivo al recibir. */
export const cashZone = 'Tigre, Buenos Aires';

/** Descripción del inicio con el precio «desde» vigente. */
export const homeDescription = site.description.replace('{precio}', formatARS(fromPrice));

export const whatsappHref = (text: string) => {
  const base = site.contact.whatsapp ? `https://wa.me/${site.contact.whatsapp}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
};

export const instagramHref = `https://www.instagram.com/${site.contact.instagram}/`;
