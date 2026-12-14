/**
 * GET /api/pedidos/: pedidos pagados (o en espera) de los últimos 90 días y el stock en vivo, para la página /pedidos/
 * de la dueña. Pide la contraseña PEDIDOS_CLAVE en el encabezado «Authorization: Bearer <clave>». Tiene datos
 * personales de las clientas: nunca se guarda en ninguna caché.
 */
import type { APIRoute } from 'astro';
import { timingSafeEqual, createHash } from 'node:crypto';
import { PEDIDOS_CLAVE } from 'astro:env/server';
import { stockCountedAt } from '../../data/catalog';
import { payEnabled, searchPayments } from '../../lib/mercadopago';
import { fullOrder } from '../../lib/orders';
import { liveStock } from '../../lib/stock';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });

const key = PEDIDOS_CLAVE?.trim() ?? '';
const digest = (s: string) => createHash('sha256').update(s).digest();

export const GET: APIRoute = async ({ request }) => {
  if (!payEnabled || key.length < 12) return json(503, { error: 'sin-configurar' });
  const given = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!given || !timingSafeEqual(digest(given), digest(key))) {
    await new Promise((r) => setTimeout(r, 400));
    return json(401, { error: 'clave' });
  }
  try {
    const payments = await searchPayments(Date.now() - 90 * 864e5);
    const shown = payments.filter((p) => p.status !== 'rejected' && p.status !== 'cancelled');
    const [orders, stock] = await Promise.all([Promise.all(shown.map(fullOrder)), liveStock({ fresh: true })]);
    return json(200, { pedidos: orders, stock: stock.map, stockLive: stock.live, contadoEl: stockCountedAt });
  } catch {
    return json(502, { error: 'red' });
  }
};
