/**
 * /pedidos/: pide la contraseña, trae /api/pedidos/ y muestra el stock en vivo y los pedidos de la web.
 * La contraseña queda solo en esta pestaña (sessionStorage). Todo el texto se inserta con textContent.
 */
import { formatARS } from '../config/site';
import { colors, models, stockKey, type ColorId, type LineItem, type ModelId } from '../data/catalog';

type Order = {
  id: string;
  ref: string;
  estado: 'aprobado' | 'pendiente' | 'rechazado' | 'devuelto' | 'otro';
  status: string;
  fecha: string;
  total: number;
  neto: number | null;
  medio: string;
  cuotas: number;
  cupon: string;
  vence: string;
  items: LineItem[];
  cliente: { nombre: string; dni: string; email: string; telefono: string };
  envio: { metodo: string; costo: number; cp: string; destino: string };
};
type Data = { pedidos: Order[]; stock: Record<string, number>; stockLive: boolean; contadoEl: string };

const KEY = 'evhtian-admin-v1';
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const modelName = (id: ModelId) => models.find((m) => m.id === id)?.name ?? id;
const colorName = (id: ColorId) => colors.find((c) => c.id === id)?.name ?? id;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const when = (iso: string) =>
  iso ? new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

const payMethod: Record<string, string> = {
  credit_card: 'Tarjeta de crédito',
  debit_card: 'Tarjeta de débito',
  prepaid_card: 'Tarjeta prepaga',
  account_money: 'Dinero en Mercado Pago',
  ticket: 'Efectivo (Rapipago o Pago Fácil)',
  bank_transfer: 'Transferencia',
  digital_currency: 'Mercado Crédito',
  digital_wallet: 'Billetera',
};
const shipName: Record<string, string> = { domicilio: 'Andreani a domicilio', sucursal: 'Andreani a sucursal', tigre: 'En mano en Tigre' };
const statusName: Record<string, string> = { aprobado: 'Pagado', pendiente: 'Esperando pago', devuelto: 'Devuelto o en reclamo', otro: 'Otro estado' };

