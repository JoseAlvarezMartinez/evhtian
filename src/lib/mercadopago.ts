/**
 * Cobro online con Mercado Pago Checkout Pro (pedido de la dueña, 2026-12-14). La clienta completa sus datos en
 * /pagar/, la web crea una «preferencia» con los precios del catálogo y la manda a pagar a Mercado Pago, que la
 * devuelve a /pedido/. Mercado Pago es además el registro de las ventas: el stock (src/lib/stock.ts) y la página
 * /pedidos/ se arman leyendo los pagos de la cuenta. No hay base de datos propia.
 *
 * Variables de entorno (Vercel → Settings → Environment Variables; después, volver a publicar):
 * - MP_ACCESS_TOKEN: Access Token de producción (mercadopago.com.ar/developers → Tus integraciones → la aplicación →
 *   Credenciales de producción). Con él se puede cobrar y devolver dinero: nunca va al navegador ni al repositorio.
 *   Sin token, `payEnabled` es falso y la web sigue con el pedido por WhatsApp, como antes.
 * - PEDIDOS_CLAVE: contraseña de /pedidos/ (12 caracteres o más).
 * - MP_API_BASE: solo para pruebas locales contra un Mercado Pago simulado. En Vercel no va.
 *
 * Solo para el servidor: nunca importarlo desde src/scripts.
 */
import { MP_ACCESS_TOKEN, MP_API_BASE } from 'astro:env/server';
import { decodeItems, type LineItem } from '../data/catalog';

const token = MP_ACCESS_TOKEN?.trim() || undefined;
const base = (MP_API_BASE?.trim() || 'https://api.mercadopago.com').replace(/\/+$/, '');

/** ¿Está cargado el Access Token? Decide, al compilar, si la web muestra «Pagar con Mercado Pago». */
export const payEnabled = Boolean(token);

/** Error de la API de Mercado Pago: `status` 0 si no respondió. */
export class MpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  if (!token) throw new MpError(503, 'Falta MP_ACCESS_TOKEN');
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
        ...(body !== undefined && { 'content-type': 'application/json', 'x-idempotency-key': crypto.randomUUID() }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    console.error('Mercado Pago', path.split('?')[0], String(err));
    throw new MpError(0, 'sin respuesta');
  }
  const text = await res.text();
  if (!res.ok) {
    console.error('Mercado Pago', path.split('?')[0], res.status, text.slice(0, 400));
    throw new MpError(res.status, text.slice(0, 200));
  }
  return JSON.parse(text) as T;
}

/* --------------------------------------------------------------------------
   Preferencias (el cobro que arma la web)
   -------------------------------------------------------------------------- */
export interface PreferenceItem {
  id: string;
  title: string;
  description?: string;
  picture_url?: string;
  category_id?: string;
  quantity: number;
  currency_id: 'ARS';
  unit_price: number;
}

export interface Preference {
  items: PreferenceItem[];
  payer?: { name?: string; surname?: string; email?: string; identification?: { type: string; number: string } };
  back_urls: { success: string; pending: string; failure: string };
  auto_return?: 'approved';
  notification_url?: string;
  external_reference: string;
  statement_descriptor: string;
  expires: boolean;
  expiration_date_from: string;
  expiration_date_to: string;
  /** Vencimiento de los pagos en efectivo (Rapipago, Pago Fácil). */
  date_of_expiration: string;
  /** Datos del pedido: Mercado Pago los copia en el pago. Solo texto y números sueltos. */
  metadata: Record<string, string | number>;
}

export const createPreference = (pref: Preference) => call<{ id: string; init_point: string }>('/checkout/preferences', pref);

/* --------------------------------------------------------------------------
   Pagos
   -------------------------------------------------------------------------- */
export interface Payment {
  id: number | string;
  status: string;
  status_detail?: string;
  date_created: string;
  date_approved?: string | null;
  date_of_expiration?: string | null;
  transaction_amount: number;
  external_reference?: string | null;
  metadata?: Record<string, unknown> | null;
  payment_type_id?: string;
  payment_method_id?: string;
  installments?: number;
  additional_info?: { items?: { id?: string; quantity?: number | string }[] } | null;
  transaction_details?: { external_resource_url?: string | null; net_received_amount?: number } | null;
  order?: { id?: number | string } | null;
}

