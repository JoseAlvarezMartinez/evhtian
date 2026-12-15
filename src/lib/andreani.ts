/**
 * Cotizador de envíos con la API oficial de Andreani (developers.andreani.com → Transporte y distribución →
 * Pre-envío → Cotizador): GET https://apis.andreani.com/v1/tarifas. No pide login, pero sí los datos de la cuenta
 * Andreani de la tienda (cliente y contrato). Con un contrato falso, Andreani responde «No se pudo obtener la tarifa».
 *
 * Variables de entorno (Vercel → Settings → Environment Variables; después, volver a publicar):
 * - ANDREANI_CLIENTE: número de cliente de la cuenta (por ejemplo CL0001234).
 * - ANDREANI_CONTRATO_DOMICILIO: número de contrato del envío a domicilio.
 * - ANDREANI_CONTRATO_SUCURSAL: número de contrato del envío a sucursal (opcional).
 * - ANDREANI_SUCURSAL_ORIGEN (opcional): sucursal desde la que se despacha, si el contrato no la trae.
 * Cuenta PyME: los números no se ven en pantalla. Salen del login de la integración WooCommerce (andreani.com →
 * Integraciones → WooCommerce → Credential ID; POST woocommerce-api-acom.andreani.com/api/v1/Login con
 * «Authorization: <Credential ID>» devuelve `cl` y `contratos`). Cargados en Vercel el 14/12/2026.
 *
 * Sin cliente y al menos un contrato, `quoteEnabled` es falso: el cotizador no aparece en la web y el envío se sigue
 * cotizando por WhatsApp, como antes.
 *
 * Solo para el servidor: lo usan las páginas al compilar y la función /api/envio/. Nunca importarlo desde src/scripts.
 */
import {
  ANDREANI_CLIENTE,
  ANDREANI_CONTRATO_DOMICILIO,
  ANDREANI_CONTRATO_SUCURSAL,
  ANDREANI_SUCURSAL_ORIGEN,
} from 'astro:env/server';
import { maxPrice } from '../config/site';
import { parcel } from '../config/shipping';

const API = 'https://apis.andreani.com/v1/tarifas';

export type Service = 'domicilio' | 'sucursal';

const value = (v?: string) => v?.trim() || undefined;
const cliente = value(ANDREANI_CLIENTE);
const contracts: Record<Service, string | undefined> = {
  domicilio: value(ANDREANI_CONTRATO_DOMICILIO),
  sucursal: value(ANDREANI_CONTRATO_SUCURSAL),
};
const origin = value(ANDREANI_SUCURSAL_ORIGEN);

/** ¿Están cargados los datos de la cuenta? Decide, al compilar, si la web muestra el cotizador. */
export const quoteEnabled = Boolean(cliente && (contracts.domicilio || contracts.sucursal));

/** Montos de Andreani: llegan como número o texto («12706.53», a veces «12.706,53»). */
function toNumber(v: unknown) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const s = v.trim();
  return Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
}

/** Total con IVA de la respuesta de /v1/tarifas (incluye el seguro por el valor declarado). */
export function totalFrom(data: unknown): number | null {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const withVat = (d.tarifaConIva && typeof d.tarifaConIva === 'object' ? d.tarifaConIva : {}) as Record<string, unknown>;
  const total = toNumber(withVat.total);
  return Number.isFinite(total) && total > 0 ? Math.round(total) : null;
}

type Attempt = { price: number } | { error: 'tarifa' | 'red' };