/** WhatsApp de la clienta: celulares argentinos con 549 adelante. */
function waLink(phone: string, ref: string, name: string) {
  let d = phone.replace(/\D/g, '').replace(/^0/, '');
  if (!d.startsWith('54')) d = `549${d}`;
  const text = `¡Hola ${name.split(' ')[0] ?? ''}! Te escribimos de Evhtian por tu pedido ${ref}.`;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

const login = $<HTMLFormElement>('[data-admin-login]');
const body = $('[data-admin-body]');
const tools = $('[data-admin-tools]');
const msg = $('[data-admin-msg]');

function readKey() {
  try {
    return sessionStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

async function load(key: string) {
  if (msg) msg.textContent = '';
  let res: Response;
  try {
    res = await fetch('/api/pedidos/', { headers: { authorization: `Bearer ${key}` }, cache: 'no-store' });
  } catch {
    if (msg) msg.textContent = 'No hay conexión. Probá de nuevo.';
    return;
  }
  if (res.status === 401) {
    if (msg) msg.textContent = 'La contraseña no es correcta.';
    showLogin();
    return;
  }
  if (res.status === 503) {
    if (msg) msg.textContent = 'Falta configurar Mercado Pago o la contraseña de esta página en Vercel.';
    showLogin();
    return;
  }
  if (!res.ok) {
    if (msg) msg.textContent = 'Mercado Pago no respondió. Probá de nuevo en un rato.';
    showLogin();
    return;
  }
  try {
    sessionStorage.setItem(KEY, key);
  } catch {
    /* se vuelve a pedir al recargar */
  }
  render((await res.json()) as Data);
}

function showLogin() {
  if (login) login.hidden = false;
  if (body) body.hidden = true;
  if (tools) tools.hidden = true;
}

function render(data: Data) {
  if (login) login.hidden = true;
  if (body) body.hidden = false;
  if (tools) tools.hidden = false;

  // Stock: una fila por modelo y talle, una columna por color.
  const table = $('[data-admin-stock]');
  if (table) {
    const head = el('tr');
    head.append(el('th', undefined, 'Modelo y talle'), ...colors.map((c) => el('th', undefined, c.name)));
    const rows = models.flatMap((m) =>
      m.sizes.map((s) => {
        const tr = el('tr');
        tr.append(el('th', undefined, `${m.name} ${s}`));
        for (const c of colors) {
          const n = data.stock[stockKey(m.id, c.id, s)] ?? 0;
          tr.append(el('td', n <= 0 ? 'is-out' : n === 1 ? 'is-low' : undefined, n < 0 ? `${n} (vendido de más)` : String(n)));
        }
        return tr;
      }),
    );
    const thead = el('thead');
    thead.append(head);
    const tbody = el('tbody');
    tbody.append(...rows);
    table.replaceChildren(thead, tbody);
  }
  const note = $('[data-admin-stock-note]');
  if (note) {
    const counted = new Date(data.contadoEl).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
    note.textContent = data.stockLive
      ? `Contado el ${counted}, menos lo vendido por la web desde entonces. Las ventas por WhatsApp no se descuentan solas: avisá para actualizarlo.`
      : 'Mercado Pago no respondió: se muestra el stock contado, sin descontar las ventas online.';
  }

  const count = $('[data-admin-count]');
  if (count) count.textContent = `(${data.pedidos.length})`;
  const wrap = $('[data-admin-orders]');
  if (!wrap) return;
  if (!data.pedidos.length) {
    wrap.replaceChildren(el('p', 'empty', 'Todavía no hay pedidos pagados por la web.'));
    return;
  }
  const groups: [string, Order[]][] = [
    ['Pagados: para preparar y enviar', data.pedidos.filter((o) => o.estado === 'aprobado')],
    ['Esperando pago', data.pedidos.filter((o) => o.estado === 'pendiente')],
    ['Devueltos, en reclamo u otros', data.pedidos.filter((o) => o.estado === 'devuelto' || o.estado === 'otro')],
  ];
  wrap.replaceChildren(
    ...groups
      .filter(([, list]) => list.length)
      .map(([title, list]) => {
        const section = el('section');
        const ul = el('div', 'order-list');
        ul.append(...list.map(card));
        section.append(el('h3', undefined, `${title} (${list.length})`), ul);
        return section;
      }),
  );
}

function card(o: Order) {
  const box = el('article', 'card');
  const top = el('div', 'card-top');
  const left = el('div');
  left.append(el('p', 'card-ref', o.ref), el('p', 'card-date', when(o.fecha)));
  const right = el('div');
  right.append(el('span', `badge badge--${o.estado}`, statusName[o.estado] ?? o.status), el('p', 'card-total tnum', formatARS(o.total)));
  top.append(left, right);

  const grid = el('dl', 'card-grid');
  const item = (label: string, ...content: (Node | string)[]) => {
    const div = el('div');
    const dd = el('dd');
    dd.append(...content);
    div.append(el('dt', undefined, label), dd);
    grid.append(div);
  };
  item('Ambos', o.items.map((i) => `${i.qty} × ${modelName(i.model)} ${colorName(i.color)} talle ${i.size}`).join(' · ') || '—');
  const phone = el('a', undefined, o.cliente.telefono || '—');
  if (o.cliente.telefono) {
    phone.setAttribute('href', waLink(o.cliente.telefono, o.ref, o.cliente.nombre));
    phone.setAttribute('target', '_blank');
    phone.setAttribute('rel', 'noopener noreferrer');
  }
  item('Clienta', `${o.cliente.nombre || '—'}${o.cliente.dni ? ` · DNI ${o.cliente.dni}` : ''}`);
  item('WhatsApp', phone);
  item('Email', o.cliente.email || '—');
  item('Envío', `${shipName[o.envio.metodo] ?? o.envio.metodo} · CP ${o.envio.cp || '—'} · ${o.envio.costo ? formatARS(o.envio.costo) : 'sin costo'}`);
  item('Entregar en', o.envio.destino || '—');
  item('Pago', `${payMethod[o.medio] ?? o.medio}${o.cuotas > 1 ? ` en ${o.cuotas} cuotas` : ''} · N.º ${o.id}${o.neto ? ` · te queda ${formatARS(o.neto)}` : ''}`);
  if (o.estado === 'pendiente' && o.vence) item('Vence', when(o.vence));
  box.append(top, grid);
  return box;
}

login?.addEventListener('submit', (e) => {
  e.preventDefault();
  const key = (new FormData(login).get('clave') ?? '').toString().trim();
  if (key) void load(key);
});
$('[data-admin-refresh]')?.addEventListener('click', () => {
  const key = readKey();
  if (key) void load(key);
});
$('[data-admin-logout]')?.addEventListener('click', () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* idem */
  }
  showLogin();
});

const saved = readKey();
if (saved) void load(saved);
