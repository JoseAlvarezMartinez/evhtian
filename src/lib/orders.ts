/**
 * Pedidos de la web con cobro por Mercado Pago: valida lo que manda /pagar/, arma el cobro con los precios del
 * catálogo (nunca con los del navegador) y lee los pedidos de vuelta desde los pagos.
 *
 * Solo para el servidor.
 */
import { priceOf } from '../config/site';
import { isTigre, postalCode, provinces, quoteMaxItems, tigre } from '../config/shipping';
import { colorById, encodeItems, isVariant, modelById, skuFor, type ColorId, type LineItem, type ModelId, type SizeId } from '../data/catalog';
import { field, itemsOf, orderData, type Payment, type Preference } from './mercadopago';

export type ShipMethod = 'domicilio' | 'sucursal' | 'tigre';

export interface OrderInput {
  ref: string;
  items: LineItem[];
  buyer: { nombre: string; apellido: string; dni: string; email: string; telefono: string };
  ship: {
    method: ShipMethod;
    cp: string;
    branchId?: string;
    address?: { calle: string; numero: string; piso: string; localidad: string; provincia: string };
  };
  tracking: { fbp?: string; fbc?: string; externalId?: string; url?: string };
}

/** Texto libre: sin caracteres de control ni invisibles, espacios simples y un largo máximo. */
const clean = (v: unknown, max: number) =>
  [...String(v ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * Celular argentino a 10 dígitos (área + número, sin 0, sin 15, sin +54 9), como lo necesita el link de WhatsApp
 * (549 + esto) y Meta (54 + esto). «011 15 4444-3333» → 1144443333. Si no lo reconoce, deja los dígitos como vinieron.
 */
export function arPhone(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('549')) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('54')) d = d.slice(2);
  d = d.replace(/^0/, '');
  if (d.length === 12) {
    // El 15 va después del código de área: 2 dígitos (11), 3 (351) o 4 (2994).
    const at = d.startsWith('11') ? 2 : d.slice(3, 5) === '15' ? 3 : 4;
    if (d.slice(at, at + 2) === '15') d = d.slice(0, at) + d.slice(at + 2);
  }
  return d;
}

/** Valida el pedido. Devuelve los nombres de los campos con problemas, que /pagar/ marca en el formulario. */
export function parseOrder(raw: unknown): { order: OrderInput } | { fields: string[] } {
  const body = obj(raw);
  const bad: string[] = [];

  // Ambos: combinaciones existentes, juntando las repetidas.
  const items: LineItem[] = [];
  for (const it of Array.isArray(body.items) ? body.items.slice(0, 30) : []) {
    const o = obj(it);
    const qty = Number(o.qty);
    if (!isVariant(o.model, o.color, o.size) || !Number.isInteger(qty) || qty < 1 || qty > quoteMaxItems) continue;
    const same = items.find((i) => i.model === o.model && i.color === o.color && i.size === o.size);
    if (same) same.qty += qty;
    else items.push({ model: o.model as ModelId, color: o.color as ColorId, size: o.size as SizeId, qty });
  }
  const count = items.reduce((s, i) => s + i.qty, 0);
  if (!items.length || count > quoteMaxItems) bad.push('items');

  const b = obj(body.comprador);
  const buyer = {
    nombre: clean(b.nombre, 40),
    apellido: clean(b.apellido, 40),
    dni: String(b.dni ?? '').replace(/\D/g, ''),
    email: clean(b.email, 80).toLowerCase(),
    telefono: arPhone(String(b.telefono ?? '')),
  };
  if (buyer.nombre.length < 2) bad.push('nombre');
  if (buyer.apellido.length < 2) bad.push('apellido');
  if (!/^\d{7,8}$/.test(buyer.dni)) bad.push('dni');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(buyer.email)) bad.push('email');
  if (buyer.telefono.length < 8 || buyer.telefono.length > 15) bad.push('telefono');

  const s = obj(body.envio);
  const cp = postalCode(s.cp);
  const method = s.metodo as ShipMethod;
  if (!cp) bad.push('cp');
  if (!['domicilio', 'sucursal', 'tigre'].includes(method) || (method === 'tigre' && (tigre.handDeliveryOnline === null || (cp && !isTigre(cp))))) bad.push('metodo');
  const ship: OrderInput['ship'] = { method, cp: cp ?? '' };
  if (method === 'domicilio') {
    const a = obj(s.direccion);
    ship.address = {
      calle: clean(a.calle, 60),
      numero: clean(a.numero, 10),
      piso: clean(a.piso, 20),
      localidad: clean(a.localidad, 50),
      provincia: clean(a.provincia, 40),
    };
    if (ship.address.calle.length < 2) bad.push('calle');
    if (!/^[\p{L}\d\s/-]{1,10}$/u.test(ship.address.numero)) bad.push('numero');
    if (ship.address.localidad.length < 2) bad.push('localidad');
    if (!provinces.includes(ship.address.provincia)) bad.push('provincia');
  }
  if (method === 'sucursal') {
    ship.branchId = String(s.sucursal ?? '');
    if (!/^\d{1,8}$/.test(ship.branchId)) bad.push('sucursal');
  }

  const t = obj(body.seguimiento);
  const fbp = clean(t.fbp, 200);
  const fbc = clean(t.fbc, 300);
  const externalId = clean(t.external_id, 64);
  const tracking = {
    fbp: /^fb\.\d\.\d+\.\d+$/.test(fbp) ? fbp : undefined,
    fbc: /^fb\.\d\.\d+\.\S+$/.test(fbc) ? fbc : undefined,
    externalId: /^[a-f0-9]{64}$/.test(externalId) ? externalId : undefined,
    url: clean(t.url, 300) || undefined,
  };

  const ref = clean(body.ref, 12);
  if (bad.length) return { fields: bad };
  return { order: { ref: /^EVH-[A-Z0-9]{5}$/.test(ref) ? ref : newRef(), items, buyer, ship, tracking } };
}

