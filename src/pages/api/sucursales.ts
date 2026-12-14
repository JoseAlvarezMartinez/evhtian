/**
 * GET /api/sucursales/?cp=1648: las sucursales de Andreani más cercanas a un código postal, para el envío a
 * sucursal en /pagar/. La CDN de Vercel lo guarda un día.
 */
import type { APIRoute } from 'astro';
import { postalCode } from '../../config/shipping';
import { branchesNear } from '../../lib/andreani';

export const prerender = false;

const json = (status: number, body: unknown, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

export const GET: APIRoute = async ({ url }) => {
  const cp = postalCode(url.searchParams.get('cp'));
  if (!cp) return json(400, { error: 'cp' });
  const list = await branchesNear(cp);
  if (!list) return json(502, { error: 'red' });
  return json(200, { cp, sucursales: list }, 'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400');
};
