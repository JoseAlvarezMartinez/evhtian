/**
 * Interacciones de la tienda: selección de producto, carrito (localStorage), checkout por WhatsApp,
 * revelados al scroll y estado del header.
 * Sin dependencias. Todo el texto se inserta con textContent (sin innerHTML con datos).
 */
import { formatARS, whatsappHref, priceOf, listPriceOf, saleOffOf, savingOf, totalOf } from '../config/site';
import { models, colors, sizes, sizesFor, skuFor, stockFor, stockKey, stockLabel, sizeLeftLabel, type ColorId, type ModelId, type SizeId } from '../data/catalog';
import { track, trackCustom, captureAttribution, attributionParams, newRef } from './tracking';
import { setupShipQuotes } from './shipping-quote';
import { loadCart, storeCart, MAX_QTY, type Item } from './cart-store';

captureAttribution();

/** ¿Está activo el cobro con Mercado Pago? (etiqueta meta de Base.astro) Con él, el stock se lee en vivo. */
const payOnline = Boolean(document.querySelector('meta[name="evhtian:pagos"]'));
const COLOR_CLASSES = colors.map((c) => `c-${c.id}`);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(sel));

const modelName = (id: ModelId) => models.find((m) => m.id === id)?.name ?? id;
const colorName = (id: ColorId) => colors.find((c) => c.id === id)?.name ?? id;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function setColorClass(el: Element, color: string) {
  el.classList.remove(...COLOR_CLASSES);
  el.classList.add(`c-${color}`);
}

/* --------------------------------------------------------------------------
   Estado del carrito
   -------------------------------------------------------------------------- */
const save = () => storeCart(cart);

let cart: Item[] = loadCart();
/** Formularios de compra de la página: se actualizan cuando cambia el pedido (stock disponible). */
const buyForms: (() => void)[] = [];

const sameItem = (a: Item, b: Omit<Item, 'qty'>) => a.model === b.model && a.color === b.color && a.size === b.size;

/* Stock: cada modelo tiene una cantidad por color y talle. La página trae la de src/data/catalog.ts y, con
   Mercado Pago activo, se reemplaza por la de /api/stock/ (descuenta lo vendido online). Sin talle, suma todos. */
let liveStock: Record<string, number> | null = null;
const stockOf = (model: ModelId, color: ColorId, size?: SizeId): number =>
  size
    ? Math.max(0, liveStock?.[stockKey(model, color, size)] ?? stockFor(model, color, size))
    : sizesFor(model).reduce((sum, s) => sum + stockOf(model, color, s), 0);
const inCart = (model: ModelId, color: ColorId, size?: SizeId) =>
  cart.reduce((s, i) => s + (i.model === model && i.color === color && (!size || i.size === size) ? i.qty : 0), 0);
/** Cuántos más de ese modelo, color y talle se pueden sumar al pedido (sin talle: de todos los talles juntos). */
const available = (model: ModelId, color: ColorId, size?: SizeId): number =>
  size
    ? Math.max(0, Math.min(stockOf(model, color, size), MAX_QTY) - inCart(model, color, size))
    : Math.min(MAX_QTY, sizesFor(model).reduce((sum, s) => sum + available(model, color, s), 0));

function totals() {
  const qty = cart.reduce((s, i) => s + i.qty, 0);
  return { qty, total: totalOf(cart), saving: cart.reduce((s, i) => s + i.qty * savingOf(i.model), 0) };
}

function addItem(item: Item) {
  const qty = Math.min(item.qty, available(item.model, item.color, item.size));
  if (qty <= 0) return;
  const found = cart.find((i) => sameItem(i, item));
  if (found) found.qty += qty;
  else cart.push({ ...item, qty });
  save();
  renderCart();
  bumpBadge();
}

function setQty(index: number, qty: number) {
  const item = cart[index];
  if (!item) return;
  if (qty <= 0) cart.splice(index, 1);
  else item.qty = Math.min(qty, item.qty + available(item.model, item.color, item.size));
  save();
  renderCart();
}

