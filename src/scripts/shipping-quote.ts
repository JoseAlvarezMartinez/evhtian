/**
 * Cotizador de envío (componente ShippingQuote): pide /api/envio/ con el código postal y muestra las tarifas de
 * Andreani. El código postal queda guardado en el navegador para no pedirlo dos veces (ficha → pedido).
 * En el pedido (mode «pick») cotiza la cantidad del carrito, deja elegir domicilio o sucursal y avisa a main.ts
 * para sumar el envío al total y al mensaje de WhatsApp. Todo el texto se inserta con textContent.
 */
import { formatARS, whatsappHref } from '../config/site';
import { andreaniDays, dispatchDays, postalCode, quoteMaxItems, tigre } from '../config/shipping';
import { trackCustom } from './tracking';

const CP_KEY = 'evhtian-cp-v1';

const SERVICES = [
  { id: 'domicilio', label: 'A domicilio', long: 'Andreani a domicilio' },
  { id: 'sucursal', label: 'A sucursal Andreani', long: 'Andreani a sucursal' },
] as const;
type ServiceId = (typeof SERVICES)[number]['id'];

type Quote = { cp: string; n: number } & Partial<Record<ServiceId, number>>;
type QuoteError = { error: 'cp' | 'sin-tarifa' | 'red'; cp?: string };

/** Envío elegido en el pedido, para el total y el mensaje de WhatsApp. */
export type ShipChoice = { label: string; price: number; cp: string };

export interface ShipQuotes {
  /** Envío elegido en el pedido (solo si cotizó la cantidad actual del carrito). */
  choice(qty: number): ShipChoice | null;
  /** Cambió la cantidad del carrito: vuelve a cotizar si ya había un código postal cotizado. */
  cartChanged(qty: number): void;
  /** Se abrió el pedido: si ya hay un código postal guardado y nada cotizado, cotiza solo. */
  cartOpened(qty: number): void;
}

