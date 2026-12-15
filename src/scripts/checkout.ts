/**
 * /pagar/: el paso siguiente al carrito. Resumen del pedido y tres pasos: envío (Andreani a domicilio o a sucursal, o
 * en mano en Tigre), medio de pago y datos. Según el medio de pago, el formulario está en uno de dos modos:
 * - «mp», Mercado Pago con el cobro online activo: pide los datos completos y POST /api/pago/ → link de pago. Los
 *   precios de acá son solo para leer: el servidor vuelve a calcular todo.
 * - «wa», transferencia, cuotas con débito o efectivo en Tigre (o Mercado Pago sin cobro online): abre WhatsApp con
 *   el pedido armado. Es el evento Lead del Pixel, con el código de pedido como event_id.
 * Los datos quedan en esta pestaña (sessionStorage) por si vuelve. Todo el texto se inserta con textContent.
 */
import { cashZone, formatARS, installments, installmentValue, priceOf, site, totalOf, whatsappHref, type PaymentId } from '../config/site';
import { andreaniDays, dispatchDays, isTigre, postalCode, quoteMaxItems, tigre } from '../config/shipping';
import { colors, models, skuFor, type ColorId, type ModelId } from '../data/catalog';
import { loadCart, shareStock, type Item } from './cart-store';
import { attribution, attributionParams, newRef, track, visitorId } from './tracking';

const FORM_KEY = 'evhtian-checkout-v1';
const REF_KEY = 'evhtian-ref-v1';
const CP_KEY = 'evhtian-cp-v1';

type Method = 'domicilio' | 'sucursal' | 'tigre';
type Quote = { cp: string; n: number; domicilio?: number; sucursal?: number };
type Branch = { id: string; name: string; address: string; hours: string };

const methodLabel: Record<Method, string> = {
  domicilio: 'Andreani a domicilio',
  sucursal: 'Andreani a sucursal',
  tigre: `Entrega en mano en ${tigre.zone}`,
};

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

/** Texto libre de la clienta para el mensaje de WhatsApp: sin caracteres de control ni invisibles, hasta 60 caracteres. */
const clean = (v: string) =>
  [...v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, 60).join('');

const form = $<HTMLFormElement>('[data-co-form]');
if (form) setup(form);

