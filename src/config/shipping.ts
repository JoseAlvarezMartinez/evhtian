/**
 * Envíos y política de cambios. Todo valor comercial se edita acá.
 * El costo del envío lo calcula la web con la API de Andreani (pedido de la dueña, 2026-12-14; antes se cotizaba por
 * WhatsApp). Funciona cuando están cargados los datos de la cuenta Andreani: ver src/lib/andreani.ts. Referencia: tarifas del
 * cotizador público de andreani.com con origen en Tigre, relevadas el 26/11/2026 para 1 ambo
 * (30×25×5 cm, 600 g, seguro incluido): Tigre «Llega hoy» $14.742; CABA/GBA $12.706 domicilio y $9.103
 * sucursal; interior de Bs. As. y Centro $14.253 / $11.813; Cuyo, NOA, NEA, Neuquén y Río Negro $15.504 /
 * $12.804; Salta, Jujuy y Patagonia sur $16.328 / $14.099.
 */
import { whatsappHref } from './site';

/** Días hábiles que tardamos en despachar fuera de Tigre desde que se confirma el pago. TODO: confirmar. */
export const dispatchDays = 2;

/** Partido de Tigre: entrega en mano coordinada por WhatsApp, con pago en efectivo al recibir. Sin promesa de entrega en el día (decisión de la dueña, 2026-11-26). */
export const tigre = {
  zone: 'Tigre',
  /** Códigos postales del partido (Tigre, Don Torcuato, Pacheco, El Talar, Benavídez, Nordelta, Ricardo Rojas, Troncos del Talar): el cotizador les recuerda la entrega en mano. */
  postalCodes: ['1608', '1610', '1611', '1617', '1618', '1621', '1648', '1670'],
  /**
   * Entrega en mano dentro del pago online (/pagar/): costo en pesos (0 = sin costo), o `null` para no ofrecerla ahí.
   * `null` hasta que la dueña defina cuánto cobra (sacó el envío gratis en Tigre el 2026-11-26). Mientras tanto, en
   * Tigre se paga online con envío Andreani, o se pide por WhatsApp la entrega en mano con efectivo al recibir.
   */
  handDeliveryOnline: null as number | null,
};

/** Paquete de cada ambo para cotizar con Andreani: 30 × 25 × 5 cm y 600 g, el mismo de las tarifas de referencia de arriba. */
export const parcel = { cm3: 30 * 25 * 5, kg: 0.6 };

/** Máximo de ambos por cotización: más que eso se cotiza por WhatsApp. */
export const quoteMaxItems = 10;

/** Plazo de entrega de Andreani, tal como se lee en la web. */
export const andreaniDays = '2 a 3 días hábiles';

/** Buscador oficial de códigos postales (Correo Argentino), para el «No sé mi código postal» del cotizador. */
export const postalCodeLookup = 'https://www.correoargentino.com.ar/formularios/cpa';

/** Código postal de 4 números a partir de lo que escribe la clienta («1648», «B1648ABC», «b 1648»). `null` si no es válido. */
export function postalCode(raw: unknown): string | null {
  const m = String(raw ?? '')
    .toUpperCase()
    .replace(/[\s.-]/g, '')
    .match(/^[A-Z]?(\d{4})[A-Z]{0,3}$/);
  return m && Number(m[1]) >= 1000 ? m[1] : null;
}

/** Provincias para la dirección de entrega (el cobro online pide la dirección completa). */
export const provinces = [
  'Buenos Aires', 'Ciudad Autónoma de Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos',
  'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis',
  'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
];

/** ¿El código postal es del partido de Tigre? (entrega en mano) */
export const isTigre = (cp: string) => tigre.postalCodes.includes(cp);

/** Política de cambios: solo cambios, sin reembolsos (decisión de la dueña, 2026-11-26). */
export const returnsPolicy = {
  /** Cambio de talle, color o modelo, en días corridos desde que se recibe. */
  exchangeDays: 7,
};

/**
 * Botón de arrepentimiento (Res. 424/2020): la ley lo exige a toda tienda online, por eso queda en el pie
 * de página aunque la política de la tienda sea sin reembolsos. Abre WhatsApp con la solicitud lista.
 */
export const regretHref = whatsappHref(
  '¡Hola Evhtian! Quiero ejercer mi derecho de arrepentimiento y cancelar mi compra.\nNombre: \nFecha en que recibí el pedido: \nAmbos del pedido: ',
);