/* --------------------------------------------------------------------------
   Render del carrito
   -------------------------------------------------------------------------- */
const dialog = $<HTMLDialogElement>('[data-cart]');
const itemsList = $('[data-cart-items]');
const garmentTemplates: Record<string, HTMLTemplateElement | null> = {
  essential: $<HTMLTemplateElement>('#tpl-garment-essential'),
  terra: $<HTMLTemplateElement>('#tpl-garment-terra'),
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconSvg(name: 'minus' | 'plus' | 'trash') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const d = {
    minus: 'M5 12h14',
    plus: 'M12 5v14M5 12h14',
    trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7',
  }[name];
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function thumb(item: Item) {
  const wrap = el('span', `thumb c-${item.color}`);
  const photo = $<HTMLTemplateElement>(`#tpl-thumb-${item.model}-${item.color}`);
  const photoImg = photo?.content.firstElementChild?.cloneNode(true);
  if (photoImg) {
    wrap.classList.add('thumb--photo');
    wrap.append(photoImg);
    return wrap;
  }
  const tpl = garmentTemplates[item.model];
  const svg = tpl?.content.firstElementChild?.cloneNode(true) as SVGElement | undefined;
  if (svg) {
    svg.querySelectorAll('defs, .g-shade, .g-fold').forEach((n) => n.remove());
    wrap.append(svg);
  }
  return wrap;
}

const setText = (sel: string, value: string) => {
  const node = $(sel);
  if (node) node.textContent = value;
};


function renderCart() {
  const { qty, total, saving } = totals();

  // Badge del header
  $$('[data-cart-count]').forEach((badge) => {
    badge.textContent = String(qty);
    badge.hidden = qty === 0;
  });
  $$('[data-cart-label]').forEach((btn) =>
    btn.setAttribute('aria-label', `Abrir carrito, ${qty} ${plural(qty, 'ambo', 'ambos')}`),
  );

  const heading = $('[data-cart-heading-count]');
  if (heading) heading.textContent = qty ? `(${qty} ${plural(qty, 'ambo', 'ambos')})` : '';

  if (itemsList) {
    itemsList.replaceChildren(
      ...cart.map((item, index) => {
        const li = el('li', 'item');
        const info = el('div', 'it-info');
        info.append(
          el('p', 'it-name', `Ambo ${modelName(item.model)}`),
          el('p', 'it-meta', `${colorName(item.color)} · Talle ${item.size}`),
        );
        const controls = el('div', 'it-controls');
        const q = el('div', 'qty');
        const dec = el('button');
        dec.type = 'button';
        dec.setAttribute('aria-label', `Restar uno: Ambo ${modelName(item.model)} ${colorName(item.color)} talle ${item.size}`);
        dec.append(iconSvg('minus'));
        dec.addEventListener('click', () => setQty(index, item.qty - 1));
        const val = el('span', 'qty-value tnum', String(item.qty));
        const inc = el('button');
        inc.type = 'button';
        inc.disabled = available(item.model, item.color, item.size) <= 0;
        inc.setAttribute('aria-label', `Sumar uno: Ambo ${modelName(item.model)} ${colorName(item.color)} talle ${item.size}`);
        inc.append(iconSvg('plus'));
        inc.addEventListener('click', () => setQty(index, item.qty + 1));
        q.append(dec, val, inc);
        const rm = el('button', 'it-remove');
        rm.type = 'button';
        rm.setAttribute('aria-label', `Quitar Ambo ${modelName(item.model)} ${colorName(item.color)} talle ${item.size}`);
        rm.append(iconSvg('trash'));
        rm.addEventListener('click', () => setQty(index, 0));
        controls.append(q, rm);
        info.append(controls);
        li.append(thumb(item), info, el('p', 'it-price tnum', formatARS(item.qty * priceOf(item.model))));
        return li;
      }),
    );
  }

  // Subtotal de los ambos: el envío y el medio de pago se eligen en /pagar/.
  setText('[data-total]', formatARS(total));
  setText('[data-saving]', formatARS(saving));
  const savingRow = $('[data-saving-row]');
  if (savingRow) savingRow.hidden = saving <= 0;

  dialog?.classList.toggle('has-items', qty > 0);
  // Lo que está en el pedido descuenta del stock que muestra cada ficha.
  buyForms.forEach((refresh) => refresh());
}

function bumpBadge() {
  $$('[data-cart-count]').forEach((badge) => {
    badge.classList.remove('bump');
    void badge.offsetWidth;
    badge.classList.add('bump');
  });
}

function openCart() {
  if (!dialog || dialog.open) return;
  dialog.showModal();
}
function closeCart() {
  dialog?.close();
}

$$('[data-cart-open]').forEach((b) => b.addEventListener('click', openCart));
$$('[data-cart-close]').forEach((b) => b.addEventListener('click', closeCart));
// «Ir a pagar» estando ya en /pagar/ (abrió el carrito con «Modificar pedido»): solo cierra el carrito.
$$('[data-go-pay]').forEach((a) =>
  a.addEventListener('click', (e) => {
    if (!location.pathname.startsWith('/pagar')) return;
    e.preventDefault();
    closeCart();
  }),
);
dialog?.addEventListener('click', (e) => {
  if (e.target === dialog) closeCart();
});

/* --------------------------------------------------------------------------
   Formularios de compra
   -------------------------------------------------------------------------- */
function selectedValue(form: HTMLFormElement, attr: string) {
  return $<HTMLInputElement>(`input[${attr}]:checked`, form)?.value;
}

/* Visores de producto: cambian modelo/color de fotos o ilustraciones sin recargar */
function setViewer(viewer: Element, opts: { model?: ModelId; color?: ColorId }) {
  const v = viewer as HTMLElement;
  const model = (opts.model ?? v.dataset.model) as ModelId;
  const color = (opts.color ?? v.dataset.color) as ColorId;
  if (!model || !color) return;
  v.dataset.model = model;
  v.dataset.color = color;
  setColorClass(v, color);
  $$('[data-model-view]', v).forEach((n) => n.classList.toggle('is-active', n.getAttribute('data-model-view') === model));
  const scope = $(`[data-model-view="${model}"]`, v) ?? v;
  $$('[data-color-view]', scope).forEach((n) => n.classList.toggle('is-active', n.getAttribute('data-color-view') === color));
  $$('[data-set-model]', v).forEach((n) => n.setAttribute('aria-pressed', String(n.getAttribute('data-set-model') === model)));
  $$('[data-set-color]', v).forEach((n) => n.setAttribute('aria-pressed', String(n.getAttribute('data-set-color') === color)));
  $$('[data-viewer-model-name]', v).forEach((n) => (n.textContent = modelName(model)));
  $$('[data-viewer-color-name]', v).forEach((n) => (n.textContent = colorName(color)));
  $$<HTMLAnchorElement>('[data-viewer-link]', v).forEach((a) => (a.href = `/ambos/${model}/?color=${color}`));
  // Precio del modelo elegido (panel rápido del inicio): Essential y Terra no cuestan lo mismo.
  $$('[data-viewer-price]', v).forEach((n) => (n.textContent = formatARS(priceOf(model))));
  $$('[data-viewer-list-price]', v).forEach((n) => (n.textContent = formatARS(listPriceOf(model))));
  $$('[data-viewer-off]', v).forEach((n) => (n.textContent = `−${saleOffOf(model)}%`));
}

function syncForm(form: HTMLFormElement) {
  const container = form.closest('[data-product]') ?? form;
  const color = selectedValue(form, 'data-color-input') as ColorId | undefined;
  const model = form.dataset.model as ModelId;
  if (color) $$('[data-color-name]', form).forEach((n) => (n.textContent = colorName(color)));
  if (container.matches('[data-viewer]')) setViewer(container, { model, color });
  else if (color) setColorClass(container, color);
}

$$<HTMLFormElement>('form[data-buy]').forEach((form) => {
  let qty = 1;
  const qtyValue = $('[data-qty-value]', form);
  const dec = $<HTMLButtonElement>('[data-qty-dec]', form);
  const inc = $<HTMLButtonElement>('[data-qty-inc]', form);
  const hint = $('[data-size-hint]', form);
  const addBtn = $<HTMLButtonElement>('[data-add-btn]', form);

  const stockText = $('[data-stock-text]', form);
  const stockLine = $('[data-stock]', form);
  const current = () => ({
    model: (selectedValue(form, 'data-model-input') ?? form.dataset.model) as ModelId,
    color: selectedValue(form, 'data-color-input') as ColorId | undefined,
    size: selectedValue(form, 'data-size-input') as SizeId | undefined,
  });

  /* Cada talle muestra cuántos quedan en el color elegido; los agotados no se pueden elegir. Si el talle que
     estaba elegido no está en el color nuevo, se desmarca y se avisa. */
  const renderSizes = () => {
    const { model, color } = current();
    if (!color) return;
    $$<HTMLInputElement>('input[data-size-input]', form).forEach((input) => {
      const size = input.value as SizeId;
      const n = stockOf(model, color, size);
      const out = n <= 0;
      if (out && input.checked) {
        input.checked = false;
        if (hint) hint.textContent = `El talle ${size} está agotado en ${colorName(color)}: elegí otro talle o color.`;
      }
      input.disabled = out;
      input.setAttribute('aria-label', out ? `Talle ${size}, stock agotado` : `Talle ${size}, ${sizeLeftLabel(n).toLowerCase()}`);
      const label = input.closest('.size');
      label?.classList.toggle('is-out', out);
      const left = label && $('[data-size-left]', label);
      if (left) left.textContent = sizeLeftLabel(n);
    });
  };

  /* Stock del color y talle elegidos: leyenda, tope de cantidad y botón de agregar. */
  const renderQty = () => {
    renderSizes();
    const { model, color, size } = current();
    const left = color ? available(model, color, size) : MAX_QTY;
    const total = color ? stockOf(model, color, size) : 0;
    qty = Math.max(1, Math.min(qty, left));
    if (qtyValue) qtyValue.textContent = String(qty);
    if (dec) dec.disabled = qty <= 1;
    if (inc) inc.disabled = qty >= left;
    if (addBtn) addBtn.disabled = left <= 0;
    if (color && stockText && stockLine) {
      const where = size ? `${colorName(color)}, talle ${size}` : colorName(color);
      stockText.textContent =
        total > 0 && left <= 0
          ? `Ya sumaste a tu pedido ${total === 1 ? 'el último disponible' : `los ${total} disponibles`} en ${where}`
          : stockLabel(total, colorName(color), size);
      stockLine.classList.toggle('is-out', left <= 0);
    }
  };
  buyForms.push(renderQty);
  dec?.addEventListener('click', () => {
    qty = Math.max(1, qty - 1);
    renderQty();
  });
  inc?.addEventListener('click', () => {
    qty += 1;
    renderQty();
  });

  form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches('[data-size-input], [data-color-input]') && hint) hint.textContent = '';
    syncForm(form);
    renderQty();
    // Eligió color o talle: intención media (sirve para públicos de MOFU/BOFU).
    if (t.matches('[data-color-input], [data-size-input]')) {
      const model = (selectedValue(form, 'data-model-input') ?? form.dataset.model) as ModelId;
      const color = selectedValue(form, 'data-color-input') as ColorId | undefined;
      const size = selectedValue(form, 'data-size-input');
      if (model && color) {
        track('CustomizeProduct', {
          content_ids: [skuFor(model, color)],
          content_name: `Ambo ${modelName(model)}`,
          content_type: 'product',
          model,
          color,
          ...(size && { size }),
          changed: t.matches('[data-color-input]') ? 'color' : 'size',
          value: priceOf(model),
          currency: 'ARS',
        });
      }
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const size = selectedValue(form, 'data-size-input') as SizeId | undefined;
    const color = selectedValue(form, 'data-color-input') as ColorId | undefined;
    const model = (selectedValue(form, 'data-model-input') ?? form.dataset.model) as ModelId;
    if (!size) {
      if (hint) hint.textContent = 'Elegí tu talle para agregar el ambo.';
      $<HTMLInputElement>('[data-size-input]', form)?.focus();
      return;
    }
    if (!color || available(model, color, size) <= 0) return;
    qty = Math.min(qty, available(model, color, size));
    addItem({ model, color, size, qty });
    track('AddToCart', {
      content_ids: [skuFor(model, color)],
      contents: [{ id: skuFor(model, color), quantity: qty, item_price: priceOf(model) }],
      content_name: `Ambo ${modelName(model)}`,
      content_type: 'product',
      model,
      color,
      size,
      value: priceOf(model) * qty,
      currency: 'ARS',
    });
    qty = 1;
    renderQty();
    if (addBtn) {
      addBtn.classList.add('is-done');
      window.setTimeout(() => addBtn.classList.remove('is-done'), 1800);
    }
    window.setTimeout(openCart, reducedMotion ? 0 : 420);
  });

  syncForm(form);
  renderQty();
});

