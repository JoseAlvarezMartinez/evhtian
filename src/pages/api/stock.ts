/**
 * GET /api/stock/: ambos disponibles por modelo, color y talle ({ stock: { "essential-bordo-M": 2, … }, live }).
 * Las fichas y el carrito lo piden al cargar para mostrar el stock real (las páginas son estáticas).
 * La CDN de Vercel lo guarda 20 segundos; el navegador, nada.
 */
import type { APIRoute } from 'astro';
import { liveStock, publicStock } from '../../lib/stock';

export const prerender = false;

export const GET: APIRoute = async () => {
  const { map, live } = await liveStock();
  return new Response(JSON.stringify({ stock: publicStock(map), live }), {
    headers: {
      'content-type': 'application/json',
      // El navegador pregunta siempre (si usara una copia vieja, mostraría stock que ya se vendió); la CDN de Vercel
      // guarda la respuesta unos segundos para no consultar Mercado Pago en cada visita.
      'cache-control': 'no-cache',
      'vercel-cdn-cache-control': live ? 'max-age=20, stale-while-revalidate=40' : 'max-age=60',
    },
  });
};
