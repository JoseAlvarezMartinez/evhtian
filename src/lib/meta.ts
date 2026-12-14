/**
 * Envío de eventos a la API de Conversiones de Meta (CAPI). Lo usan /api/evento/ (copia de los eventos del Pixel)
 * y /api/mp/ (la compra confirmada por Mercado Pago).
 *
 * Variables de entorno: META_CAPI_TOKEN (sin token no se manda nada) y META_TEST_EVENT_CODE (opcional, para
 * «Probar eventos»). Solo para el servidor.
 */
import { createHash } from 'node:crypto';
import { site } from '../config/site';

/** Versión de la Graph API de Meta. Cada versión dura unos dos años; actualizar cuando Meta avise. */
const GRAPH_VERSION = 'v24.0';

export interface ServerEvent {
  event_name: string;
  event_id: string;
  event_time: number;
  event_source_url: string;
  action_source: 'website';
  user_data: Record<string, string | string[]>;
  custom_data: Record<string, unknown>;
}

/** Hash SHA-256 que pide Meta para los datos personales (email, teléfono, nombre), ya normalizados. */
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export const capiEnabled = () => Boolean(process.env.META_CAPI_TOKEN && site.meta.pixelId);

/** Manda el evento a Meta. Nunca falla: los errores quedan en los logs de Vercel. */
export async function sendToMeta(event: ServerEvent) {
  const token = process.env.META_CAPI_TOKEN;
  const pixel = site.meta.pixelId;
  if (!token || !pixel) return;
  const payload: Record<string, unknown> = { data: [event] };
  const testCode = process.env.META_TEST_EVENT_CODE;
  if (testCode) payload.test_event_code = testCode;
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) console.error('CAPI', event.event_name, res.status, (await res.text()).slice(0, 300));
  } catch (err) {
    console.error('CAPI', event.event_name, String(err));
  }
}
