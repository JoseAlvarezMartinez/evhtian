/**
 * Stock en vivo: el que se contó en src/data/catalog.ts (`stock`, en la fecha `stockCountedAt`) menos los ambos de
 * los pagos de Mercado Pago hechos en la web desde entonces (aprobados, en revisión o en efectivo sin vencer).
 * Sin Mercado Pago, o si no responde, queda el stock contado.
 *
 * Solo para el servidor.
 */
import { colors, models, stockFor, stockKey, stockCountedAt } from '../data/catalog';
import { holdsStock, itemsOf, payEnabled, searchPayments } from './mercadopago';

/** Ambos disponibles por modelo, color y talle (essential-bordo-M). Puede dar negativo si se vendió de más: se ve en /pedidos/. */
export type StockMap = Record<string, number>;

export const countedStock = (): StockMap =>
  Object.fromEntries(
    models.flatMap((m) => colors.flatMap((c) => m.sizes.map((s) => [stockKey(m.id, c.id, s), stockFor(m.id, c.id, s)]))),
  );

let cached: { at: number; map: StockMap } | null = null;
const TTL = 20_000;

/** `live` es falso si el número es el contado (sin Mercado Pago o sin respuesta). `fresh` saltea la memoria de 20 s. */
export async function liveStock({ fresh = false } = {}): Promise<{ map: StockMap; live: boolean }> {
  if (!payEnabled) return { map: countedStock(), live: false };
  if (!fresh && cached && Date.now() - cached.at < TTL) return { map: { ...cached.map }, live: true };
  try {
    const map = countedStock();
    const payments = await searchPayments(Date.parse(stockCountedAt));
    for (const p of payments.filter((x) => holdsStock(x))) {
      for (const item of await itemsOf(p)) {
        const key = stockKey(item.model, item.color, item.size);
        if (key in map) map[key] = (map[key] ?? 0) - item.qty;
      }
    }
    cached = { at: Date.now(), map };
    return { map: { ...map }, live: true };
  } catch {
    // Mercado Pago no respondió: mejor mostrar el stock contado que frenar la tienda (se ve en los logs).
    return { map: cached ? { ...cached.map } : countedStock(), live: false };
  }
}

/** Lo que ve la clienta: nunca menos de 0. */
export const publicStock = (map: StockMap): StockMap =>
  Object.fromEntries(Object.entries(map).map(([k, v]) => [k, Math.max(0, v)]));
