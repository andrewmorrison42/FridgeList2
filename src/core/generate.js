// Shopping list generation. FR-LIST-1, FR-LIST-2, FR-MENU-7, §10.
//
// A pure function of (menu selections, staples, Wait List, ingredient master)
// producing a proposed set of lines. What may be *done* with the proposal
// depends on the shop's phase — see §5.7 — but generating it never touches
// anything: this module returns a value and changes nothing.

import { toShoppingUnit, scaleForServings } from './units.js';
import { selections, weeksLeft } from './carryover.js';
import { sizeOf } from './size.js';

/**
 * @param {object} library  { recipes: Map, ingredients: Map }
 * @param {object} plan     { events, shopId, waitList, added }
 *   `added`: ingredients someone has said are needed on this shop — "Need it"
 *   on an at-home line.
 * @returns {{ lines: Array, atHome: Array, problems: Array }}
 */
export function generate(library, { events, shopId, waitList = [], added = new Set() }) {
  const { recipes, ingredients } = library;
  const sels = [...selections(events).values()].filter((s) => !s.cooked);
  const problems = [];

  // Quantities are accumulated here and derived on read — never stored as a
  // field. Two people generating concurrently would otherwise each write a
  // total, and the merge would keep one of them, possibly the smaller: you
  // would buy too few onions and nothing would say so. §5.5.
  const main = new Map();

  const add = (bucket, ingredientId, qty, source) => {
    // A Wait List item typed in rather than picked from the ingredient list has
    // no aisle to go in; it gets a line of its own under "Wait list".
    const ing = ingredients.get(ingredientId) ?? (source.text
      ? { name: source.text, shoppingUnit: 'qty', category: 'Other', aisle: 'Wait list' } : null);
    if (!ing) { problems.push({ kind: 'unknown-ingredient', ingredientId, source }); return; }
    if (!bucket.has(ingredientId)) {
      bucket.set(ingredientId, {
        shopId, ingredientId, name: ing.name, unit: ing.shoppingUnit,
        category: ing.category, aisle: ing.aisle, preference: ing.preference ?? null,
        qty: 0, sources: [],
      });
    }
    const line = bucket.get(ingredientId);
    line.qty += qty;
    // Each reason keeps its own share, so the list can say what it is for:
    // "Risotto 500 mL · Chilli 250 mL" helps decide whether to buy it.
    line.sources.push({ ...source, qty });
  };

  const linesOf = (sel) => {
    const recipe = recipes.get(sel.recipeId);
    if (!recipe) { problems.push({ kind: 'unknown-recipe', recipeId: sel.recipeId }); return []; }
    return recipe.lines.map((l) => {
      // "Serve with lettuce" — a garnish with no amount. It belongs in the
      // recipe, but a zero-quantity shopping line means nothing to anyone
      // standing in a shop, so it never reaches the list (A6).
      if (l.garnish || l.quantity === 0) return null;
      const ing = ingredients.get(l.ingredientId);
      if (!ing) { problems.push({ kind: 'unknown-ingredient', ingredientId: l.ingredientId }); return null; }
      const scaled = scaleForServings(l.quantity, sel.servings || recipe.servings, recipe.servings);
      // A cup or spoon of something bought by number: the quantity is its
      // millilitres, not how many (units.js, looksTooMany).
      const misread = !!l.displayUnit && ing.shoppingUnit === 'qty' && l.quantity > 1;
      const size = sizeOf(ing, l.descriptor, scaled / l.quantity);
      return { ingredientId: l.ingredientId, qty: toShoppingUnit(scaled, l.cookingUnit, ing), ...(misread && { misread }), ...(size && { size }) };
    }).filter(Boolean);
  };

  // What the list says about this meal's share: see units.js and size.js.
  const reasonOf = (l) => ({ ...(l.misread && { misread: true }), ...(l.size && { size: l.size }) });

  // 1–2. Planned selections, scaled and converted.
  for (const sel of sels.filter((s) => weeksLeft(s, shopId) === 0)) {
    for (const l of linesOf(sel)) {
      add(main, l.ingredientId, l.qty, { kind: 'recipe', recipeId: sel.recipeId, ...reasonOf(l) });
    }
  }

  // 3. Staples — automatic, never individually selected. FR-STA-1. But only
  // once there is a new shop to speak of: a meal chosen for it, or someone
  // asking for the staples. Finishing a shop leaves the list without them.
  const newShop = added.has(STAPLES) || sels.some((s) => weeksLeft(s, shopId) === 0);
  for (const ing of ingredients.values()) {
    if (newShop && ing.isStaple) add(main, ing.id, ing.stapleQty ?? 1, { kind: 'staple' });
  }

  // 4. Open Wait List items. One that was missed for a recipe (it was not
  // bought when a shop finished) carries that recipe's amount. A meal planned
  // afresh for this shop asks for it already, so it is not counted twice.
  const plannedNow = new Set(sels.filter((s) => weeksLeft(s, shopId) === 0).map((s) => s.recipeId));
  for (const item of waitList) {
    const id = item.ingredientId ?? freeTextId(item.text);
    if (item.needs?.length) {
      for (const { recipeId, qty, ...reason } of item.needs) {
        if (!plannedNow.has(recipeId)) add(main, id, qty, { ...reason, kind: 'missed', itemId: item.id, recipeId });
      }
    } else {
      add(main, id, item.qty ?? 1, { kind: 'waitlist', itemId: item.id, note: item.note, text: item.ingredientId ? null : item.text });
    }
  }

  // A meal left over from an earlier shop puts nothing on the list by itself:
  // only what was missed for it, which is on the Wait List (above). FR-MENU-7.

  // Ingredients the household usually has in — Pantry items, when that option
  // is on — start in "at home already" rather than on the buy list, with one
  // tap to need them. Only when every reason for the line is a recipe: a Wait
  // List item or a staple is there because someone asked for it to be bought.
  const atHome = [];
  for (const [id, line] of main) {
    if (!ingredients.get(id)?.startsAtHome || added.has(id)) continue;
    if (line.sources.some((src) => src.kind !== 'recipe')) continue;
    main.delete(id);
    atHome.push(line);
  }
  return {
    lines: [...main.values()],
    atHome,
    problems,
  };
}