/* --------------------------------------------------------------------------
   Guía de talles (ficha de modelo con medidas)
   Se abre solo cuando la clienta toca «Guía de talles» (nunca sola al elegir
   un talle). Tocar una fila de la tabla elige ese talle en el formulario.
   -------------------------------------------------------------------------- */
(() => {
  const guide = $<HTMLDialogElement>('[data-size-guide]');
  const form = guide && $<HTMLFormElement>(`form[data-buy][data-model="${guide.dataset.model}"]`);
  if (!guide || !form) return;
  const body = $('[data-size-guide-body]', guide);
  const confirm = $<HTMLButtonElement>('[data-size-guide-confirm]', guide);

  const sync = () => {
    const size = selectedValue(form, 'data-size-input');
    $$<HTMLElement>('[data-size-row]', guide).forEach((row) => {
      const on = row.dataset.sizeRow === size;
      row.classList.toggle('is-picked', on);
      $('[data-size-pick]', row)?.setAttribute('aria-pressed', String(on));
    });
    if (confirm) confirm.textContent = size ? `Confirmar talle ${size}` : 'Entendido';
  };
  const open = () => {
    if (guide.open) return;
    sync();
    if (body) body.scrollTop = 0;
    guide.showModal();
    trackCustom('SizeGuideView', { model: guide.dataset.model, content_name: `Ambo ${modelName(guide.dataset.model as ModelId)}` });
  };

  form.addEventListener('change', (e) => {
    if ((e.target as Element).matches('[data-size-input]')) sync();
  });
  $$('[data-size-guide-open]').forEach((b) => b.addEventListener('click', open));
  $$('[data-size-guide-close], [data-size-guide-confirm]', guide).forEach((b) => b.addEventListener('click', () => guide.close()));
  guide.addEventListener('click', (e) => {
    if (e.target === guide) return guide.close();
    const row = (e.target as Element).closest<HTMLElement>('[data-size-row]');
    const input = row && $<HTMLInputElement>(`input[data-size-input][value="${row.dataset.sizeRow}"]`, form);
    // Un talle agotado en el color elegido no se puede elegir desde la tabla.
    if (!input || input.checked || input.disabled) return;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
})();

/* Botones de modelo/color dentro de un visor (inicio y tarjetas) */
let stopHeroCycle = () => {};
document.addEventListener('click', (e) => {
  const t = (e.target as Element).closest('[data-set-color], [data-set-model]');
  const viewer = t?.closest('[data-viewer]');
  if (!t || !viewer || t.closest('form')) return;
  if (t.hasAttribute('data-set-color')) setViewer(viewer, { color: t.getAttribute('data-set-color') as ColorId });
  else setViewer(viewer, { model: t.getAttribute('data-set-model') as ModelId });
  if (viewer.matches('[data-hero]')) stopHeroCycle();
});

/* Página de modelo: ?color=bordo&talle=S preselecciona */
(() => {
  const page = $('[data-product-page]');
  const form = page && $<HTMLFormElement>('form[data-buy]', page);
  if (!form) return;
  const params = new URLSearchParams(location.search);
  const color = params.get('color');
  const size = params.get('talle')?.toUpperCase();
  if (color && colors.some((c) => c.id === color)) {
    const input = $<HTMLInputElement>(`input[data-color-input][value="${color}"]`, form);
    if (input) input.checked = true;
  }
  syncForm(form);
  // Los talles se actualizan con el color del link antes de marcar el talle: si está agotado en ese color, no se marca.
  buyForms.forEach((refresh) => refresh());
  if (size && sizes.includes(size as SizeId)) {
    const input = $<HTMLInputElement>(`input[data-size-input][value="${size}"]`, form);
    if (input && !input.disabled) input.checked = true;
  }
  buyForms.forEach((refresh) => refresh());
  const model = form.dataset.model as ModelId;
  const shown = (selectedValue(form, 'data-color-input') ?? page?.getAttribute('data-color')) as ColorId;
  track('ViewContent', {
    content_ids: [skuFor(model, shown)],
    content_name: `Ambo ${modelName(model)}`,
    content_type: 'product',
    model,
    color: shown,
    value: priceOf(model),
    currency: 'ARS',
  });
})();

/* Cualquier otro link a WhatsApp (consultas, talles, cambios): evento Contact del Pixel y código de
   referencia al final del mensaje, para saber de qué campaña vino la consulta. */
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="https://wa.me/"]');
  if (!a || a.hasAttribute('data-no-track')) return;
  const ref = newRef();
  try {
    const url = new URL(a.href);
    const text = (url.searchParams.get('text') ?? '').replace(/\n*Código: EVH-\w+$/, '');
    a.href = whatsappHref(`${text}\n\nCódigo: ${ref}`);
  } catch {
    /* link raro: se abre tal cual */
  }
  const page = $('[data-product-page] form[data-buy]') as HTMLFormElement | null;
  track('Contact', {
    contact_reason: a.dataset.waReason ?? 'consulta',
    order_ref: ref,
    ...(page?.dataset.model && { model: page.dataset.model, content_name: `Ambo ${modelName(page.dataset.model as ModelId)}` }),
    ...attributionParams(),
  }, ref);
});

