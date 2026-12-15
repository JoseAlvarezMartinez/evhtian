/**
 * Catálogo de Evhtian: dos modelos de ambo (chaqueta + pantalón), misma tela, cinco colores.
 */
export type ModelId = 'essential' | 'terra';
export type ColorId = 'bordo' | 'rosa' | 'negro' | 'marino' | 'verde';
export type SizeId = 'XS' | 'S' | 'M' | 'L';

export interface Feature {
  title: string;
  text: string;
}

export interface Model {
  id: ModelId;
  name: string;
  tagline: string;
  /** Frase corta para la tarjeta de presentación del inicio. */
  teaser: string;
  /** Resumen de chaqueta y pantalón para la descripción en Google y Meta (minúscula, sin punto final). */
  summary: string;
  /** Texto largo del modelo: va en los datos estructurados para Google (en la ficha se muestran las características). */
  description: string;
  /** Características cortas de la chaqueta y del pantalón, debajo del precio en la ficha del modelo. */
  highlights: { jacket: string[]; pants: string[] };
  /** Talles en los que viene este modelo. */
  sizes: SizeId[];
  /** Calce del modelo: va en la ficha (debajo de las características), en la guía de talles y en la sección de talles. */
  fit: { name: string; text: string };
  jacket: Feature[];
  pants: Feature[];
}

export interface Color {
  id: ColorId;
  name: string;
  hex: string;
  line: string;
}

/** Tela de ambos modelos. */
export const fabric = {
  name: 'Bengalina elastizada',
  composition: 'Rayón, nylon (28%) y spandex (4%)',
  summary:
    'Elegimos una bengalina de tacto suave y calce firme que se adapta a tu cuerpo sin perder la forma. Tiene la estructura de una prenda sastrera y la comodidad que tu jornada exige, y resiste el ritmo de todos los días.',
  fibers: [
    { name: 'Rayón', role: 'suavidad al tacto' },
    { name: 'Nylon 28%', role: 'resistencia y durabilidad' },
    { name: 'Spandex 4%', role: 'elasticidad y ajuste' },
  ],
  points: [
    {
      image: 'tela-rodilla',
      title: 'Se estira con vos',
      text: 'Agacharte a la altura de un paciente, sentarte, levantarte, volver a empezar: la bengalina acompaña cada movimiento sin tirar ni marcar.',
      alt: 'Médica con ambo Essential bordó y estetoscopio, con una rodilla en el piso y la tela acompañando el movimiento',
    },
    {
      image: 'tela-brazos-arriba',
      title: 'Libertad de movimiento',
      text: 'Atarte el pelo, estirarte, alcanzar lo que necesitás: la chaqueta se queda en su lugar y no te aprieta en los hombros.',
      alt: 'Médica con ambo Terra azul marino atándose el pelo con los brazos en alto, con la chaqueta en su lugar',
    },
    {
      image: 'tela-textura-estudio',
      title: 'Suave y firme a la vez',
      text: 'Suave sobre la piel y con un calce firme que se adapta a tu cuerpo y recupera su forma.',
      alt: 'Manos estirando la bengalina bordó, con su textura fina, junto a la misma tela doblada en reposo',
    },
    {
      image: 'tela-caminando',
      title: 'Impecable hasta el final',
      text: 'Resistente y con presencia: terminás la guardia luciendo igual que cuando llegaste. Nadie diría cuántas horas llevás.',
      alt: 'Médica con ambo Essential verde militar y estetoscopio caminando con paso firme',
    },
  ],
};