async function tariff(contract: string, cp: string, items: number): Promise<Attempt> {
  const q = new URLSearchParams({
    cpDestino: cp,
    contrato: contract,
    cliente: cliente!,
    // Un solo bulto con todos los ambos: volumen en cm³, peso en kg y valor declarado (seguro) en pesos. La cotización
    // solo conoce la cantidad, así que se declara cada ambo al precio del más caro (cubre cualquier combinación).
    'bultos[0][valorDeclarado]': String(maxPrice * items),
    'bultos[0][volumen]': String(parcel.cm3 * items),
    'bultos[0][kilos]': String(Math.round(parcel.kg * items * 100) / 100),
  });
  if (origin) q.set('sucursalOrigen', origin);
  try {
    const res = await fetch(`${API}?${q}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    const text = await res.text();
    if (!res.ok) {
      // 4xx: Andreani no tiene tarifa para ese código postal (o el contrato no es válido: se ve en los logs).
      console.error('Andreani', res.status, cp, text.slice(0, 300));
      return { error: res.status < 500 ? 'tarifa' : 'red' };
    }
    const price = totalFrom(JSON.parse(text));
    if (price === null) {
      console.error('Andreani: respuesta sin tarifaConIva.total', text.slice(0, 300));
      return { error: 'red' };
    }
    return { price };
  } catch (err) {
    console.error('Andreani', cp, String(err));
    return { error: 'red' };
  }
}

export type Quote = Partial<Record<Service, number>>;

/**
 * Cotiza el envío de `items` ambos al código postal `cp` (4 números) con cada contrato cargado.
 * `error: 'tarifa'` si Andreani no tiene tarifa para ese destino, `'red'` si no respondió.
 */
export async function quote(cp: string, items: number): Promise<{ prices: Quote } | { error: 'tarifa' | 'red' }> {
  const services = (Object.keys(contracts) as Service[]).filter((s) => contracts[s]);
  const results = await Promise.all(services.map((s) => tariff(contracts[s]!, cp, items)));
  const prices: Quote = {};
  results.forEach((r, i) => {
    if ('price' in r) prices[services[i]!] = r.price;
  });
  if (Object.keys(prices).length) return { prices };
  return { error: results.some((r) => 'error' in r && r.error === 'red') ? 'red' : 'tarifa' };
}

/* --------------------------------------------------------------------------
   Sucursales (para el envío a sucursal en /pagar/)
   -------------------------------------------------------------------------- */
/** Sucursales de Andreani: API pública, sin cuenta. Se piden todas (unas 330) y se guardan 12 horas. */
const BRANCHES = 'https://apis.andreani.com/v2/sucursales?canal=B2C';

export interface Branch {
  id: string;
  name: string;
  address: string;
  hours: string;
}

type RawBranch = {
  id?: number | string;
  descripcion?: string;
  horarioDeAtencion?: string;
  direccion?: { calle?: string; numero?: string; localidad?: string; codigoPostal?: string };
  datosAdicionales?: { seHaceAtencionAlCliente?: boolean; entregaEnvios?: boolean };
  codigosPostalesAtendidos?: string[];
};

let branchCache: { at: number; list: RawBranch[] } | null = null;

const tidy = (s?: string) => (s ?? '').replace(/\s+/g, ' ').trim();
/** «CORDOBA (AV COLON)» → «Cordoba (Av Colon)» */
const title = (s: string) => tidy(s).toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Solo las que atienden al público y entregan envíos (las demás son depósitos). */
async function allBranches(): Promise<RawBranch[] | null> {
  if (branchCache && Date.now() - branchCache.at < 12 * 3600e3) return branchCache.list;
  try {
    const res = await fetch(BRANCHES, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: unknown = await res.json();
    if (!Array.isArray(data)) throw new Error('respuesta sin lista');
    const list = (data as RawBranch[]).filter((b) => b.id && b.datosAdicionales?.seHaceAtencionAlCliente && b.datosAdicionales?.entregaEnvios);
    branchCache = { at: Date.now(), list };
    return list;
  } catch (err) {
    console.error('Andreani sucursales', String(err));
    return branchCache?.list ?? null;
  }
}

const toBranch = (b: RawBranch): Branch => {
  const a = b.direccion ?? {};
  const street = tidy(`${tidy(a.calle)} ${tidy(a.numero) === '0' ? '' : tidy(a.numero)}`);
  return {
    id: String(b.id),
    name: title(b.descripcion ?? ''),
    address: [street, title(a.localidad ?? '')].filter(Boolean).join(', '),
    hours: tidy(b.horarioDeAtencion),
  };
};

/**
 * Las sucursales más cercanas a un código postal: primero las que atienden ese código, después las de códigos
 * postales más parecidos (en Argentina, números cercanos son zonas cercanas). `null` si Andreani no respondió.
 */
export async function branchesNear(cp: string, max = 6): Promise<Branch[] | null> {
  const list = await allBranches();
  if (!list) return null;
  const n = Number(cp);
  const score = (b: RawBranch) => {
    if (b.codigosPostalesAtendidos?.includes(cp) || b.direccion?.codigoPostal === cp) return -1;
    const own = Number(b.direccion?.codigoPostal);
    return Number.isFinite(own) && own > 0 ? Math.abs(own - n) : Infinity;
  };
  return list
    .map((b) => ({ b, s: score(b) }))
    .filter((x) => x.s < 400)
    .sort((x, y) => x.s - y.s)
    .slice(0, max)
    .map((x) => toBranch(x.b));
}

export async function branchById(id: string): Promise<Branch | null> {
  const found = (await allBranches())?.find((b) => String(b.id) === id);
  return found ? toBranch(found) : null;
}