/* --------------------------------------------------------------------------
   Header, menú móvil y revelados
   -------------------------------------------------------------------------- */
const header = $('[data-header]');
let ticking = false;
const onScroll = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    const y = window.scrollY;
    header?.classList.toggle('is-scrolled', y > 8);
    document.documentElement.classList.toggle('has-scrolled', y > 140);
    ticking = false;
  });
};
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const menu = $('#menu');
$$('[data-menu-link]').forEach((a) =>
  a.addEventListener('click', () => {
    if (menu && 'hidePopover' in menu && menu.matches(':popover-open')) (menu as HTMLElement).hidePopover();
  }),
);

(() => {
  const nodes = $$('[data-reveal]');
  if (reducedMotion || !('IntersectionObserver' in window)) return;
  const vh = window.innerHeight;
  nodes.forEach((n) => {
    if (n.getBoundingClientRect().top < vh * 0.92) n.classList.add('is-in');
  });
  document.documentElement.classList.add('js');
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -4% 0px', threshold: 0.05 },
  );
  nodes.filter((n) => !n.classList.contains('is-in')).forEach((n) => io.observe(n));
})();

/* Hero: el ambo recorre los cinco colores hasta que la visitante interactúa */
(() => {
  const hero = $('[data-hero]');
  if (!hero || reducedMotion) return;
  const order = colors.map((c) => c.id);
  let timer = 0;
  let stopped = false;
  const step = () => {
    const current = (hero.dataset.color ?? order[0]) as ColorId;
    setViewer(hero, { color: order[(order.indexOf(current) + 1) % order.length] });
  };
  const start = () => {
    window.clearInterval(timer);
    if (!stopped) timer = window.setInterval(step, 2800);
  };
  stopHeroCycle = () => {
    stopped = true;
    window.clearInterval(timer);
  };
  ['pointerdown', 'focusin', 'keydown'].forEach((ev) => hero.addEventListener(ev, stopHeroCycle, { passive: true }));
  hero.addEventListener('pointerenter', () => window.clearInterval(timer));
  hero.addEventListener('pointerleave', start);
  const io = new IntersectionObserver(([entry]) => (entry?.isIntersecting ? start() : window.clearInterval(timer)));
  window.setTimeout(() => io.observe(hero), 2400);
})();

