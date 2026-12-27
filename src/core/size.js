// The size to pick up, for a meat or a tin bought by number. Pure. §10.1.
//
// The list says "Corned beef 1". The recipe says "use a 2 kg piece", for the
// eight it serves. In the shop, what is wanted is the size for the number being
// cooked for. Only for meat and tins: they come in sizes, and a lemon is a lemon.

import { parseMeasureQty, formatMeasureQty } from './recipes-format.js';
import { formatToBuy } from './units.js';

// A note that opens with a measure: "use a 2 kg piece", "use 420 g, drained".
const SIZE = /^(?:use\s+)?(?:an?\s+)?([\d¼½¾⅓⅔⅛][\d\s./¼½¾⅓⅔⅛]*?)\s*(kg|g|ml|l|cups?|tbsp|tsp)\b(\s+piece)?/i;
const UNITS = { kg: ['kg', 1000, 'g'], g: ['g', 1, 'g'], l: ['L', 1000, 'mL'], ml: ['mL', 1, 'mL'],
  cup: ['cup'], cups: ['cup'], tbsp: ['TBsp'], tsp: ['tsp'] };

/** Does this come in sizes? Meat and fish, and anything in a tin. */
const comesInSizes = (ing) => ing.shoppingUnit === 'qty'
  && (ing.category === 'Meat' || /^tins\b/i.test(ing.aisle ?? '') || /\((?:can|tin|tinned)\)|^condensed milk$/i.test(ing.name.trim()));

/**
 * The size a recipe line needs, scaled to the servings wanted: `{ size, piece }`,
 * or null when it does not say or does not matter. As written when the recipe is
 * made as written; otherwise rounded up as every amount on the list is.
 */
export function sizeOf(ing, note, scale = 1) {
  const m = comesInSizes(ing) && SIZE.exec(String(note ?? '').trim());
  const n = m ? parseMeasureQty(m[1]) : null;
  if (!(n > 0)) return null;
  const [unit, per, base] = UNITS[m[2].toLowerCase()];
  const piece = !!m[3];
  if (Math.abs(scale - 1) < 0.001) return { size: `${m[1].trim()} ${unit}`, piece };
  // Spoons and cups to the next quarter.
  return { size: base ? formatToBuy(n * per * scale, base) : `${formatMeasureQty(Math.ceil(n * scale * 4 - 0.05) / 4)} ${unit}`, piece };
}

/** Does the size line name this one of the line's meals? It does when there is more than one. */
export const saysWhose = (line, source) => !!source.size && line.sources.length > 1;

const an = (size) => (/^(8|1[18] )/.test(size) ? 'an' : 'a');

/**
 * What to say under a line: "Needs a 2 kg piece", "Needs 840 g in all" when
 * there is more than one to buy, and whose each is when the line is for more
 * than one thing. Null when nothing on the line gives a size.
 */
export function sizeText(line, recipeName) {
  const sized = line.sources.filter((s) => s.size);
  if (!sized.length) return null;
  const say = ({ qty, size: { size, piece } }) => (formatToBuy(qty, 'qty') !== '1' ? `${size} in all` : piece ? `${an(size)} ${size} piece` : size);
  return `Needs ${sized.map((s) => (saysWhose(line, s) ? `${say(s)} for ${recipeName(s.recipeId)}` : say(s))).join(', ')}`;
}
