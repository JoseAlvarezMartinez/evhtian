/**
 * POST /api/mp/: avisos de Mercado Pago (webhooks). Cada cobro de /api/pago/ trae esta dirección, así que no hay
 * nada que configurar en el panel de Mercado Pago.
 *
 * El aviso solo dice «cambió el pago N»: la función le pregunta ese pago a Mercado Pago con el Access Token, así que
 * un aviso falso no puede hacer nada. Si el pago es de la web y está aprobado, manda la compra (Purchase) a la API
 * de Conversiones de Meta, con el mismo event_id que el Pixel de /pedido/ («mp-<pago>») para contarla una vez.
 * Mercado Pago repite el aviso hasta recibir un 200; si su API no respondió, se contesta 500 para que reintente.
 */
import type { APIRoute } from 'astro';
import { getPayment, isOurs, itemsOf, MpError, orderData, payEnabled, field, type Payment } from '../../lib/mercadopago';
import { metaContents } from '../../lib/orders';
import { capiEnabled, sendToMeta, sha256 } from '../../lib/meta';

export const prerender = false;

const ok = () => new Response(null, { status: 200 });

/** ID del pago en los dos formatos de aviso: webhook ({ type: "payment", data: { id } }) e IPN (?topic=payment&id=). */
function paymentId(url: URL, body: Record<string, unknown>) {
  const data = (body.data && typeof body.data === 'object' ? body.data : {}) as Record<string, unknown>;
  const kind = String(body.type ?? body.topic ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '');
  const action = String(body.action ?? '');
  if (kind !== 'payment' && !action.startsWith('payment.')) return null;
  const id = String(data.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? body.id ?? '');
  return /^\d{1,20}$/.test(id) ? id : null;
}

async function sendPurchase(p: Payment, fallbackUrl: string) {
  const meta = await orderData(p);
  const items = await itemsOf(p);
  const userData: Record<string, string | string[]> = { country: [sha256('ar')] };
  const email = field(meta, 'email');
  if (email) userData.em = [sha256(email.trim().toLowerCase())];
  const phone = field(meta, 'telefono').replace(/\D/g, '');
  if (phone) userData.ph = [sha256(phone.startsWith('54') ? phone : `54${phone.replace(/^0/, '')}`)];
  const fn = field(meta, 'nombre').trim().toLowerCase();
  if (fn) userData.fn = [sha256(fn)];
  const ln = field(meta, 'apellido').trim().toLowerCase();
  if (ln) userData.ln = [sha256(ln)];
  for (const [key, as] of [['fbp', 'fbp'], ['fbc', 'fbc'], ['external_id', 'external_id'], ['ip', 'client_ip_address'], ['ua', 'client_user_agent']] as const) {
    const v = field(meta, key);
    if (v) userData[as] = v;
  }
  const approved = Date.parse(p.date_approved ?? '') || Date.now();
  await sendToMeta({
    event_name: 'Purchase',
    event_id: `mp-${p.id}`,
    // Meta acepta eventos de hasta 7 días: un aviso repetido más tarde se manda con la hora actual.
    event_time: Math.floor(Math.max(approved, Date.now() - 6 * 864e5) / 1000),
    event_source_url: field(meta, 'url') || fallbackUrl,
    action_source: 'website',
    user_data: userData,
    custom_data: {
      value: p.transaction_amount,
      currency: 'ARS',
      content_type: 'product',
      content_ids: metaContents(items).map((c) => c.id),
      contents: metaContents(items),
      num_items: items.reduce((s, i) => s + i.qty, 0),
      order_id: p.external_reference,
    },
  });
}

export const POST: APIRoute = async ({ request, url, site }) => {
  if (!payEnabled) return ok();
  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    if (text.length < 20_000 && text.trim()) body = JSON.parse(text);
  } catch {
    /* aviso sin cuerpo JSON: se usan los parámetros de la URL */
  }
  const id = paymentId(url, body);
  if (!id) return ok();
  try {
    const p = await getPayment(id);
    if (!isOurs(p)) return ok();
    console.log('Mercado Pago: pago', p.id, p.status, p.external_reference);
    if (p.status === 'approved' && capiEnabled()) await sendPurchase(p, new URL('/pagar/', site ?? url).href);
    return ok();
  } catch (err) {
    // Pago inexistente (o de otra cuenta): no tiene sentido que reintente.
    if (err instanceof MpError && err.status >= 400 && err.status < 500) return ok();
    return new Response(null, { status: 500 });
  }
};