export const models: Model[] = [
  {
    id: 'essential',
    name: 'Essential',
    tagline: 'El clásico que impone.',
    teaser: 'Cuello V que estiliza, bolsillos para todo y un pantalón recto con cintura elastizada que no aprieta.',
    summary: 'chaqueta cuello V y pantalón recto con cintura elastizada',
    description:
      'El ambo que resuelve tu jornada con elegancia. La chaqueta cuello V estiliza la figura y sus bolsillos frontales amplios te dejan todo a mano. El pantalón recto, con cintura elastizada, bolsillos laterales y bolsillo cargo, acompaña sin apretar. Llegás impecable y terminás la guardia igual.',
    highlights: {
      jacket: ['Cuello en V que estiliza', 'Bolsillos frontales amplios', 'Bolsillo frontal doble: uno más chico sobre el grande'],
      pants: ['Bolsillo cargo', 'Bolsillos laterales', 'Cintura elastizada que no aprieta', 'Corte recto atemporal'],
    },
    sizes: ['XS', 'S', 'M', 'L'],
    fit: { name: 'Más entallado', text: 'sigue la línea de tu cuerpo, con una silueta prolija y definida.' },
    jacket: [
      { title: 'Cuello en V', text: 'Un diseño clásico y elegante que estiliza la figura.' },
      { title: 'Bolsillos frontales', text: 'Amplios y bien ubicados, para que tus herramientas de todos los días estén siempre a mano.' },
      { title: 'Bolsillo doble', text: 'Uno de los bolsillos frontales suma otro más chico encima del grande, para separar lo que usás a cada rato.' },
    ],
    pants: [
      { title: 'Cintura elastizada', text: 'Un ajuste cómodo que no aprieta, ni en la última hora de la guardia.' },
      { title: 'Corte recto', text: 'Atemporal y prolijo: una silueta limpia y profesional que favorece a todas.' },
      { title: 'Guardado extra', text: 'Bolsillos laterales y un bolsillo cargo para llevar todo lo que necesitás sin cargar la chaqueta.' },
    ],
  },
  {
    id: 'terra',
    name: 'Terra',
    tagline: 'El moderno que enamora.',
    teaser: 'Líneas limpias, cuello V y un pantalón con cordón interno que ajustás a tu medida.',
    summary: 'chaqueta cuello V de líneas limpias y pantalón cargo con cintura elastizada y cordón',
    description:
      'Para la que quiere verse actual sin resignar comodidad. La chaqueta cuello V, de líneas limpias, arma una silueta moderna y prolija y suma un bolsillo en el pecho izquierdo y bolsillos laterales. El pantalón, de cintura elastizada con cordón, se ajusta a tu medida y lleva doble bolsillo cargo y bolsillos laterales para tener lo esencial a mano. La misma bengalina suave y elástica, con una actitud que no pasa desapercibida.',
    highlights: {
      jacket: ['Cuello en V de líneas limpias', 'Bolsillo frontal en el pecho izquierdo', 'Bolsillos laterales'],
      pants: ['Cintura elastizada con cordón', 'Doble bolsillo cargo', 'Bolsillos laterales'],
    },
    sizes: ['S', 'M', 'L'],
    fit: { name: 'Más dinámico', text: 'más suelto y relajado, para moverte con total libertad.' },
    jacket: [
      { title: 'Cuello en V', text: 'Líneas limpias que estilizan la figura y enmarcan el rostro.' },
      { title: 'Bolsillo en el pecho y laterales', text: 'Un bolsillo en el pecho izquierdo y bolsillos a los costados, para tener lo esencial siempre a mano.' },
    ],
    pants: [
      { title: 'Cintura elastizada con cordón', text: 'La cintura elastizada acompaña cada movimiento y el cordón te deja ajustarla a tu medida.' },
      { title: 'Doble bolsillo cargo', text: 'Espacio extra para llevar todo lo que necesitás sin cargar la chaqueta.' },
      { title: 'Bolsillos laterales', text: 'Todo lo que necesitás a mano, sin perder la línea del pantalón.' },
    ],
  },
];

export const colors: Color[] = [
  { id: 'bordo', name: 'Bordó', hex: '#A9303C', line: 'Para la que entra al quirófano como si fuera una gala.' },
  { id: 'rosa', name: 'Rosa', hex: '#B98175', line: 'Dulce a la vista, firme en cada decisión.' },
  { id: 'negro', name: 'Negro', hex: '#111115', line: 'El clásico absoluto. Elegancia sin pedir permiso.' },
  { id: 'marino', name: 'Azul marino', hex: '#303B57', line: 'Autoridad serena. El color de la confianza.' },
  { id: 'verde', name: 'Verde militar', hex: '#7A8150', line: 'Carácter puro para las guardias más intensas.' },
];

