/**
 * Cotizador de envíos: GET /api/envio/?cp=1648&n=2 → { cp, n, domicilio?, sucursal? } en pesos, con IVA y seguro.
 * Pregunta a Andreani con los datos de la cuenta de la tienda (src/lib/andreani.ts). La respuesta queda guardada en
 * la CDN de Vercel unas horas por código postal y cantidad, así cada destino se le consulta a Andreani pocas veces.
 *
 * Errores: 400 código postal o cantidad inválidos · 404 Andreani no tiene tarifa para ese destino ·
 * 502 Andreani no respondió · 503 falta cargar la cuenta de Andreani.
 */
import type { APIRoute } from 'astro';
import { quote, quoteEnabled } from '../../lib/andreani';
import { postalCode, quoteMaxItems } from '../../config/shipping';

export const prerender = false;

const json = (body: unknown, status: number, cache = 'no-store') =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  });

export const GET: APIRoute = async ({ url }) => {
  if (!quoteEnabled) return json({ error: 'sin-configurar' }, 503);

  const cp = postalCode(url.searchParams.get('cp'));
  const n = Number(url.searchParams.get('n') ?? '1');
  if (!cp) return json({ error: 'cp' }, 400);
  if (!Number.isInteger(n) || n < 1 || n > quoteMaxItems) return json({ error: 'n' }, 400);

  const result = await quote(cp, n);
  if ('prices' in result) {
    // Las tarifas cambian poco: 6 horas en la CDN y, mientras se renueva, se sigue sirviendo la anterior.
    return json({ cp, n, ...result.prices }, 200, 'public, max-age=0, s-maxage=21600, stale-while-revalidate=86400');
  }
  if (result.error === 'tarifa') return json({ error: 'sin-tarifa', cp }, 404, 'public, max-age=0, s-maxage=600');
  return json({ error: 'red' }, 502);
};
