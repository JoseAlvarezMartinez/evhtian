/**
 * /pagar/: resumen del pedido, datos de la clienta, envío (Andreani a domicilio o a sucursal, o en mano en Tigre) y
 * el pago con Mercado Pago (POST /api/pago/ → link de pago). Los precios que se muestran acá son solo para leer: el
 * servidor vuelve a calcular todo. Los datos quedan en esta pestaña (sessionStorage) por si vuelve sin pagar.
 * Todo el texto se inserta con textContent.
 */
import { formatARS, site, whatsappHref } from '../config/site';
import { andreaniDays, dispatchDays, isTigre, postalCode, quoteMaxItems, tigre } from '../config/shipping';
import { colors, models, skuFor, type ColorId, type ModelId } from '../data/catalog';
import { loadCart, shareStock, type Item } from './cart-store';
import { attribution, newRef, track, visitorId } from './tracking';

const FORM_KEY = 'evhtian-checkout-v1';
const REF_KEY = 'evhtian-ref-v1';
const CP_KEY = 'evhtian-cp-v1';
const METHOD_KEY = 'evhtian-envio-v1';

type Method = 'domicilio' | 'sucursal' | 'tigre';
type Quote = { cp: string; n: number; domicilio?: number; sucursal?: number };
type Branch = { id: string; name: string; address: string; hours: string };

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));
const modelName = (id: ModelId) => models.find((m) => m.id === id)?.name ?? id;
const colorName = (id: ColorId) => colors.find((c) => c.id === id)?.name ?? id;
const plural = (n: number) => (n === 1 ? 'ambo' : 'ambos');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const session = {
  get<T>(key: string): T | null {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* sin almacenamiento: no se recuerda */
    }
  },
};

const cookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

const form = $<HTMLFormElement>('[data-co-form]');
if (form) setup(form);