/** Todos los talles de la tienda (cada modelo declara los suyos en `sizes`). */
export const sizes: SizeId[] = ['XS', 'S', 'M', 'L'];

export interface SizeRow {
  size: SizeId;
  /** Medidas del cuerpo en cm (rango «mín–máx»). */
  busto: string;
  cintura: string;
  cadera: string;
  /** Medidas de la prenda en cm: largo de la chaqueta y entrepierna del pantalón. */
  largo: number;
  entrepierna: number;
}

/** Cuánto se estira la bengalina, en cm (aviso debajo de la tabla de talles). */
export const fabricStretchCm = 20;

type Range = [min: number, max: number];
const range = ([min, max]: Range) => `${min}–${max}`;
const row = (size: SizeId, busto: Range, cintura: Range, cadera: Range, largo: number, entrepierna: number): SizeRow => ({
  size,
  busto: range(busto),
  cintura: range(cintura),
  cadera: range(cadera),
  largo,
  entrepierna,
});

/**
 * Tablas de talles por modelo, tal cual las guías que pasó la dueña (2026-11-30).
 * Busto, cintura y cadera son medidas del cuerpo, tomadas alrededor del cuerpo como un cinturón;
 * se publican sin margen extra (la elasticidad se explica en el aviso de abajo de la tabla).
 * Un modelo sin medidas no muestra guía de talles: la consulta de talle va por WhatsApp.
 */
export const sizeCharts: Partial<Record<ModelId, SizeRow[]>> = {
  essential: [
    row('XS', [87, 92], [62, 67], [86, 91], 63, 75),
    row('S', [87, 92], [68, 70], [92, 95], 65, 78),
    row('M', [93, 96], [71, 75], [96, 100], 67, 81),
    row('L', [97, 102], [76, 82], [101, 106], 69, 82),
  ],
  terra: [
    row('S', [86, 93], [66, 74], [83, 89], 60, 77),
    row('M', [94, 97], [75, 78], [90, 94], 62, 77),
    row('L', [98, 104], [79, 86], [95, 101], 64, 78),
  ],
};

/** Cintura del pantalón de cada modelo, para el aviso de la tabla («… y el pantalón tiene …»). */
export const sizeWaist: Record<ModelId, string> = {
  essential: 'cintura elastizada que no aprieta',
  terra: 'cintura elastizada con cordón',
};

export const sizeChartFor = (model?: string): SizeRow[] => (model ? (sizeCharts[model as ModelId] ?? []) : []);

/** Talles de un modelo y su rango para los textos («XS a L», «S a L»). */
export const sizesFor = (model: string): SizeId[] => models.find((m) => m.id === model)?.sizes ?? sizes;
export const sizeRange = (model: string) => {
  const list = sizesFor(model);
  return `${list[0]} a ${list[list.length - 1]}`;
};

/**
 * Stock: ambos disponibles de cada modelo, en cada color y cada talle (conteo de la dueña del 15/12/2026), contados
 * en la fecha de `stockCountedAt`. Un talle que no aparece o está en 0 es «Stock agotado». La ficha muestra debajo de
 * cada talle cuántos quedan del color elegido, y el pedido no deja sumar más de los que hay.
 *
 * Con Mercado Pago activo (src/lib/stock.ts), las compras pagadas en la web después de `stockCountedAt` se
 * descuentan solas. Las ventas por WhatsApp (transferencia, efectivo, GOcuotas) no: cuando hay una, se vuelve a
 * contar, se ponen acá los números nuevos y se cambia `stockCountedAt` a ese momento.
 */
export const stock: Record<ModelId, Record<ColorId, Partial<Record<SizeId, number>>>> = {
  essential: {
    bordo: { XS: 2, S: 1, M: 2, L: 0 },
    rosa: { XS: 1, S: 0, M: 0, L: 2 },
    negro: { XS: 1, S: 1, M: 3, L: 0 },
    marino: { XS: 1, S: 1, M: 1, L: 1 },
    verde: { XS: 1, S: 2, M: 0, L: 3 },
  },
  terra: {
    bordo: { S: 1, M: 3, L: 4 },
    rosa: { S: 2, M: 1, L: 4 },
    negro: { S: 1, M: 3, L: 3 },
    marino: { S: 1, M: 5, L: 3 },
    verde: { S: 2, M: 2, L: 4 },
  },
};

