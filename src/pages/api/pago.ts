/**
 * POST /api/pago/: crea el cobro de Mercado Pago de un pedido de /pagar/ y devuelve el link de pago.
 * Valida los datos, controla el stock en vivo, vuelve a cotizar el envío con Andreani y cobra los precios del
 * catálogo: el navegador solo elige qué compra, nunca cuánto paga.
 *
 * Errores (JSON { error }): 400 «datos» (con `campos`), 409 «sin-stock» (con el stock actual), 409 «envio» (Andreani
 * no cotiza ese destino), 502 «red» (Andreani o Mercado Pago no respondieron), 503 «sin-configurar».
 */
import type { APIRoute } from 'astro';
import { totalOf } from '../../config/site';
import { tigre } from '../../config/shipping';
import { stockKey } from '../../data/catalog';
import { branchById, quote } from '../../lib/andreani';
import { createPreference, payEnabled } from '../../lib/mercadopago';
import { parseOrder, shipLabel, toPreference } from '../../lib/orders';
import { liveStock, publicStock } from '../../lib/stock';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!payEnabled) return json(503, { error: 'sin-configurar' });
  const self = new URL(request.url);
  const from = request.headers.get('origin');
  if (from && from !== self.origin) return json(403, { error: 'origen' });

  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > 10_000) return json(413, { error: 'datos' });
    raw = JSON.parse(text);
  } catch {
    return json(400, { error: 'datos', campos: [] });
  }
  const parsed = parseOrder(raw);
  if ('fields' in parsed) return json(400, { error: 'datos', campos: parsed.fields });
  const { order } = parsed;

  // Stock en vivo (sin la memoria de 20 s): si algo se vendió mientras armaba el pedido, se le avisa.
  const { map } = await liveStock({ fresh: true });
  const wanted = new Map<string, number>();
  for (const i of order.items) {
    const key = stockKey(i.model, i.color, i.size);
    wanted.set(key, (wanted.get(key) ?? 0) + i.qty);
  }
  const short = [...wanted].filter(([key, n]) => n > (map[key] ?? 0)).map(([key]) => key);
  if (short.length) return json(409, { error: 'sin-stock', faltan: short, stock: publicStock(map) });

  // Envío: se vuelve a cotizar acá, con la cantidad real del pedido.
  const count = order.items.reduce((s, i) => s + i.qty, 0);
  let shipCost = tigre.handDeliveryOnline ?? 0;
  let destination = shipLabel.tigre + ': coordinamos día y horario por WhatsApp';
  if (order.ship.method !== 'tigre') {
    const q = await quote(order.ship.cp, count);
    if ('error' in q) return json(q.error === 'red' ? 502 : 409, { error: q.error === 'red' ? 'red' : 'envio' });
    const price = q.prices[order.ship.method];
    if (typeof price !== 'number') return json(409, { error: 'envio' });
    shipCost = price;
  }
  if (order.ship.method === 'domicilio' && order.ship.address) {
    const a = order.ship.address;
    destination = [`${a.calle} ${a.numero}`, a.piso, `${a.localidad}, ${a.provincia}`].filter(Boolean).join(', ');
  }
  if (order.ship.method === 'sucursal') {
    const branch = await branchById(order.ship.branchId ?? '');
    if (!branch) return json(400, { error: 'datos', campos: ['sucursal'] });
    destination = `Sucursal Andreani ${branch.name} (${branch.address})`;
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || clientAddress;
  try {
    const pref = await createPreference(
      toPreference(order, { origin: self.origin, shipCost, destination, ip, ua: request.headers.get('user-agent') ?? undefined }),
    );
    return json(200, { url: pref.init_point, ref: order.ref, total: shipCost + totalOf(order.items) });
  } catch {
    return json(502, { error: 'red' });
  }
};
