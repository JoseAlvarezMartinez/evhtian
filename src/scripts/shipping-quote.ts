/**
 * Cotizador de envío (componente ShippingQuote): pide /api/envio/ con el código postal y muestra las tarifas de
 * Andreani. El código postal queda guardado en el navegador para no pedirlo dos veces (ficha → /pagar/).
 * El envío del pedido se elige en /pagar/ (src/scripts/checkout.ts). Todo el texto se inserta con textContent.
 */
import { formatARS, whatsappHref } from '../config/site';
import { andreaniDays, dispatchDays, postalCode, quoteMaxItems, tigre } from '../config/shipping';
import { trackCustom } from './tracking';

const CP_KEY = 'evhtian-cp-v1';

const SERVICES = [
  { id: 'domicilio', label: 'A domicilio' },
  { id: 'sucursal', label: 'A sucursal Andreani' },
] as const;
type ServiceId = (typeof SERVICES)[number]['id'];

type Quote = { cp: string; n: number } & Partial<Record<ServiceId, number>>;
type QuoteError = { error: 'cp' | 'sin-tarifa' | 'red'; cp?: string };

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

export function setupShipQuotes() {
  const roots = Array.from(document.querySelectorAll<HTMLElement>('[data-ship-quote]'));
  const inputs = roots.map((r) => r.querySelector<HTMLInputElement>('[data-ship-cp]'));
  const saved = readCp();
  if (saved) inputs.forEach((i) => i && !i.value && (i.value = saved));

  type Widget = { root: HTMLElement; input: HTMLInputElement; last: () => Quote | null; reset: () => void };
  const widgets: Widget[] = [];

  /** El último código postal cotizado pasa a los demás cotizadores de la página. */
  const shareCp = (from: HTMLElement, cp: string) =>
    widgets.forEach((w) => {
      if (w.root === from || w.input.value === cp) return;
      w.input.value = cp;
      const q = w.last();
      if (q && q.cp !== cp) w.reset();
    });

  roots.forEach((root) => {
    const input = root.querySelector<HTMLInputElement>('[data-ship-cp]');
    const btn = root.querySelector<HTMLButtonElement>('[data-ship-go]');
    const msg = root.querySelector<HTMLElement>('[data-ship-msg]');
    const list = root.querySelector<HTMLElement>('[data-ship-options]');
    const note = root.querySelector<HTMLElement>('[data-ship-note]');
    if (!input || !btn || !msg || !list || !note) return;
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
      const offered = SERVICES.filter((s) => typeof q[s.id] === 'number');
      list.replaceChildren(
        ...offered.map((s) => {
          const li = el('li', 'sq-opt');
          li.append(el('span', 'sq-opt-name', s.label), el('span', 'sq-opt-price tnum', formatARS(q[s.id]!)));
          return li;
        }),
      );
      list.hidden = false;
      const inTigre = tigre.postalCodes.includes(q.cp);
      note.textContent =
        `Despachamos en ${dispatchDays} días hábiles desde que se confirma el pago y Andreani entrega en ${andreaniDays}.` +
        (inTigre ? ` En ${tigre.zone} también te lo llevamos en mano y podés pagar en efectivo al recibir.` : '');
      note.hidden = false;
    };

    const run = async () => {
      const cp = postalCode(input.value);
      const n = Number(root.dataset.items ?? 1);
      if (!cp) {
        last = null;
        showError({ error: 'cp' }, n);
        input.focus();
        return;
      }
      if (n < 1) return reset();
      if (n > quoteMaxItems) {
        last = null;
        showError({ error: 'red', cp }, n);
        msg.textContent = `Para más de ${quoteMaxItems} ambos te cotizamos el envío por WhatsApp.`;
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
    };

    btn.addEventListener('click', () => void run());
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      btn.click();
    });
    // Si cambia el código postal después de cotizar, la tarifa anterior deja de valer.
    input.addEventListener('input', () => {
      if (last && postalCode(input.value) !== last.cp) reset();
    });

    widgets.push({ root, input, last: () => last, reset });
  });
}
