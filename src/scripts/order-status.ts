/**
 * /pedido/: lee la vuelta de Mercado Pago (?payment_id=…&external_reference=…&status=…), pregunta el estado real a
 * /api/pedido/ (los parámetros de la URL se pueden inventar; el estado del servidor no) y muestra lo que corresponde.
 * Pago aprobado: vacía el carrito y manda la compra al Pixel con event_id «mp-<pago>», el mismo que usa /api/mp/
 * para la API de Conversiones, así Meta la cuenta una sola vez. Todo el texto se inserta con textContent.
 */
import { formatARS, priceOf, whatsappHref } from '../config/site';
import { andreaniDays, dispatchDays } from '../config/shipping';
import { colors, models, skuFor, type ColorId, type LineItem, type ModelId } from '../data/catalog';
import { clearCart } from './cart-store';

type Order = {
  id: string;
  ref: string;
  estado: 'aprobado' | 'pendiente' | 'rechazado' | 'devuelto' | 'otro';
  detalle: string;
  total: number;
  envio: { metodo: string; costo: number };
  items: LineItem[];
  medio: string;
  cupon: string;
  vence: string;
};

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));
const modelName = (id: ModelId) => models.find((m) => m.id === id)?.name ?? id;
const colorName = (id: ColorId) => colors.find((c) => c.id === id)?.name ?? id;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const show = (state: string) => $$<HTMLElement>('[data-state]').forEach((n) => (n.hidden = n.dataset.state !== state));

/** Motivos de rechazo más comunes, en palabras simples. */
const reasons: Record<string, string> = {
  cc_rejected_insufficient_amount: 'La tarjeta no tiene saldo o límite suficiente.',
  cc_rejected_bad_filled_card_number: 'Revisá el número de la tarjeta.',
  cc_rejected_bad_filled_date: 'Revisá la fecha de vencimiento de la tarjeta.',
  cc_rejected_bad_filled_security_code: 'Revisá el código de seguridad de la tarjeta.',
  cc_rejected_bad_filled_other: 'Revisá los datos de la tarjeta.',
  cc_rejected_call_for_authorize: 'Tu banco pide que autorices el pago: llamalo o usá otra tarjeta.',
  cc_rejected_card_disabled: 'La tarjeta no está activa: llamá a tu banco para activarla.',
  cc_rejected_duplicated_payment: 'Ya hiciste un pago igual hace un momento. Si te lo cobraron, escribinos.',
  cc_rejected_high_risk: 'Mercado Pago no aprobó el pago por seguridad. Probá con otro medio de pago.',
  cc_rejected_max_attempts: 'Hiciste muchos intentos con esa tarjeta. Probá con otra.',
};

