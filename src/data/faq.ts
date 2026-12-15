/**
 * Preguntas frecuentes: se muestran en el inicio (Faq.astro) y se publican como datos estructurados (FAQPage)
 * para Google y los buscadores con IA.
 */
import { site, formatARS, cashZone, installments, installmentValue, priceOf, listPriceOf, savingOf } from '../config/site';
import { returnsPolicy, tigre, dispatchDays, andreaniDays } from '../config/shipping';
import { quoteEnabled } from '../lib/andreani';
import { payEnabled } from '../lib/mercadopago';
import { colors, models, stock, type ModelId } from '../data/catalog';

/** «el Essential a $98.700 y el Terra a $105.400», con el monto que dé `amount` para cada modelo. */
const perModel = (amount: (m: ModelId) => string, sep = ' a ') => models.map((m) => `el ${m.name}${sep}${amount(m.id)}`).join(' y ');

const { sale } = site;

/** Respuesta sobre el stock, armada con los números de src/data/catalog.ts. */
const stockAnswer = (() => {
  const counts = models.flatMap((m) => colors.map((c) => stock[m.id][c.id]));
  const names = models.map((m) => m.name).join(' y ');
  const tail = `En la ficha de cada modelo ves cuántos quedan del color que elegís. Lo que está en stock lo despachamos en ${dispatchDays} días hábiles desde que se confirma el pago.`;
  // Con el cobro online, el stock baja solo con cada venta: la respuesta no promete un número fijo.
  if (!payEnabled && counts.every((n) => n > 0 && n === counts[0]))
    return `Sí. Todos los colores de los dos modelos están en stock: hoy tenemos ${counts[0]} ambos de cada color en ${names}. ${tail}`;
  return `Sí, tenemos stock propio de ${names}. ${tail}`;
})();

export const faqs = [
  {
    q: '¿Cómo hago mi pedido?',
    a: payEnabled
      ? 'Elegís modelo, color y talle, lo sumás a tu pedido y tocás «Ir a pagar». Ahí calculás el envío con tu código postal, elegís cómo pagar y completás tus datos. Con Mercado Pago pagás online en el momento (tarjeta de crédito o débito, dinero en cuenta o efectivo); con transferencia, efectivo en Tigre o cuotas con débito, el pedido nos llega por WhatsApp y te respondemos personalmente. Sin registrarte y en un par de minutos.'
      : 'Elegís modelo, color y talle, lo sumás a tu pedido y tocás «Ir a pagar». Ahí elegís el envío y cómo pagar, y el pedido nos llega por WhatsApp con todo el detalle: te respondemos personalmente para confirmar el envío y el pago. Sin registrarte y en menos de un minuto.',
  },
  {
    q: '¿El ambo incluye chaqueta y pantalón?',
    a: `Sí. Cada ambo es el conjunto completo, chaqueta y pantalón: ${perModel((m) => formatARS(priceOf(m)))}${sale ? ` con ${sale.phrase} (precio de lista: ${perModel((m) => formatARS(listPriceOf(m)))})` : ''}. Elegís el modelo, el color y el talle que quieras.`,
  },
  {
    q: '¿Tienen stock?',
    a: stockAnswer,
  },
  ...(sale
    ? [
        {
          q: '¿Hasta cuándo dura la promo?',
          a: `Hasta el ${sale.until}. Hasta esa fecha te llevás ${perModel((m) => `${formatARS(priceOf(m))} (ahorrás ${formatARS(savingOf(m))})`)} por conjunto.`,
        },
      ]
    : []),
  {
    q: '¿Cómo sé qué talle elegir?',
    a: `Escribinos por WhatsApp contándonos el talle que usás habitualmente y te recomendamos el ideal, para que aciertes desde el primer pedido. Y si igual no te queda perfecto, tenés ${returnsPolicy.exchangeDays} días para cambiarlo.`,
  },
  {
    q: '¿Puedo cambiar el talle si no me queda?',
    a: `Sí. Tenés ${returnsPolicy.exchangeDays} días corridos desde que lo recibís para cambiarlo por otro talle, color o modelo, con la prenda sin uso, sin lavar y con su etiqueta. No hacemos reembolsos: como la bengalina elastizada se amolda al cuerpo con el uso, por higiene solo hacemos cambios.`,
  },
  {
    q: '¿Cómo me llega el pedido?',
    a: `En ${tigre.zone} te lo llevamos en mano, coordinando el día y el horario por WhatsApp, y podés pagar en efectivo al recibirlo. Al resto del país lo enviamos por Andreani, a tu domicilio o a la sucursal que elijas, con número de seguimiento: Andreani entrega en ${andreaniDays}, algo más a las provincias más lejanas. ${quoteEnabled ? 'El costo del envío lo calculás al instante con tu código postal, en la ficha de cada modelo o al finalizar tu compra, y lo sabés antes de pagar.' : 'El costo del envío te lo cotizamos por WhatsApp antes de que pagues.'}`,
  },
  {
    q: '¿Qué medios de pago aceptan?',
    a: `${payEnabled ? 'Mercado Pago, online en la web (tarjeta de crédito o débito, dinero en cuenta o efectivo en Rapipago y Pago Fácil), y transferencia bancaria' : 'Transferencia bancaria y Mercado Pago'}. También podés pagar cada ambo en ${installments.count} cuotas sin interés con tu tarjeta de débito, a través de ${installments.provider}: ${perModel((m) => `${installments.count} de ${installmentValue(priceOf(m))}`, ' en ')}. Si tu entrega es en la zona de ${cashZone}, además podés pagar en efectivo cuando recibís tu ambo.`,
  },
  {
    q: '¿De qué tela son los ambos?',
    a: 'De bengalina elastizada: rayón, nylon y spandex. El rayón le da suavidad al tacto, el 28% de nylon resistencia y durabilidad, y el 4% de spandex la elasticidad justa para un calce firme que se adapta a tu cuerpo sin perder la forma. Essential y Terra comparten la misma tela.',
  },
];
