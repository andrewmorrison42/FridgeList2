// The size to look for, under a meat or a tin on the shopping list.
//
// "Corned beef 1" does not say whether to pick up 1 kg or 2. The recipe does,
// in How used, for the number of people it serves; the list says it for the
// number being cooked for.

import { describe, it, expect } from 'vitest';
import { sizeOf, sizeText } from '../src/core/size.js';
import { generate } from '../src/core/generate.js';
import { createDevice } from '../src/core/events.js';

const beef = { id: 'beef', name: 'Corned beef', shoppingUnit: 'qty', category: 'Meat', aisle: 'Meat' };
const beans = { id: 'beans', name: 'Kidney beans (tin)', shoppingUnit: 'qty', category: 'Pantry', aisle: 'Tins - veg' };
const milk = { id: 'milk', name: 'Condensed milk', shoppingUnit: 'qty', category: 'Pantry', aisle: 'Beverage' };
const salmon = { id: 'salmon', name: 'Salmon Steak', shoppingUnit: 'qty', category: 'Meat', aisle: 'Fish' };
const lemon = { id: 'lemon', name: 'Lemon (fresh)', shoppingUnit: 'qty', category: 'Fruit and Vegetables', aisle: 'Fruit' };
const mince = { id: 'mince', name: 'Mince: beef', shoppingUnit: 'g', category: 'Meat', aisle: 'Meat' };
const line = (ingredientId, quantity, descriptor) => ({ ingredientId, quantity, cookingUnit: null, descriptor });
const RECIPES = {
  bushman: { name: "Bushman's Corned Beef", servings: 8, lines: [line('beef', 1, 'use a 2 kg piece')] },
  plain: { name: 'Corned Beef', servings: 6, lines: [line('beef', 1, 'use a 1.5 kg piece')] },
  nachos: { name: 'Nachos', servings: 4, lines: [line('beans', 1, 'use 420 g, drained'), line('lemon', 1, 'use 1 TBsp'), line('mince', 500, '1 kg is too much')] },
  soup: { name: 'Minestrone', servings: 4, lines: [line('beans', 1, null)] },
  tamarind: { name: 'Caramel Tamarind Salmon', servings: 8, lines: [line('salmon', 4, 'use 500 g')] },
  fudge: { name: 'Fudge', servings: 12, lines: [line('milk', 1, 'use ½ cup')] },
};
const library = {
  recipes: new Map(Object.entries(RECIPES).map(([id, r]) => [id, { id, ...r }])),
  ingredients: new Map([beef, beans, milk, salmon, lemon, mince].map((i) => [i.id, i])),
};
/** What the list says under each item, for these meals: { recipe: servings }. */
function says(meals, waitList = []) {
  const d = createDevice('a');
  const events = Object.entries(meals).map(([recipeId, servings]) => d.emit('menu.selection', { recipeId, present: true, servings, plannedFor: 'shop-0001' }, 'draft'));
  const { lines } = generate(library, { events, shopId: 'shop-0001', waitList });
  return Object.fromEntries(lines.map((l) => [l.ingredientId, sizeText(l, (id) => RECIPES[id].name)]));
}

describe('the size under an item on the list', () => {
  it('is what the recipe needs, for the number being cooked for', () => {
    expect(says({ bushman: 8 }).beef).toBe('Needs a 2 kg piece');
    expect(says({ bushman: 5 }).beef).toBe('Needs a 1.25 kg piece');
    expect(says({ nachos: 4 }).beans).toBe('Needs 420 g');
    expect(says({ fudge: 12 }).milk).toBe('Needs ½ cup');
    expect(says({ fudge: 6 }).milk).toBe('Needs ¼ cup');
    expect(says({ fudge: 18 }).milk).toBe('Needs ¾ cup in all');
  });

  it('is for all of them together when there is more than one to buy', () => {
    expect(says({ tamarind: 8 }).salmon).toBe('Needs 500 g in all');
    expect(says({ nachos: 8 }).beans).toBe('Needs 840 g in all');
  });

  it('is given for each meal when more than one needs it', () => {
    expect(says({ bushman: 8, plain: 6 }).beef).toBe("Needs a 2 kg piece for Bushman's Corned Beef, a 1.5 kg piece for Corned Beef");
    // One that does not say its size is not guessed at, and the other still
    // says whose it is: "420 g" alone would read as enough for both.
    expect(says({ nachos: 4, soup: 4 }).beans).toBe('Needs 420 g for Nachos');
    expect(says({ nachos: 4 }, [{ id: 'w1', ingredientId: 'beans', qty: 1 }]).beans).toBe('Needs 420 g for Nachos');
  });

  it('is only for meat and tins bought by number', () => {
    const { lemon: l, mince: m } = says({ nachos: 4 });
    expect([l, m]).toEqual([null, null]);
    expect(says({ soup: 4 }).beans).toBe(null);
  });

  it('is read from a note written any of the ways the recipes have them', () => {
    const size = (note, scale = 1, ing = beans) => sizeOf(ing, note, scale)?.size ?? null;
    expect(size('420 g')).toBe('420 g');                 // before "use" was added
    expect(size('use 400g')).toBe('400 g');
    expect(size('use 1.5 kg', 2)).toBe('3 kg');
    expect(size('use 1/2 cup')).toBe('1/2 cup');
    expect(size('use 185 g', 1.25)).toBe('240 g');       // to the next 10, as every amount on the list
    for (const none of ['drained', 'use 2', 'use a big one', '', null, undefined]) expect(size(none)).toBe(null);
  });

  it('says "an 800 g piece"', () => {
    expect(says({ bushman: 3.2 }).beef).toBe('Needs an 800 g piece');
  });
});