const plural = (n: number) => (n === 1 ? 'ambo' : 'ambos');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const readCp = () => {
  try {
    return localStorage.getItem(CP_KEY) ?? '';
  } catch {
    return '';
  }
};
const saveCp = (cp: string) => {
  try {
    localStorage.setItem(CP_KEY, cp);
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
};

/* Una sola consulta por código postal y cantidad mientras la página está abierta. */
const cache = new Map<string, Promise<Quote | QuoteError>>();
function fetchQuote(cp: string, n: number): Promise<Quote | QuoteError> {
  const key = `${cp}:${n}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = fetch(`/api/envio/?cp=${cp}&n=${n}`, { headers: { accept: 'application/json' } })
    .then(async (res): Promise<Quote | QuoteError> => {
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (res.ok && data && SERVICES.some((s) => typeof data[s.id] === 'number')) {
        const q: Quote = { cp, n };
        SERVICES.forEach((s) => {
          if (typeof data[s.id] === 'number') q[s.id] = data[s.id] as number;
        });
        return q;
      }
      if (res.status === 404) return { error: 'sin-tarifa', cp };
      if (res.status === 400) return { error: 'cp' };
      return { error: 'red', cp };
    })
    .catch((): QuoteError => ({ error: 'red', cp }));
  cache.set(key, p);
  // Los errores de red no se guardan: el próximo intento vuelve a preguntar.
  void p.then((r) => 'error' in r && r.error === 'red' && cache.delete(key));
  return p;
}

/** `cartItems`: ambos del pedido (lo que cotiza el cotizador del carrito). `onChange`: cambió el envío elegido. */
export function setupShipQuotes(cartItems: () => number, onChange: () => void): ShipQuotes {
  const roots = Array.from(document.querySelectorAll<HTMLElement>('[data-ship-quote]'));
  const inputs = roots.map((r) => r.querySelector<HTMLInputElement>('[data-ship-cp]'));
  const saved = readCp();
  if (saved) inputs.forEach((i) => i && !i.value && (i.value = saved));

  type Widget = { root: HTMLElement; input: HTMLInputElement; pick: boolean; run: (n?: number) => void; last: () => Quote | null; reset: () => void };
  const widgets: Widget[] = [];
  let cart: Widget | undefined;

  /** El último código postal cotizado pasa a los demás cotizadores de la página (ficha → pedido). */
  const shareCp = (from: HTMLElement, cp: string) =>
    widgets.forEach((w) => {
      if (w.root === from || w.input.value === cp) return;
      w.input.value = cp;
      const q = w.last();
      if (q && q.cp !== cp) {
        w.reset();
        if (w.pick) onChange();
      }
    });

  roots.forEach((root) => {
    const input = root.querySelector<HTMLInputElement>('[data-ship-cp]');
    const btn = root.querySelector<HTMLButtonElement>('[data-ship-go]');
    const msg = root.querySelector<HTMLElement>('[data-ship-msg]');
    const list = root.querySelector<HTMLElement>('[data-ship-options]');
    const note = root.querySelector<HTMLElement>('[data-ship-note]');
    if (!input || !btn || !msg || !list || !note) return;
    const pick = root.dataset.mode === 'pick';
    let last: Quote | null = null;
    let seq = 0;

    const reset = () => {
      last = null;
      seq++;
      root.classList.remove('is-loading', 'is-error');
      btn.disabled = false;
      msg.replaceChildren();
      list.hidden = true;
      list.replaceChildren();
      note.hidden = true;
    };

    const showError = (r: QuoteError, n: number) => {
      root.classList.add('is-error');
      list.hidden = true;
      note.hidden = true;
      if (r.error === 'cp') {
        msg.textContent = 'Escribí los 4 números de tu código postal, por ejemplo 1648.';
        return;
      }
      const ask = el('a', '', 'consultanos por WhatsApp');
      ask.href = whatsappHref(`¡Hola Evhtian! Quiero cotizar el envío.\nCódigo postal: ${r.cp ?? ''}\nCantidad de ambos: ${n}`);
      ask.target = '_blank';
      ask.rel = 'noopener noreferrer';
      ask.dataset.waReason = 'envio';
      msg.replaceChildren(
        r.error === 'sin-tarifa'
          ? `No encontramos una tarifa de Andreani para el código postal ${r.cp}. Revisalo o `
          : 'No pudimos calcular el envío en este momento. Probá de nuevo en un rato o ',
        ask,
        '.',
      );
    };

    const showQuote = (q: Quote) => {
      root.classList.remove('is-error');
      msg.textContent = `Envío de ${q.n} ${plural(q.n)} al código postal ${q.cp}:`;
      const previous = list.querySelector<HTMLInputElement>('input:checked')?.value;
      const offered = SERVICES.filter((s) => typeof q[s.id] === 'number');
      list.replaceChildren(
        ...offered.map((s, i) => {
          const price = formatARS(q[s.id]!);
          if (!pick) {
            const li = el('li', 'sq-opt');
            li.append(el('span', 'sq-opt-name', s.label), el('span', 'sq-opt-price tnum', price));
            return li;
          }
          const label = el('label', 'sq-opt');
          const radio = el('input');
          radio.type = 'radio';
          radio.name = 'envio';
          radio.value = s.id;
          radio.checked = previous ? previous === s.id : i === 0;
          radio.addEventListener('change', onChange);
          const body = el('span', 'sq-opt-body');
          body.append(el('span', 'sq-opt-name', s.label), el('span', 'sq-opt-price tnum', price));
          label.append(radio, body);
          return label;
        }),
      );
      if (pick && !list.querySelector('input:checked')) list.querySelector<HTMLInputElement>('input')?.click();
      list.hidden = false;
      const inTigre = tigre.postalCodes.includes(q.cp);
      note.textContent =
        `Despachamos en ${dispatchDays} días hábiles desde que se confirma el pago y Andreani entrega en ${andreaniDays}.` +
        (inTigre ? ` En ${tigre.zone} también te lo llevamos en mano y podés pagar en efectivo al recibir.` : '');
      note.hidden = false;
    };

    const run = async (count?: number) => {
      const cp = postalCode(input.value);
      const n = count ?? (pick ? cartItems() : Number(root.dataset.items ?? 1));
      if (!cp) {
        last = null;
        showError({ error: 'cp' }, n);
        if (pick) onChange();
        input.focus();
        return;
      }
      if (n < 1) return reset();
      if (n > quoteMaxItems) {
        last = null;
        showError({ error: 'red', cp }, n);
        msg.textContent = `Para más de ${quoteMaxItems} ambos te cotizamos el envío por WhatsApp.`;
        if (pick) onChange();
        return;
      }
      input.value = cp;
      saveCp(cp);
      shareCp(root, cp);
      const mine = ++seq;
      root.classList.add('is-loading');
      root.classList.remove('is-error');
      btn.disabled = true;
      msg.textContent = 'Calculando el envío…';
      list.hidden = true;
      note.hidden = true;
      const r = await fetchQuote(cp, n);
      if (mine !== seq) return;
      root.classList.remove('is-loading');
      btn.disabled = false;
      if ('error' in r) {
        last = null;
        showError(r, n);
      } else {
        last = r;
        showQuote(r);
        trackCustom('ShippingQuote', { num_items: n, content_type: 'product', ...(root.dataset.model && { model: root.dataset.model }) });
      }
      if (pick) onChange();
    };

    btn.addEventListener('click', () => void run());
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault(); // en el pedido, Enter cotiza en vez de enviar el pedido
      btn.click();
    });
    // Si cambia el código postal después de cotizar, la tarifa anterior deja de valer.
    input.addEventListener('input', () => {
      if (last && postalCode(input.value) !== last.cp) {
        reset();
        if (pick) onChange();
      }
    });

    const widget: Widget = { root, input, pick, run: (n) => void run(n), last: () => last, reset };
    widgets.push(widget);
    if (pick) cart = widget;
  });

  return {
    choice(qty) {
      const q = cart?.last();
      if (!cart || !q || q.n !== qty) return null;
      const id = cart.root.querySelector<HTMLInputElement>('[data-ship-options] input:checked')?.value as ServiceId | undefined;
      const service = SERVICES.find((s) => s.id === id);
      const price = service && q[service.id];
      return service && typeof price === 'number' ? { label: service.long, price, cp: q.cp } : null;
    },
    cartChanged(qty) {
      const q = cart?.last();
      if (!cart || !q || q.n === qty) return;
      if (qty < 1) cart.reset();
      else cart.run(qty);
    },
    cartOpened(qty) {
      if (!cart || cart.last() || qty < 1) return;
      const input = cart.root.querySelector<HTMLInputElement>('[data-ship-cp]');
      if (input && postalCode(input.value)) cart.run(qty);
    },
  };
}
