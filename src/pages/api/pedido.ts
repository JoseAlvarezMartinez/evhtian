/**
 * GET /api/pedido/?id=<pago>&ref=<EVH-…>: estado de un pago para la página /pedido/, a la que vuelve la clienta
 * desde Mercado Pago. Pide el número de pago y el código de pedido juntos (los dos vienen en la vuelta), así nadie
 * puede recorrer pagos ajenos. No devuelve datos personales.
 */
import type { APIRoute } from 'astro';
import { getPayment, isOurs, MpError, payEnabled, REF } from '../../lib/mercadopago';
import { publicOrder } from '../../lib/orders';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const GET: APIRoute = async ({ url }) => {
  if (!payEnabled) return json(503, { error: 'sin-configurar' });
  const id = url.searchParams.get('id') ?? '';
  const ref = url.searchParams.get('ref') ?? '';
  if (!/^\d{1,20}$/.test(id) || !REF.test(ref)) return json(400, { error: 'datos' });
  try {
    const p = await getPayment(id);
    if (!isOurs(p) || p.external_reference !== ref) return json(404, { error: 'no-existe' });
    return json(200, await publicOrder(p));
  } catch (err) {
    if (err instanceof MpError && err.status === 404) return json(404, { error: 'no-existe' });
    return json(502, { error: 'red' });
  }
};