/** Clave del stock de una variante con talle: «terra-bordo-M» (la misma que el ID del artículo en Mercado Pago). */
export const stockKey = (model: string, color: string, size: string) => `${model}-${color}-${size}`;

/**
 * Ambos disponibles de un modelo en un color: de un talle, o de todos los talles juntos si no se pasa (0 si no hay).
 * Un talle que el modelo no vende (Terra XS) da 0.
 */
export function stockFor(model: string, color: string, size?: string) {
  const bySize = stock[model as ModelId]?.[color as ColorId];
  if (!bySize) return 0;
  const list = sizesFor(model);
  if (size) return list.includes(size as SizeId) ? Math.max(0, bySize[size as SizeId] ?? 0) : 0;
  return list.reduce((sum, s) => sum + Math.max(0, bySize[s] ?? 0), 0);
}

/** Momento en que se contaron los números de `stock`, con hora de Argentina. Las ventas online anteriores ya están descontadas. */
export const stockCountedAt = '2026-12-15T19:20:00-03:00';

/**
 * Leyenda de stock de la ficha. Sin talle: «En stock: 8 disponibles en Bordó». Con talle: «En stock: 3 disponibles
 * en Bordó, talle M», «Último disponible en Bordó, talle S» o «Stock agotado en Bordó, talle L».
 */
export function stockLabel(n: number, colorName: string, size?: string) {
  const where = size ? `${colorName}, talle ${size}` : colorName;
  return n <= 0 ? `Stock agotado en ${where}` : n === 1 ? `En stock: último disponible en ${where}` : `En stock: ${n} disponibles en ${where}`;
}

/** Leyenda corta debajo de cada talle: «Quedan 3», «Queda 1», «Stock agotado». */
export const sizeLeftLabel = (n: number) => (n <= 0 ? 'Stock agotado' : n === 1 ? 'Queda 1' : `Quedan ${n}`);

/** SKU de cada variante (modelo + color). Es el mismo ID en los datos estructurados, en Meta y en el Pixel. */
export const skuFor = (model: string, color: string) => `${model}-${color}`;

/** Artículo de un pedido: modelo, color, talle y cantidad. */
export interface LineItem {
  model: ModelId;
  color: ColorId;
  size: SizeId;
  qty: number;
}

/** ¿Existe esa combinación? (el talle tiene que ser uno de los que vende el modelo: el Terra no viene en XS) */
export const isVariant = (model: unknown, color: unknown, size: unknown) =>
  colors.some((c) => c.id === color) && models.some((m) => m.id === model && m.sizes.includes(size as SizeId));

/**
 * Artículos de un pedido en texto corto, como viajan en Mercado Pago: «terra-bordo-M:1,essential-negro-S:2».
 * El ID de cada artículo (terra-bordo-M) es también el del ítem del cobro.
 */
export const itemId = (i: Omit<LineItem, 'qty'>) => `${i.model}-${i.color}-${i.size}`;
export const encodeItems = (items: LineItem[]) => items.map((i) => `${itemId(i)}:${i.qty}`).join(',');
export function decodeItems(raw: unknown): LineItem[] {
  if (typeof raw !== 'string') return [];
  return raw.split(',').flatMap((part) => {
    const m = part.trim().match(/^([a-z]+)-([a-z]+)-([A-Z]{1,3}):(\d{1,3})$/);
    if (!m || !isVariant(m[1], m[2], m[3]) || Number(m[4]) < 1) return [];
    return [{ model: m[1] as ModelId, color: m[2] as ColorId, size: m[3] as SizeId, qty: Number(m[4]) }];
  });
}

export const modelById = (id: string) => models.find((m) => m.id === id);
export const colorById = (id: string) => colors.find((c) => c.id === id);