/* --------------------------------------------------------------------------
   Stock en vivo y pago online (con Mercado Pago activo)
   -------------------------------------------------------------------------- */
/** Aplica el stock de /api/stock/ (o el que devolvió /api/pago/): fichas, tarjetas, muestras de color y carrito. */
function applyStock(map: Record<string, number>) {
  if (!map || typeof map !== 'object') return;
  liveStock = Object.fromEntries(Object.entries(map).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)));

  // Si se vendió algo que estaba en el pedido, se ajusta la cantidad y se avisa en el carrito.
  const gone: string[] = [];
  for (const m of models) {
    for (const c of colors) {
      for (const sz of m.sizes) {
        let extra = inCart(m.id, c.id, sz) - stockOf(m.id, c.id, sz);
        if (extra <= 0) continue;
        gone.push(`Ambo ${m.name} ${colorName(c.id)} talle ${sz}`);
        for (let i = cart.length - 1; i >= 0 && extra > 0; i--) {
          const it = cart[i]!;
          if (it.model !== m.id || it.color !== c.id || it.size !== sz) continue;
          const take = Math.min(it.qty, extra);
          it.qty -= take;
          extra -= take;
        }
      }
    }
  }
  if (gone.length) {
    cart = cart.filter((i) => i.qty > 0);
    save();
    const notice = $('[data-cart-notice]');
    if (notice) {
      notice.textContent = `Actualizamos tu pedido: se vendió lo que quedaba de ${gone.join(', ')}.`;
      notice.hidden = false;
    }
  }

  $$('[data-card-stock]').forEach((line) => {
    const model = line.dataset.cardStock as ModelId;
    const n = colors.filter((c) => stockOf(model, c.id) > 0).length;
    const text = $('[data-card-stock-text]', line);
    if (text) text.textContent = n === 0 ? 'Sin stock por ahora' : n === colors.length ? `En stock en los ${n} colores` : `En stock en ${n} de ${colors.length} colores`;
    line.classList.toggle('is-out', n === 0);
  });
  $$<HTMLInputElement>('form[data-buy] input[data-color-input]').forEach((input) => {
    const form = input.closest<HTMLFormElement>('form[data-buy]')!;
    const model = (selectedValue(form, 'data-model-input') ?? form.dataset.model) as ModelId;
    const name = colorName(input.value as ColorId);
    const out = stockOf(model, input.value as ColorId) <= 0;
    input.setAttribute('aria-label', out ? `${name}, stock agotado` : name);
    const swatch = input.closest('.swatch');
    swatch?.classList.toggle('is-out', out);
    swatch?.setAttribute('title', out ? `${name} (stock agotado)` : name);
  });
  renderCart();
}

if (payOnline) {
  fetch('/api/stock/')
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { stock?: Record<string, number>; live?: boolean } | null) => d?.live && d.stock && applyStock(d.stock))
    .catch(() => {});
  window.addEventListener('evhtian:stock', (e) => applyStock((e as CustomEvent<Record<string, number>>).detail));
}
// Pedido pagado (página /pedido/): el carrito queda vacío.
window.addEventListener('evhtian:cart-clear', () => {
  cart = [];
  save();
  renderCart();
});

// Cotizadores de envío de la página (ficha y sección de envíos). Solo existen si la cuenta de Andreani está cargada.
setupShipQuotes();

renderCart();