/** Said as a line added to a shop: put the staples on it. No ingredient has this id. */
export const STAPLES = '*staples';

/** The line id for a Wait List item typed in by hand: one line per wording. */
export const freeTextId = (text) =>
  `x-${String(text ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'item'}`;

/**
 * Group for display: category as header, aisle as subheading. FR-LIST-6, §10.1.
 *
 * Never alphabetical, never insertion order. Category alone would put 62% of
 * the household's ingredients into "Pantry", which makes "you take Pantry, I'll
 * take the rest" a useless split; the aisles inside it are what make it
 * divisible.
 */
export function groupForDisplay(lines, { categoryOrder = [], aisleOrder = [] } = {}) {
  const rank = (list, v) => { const i = list.indexOf(v); return i === -1 ? list.length : i; };
  const byCategory = new Map();
  for (const line of lines) {
    if (!byCategory.has(line.category)) byCategory.set(line.category, new Map());
    const aisles = byCategory.get(line.category);
    if (!aisles.has(line.aisle)) aisles.set(line.aisle, []);
    aisles.get(line.aisle).push(line);
  }
  return [...byCategory.entries()]
    .sort((a, b) => rank(categoryOrder, a[0]) - rank(categoryOrder, b[0]) || a[0].localeCompare(b[0]))
    .map(([category, aisles]) => ({
      category,
      aisles: [...aisles.entries()]
        .sort((a, b) => rank(aisleOrder, a[0]) - rank(aisleOrder, b[0]) || a[0].localeCompare(b[0]))
        .map(([aisle, items]) => ({
          aisle,
          lines: items.sort((x, y) => x.name.localeCompare(y.name)),
        })),
    }));
}
