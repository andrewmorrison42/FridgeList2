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
const COUNTED = { garlic: 'clove', thyme: 'sprig', rosemary: 'sprig', celery: 'stick', 'puff pastry': 'sheet', 'filo pastry': 'sheet' };
// More than this of one thing for one meal is a weight someone entered as a number.
const TOO_MANY = 60;

/** A shopping-list line's amount, saying what it counts where the name does not. */
export function amountToBuy({ name, qty, unit }) {
  const n = formatToBuy(qty, unit);
  const word = unit === 'qty' && qty < TOO_MANY && COUNTED[name?.toLowerCase()];
  return word ? `${n} ${word}${n === '1' ? '' : 's'}` : n;
}

/**
 * Is this line's number really grams? "Kidney beans (tin) 420" is not 420 tins.
 * The recipe has no unit there, so this can only be suspected, and is said
 * rather than quietly corrected (§10).
 */
export const looksLikeGrams = (line) => line.unit === 'qty'
  && line.sources.some((s) => (s.kind === 'recipe' || s.kind === 'carried') && s.qty >= TOO_MANY);