/** Código de pedido si el navegador no mandó uno válido. */
function newRef() {
  const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  return `EVH-W${Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => abc[n % abc.length]).join('')}`;
}

export const shipLabel: Record<ShipMethod, string> = {
  domicilio: 'Andreani a domicilio',
  sucursal: 'Andreani a sucursal',
  tigre: 'Entrega en mano en Tigre',
};

/** Fecha en hora de Argentina con el formato de Mercado Pago (2026-12-14T18:30:00.000-03:00). */
const mpDate = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().replace('Z', '-03:00');

/**
 * Cobro de Mercado Pago: un ítem por ambo (con el precio vigente del catálogo) y otro por el envío.
 * `destination` es el texto de la dirección o la sucursal que ya validó /api/pago/.
 */
export function toPreference(
  order: OrderInput,
  opts: { origin: string; shipCost: number; destination: string; ip?: string; ua?: string },
): Preference {
  const { origin, shipCost, destination } = opts;
  const https = origin.startsWith('https://');
  const items = order.items.map((i) => {
    const model = modelById(i.model)!;
    const color = colorById(i.color)!;
    return {
      id: `${i.model}-${i.color}-${i.size}`,
      title: `Ambo ${model.name} · ${color.name} · Talle ${i.size}`,
      description: 'Chaqueta y pantalón de bengalina elastizada',
      category_id: 'fashion',
      quantity: i.qty,
      currency_id: 'ARS' as const,
      unit_price: priceOf(i.model),
    };
  });
  if (shipCost > 0) {
    items.push({
      id: `envio-${order.ship.method}`,
      title: `Envío ${shipLabel[order.ship.method]} (CP ${order.ship.cp})`,
      description: destination,
      category_id: 'services',
      quantity: 1,
      currency_id: 'ARS',
      unit_price: shipCost,
    });
  }
  const now = Date.now();
  const back = `${origin}/pedido/`;
  const meta: Record<string, string | number> = {
    tienda: 'evhtian',
    pedido: order.ref,
    items: encodeItems(order.items),
    envio_metodo: order.ship.method,
    envio_costo: shipCost,
    envio_cp: order.ship.cp,
    envio_destino: destination,
    nombre: order.buyer.nombre,
    apellido: order.buyer.apellido,
    dni: order.buyer.dni,
    email: order.buyer.email,
    telefono: order.buyer.telefono,
  };
  if (order.ship.branchId) meta.envio_sucursal = order.ship.branchId;
  // Para la compra que se manda a Meta cuando se aprueba el pago (src/pages/api/mp.ts).
  const extra = { fbp: order.tracking.fbp, fbc: order.tracking.fbc, external_id: order.tracking.externalId, url: order.tracking.url, ip: opts.ip, ua: opts.ua?.slice(0, 300) };
  for (const [k, v] of Object.entries(extra)) if (v) meta[k] = v;

  return {
    items,
    payer: {
      name: order.buyer.nombre,
      surname: order.buyer.apellido,
      email: order.buyer.email,
      identification: { type: 'DNI', number: order.buyer.dni },
    },
    back_urls: { success: back, pending: back, failure: back },
    // Mercado Pago solo acepta direcciones https: en una prueba local (http) la clienta vuelve con el botón.
    ...(https && { auto_return: 'approved' as const, notification_url: `${origin}/api/mp/` }),
    external_reference: order.ref,
    statement_descriptor: 'EVHTIAN',
    // El link de pago dura 2 horas (después pueden cambiar el stock o el precio) y el cupón en efectivo, 2 días.
    expires: true,
    expiration_date_from: mpDate(now - 60e3),
    expiration_date_to: mpDate(now + 2 * 3600e3),
    date_of_expiration: mpDate(now + 2 * 864e5),
    metadata: meta,
  };
}