(async () => {
  const page = $('[data-order-page]');
  if (!page) return;
  const params = new URLSearchParams(location.search);
  const id = params.get('payment_id') ?? params.get('collection_id') ?? '';
  const ref = params.get('external_reference') ?? '';
  const urlStatus = params.get('status') ?? params.get('collection_status') ?? '';

  // Volvió sin pagar («Volver al sitio» en Mercado Pago).
  if (!/^\d+$/.test(id) || !/^EVH-[A-Z0-9]{5}$/.test(ref)) {
    show(urlStatus === 'null' || !id || id === 'null' ? 'cancelado' : 'error');
    return;
  }

  let order: Order | null = null;
  for (let attempt = 0; attempt < 4 && !order; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1500 * attempt));
    try {
      const res = await fetch(`/api/pedido/?id=${encodeURIComponent(id)}&ref=${encodeURIComponent(ref)}`);
      if (res.ok) order = (await res.json()) as Order;
      else if (res.status === 404 || res.status === 400) break;
    } catch {
      /* se reintenta */
    }
  }

  const wa = $<HTMLAnchorElement>('[data-order-wa]');
  if (wa) wa.href = whatsappHref(`¡Hola Evhtian! Tengo una consulta sobre mi pedido ${ref}.`);
  $$('[data-order-ref]').forEach((n) => (n.textContent = `Pedido ${ref}`));

  if (!order) {
    show('error');
    return;
  }

  // Detalle del pedido
  const box = $('[data-order-box]');
  const list = $('[data-order-items]');
  const totals = $('[data-order-totals]');
  if (box && list && totals && order.items.length) {
    list.replaceChildren(
      ...order.items.map((i) => {
        const li = el('li');
        li.append(el('span', undefined, `${i.qty} × Ambo ${modelName(i.model)} · ${colorName(i.color)} · Talle ${i.size}`), el('span', 'tnum', formatARS(i.qty * priceOf(i.model))));
        return li;
      }),
    );
    const row = (label: string, value: string) => {
      const div = el('div');
      div.append(el('dt', undefined, label), el('dd', undefined, value));
      return div;
    };
    const shipName = order.envio.metodo === 'tigre' ? 'Entrega en mano en Tigre' : order.envio.metodo === 'sucursal' ? 'Envío a sucursal Andreani' : 'Envío a domicilio';
    totals.replaceChildren(row(shipName, order.envio.costo ? formatARS(order.envio.costo) : 'Sin costo'), row(order.estado === 'aprobado' ? 'Total pagado' : 'Total', formatARS(order.total)));
    box.hidden = false;
  }

  if (order.estado === 'aprobado') {
    show('aprobado');
    const steps = $('[data-order-steps]');
    const tigre = order.envio.metodo === 'tigre';
    const lines = tigre
      ? ['Te escribimos por WhatsApp para coordinar el día y el horario.', 'Te llevamos tu ambo en mano, en Tigre.']
      : [
          `Preparamos tu pedido y lo despachamos en ${dispatchDays} días hábiles.`,
          'Te mandamos por WhatsApp el número de seguimiento de Andreani.',
          `Andreani lo entrega en ${andreaniDays}${order.envio.metodo === 'sucursal' ? ' en la sucursal que elegiste' : ''}.`,
        ];
    steps?.replaceChildren(...lines.map((t) => el('li', undefined, t)));
    try {
      const name = (JSON.parse(sessionStorage.getItem('evhtian-checkout-v1') ?? '{}') as { nombre?: string }).nombre?.trim();
      const title = $('[data-order-title]');
      if (name && title) title.textContent = `¡Gracias, ${name.split(' ')[0]}! Recibimos tu pago`;
      sessionStorage.removeItem('evhtian-checkout-v1');
      sessionStorage.removeItem('evhtian-ref-v1');
      sessionStorage.removeItem('evhtian-envio-v1');
    } catch {
      /* sin almacenamiento */
    }
    clearCart();
    purchase(order);
    return;
  }

  if (order.estado === 'pendiente') {
    show('pendiente');
    const text = $('[data-order-pending]');
    const due = order.vence ? new Date(order.vence).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
    if (text) {
      text.textContent = order.cupon
        ? `Tu ambo queda reservado${due ? ` hasta el ${due}` : ''}. Pagá el cupón en Rapipago o Pago Fácil y, apenas se acredite, preparamos tu pedido.`
        : 'Mercado Pago está revisando el pago. Apenas se apruebe te llega un email y preparamos tu pedido; no hace falta que hagas nada.';
    }
    const coupon = $<HTMLAnchorElement>('[data-order-coupon]');
    if (coupon && order.cupon) {
      coupon.href = order.cupon;
      coupon.hidden = false;
    }
    try {
      sessionStorage.removeItem('evhtian-ref-v1');
    } catch {
      /* idem */
    }
    clearCart();
    return;
  }

  if (order.estado === 'rechazado') {
    show('rechazado');
    const reason = reasons[order.detalle];
    const text = $('[data-order-reason]');
    if (text && reason) text.textContent = `${reason} Tu pedido sigue guardado: podés volver a intentarlo.`;
    if (box) box.hidden = true;
    return;
  }

  show('error');
})();

/** Compra para el Pixel, una sola vez por pago (si recarga la página no se repite). */
function purchase(order: Order) {
  const key = 'evhtian-compras-v1';
  try {
    const done = JSON.parse(localStorage.getItem(key) ?? '[]') as string[];
    if (done.includes(order.id)) return;
    localStorage.setItem(key, JSON.stringify([...done, order.id].slice(-20)));
  } catch {
    /* sin almacenamiento: se manda igual (Meta la deduplica por event_id) */
  }
  const bySku = new Map<string, number>();
  for (const i of order.items) bySku.set(skuFor(i.model, i.color), (bySku.get(skuFor(i.model, i.color)) ?? 0) + i.qty);
  const contents = [...bySku].map(([id, quantity]) => ({ id, quantity, item_price: priceOf(id.split('-')[0] as ModelId) }));
  window.fbq?.(
    'track',
    'Purchase',
    {
      value: order.total,
      currency: 'ARS',
      content_type: 'product',
      content_ids: contents.map((c) => c.id),
      contents,
      num_items: order.items.reduce((s, i) => s + i.qty, 0),
      order_id: order.ref,
    },
    { eventID: `mp-${order.id}` },
  );
}
