/**
 * Carrito guardado en el navegador (localStorage), compartido por main.ts (fichas y carrito) y checkout.ts (/pagar/).
 * Cada cambio avisa con el evento «evhtian:cart» para que la otra parte se actualice.
 */
import { isVariant, type LineItem } from '../data/catalog';

export type Item = LineItem;

const KEY = 'evhtian-cart-v1';
export const MAX_QTY = 50;

function isItem(x: unknown): x is Item {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return isVariant(o.model, o.color, o.size) && Number.isInteger(o.qty) && (o.qty as number) > 0;
}

export function loadCart(): Item[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(isItem).map((i) => ({ ...i, qty: Math.min(i.qty, MAX_QTY) }));
  } catch {
    return [];
  }
}

export function storeCart(items: Item[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* almacenamiento no disponible: el carrito vive solo en esta pestaña */
  }
  window.dispatchEvent(new CustomEvent('evhtian:cart'));
}

/** Pedido pagado: /pedido/ vacía el carrito (main.ts escucha «evhtian:cart-clear»). */
export function clearCart() {
  window.dispatchEvent(new CustomEvent('evhtian:cart-clear'));
}

/** Stock en vivo por SKU (essential-bordo): main.ts lo aplica a fichas, tarjetas y carrito. */
export function shareStock(map: Record<string, number>) {
  window.dispatchEvent(new CustomEvent('evhtian:stock', { detail: map }));
}