/* --------------------------------------------------------------------------
   Pedidos leídos desde los pagos
   -------------------------------------------------------------------------- */
export type OrderStatus = 'aprobado' | 'pendiente' | 'rechazado' | 'devuelto' | 'otro';

export function statusOf(p: Payment): OrderStatus {
  if (p.status === 'approved' || p.status === 'authorized') return 'aprobado';
  if (p.status === 'pending' || p.status === 'in_process') return 'pendiente';
  if (p.status === 'rejected' || p.status === 'cancelled') return 'rechazado';
  if (p.status === 'refunded' || p.status === 'charged_back') return 'devuelto';
  return 'otro';
}

/** Lo que ve la clienta al volver de Mercado Pago: sin datos personales. */
export async function publicOrder(p: Payment) {
  const meta = await orderData(p);
  const items = await itemsOf(p);
  const coupon = p.transaction_details?.external_resource_url ?? '';
  return {
    id: String(p.id),
    ref: p.external_reference ?? '',
    estado: statusOf(p),
    detalle: p.status_detail ?? '',
    total: p.transaction_amount,
    envio: { metodo: field(meta, 'envio_metodo'), costo: Number(field(meta, 'envio_costo')) || 0 },
    items,
    medio: p.payment_type_id ?? '',
    // Cupón de Rapipago o Pago Fácil, para pagarlo si todavía no lo hizo.
    cupon: /^https:\/\/([a-z0-9-]+\.)*mercadopago\.com(\.ar)?\//.test(coupon) ? coupon : '',
    vence: p.status === 'pending' ? (p.date_of_expiration ?? '') : '',
  };
}

/** Pedido completo para /pedidos/ (con los datos de la clienta). */
export async function fullOrder(p: Payment) {
  const meta = await orderData(p);
  return {
    ...(await publicOrder(p)),
    status: p.status,
    fecha: p.date_created,
    aprobado: p.date_approved ?? '',
    cuotas: p.installments ?? 1,
    neto: p.transaction_details?.net_received_amount ?? null,
    cliente: {
      nombre: [field(meta, 'nombre'), field(meta, 'apellido')].filter(Boolean).join(' '),
      dni: field(meta, 'dni'),
      email: field(meta, 'email'),
      telefono: field(meta, 'telefono'),
    },
    envio: {
      metodo: field(meta, 'envio_metodo'),
      costo: Number(field(meta, 'envio_costo')) || 0,
      cp: field(meta, 'envio_cp'),
      destino: field(meta, 'envio_destino'),
    },
  };
}

/** Contenidos para Meta (Pixel y API de Conversiones): un renglón por modelo y color. */
export function metaContents(items: LineItem[]) {
  const bySku = new Map<string, number>();
  for (const i of items) bySku.set(skuFor(i.model, i.color), (bySku.get(skuFor(i.model, i.color)) ?? 0) + i.qty);
  return [...bySku].map(([id, quantity]) => ({ id, quantity, item_price: priceOf(id.split('-')[0] as ModelId) }));
}
