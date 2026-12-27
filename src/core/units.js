// Cooking units in, shopping units out. FR-ING-1.
//
// An ingredient is cooked in one unit and bought in another — flour is cups in
// a recipe and weight on a shopping list. The requirement is absolute: a
// quantity is never presented or totalled without the conversion applied. So
// there is exactly one way to get a shopping quantity, and it is this module.

/**
 * Convert a recipe quantity into the ingredient's shopping unit.
 *
 * `cookingUnit` absent, or equal to the shopping unit, means the ingredient is
 * cooked in the unit it is bought in — no conversion, which satisfies FR-ING-1
 * trivially and is the common case (3,104 of 5,561 lines in the household's
 * data).
 *
 * Throws rather than guessing. A missing conversion is a data defect, and a
 * silently wrong quantity is precisely the class of failure this system exists
 * to avoid — a plausible number nobody questions is worse than an error.
 */
export function toShoppingUnit(quantity, cookingUnit, ingredient) {
  if (!Number.isFinite(quantity)) {
    throw new TypeError(`quantity must be a number, got ${JSON.stringify(quantity)}`);
  }
  if (!cookingUnit || cookingUnit === ingredient.shoppingUnit) return quantity;

  const factor = ingredient.conversions?.[cookingUnit];
  if (!Number.isFinite(factor)) {
    throw new Error(
      `no conversion from "${cookingUnit}" to "${ingredient.shoppingUnit}" ` +
      `for ingredient "${ingredient.name}"`,
    );
  }
  return quantity * factor;
}

/** Scale a recipe line for the servings actually wanted. */
export function scaleForServings(quantity, wantServings, recipeServings) {
  if (!recipeServings) throw new Error('recipe has no servings baseline (FR-REC-1)');
  return (quantity * wantServings) / recipeServings;
}

/**
 * How a quantity is shown. Shopping happens in a supermarket, not a laboratory:
 * 1,013.4 g of flour helps nobody, and nor does 0.30000000000000004.
 */
export function formatQuantity(quantity, unit) {
  const rounded =
    unit === 'qty' ? Math.ceil(quantity * 100) / 100
    : quantity >= 100 ? Math.round(quantity / 10) * 10
    : Math.round(quantity);
  const n = Number.isInteger(rounded) ? rounded : Number(rounded.toFixed(2));
  return unit === 'qty' ? `${n}` : `${n} ${unit}`;
}

/**
 * How much to put in the trolley: whole things, and packs rounded up.
 *
 * A recipe needs 0.63 of a capsicum; nobody can buy that, and working it out
 * is not a job for the aisle. Always up, because short is a spoilt meal and
 * over is a bit left. A sliver over a whole one (three meals adding up to 2.05
 * onions) does not buy another.
 */
export function formatToBuy(quantity, unit) {
  const up = (step, slack) => Math.max(step, Math.ceil(quantity / step - slack) * step);
  if (unit === 'qty') return `${up(1, 0.1)}`;
  if (quantity >= 1000) return `${Number(up(50, 0.1) / 1000).toFixed(2).replace(/\.?0+$/, '')} ${{ g: 'kg', mL: 'L' }[unit] ?? unit}`;
  const n = quantity < 10 ? up(1, 0.01) : up(10, 0.05);
  return n >= 1000 ? formatToBuy(1000, unit) : `${n} ${unit}`;
}

// Counted things whose name does not say what is counted. "Garlic 31" is no
// help in a shop; the others ("Bok choi (bunch)", "Eggs (whole)") say already.
const COUNTED = { garlic: 'clove', celery: 'stick', 'puff pastry': 'sheet', 'filo pastry': 'sheet' };
// Recipes count these in sprigs and the shop sells them in bunches: about this
// many sprigs to a bunch.
const SPRIGS = { thyme: 20, rosemary: 20 };
// More than this of one thing for one meal is a weight someone entered as a number.
export const TOO_MANY = 60;

/** A shopping-list line's amount, saying what it counts where the name does not. */
export function amountToBuy({ name, qty, unit, sources = [] }) {
  const key = name?.toLowerCase();
  if (unit === 'qty' && SPRIGS[key]) {
    // On the Wait list, or a staple, it is bunches already.
    const asked = sources.filter((s) => s.kind === 'waitlist' || s.kind === 'staple').reduce((sum, s) => sum + s.qty, 0);
    const n = Math.max(1, Math.ceil(asked), Math.ceil((qty - asked) / SPRIGS[key] - 0.01));
    return `${n} bunch${n === 1 ? '' : 'es'}`;
  }
  const n = formatToBuy(qty, unit);
  const word = unit === 'qty' && qty < TOO_MANY && COUNTED[key];
  return word ? `${n} ${word}${n === '1' ? '' : 's'}` : n;
}

/**
 * Can this line's number not be right? "Kidney beans (tin) 420" is 420 grams,
 * and "Garlic 20" for a tablespoon of it is millilitres. The first can only be
 * suspected, so it is said rather than quietly corrected (§10).
 */
export const looksTooMany = (line) => line.unit === 'qty'
  && line.sources.some((s) => (s.kind === 'recipe' || s.kind === 'carried') && (s.misread || s.qty >= TOO_MANY));

// About what one of these gives a cook, in millilitres chopped, mashed or
// squeezed, and what one weighs. For suggesting how many to buy; anything not
// here is taken to be one. A lemon is 44 mL of juice, a clove a teaspoon.
const ONE = {
  'lemon (fresh)': { ml: 44 }, garlic: { ml: 5 }, banana: { ml: 100 }, carrot: { ml: 170, g: 130 },
  zucchini: { ml: 250, g: 175 }, passionfruit: { ml: 20 }, onion: { g: 170 }, beetroot: { g: 175 }, leek: { g: 250 },
  'salmon steak': { g: 130 }, mango: { g: 270 }, 'puff pastry': { g: 170 }, 'malt biscuits (pack)': { g: 250 },
};
const TIN_G = 400;

/** How many to buy for this much of a counted food, `{ ml }` or `{ g }`. Always at least one. */
export function countFor(name, { ml, g }) {
  const key = String(name ?? '').trim().toLowerCase();
  if (ml !== undefined) return Math.max(1, ONE[key]?.ml ? Math.ceil(ml / ONE[key].ml - 0.05) : 1);
  const one = ONE[key]?.g ?? (/\((can|tin|tinned)\)|^condensed milk$/.test(key) ? TIN_G : null);
  return Math.max(1, one ? Math.round(g / one) : 1);
}

/**
 * What a cup of this is taken to weigh. 250 g is the household's rough guide for
 * everything bought by weight (13 Sept 2026). Rice is the exception (27 Dec):
 * a level cup of it uncooked is about 200 g, and rice is measured by the cup.
 */
export const cupGrams = (name) => (/^\s*rice: /i.test(name ?? '') ? 200 : 250);