/** Referencia de los pedidos de la web en Mercado Pago (EVH-W7K2Q). El resto de los cobros de la cuenta se ignora. */
export const REF = /^EVH-[A-Z0-9]{5}$/;
export const isOurs = (p: Payment) => REF.test(p.external_reference ?? '');

export const getPayment = (id: string) => call<Payment>(`/v1/payments/${encodeURIComponent(id)}`);

/** Pagos de la web creados desde `since` (ms), del más nuevo al más viejo. Mercado Pago busca hasta 12 meses atrás. */
export async function searchPayments(since: number): Promise<Payment[]> {
  const days = Math.min(364, Math.max(1, Math.ceil((Date.now() - since) / 864e5) + 1));
  const out: Payment[] = [];
  const limit = 50;
  for (let offset = 0; offset < 2000; offset += limit) {
    const q = new URLSearchParams({
      sort: 'date_created',
      criteria: 'desc',
      range: 'date_created',
      begin_date: `NOW-${days}DAYS`,
      end_date: 'NOW',
      limit: String(limit),
      offset: String(offset),
    });
    const raw = await call<unknown>(`/v1/payments/search?${q}`);
    const page = (Array.isArray(raw) ? raw[0] : raw) as { results?: Payment[]; paging?: { total?: number } } | undefined;
    const results = page?.results ?? [];
    out.push(...results.filter((p) => isOurs(p) && Date.parse(p.date_created) >= since));
    if (results.length < limit || offset + limit >= (page?.paging?.total ?? 0)) break;
  }
  return out;
}

/**
 * ¿El pago ocupa stock? Sí si está aprobado o en revisión, y si es un pago en efectivo pendiente que todavía no
 * venció (el ambo queda reservado hasta que lo pague o venza el cupón). Rechazados, cancelados y devueltos, no.
 */
export function holdsStock(p: Payment, now = Date.now()) {
  if (['approved', 'authorized', 'in_process', 'in_mediation', 'charged_back'].includes(p.status)) return true;
  if (p.status === 'pending') return !p.date_of_expiration || Date.parse(p.date_of_expiration) > now;
  return false;
}

/* --------------------------------------------------------------------------
   Datos del pedido guardados en el pago
   -------------------------------------------------------------------------- */
const memo = new Map<string, Record<string, unknown>>();

/**
 * Datos del pedido de un pago (los de `metadata` de la preferencia). Si Mercado Pago no los copió en el pago, se
 * buscan en la preferencia a través de la orden. Se recuerdan mientras la función está viva.
 */
export async function orderData(p: Payment): Promise<Record<string, unknown>> {
  if (p.metadata && typeof p.metadata.pedido === 'string') return p.metadata;
  const key = String(p.id);
  const known = memo.get(key);
  if (known) return known;
  let meta: Record<string, unknown> = {};
  if (p.order?.id) {
    try {
      const order = await call<{ preference_id?: string }>(`/merchant_orders/${encodeURIComponent(String(p.order.id))}`);
      if (order.preference_id) {
        const pref = await call<{ metadata?: Record<string, unknown> }>(`/checkout/preferences/${encodeURIComponent(order.preference_id)}`);
        meta = pref.metadata ?? {};
      }
    } catch {
      /* sin datos extra: se usan los ítems del pago */
    }
  }
  memo.set(key, meta);
  return meta;
}

/** Ambos de un pago (sin el envío). */
export async function itemsOf(p: Payment): Promise<LineItem[]> {
  const meta = await orderData(p);
  const fromMeta = decodeItems(meta.items);
  if (fromMeta.length) return fromMeta;
  const lines = (p.additional_info?.items ?? []).map((i) => `${i.id}:${Number(i.quantity) || 0}`).join(',');
  return decodeItems(lines);
}

/** Texto de un dato del pedido (los números de Mercado Pago pueden volver como número o como texto). */
export const field = (meta: Record<string, unknown>, key: string) => {
  const v = meta[key];
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
};