function setup(form: HTMLFormElement) {
  /** ¿Se cobra online con Mercado Pago? (token de Mercado Pago y cuenta de Andreani cargados) */
  const online = form.hasAttribute('data-online');
  /** ¿Andreani cotiza en la web? Si no, el envío se cotiza por WhatsApp. */
  const quoting = form.hasAttribute('data-quote');
  /** ¿La entrega en mano en Tigre tiene costo definido para el pago online? (shipping.ts) */
  const handOnline = tigre.handDeliveryOnline !== null;

  const empty = $('[data-co-empty]');
  const itemsList = $('[data-co-items]', form)!;
  const cpInput = $<HTMLInputElement>('[data-co-cp]', form);
  const quoteBtn = $<HTMLButtonElement>('[data-co-quote]', form);
  const shipMsg = $('[data-co-ship-msg]', form);
  const methodsBox = $('[data-co-methods]', form);
  const addressBox = $('[data-co-address]', form);
  const branchBox = $('[data-co-branch]', form);
  const branchSelect = $<HTMLSelectElement>('[data-co-branches]', form);
  const branchInfo = $('[data-co-branch-info]', form);
  const payMsg = $('[data-co-pay-msg]', form)!;
  const errorBox = $('[data-co-error]', form)!;
  const sentBox = $('[data-co-sent]', form)!;
  const payBtn = $<HTMLButtonElement>('[data-co-pay]', form)!;
  const payLabel = $('[data-co-pay-label]', form);

  let cart: Item[] = loadCart();
  let quote: Quote | null = null;
  /** No se pudo cotizar el código postal (sin tarifa o sin conexión): se puede seguir por WhatsApp. */
  let quoteFailed = false;
  let quoteSeq = 0;
  let branches: Branch[] = [];
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
  const count = () => cart.reduce((s, i) => s + i.qty, 0);
  const method = () => ($<HTMLInputElement>('input[name="metodo"]:checked', form)?.value as Method | undefined) ?? null;
  const pago = () => ($<HTMLInputElement>('input[name="pago"]:checked', form)?.value as PaymentId | undefined) ?? null;
  const payOpt = (id: PaymentId) => $<HTMLLabelElement>(`[data-pay-opt="${id}"]`, form);
  /** «mp»: se paga acá con Mercado Pago. «wa»: el pedido se manda por WhatsApp. */
  const mode = () => (online && pago() === 'mercadopago' ? 'mp' : 'wa');

  /* ------------------------------------------------------------------ datos guardados */
  const FIELDS = ['nombre', 'apellido', 'dni', 'telefono', 'email', 'cp', 'calle', 'numero', 'piso', 'localidad', 'provincia', 'sucursal'];
  const saved = session.get<Record<string, string>>(FORM_KEY) ?? {};
  for (const name of FIELDS) {
    const input = field(name);
    if (input && saved[name] && name !== 'cp' && name !== 'sucursal') input.value = saved[name];
  }
  if (cpInput) {
    try {
      cpInput.value = saved.cp || localStorage.getItem(CP_KEY) || '';
    } catch {
      cpInput.value = saved.cp || '';
    }
  }
  let wantedMethod = (saved.metodo || '') as Method | '';
  let wantedBranch = saved.sucursal || '';
  /** El medio de pago que eligió la clienta: si queda bloqueado un rato (por ejemplo, entrega en mano), vuelve solo. */
  let wantedPay = (saved.pago || pago() || '') as PaymentId | '';

  const remember = () => {
    const data: Record<string, string> = {};
    for (const name of FIELDS) data[name] = field(name)?.value ?? '';
    data.metodo = method() ?? wantedMethod;
    data.pago = wantedPay;
    session.set(FORM_KEY, data);
  };
  const clearFixed = (e: Event) => {
    (e.target as Element).closest('.is-invalid')?.classList.remove('is-invalid');
    // Corrigió todo lo marcado: se va el aviso.
    if (!$('.is-invalid', form) && /^(Revisá|Calculá|Elegí)/.test(errorBox.textContent ?? '')) errorBox.hidden = true;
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

  /** Costo del envío elegido (null si todavía no se sabe) y cómo se lee en el resumen. */
  function shipInfo(): { price: number | null; text: string } {
    const byWhatsApp = { price: null, text: 'Te lo cotizamos por WhatsApp' };
    if (!quoting || count() > quoteMaxItems) return byWhatsApp;
    const m = method();
    if (m === 'tigre') {
      const p = tigre.handDeliveryOnline;
      return p === null ? { price: null, text: 'A coordinar' } : { price: p, text: p === 0 ? 'Sin costo' : formatARS(p) };
    }
    const p = m && quote && quote.n === count() ? (quote[m] ?? null) : null;
    if (p !== null) return { price: p, text: formatARS(p) };
    return quoteFailed ? byWhatsApp : { price: null, text: 'Elegilo con tu código postal' };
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
        li.append(thumb(item), info, el('p', 'co-item-price', formatARS(item.qty * priceOf(item.model))));
        return li;
      }),
    );
    const subtotal = totalOf(cart);
    const ship = shipInfo();
    const total = subtotal + (ship.price ?? 0);
    $('[data-co-subtotal]', form)!.textContent = formatARS(subtotal);
    $('[data-co-ship]', form)!.textContent = ship.text;
    $('[data-co-total]', form)!.textContent = formatARS(total);
    // Cuotas sin interés con débito: sobre el total del pedido (con el envío, si ya se sabe).
    const cuotas = `${installments.count} cuotas sin interés de ${installmentValue(total)}`;
    const cuotasRow = $('[data-co-cuotas]', form);
    if (cuotasRow) cuotasRow.hidden = pago() !== 'gocuotas';
    $('[data-co-cuota]', form)!.textContent = installmentValue(total);
    const cuotasDetail = $('[data-pay-detail="gocuotas"]', form);
    if (cuotasDetail) cuotasDetail.textContent = `${cuotas} con tu tarjeta de débito, a través de ${installments.provider}.`;
    if (payLabel) payLabel.textContent = ship.price === null ? 'Pagar con Mercado Pago' : `Pagar ${formatARS(total)} con Mercado Pago`;
  }

  /* ------------------------------------------------------------------ medio de pago */
  /** Por qué no se puede pagar online con Mercado Pago en este momento (null: se puede). */
  function mpBlocked(): string | null {
    if (!online) return null;
    if (count() > quoteMaxItems) return `Para más de ${quoteMaxItems} ambos armamos el envío a medida: terminá tu pedido por WhatsApp.`;
    if (method() === 'tigre' && !handOnline)
      return `Con la entrega en mano en ${tigre.zone} pagás en efectivo al recibir, por transferencia o en cuotas, y lo coordinamos por WhatsApp.`;
    if (quoteFailed && !method()) return 'Como no pudimos calcular el envío, terminá tu pedido por WhatsApp y te lo cotizamos.';
    return null;
  }

  const waNotes: Record<PaymentId, string> = {
    transferencia: 'Terminás el pedido por WhatsApp y te pasamos los datos para transferir.',
    mercadopago: 'Terminás el pedido por WhatsApp y te mandamos el link de pago de Mercado Pago.',
    efectivo: 'Terminás el pedido por WhatsApp, coordinamos la entrega y pagás cuando lo recibís.',
    gocuotas: 'Terminás el pedido por WhatsApp y te respondemos con todo para pagarlo en cuotas.',
  };

  /** Ajusta las opciones de pago al envío elegido y deja el formulario en el modo que corresponde. */
  function syncPay() {
    const m = method();
    // Efectivo al recibir: solo con la entrega en mano en Tigre.
    const cash = payOpt('efectivo');
    if (cash) cash.hidden = m !== 'tigre';
    const blocked = mpBlocked();
    const mp = payOpt('mercadopago');
    const mpInput = mp?.querySelector('input');
    if (mp && mpInput) {
      mp.classList.toggle('is-disabled', Boolean(blocked));
      mpInput.disabled = Boolean(blocked);
    }
    const inputs = $$<HTMLInputElement>('input[name="pago"]', form);
    const usable = (i: HTMLInputElement) => !i.disabled && !i.closest('[hidden]');
    const pick =
      inputs.find((i) => i.value === wantedPay && usable(i)) ??
      (m === 'tigre' ? inputs.find((i) => i.value === 'efectivo' && usable(i)) : undefined) ??
      inputs.find(usable);
    if (pick) pick.checked = true;
    form.dataset.mode = mode();
    const p = pago();
    payMsg.textContent = blocked ?? (mode() === 'wa' && p ? waNotes[p] : '');
    showMethodFields();
    renderSummary();
  }
  $('.co-pays', form)?.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name !== 'pago') return;
    wantedPay = t.value as PaymentId;
    errorBox.hidden = true;
    syncPay();
    remember();
  });

  /* ------------------------------------------------------------------ envío */
  function setShipMsg(text: string, isError = false) {
    if (!shipMsg) return;
    shipMsg.classList.toggle('is-error', isError);
    shipMsg.textContent = text;
  }

  function renderMethods() {
    if (!methodsBox) return;
    methodsBox.replaceChildren();
    const cp = quote?.cp;
    if (!cp) {
      methodsBox.hidden = true;
      return;
    }
    const options: { id: Method; name: string; detail: string; price: string }[] = [];
    if (typeof quote?.domicilio === 'number')
      options.push({ id: 'domicilio', name: 'A domicilio', detail: `Andreani te lo lleva a tu casa en ${andreaniDays}.`, price: formatARS(quote.domicilio) });
    if (typeof quote?.sucursal === 'number')
      options.push({ id: 'sucursal', name: 'A sucursal Andreani', detail: `Lo retirás en la sucursal que elijas, en ${andreaniDays}.`, price: formatARS(quote.sucursal) });
    if (isTigre(cp)) {
      const p = tigre.handDeliveryOnline;
      options.unshift({
        id: 'tigre',
        name: `Entrega en mano en ${tigre.zone}`,
        detail: handOnline ? 'Coordinamos el día y el horario por WhatsApp.' : 'Coordinamos el día y el horario por WhatsApp. Podés pagar en efectivo al recibir.',
        price: p === null ? 'A coordinar' : p === 0 ? 'Sin costo' : formatARS(p),
      });
    }
    for (const o of options) {
      const label = el('label', 'co-method');
      const input = el('input');
      input.type = 'radio';
      input.name = 'metodo';
      input.value = o.id;
      input.checked = o.id === wantedMethod;
      label.append(input, el('span', 'co-method-name', o.name), el('span', 'co-method-price', o.price), el('span', 'co-method-detail', o.detail));
      methodsBox.append(label);
    }
    methodsBox.hidden = options.length === 0;
    syncPay();
  }

  async function loadBranches(cp: string) {
    if (!branchSelect) return;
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
    const b = branches.find((x) => x.id === branchSelect?.value);
    if (branchInfo) branchInfo.textContent = b?.hours ? `Horario: ${b.hours}` : '';
  }
  branchSelect?.addEventListener('change', () => {
    wantedBranch = branchSelect.value;
    showBranchInfo();
  });

  /** Dirección o sucursal (solo se piden para pagar online) y la nota del envío elegido. */
  function showMethodFields() {
    const m = method();
    if (addressBox) addressBox.hidden = m !== 'domicilio';
    if (branchBox) branchBox.hidden = m !== 'sucursal';
    if (m === 'sucursal' && mode() === 'mp' && quote && !branches.length) void loadBranches(quote.cp);
    if (!m) return;
    setShipMsg(m === 'tigre' ? 'Coordinamos la entrega por WhatsApp.' : `Despachamos en ${dispatchDays} días hábiles desde que se confirma el pago.`);
  }
  methodsBox?.addEventListener('change', () => {
    wantedMethod = method() ?? '';
    methodsBox.classList.remove('is-invalid');
    if (errorBox.textContent?.startsWith('Elegí cómo')) errorBox.hidden = true;
    syncPay();
    remember();
  });

  async function runQuote() {
    if (!cpInput || !quoteBtn) return;
    const cp = postalCode(cpInput.value);
    const n = count();
    if (!cp) {
      cpInput.closest('label')?.classList.add('is-invalid');
      return;
    }
    if (n < 1) return;
    if (n > quoteMaxItems) {
      setShipMsg(`Para más de ${quoteMaxItems} ambos te cotizamos el envío por WhatsApp.`);
      syncPay();
      return;
    }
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
        quoteFailed = true;
        // En Tigre queda la entrega en mano aunque Andreani no responda.
        quote = isTigre(cp) ? { cp, n } : null;
        renderMethods();
        if (!method())
          setShipMsg(
            res.status === 404
              ? `No encontramos una tarifa de Andreani para el código postal ${cp}. Revisalo, o seguí con tu pedido y te cotizamos el envío por WhatsApp.`
              : 'No pudimos calcular el envío. Probá de nuevo en unos segundos, o seguí con tu pedido y te lo cotizamos por WhatsApp.',
            true,
          );
      } else {
        quoteFailed = false;
        quote = data;
        try {
          localStorage.setItem(CP_KEY, cp);
        } catch {
          /* idem */
        }
        renderMethods();
        // Con un envío ya elegido, renderMethods dejó su nota; si no, se le pide que elija.
        if (!method()) setShipMsg(`Envío de ${n} ${plural(n)} al código postal ${cp}. Elegí cómo querés recibirlo:`);
      }
    } catch {
      if (seq === quoteSeq) {
        quoteFailed = true;
        setShipMsg('No pudimos calcular el envío. Revisá tu conexión y probá de nuevo.', true);
      }
    } finally {
      if (seq === quoteSeq) quoteBtn.disabled = false;
      syncPay();
    }
  }
  quoteBtn?.addEventListener('click', () => void runQuote());
  cpInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void runQuote();
    }
  });
  cpInput?.addEventListener('input', () => {
    const cp = postalCode(cpInput.value);
    if (cp && cp !== quote?.cp) void runQuote();
  });

  /* ------------------------------------------------------------------ enviar */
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

  /** El envío: obligatorio si Andreani cotiza (salvo que no haya podido, o que sean más de 10 ambos). */
  function checkShip(): string[] {
    if (!quoting || count() > quoteMaxItems) return [];
    if (!quote) return quoteFailed ? [] : ['cp'];
    return method() ? [] : ['metodo'];
  }

  /** Datos para pagar online con Mercado Pago. */
  function checkOnline(): string[] {
    const v = (name: string) => (field(name)?.value ?? '').trim();
    const bad: string[] = [];
    if (v('nombre').length < 2) bad.push('nombre');
    if (v('apellido').length < 2) bad.push('apellido');
    if (!/^\d{7,8}$/.test(v('dni').replace(/\D/g, ''))) bad.push('dni');
    const phone = v('telefono').replace(/\D/g, '');
    if (phone.length < 8 || phone.length > 15) bad.push('telefono');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email'))) bad.push('email');
    const m = method();
    if (m === 'domicilio') {
      if (v('calle').length < 2) bad.push('calle');
      if (!v('numero')) bad.push('numero');
      if (v('localidad').length < 2) bad.push('localidad');
      if (!v('provincia')) bad.push('provincia');
    }
    if (m === 'sucursal' && !v('sucursal')) bad.push('sucursal');
    return bad;
  }

  /** Avisa qué falta: primero el envío (paso 1), después los datos. */
  function reportInvalid(bad: string[]) {
    if (bad.includes('metodo')) methodsBox?.classList.add('is-invalid');
    if (bad.includes('cp') && cpInput && postalCode(cpInput.value) && !quote) void runQuote();
    markInvalid(bad);
    showError(
      bad.includes('cp')
        ? 'Calculá el envío con tu código postal.'
        : bad.includes('metodo')
          ? 'Elegí cómo querés recibir tu pedido.'
          : 'Revisá los datos marcados en rojo.',
    );
  }

  // Claves del stock que faltan («terra-bordo-M») en texto: «Ambo Terra Bordó talle M».
  const names = (keys: string[]) =>
    keys
      .map((key) => {
        const [m, c, s] = key.split('-') as [ModelId, ColorId, string | undefined];
        return `Ambo ${modelName(m)} ${colorName(c)}${s ? ` talle ${s}` : ''}`;
      })
      .join(', ');

  const metaParams = () => ({
    content_ids: [...new Set(cart.map((i) => skuFor(i.model, i.color)))],
    contents: cart.map((i) => ({ id: skuFor(i.model, i.color), quantity: i.qty, item_price: priceOf(i.model), size: i.size })),
    content_type: 'product',
    num_items: count(),
    order_ref: ref,
    value: totalOf(cart),
    currency: 'ARS',
  });

  /** Pedido por WhatsApp: arma el mensaje, lo abre en una pestaña nueva y manda el Lead al Pixel. */
  function sendWhatsApp() {
    const v = (name: string) => clean(field(name)?.value ?? '');
    const qty = count();
    const subtotal = totalOf(cart);
    const m = method();
    const ship = shipInfo();
    const total = subtotal + (ship.price ?? 0);
    const p = pago() ?? 'transferencia';
    const pay = site.payments.find((x) => x.id === p)!;
    const nombre = [v('nombre'), v('apellido')].filter(Boolean).join(' ');
    const cp = quote?.cp ?? (cpInput ? postalCode(cpInput.value) : null);
    const shipCost = ship.price === null ? 'a coordinar' : ship.price === 0 ? 'sin costo' : formatARS(ship.price);
    const lines: (string | null)[] = [
      '¡Hola Evhtian! Quiero hacer este pedido:',
      '',
      ...cart.map((i) => `• ${i.qty} × Ambo ${modelName(i.model)} · ${colorName(i.color)} · Talle ${i.size}`),
      '',
      `Ambos: ${qty}`,
      ship.price !== null ? `Subtotal: ${formatARS(subtotal)}` : `Total: ${formatARS(subtotal)} (sin envío)`,
      m ? `Envío ${methodLabel[m]}${cp ? ` (CP ${cp})` : ''}: ${shipCost}` : cp ? `Envío: a cotizar (CP ${cp})` : null,
      ship.price !== null ? `Total con envío: ${formatARS(total)}` : null,
      `Forma de pago: ${p === 'efectivo' ? `${pay.label} (${cashZone})` : pay.label}`,
      p === 'gocuotas' ? `Valor de cada cuota: ${installmentValue(total)}` : null,
      nombre ? `Nombre: ${nombre}` : null,
      !quoting && v('localidad') ? `Localidad: ${v('localidad')}` : null,
      '',
      m === 'tigre'
        ? '¿Me confirman el pedido y coordinamos la entrega? ¡Gracias!'
        : ship.price !== null
          ? '¿Me confirman el pedido? ¡Gracias!'
          : '¿Me confirman el costo del envío? ¡Gracias!',
      '',
      `Código de pedido: ${ref}`,
      '(Pedido sujeto a verificación de precios y disponibilidad)',
    ];
    const href = whatsappHref(lines.filter((l): l is string => l !== null).join('\n'));

    // Conversión principal del sitio: la clienta manda su pedido por WhatsApp. Lead usa el código de pedido como
    // event_id para poder cruzarlo con la venta cerrada.
    const uniq = (xs: string[]) => [...new Set(xs)].join(',');
    track(
      'Lead',
      {
        ...metaParams(),
        content_name: uniq(cart.map((i) => `Ambo ${modelName(i.model)}`)),
        model: uniq(cart.map((i) => i.model)),
        color: uniq(cart.map((i) => i.color)),
        size: uniq(cart.map((i) => i.size)),
        payment: pay.label,
        ...attributionParams(),
      },
      ref,
    );

    const open = (a: HTMLAnchorElement) => {
      a.dataset.noTrack = '';
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    };
    const link = open(el('a'));
    document.body.append(link);
    link.click();
    link.remove();
    sentBox.replaceChildren('Se abrió WhatsApp con tu pedido: solo falta que toques enviar. ¿No se abrió? ', open(el('a', undefined, 'Abrilo acá')), '.');
    sentBox.hidden = false;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    sentBox.hidden = true;
    if (mode() === 'wa') {
      const bad = checkShip();
      if (bad.length) return reportInvalid(bad);
      return sendWhatsApp();
    }
    const bad = [...checkShip(), ...checkOnline()];
    if (bad.length) return reportInvalid(bad);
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
    if (payLabel) payLabel.textContent = 'Te llevamos a Mercado Pago…';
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
        showError('Andreani no tiene tarifa para ese destino. Revisá el código postal o elegí otro medio de pago y te lo cotizamos por WhatsApp.');
      } else {
        showError('No pudimos conectar con Mercado Pago. Probá de nuevo en unos segundos o elegí otro medio de pago y mandanos el pedido por WhatsApp.');
      }
    } catch {
      showError('No pudimos conectar con Mercado Pago. Revisá tu conexión y probá de nuevo.');
    }
    payBtn.classList.remove('is-busy');
    renderSummary();
  });

  // El pedido cambió (desde el carrito, o porque se vendió algo): se vuelve a mostrar y a cotizar.
  window.addEventListener('evhtian:cart', () => {
    cart = loadCart();
    sentBox.hidden = true;
    if (quote && count() > 0 && count() <= quoteMaxItems && quote.n !== count()) void runQuote();
    syncPay();
  });

  syncPay();
  if (count() > 0) {
    track('InitiateCheckout', metaParams(), `${ref}-ic`);
    if (cpInput && postalCode(cpInput.value)) void runQuote();
  }
}