function setup(form: HTMLFormElement) {
  const empty = $('[data-co-empty]');
  const itemsList = $('[data-co-items]', form)!;
  const cpInput = $<HTMLInputElement>('[data-co-cp]', form)!;
  const quoteBtn = $<HTMLButtonElement>('[data-co-quote]', form)!;
  const shipMsg = $('[data-co-ship-msg]', form)!;
  const methodsBox = $('[data-co-methods]', form)!;
  const addressBox = $('[data-co-address]', form)!;
  const branchBox = $('[data-co-branch]', form)!;
  const branchSelect = $<HTMLSelectElement>('[data-co-branches]', form)!;
  const branchInfo = $('[data-co-branch-info]', form)!;
  const errorBox = $('[data-co-error]', form)!;
  const payBtn = $<HTMLButtonElement>('[data-co-pay]', form)!;

  let cart: Item[] = loadCart();
  let quote: Quote | null = null;
  let quoteSeq = 0;
  let branches: Branch[] = [];
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
  const count = () => cart.reduce((s, i) => s + i.qty, 0);
  const method = () => ($<HTMLInputElement>('input[name="metodo"]:checked', form)?.value as Method | undefined) ?? null;

  /* ------------------------------------------------------------------ datos guardados */
  const saved = session.get<Record<string, string>>(FORM_KEY) ?? {};
  for (const name of ['nombre', 'apellido', 'dni', 'telefono', 'email', 'calle', 'numero', 'piso', 'localidad', 'provincia']) {
    const input = field(name);
    if (input && saved[name]) input.value = saved[name];
  }
  try {
    cpInput.value = saved.cp || localStorage.getItem(CP_KEY) || '';
  } catch {
    cpInput.value = saved.cp || '';
  }
  // Envío elegido en el carrito («Continuar al pago», main.ts) si todavía no eligió acá.
  let fromCart = '';
  try {
    fromCart = sessionStorage.getItem(METHOD_KEY) ?? '';
  } catch {
    /* sin almacenamiento */
  }
  let wantedMethod = (saved.metodo || fromCart) as Method | '';
  let wantedBranch = saved.sucursal || '';

  const remember = () => {
    const data: Record<string, string> = {};
    for (const name of ['nombre', 'apellido', 'dni', 'telefono', 'email', 'cp', 'calle', 'numero', 'piso', 'localidad', 'provincia', 'sucursal']) {
      data[name] = field(name)?.value ?? '';
    }
    data.metodo = method() ?? wantedMethod;
    session.set(FORM_KEY, data);
  };
  const clearFixed = (e: Event) => {
    (e.target as Element).closest('.is-invalid')?.classList.remove('is-invalid');
    // Corrigió todo lo marcado: se va el aviso «Revisá los datos».
    if (!$('.is-invalid', form) && errorBox.textContent?.startsWith('Revisá')) errorBox.hidden = true;
  };
  form.addEventListener('input', (e) => {
    clearFixed(e);
    remember();
  });
  form.addEventListener('change', clearFixed);
  form.addEventListener('change', remember);

  /* ------------------------------------------------------------------ resumen */
  const ref = session.get<string>(REF_KEY) ?? newRef();
  session.set(REF_KEY, ref);

  function thumb(item: Item) {
    const wrap = el('span', 'thumb');
    const tpl = $<HTMLTemplateElement>(`#tpl-thumb-${item.model}-${item.color}`) ?? $<HTMLTemplateElement>(`#tpl-garment-${item.model}`);
    const node = tpl?.content.firstElementChild?.cloneNode(true);
    if (node) wrap.append(node);
    return wrap;
  }

  /** ¿Se ofrece la entrega en mano en Tigre dentro del pago online? Solo si la dueña le puso un costo en shipping.ts. */
  const handDelivery = (cp: string) => isTigre(cp) && tigre.handDeliveryOnline !== null;

  function shipPrice(): number | null {
    const m = method();
    if (!m) return null;
    if (m === 'tigre') return tigre.handDeliveryOnline;
    return quote && quote.n === count() ? (quote[m] ?? null) : null;
  }

  function renderSummary() {
    const qty = count();
    form.hidden = qty === 0;
    if (empty) empty.hidden = qty > 0;
    itemsList.replaceChildren(
      ...cart.map((item) => {
        const li = el('li', 'co-item');
        const info = el('div');
        info.append(
          el('p', 'co-item-name', `Ambo ${modelName(item.model)}`),
          el('p', 'co-item-meta', `${colorName(item.color)} · Talle ${item.size} · ${item.qty} ${plural(item.qty)}`),
        );
        li.append(thumb(item), info, el('p', 'co-item-price', formatARS(item.qty * site.price)));
        return li;
      }),
    );
    const subtotal = qty * site.price;
    const ship = shipPrice();
    $('[data-co-subtotal]', form)!.textContent = formatARS(subtotal);
    $('[data-co-ship]', form)!.textContent = ship === null ? 'Elegilo con tu código postal' : ship === 0 ? 'Sin costo' : formatARS(ship);
    $('[data-co-total]', form)!.textContent = formatARS(subtotal + (ship ?? 0));
    payBtn.textContent = ship === null ? 'Pagar con Mercado Pago' : `Pagar ${formatARS(subtotal + ship)} con Mercado Pago`;
    const tooMany = `Para más de ${quoteMaxItems} ambos, escribinos por WhatsApp: armamos el envío a medida.`;
    if (qty > quoteMaxItems) showError(tooMany);
    else if (errorBox.textContent === tooMany) errorBox.hidden = true;
  }

  /* ------------------------------------------------------------------ envío */
  function setShipMsg(text: string, isError = false, link?: { href: string; text: string }) {
    shipMsg.classList.toggle('is-error', isError);
    shipMsg.replaceChildren(text);
    if (link) {
      const a = el('a', undefined, link.text);
      a.href = link.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      shipMsg.append(' ', a);
    }
  }

  function renderMethods() {
    methodsBox.replaceChildren();
    const cp = quote?.cp;
    if (!cp) {
      methodsBox.hidden = true;
      return;
    }
    const options: { id: Method; name: string; detail: string; price: number }[] = [];
    if (typeof quote?.domicilio === 'number') options.push({ id: 'domicilio', name: 'A domicilio', detail: `Andreani te lo lleva a tu casa en ${andreaniDays}.`, price: quote.domicilio });
    if (typeof quote?.sucursal === 'number') options.push({ id: 'sucursal', name: 'A sucursal Andreani', detail: `Lo retirás en la sucursal que elijas, en ${andreaniDays}.`, price: quote.sucursal });
    if (handDelivery(cp)) options.unshift({ id: 'tigre', name: 'Entrega en mano en Tigre', detail: 'Coordinamos el día y el horario por WhatsApp.', price: tigre.handDeliveryOnline ?? 0 });
    for (const o of options) {
      const label = el('label', 'co-method');
      const input = el('input');
      input.type = 'radio';
      input.name = 'metodo';
      input.value = o.id;
      input.checked = o.id === wantedMethod;
      label.append(input, el('span', 'co-method-name', o.name), el('span', 'co-method-price', o.price === 0 ? 'Sin costo' : formatARS(o.price)), el('span', 'co-method-detail', o.detail));
      methodsBox.append(label);
    }
    methodsBox.hidden = options.length === 0;
    showMethodFields();
  }

  async function loadBranches(cp: string) {
    branchSelect.replaceChildren(new Option('Buscando sucursales…', ''));
    try {
      const res = await fetch(`/api/sucursales/?cp=${encodeURIComponent(cp)}`);
      const data = (await res.json()) as { sucursales?: Branch[] };
      if (quote?.cp !== cp) return;
      branches = data.sucursales ?? [];
    } catch {
      branches = [];
    }
    branchSelect.replaceChildren(new Option(branches.length ? 'Elegí una sucursal' : 'No pudimos cargar las sucursales', ''));
    for (const b of branches) branchSelect.append(new Option(`${b.name} · ${b.address}`, b.id, false, b.id === wantedBranch));
    showBranchInfo();
  }
  function showBranchInfo() {
    const b = branches.find((x) => x.id === branchSelect.value);
    branchInfo.textContent = b?.hours ? `Horario: ${b.hours}` : '';
  }
  branchSelect.addEventListener('change', () => {
    wantedBranch = branchSelect.value;
    showBranchInfo();
  });

  function showMethodFields() {
    const m = method();
    addressBox.hidden = m !== 'domicilio';
    branchBox.hidden = m !== 'sucursal';
    if (m === 'sucursal' && quote && !branches.length) void loadBranches(quote.cp);
    let note = '';
    if (m === 'tigre') note = tigre.handDeliveryOnline ? 'Pagás ahora con Mercado Pago y coordinamos la entrega por WhatsApp.' : 'Pagás ahora con Mercado Pago y te lo llevamos sin costo.';
    else if (m) note = `Despachamos en ${dispatchDays} días hábiles desde que se acredita el pago.`;
    setShipMsg(note);
  }
  methodsBox.addEventListener('change', () => {
    wantedMethod = method() ?? '';
    methodsBox.classList.remove('is-invalid');
    if (errorBox.textContent?.startsWith('Elegí cómo')) errorBox.hidden = true;
    showMethodFields();
    renderSummary();
    remember();
  });

  async function runQuote() {
    const cp = postalCode(cpInput.value);
    const n = count();
    if (!cp) {
      cpInput.closest('label')?.classList.add('is-invalid');
      return;
    }
    if (n < 1 || n > quoteMaxItems) return;
    if (quote && quote.cp === cp && quote.n === n) return;
    const seq = ++quoteSeq;
    if (quote?.cp !== cp) {
      branches = [];
      quote = null;
      renderMethods();
    }
    quoteBtn.disabled = true;
    setShipMsg('Calculando el envío…');
    try {
      const res = await fetch(`/api/envio/?cp=${cp}&n=${n}`);
      const data = (await res.json()) as Quote & { error?: string };
      if (seq !== quoteSeq) return;
      if (!res.ok) {
        quote = handDelivery(cp) ? { cp, n } : null;
        renderMethods();
        if (!quote)
          setShipMsg(
            res.status === 404 ? `No encontramos una tarifa de Andreani para el código postal ${cp}. Revisalo o` : 'No pudimos calcular el envío. Probá de nuevo en unos segundos o',
            true,
            { href: whatsappHref(`¡Hola Evhtian! Quiero comprar ${n} ${plural(n)} y el envío es al código postal ${cp}.`), text: 'escribinos por WhatsApp' },
          );
      } else {
        quote = data;
        try {
          localStorage.setItem(CP_KEY, cp);
        } catch {
          /* idem */
        }
        renderMethods();
        // Con un envío ya elegido, renderMethods dejó su nota; si no, se le pide que elija.
        if (!method()) {
          const ask = `Envío de ${n} ${plural(n)} al código postal ${cp}. Elegí cómo querés recibirlo`;
          if (isTigre(cp) && !handDelivery(cp))
            setShipMsg(`${ask}. ¿Preferís que te lo llevemos en mano en Tigre y pagar en efectivo?`, false, {
              href: whatsappHref(`¡Hola Evhtian! Quiero comprar ${n} ${plural(n)} con entrega en mano en Tigre (código postal ${cp}).`),
              text: 'Pedilo por WhatsApp',
            });
          else setShipMsg(`${ask}:`);
        }
      }
    } catch {
      if (seq === quoteSeq) setShipMsg('No pudimos calcular el envío. Revisá tu conexión y probá de nuevo.', true);
    } finally {
      if (seq === quoteSeq) quoteBtn.disabled = false;
      renderSummary();
    }
  }
  quoteBtn.addEventListener('click', () => void runQuote());
  cpInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void runQuote();
    }
  });
  cpInput.addEventListener('input', () => {
    const cp = postalCode(cpInput.value);
    if (cp && cp !== quote?.cp) void runQuote();
  });

  /* ------------------------------------------------------------------ pago */
  function showError(text: string) {
    errorBox.textContent = text;
    errorBox.hidden = false;
  }

  /** Marca los campos con problemas y lleva el foco al primero. */
  function markInvalid(names: string[]) {
    let first: HTMLElement | null = null;
    for (const name of names) {
      const box = $(`[data-field="${name}"]`, form);
      if (!box || box.closest('[hidden]')) continue;
      box.classList.add('is-invalid');
      first ??= $<HTMLElement>('input, select', box) ?? box;
    }
    first?.focus();
    if (first instanceof HTMLElement && !first.matches('input, select')) first.scrollIntoView({ block: 'center' });
  }

  function check(): string[] {
    const v = (name: string) => (field(name)?.value ?? '').trim();
    const bad: string[] = [];
    if (v('nombre').length < 2) bad.push('nombre');
    if (v('apellido').length < 2) bad.push('apellido');
    if (!/^\d{7,8}$/.test(v('dni').replace(/\D/g, ''))) bad.push('dni');
    const phone = v('telefono').replace(/\D/g, '');
    if (phone.length < 8 || phone.length > 15) bad.push('telefono');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email'))) bad.push('email');
    if (!postalCode(v('cp')) || !quote) bad.push('cp');
    const m = method();
    if (quote && !m) bad.push('metodo');
    if (m === 'domicilio') {
      if (v('calle').length < 2) bad.push('calle');
      if (!v('numero')) bad.push('numero');
      if (v('localidad').length < 2) bad.push('localidad');
      if (!v('provincia')) bad.push('provincia');
    }
    if (m === 'sucursal' && !v('sucursal')) bad.push('sucursal');
    return bad;
  }

  const names = (skus: string[]) =>
    skus
      .map((sku) => {
        const [m, c] = sku.split('-') as [ModelId, ColorId];
        return `Ambo ${modelName(m)} ${colorName(c)}`;
      })
      .join(', ');

  const metaParams = () => ({
    content_ids: [...new Set(cart.map((i) => skuFor(i.model, i.color)))],
    contents: cart.map((i) => ({ id: skuFor(i.model, i.color), quantity: i.qty, item_price: site.price, size: i.size })),
    content_type: 'product',
    num_items: count(),
    order_ref: ref,
    value: count() * site.price,
    currency: 'ARS',
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    if (count() > quoteMaxItems) return renderSummary();
    const bad = check();
    if (bad.length) {
      if (bad.includes('metodo')) methodsBox.classList.add('is-invalid');
      if (bad.includes('cp') && postalCode(cpInput.value) && !quote) void runQuote();
      markInvalid(bad);
      showError(bad.includes('metodo') && bad.length === 1 ? 'Elegí cómo querés recibir tu pedido.' : 'Revisá los datos marcados en rojo.');
      return;
    }
    const v = (name: string) => (field(name)?.value ?? '').trim();
    const m = method()!;
    const a = attribution();
    const body = {
      ref,
      items: cart,
      comprador: { nombre: v('nombre'), apellido: v('apellido'), dni: v('dni'), email: v('email'), telefono: v('telefono') },
      envio: {
        metodo: m,
        cp: v('cp'),
        ...(m === 'domicilio' && { direccion: { calle: v('calle'), numero: v('numero'), piso: v('piso'), localidad: v('localidad'), provincia: v('provincia') } }),
        ...(m === 'sucursal' && { sucursal: v('sucursal') }),
      },
      seguimiento: {
        fbp: cookie('_fbp'),
        fbc: cookie('_fbc') ?? (a?.fbclid ? `fb.1.${a.at}.${a.fbclid}` : undefined),
        external_id: visitorId(),
        url: location.href,
      },
    };
    track('AddPaymentInfo', { ...metaParams(), payment: 'Mercado Pago' }, `${ref}-api`);
    payBtn.classList.add('is-busy');
    payBtn.textContent = 'Te llevamos a Mercado Pago…';
    try {
      const res = await fetch('/api/pago/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string; campos?: string[]; faltan?: string[]; stock?: Record<string, number> };
      if (res.ok && data.url) {
        location.assign(data.url);
        return;
      }
      if (data.error === 'sin-stock' && data.stock) {
        shareStock(data.stock);
        showError(`Mientras completabas tus datos se vendió lo último de ${names(data.faltan ?? [])}. Actualizamos tu pedido: revisalo y volvé a tocar «Pagar».`);
      } else if (data.error === 'datos') {
        markInvalid(data.campos ?? []);
        showError('Revisá los datos marcados en rojo.');
      } else if (data.error === 'envio') {
        showError('Andreani no tiene tarifa para ese destino. Revisá el código postal o escribinos por WhatsApp y lo resolvemos.');
      } else {
        showError('No pudimos conectar con Mercado Pago. Probá de nuevo en unos segundos o escribinos por WhatsApp.');
      }
    } catch {
      showError('No pudimos conectar con Mercado Pago. Revisá tu conexión y probá de nuevo.');
    }
    payBtn.classList.remove('is-busy');
    renderSummary();
  });

  // «Hacé tu pedido por WhatsApp»: abre el carrito con transferencia elegida.
  $('[data-co-whatsapp]', form)?.addEventListener('click', () => {
    const transfer = $<HTMLInputElement>('[data-cart] input[data-pay="transferencia"]');
    if (transfer) transfer.checked = true;
  });

  // El pedido cambió (desde el carrito, o porque se vendió algo): se vuelve a mostrar y a cotizar.
  window.addEventListener('evhtian:cart', () => {
    cart = loadCart();
    renderSummary();
    if (quote && count() > 0 && count() <= quoteMaxItems && quote.n !== count()) void runQuote();
  });

  renderSummary();
  if (count() > 0) {
    track('InitiateCheckout', metaParams(), `${ref}-ic`);
    if (postalCode(cpInput.value)) void runQuote();
  }
}
