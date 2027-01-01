// What the household decided about its recipes on the evening of 27 Dec 2026.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { importLibrary, recipeToDraft, applyDraft, findIngredient } from '../src/core/recipes-format.js';
import { applyCorrections, planCorrections } from '../src/core/counted.js';
import { planAgreed, correctAll } from '../src/core/agreed.js';
import { CHANGES, LATER, DECIDED, DECIDED_LATER, NEW_FOODS, NEW_RECIPES } from '../src/core/agreed-data.js';
import { generate } from '../src/core/generate.js';
import { createDevice } from '../src/core/events.js';

const seed = JSON.parse(readFileSync(new URL('./fixtures/recipes-before.json', import.meta.url), 'utf8'));
const recipe = (src, id) => src.recipes.find((r) => r.id === id);
const lines = (src, id, name) => recipe(src, id).ingredients.filter((l) => l.ingredientName === name);
const says = (l) => [l.displayUnit ? `${l.displayQty} ${l.displayUnit}` : String(l.quantity), Number(l.quantity), l.descriptor ?? ''];

const { source: done, changed, skipped } = correctAll(seed);
const { made } = planAgreed(seed);

const listFor = (src, id) => {
  const { library } = importLibrary(src);
  const lib = { recipes: new Map(library.recipes.map((r) => [r.id, r])), ingredients: new Map(library.ingredients.map((i) => [i.id, i])) };
  const e = createDevice('a').emit('menu.selection', { recipeId: id, present: true, servings: lib.recipes.get(id).servings, plannedFor: 'shop-0001' }, 'draft');
  const g = generate(lib, { events: [e], shopId: 'shop-0001' });
  return new Map([...g.lines, ...g.atHome].map((l) => [l.name, l.qty]));
};

describe('what the household decided', () => {
  it('names recipes and foods the file has', () => {
    for (const id of Object.keys(CHANGES)) expect([id, !!recipe(seed, id)]).toEqual([id, true]);
    const known = new Set(done.ingredients.map((i) => i.name));
    for (const r of done.recipes) for (const l of r.ingredients) expect([r.id, l.ingredientName, known.has(l.ingredientName)]).toEqual([r.id, l.ingredientName, true]);
    for (const f of NEW_FOODS) expect(done.ingredients.filter((i) => i.name === f.name)).toHaveLength(1);
  });

  it('is counted, and changes nothing the second time', () => {
    expect(changed).toBe(applyCorrections(seed).changed + made.length);
    expect(correctAll(done).unchanged).toBe(true);
    expect(planAgreed(done).made).toEqual([]);
    const plan = planCorrections(done);
    for (const kind of ['wiki', 'ready', 'found', 'reword', 'rice', 'serves']) expect([kind, plan[kind]]).toEqual([kind, []]);
  });

  it('comes out the same when the earlier corrections were made first', () => {
    expect(correctAll(applyCorrections(seed).source).source).toEqual(done);
  });

  it('offers what was settled later to a book that has had the rest', () => {
    const had = structuredClone(done);
    had.settings.agreed = [DECIDED];
    Object.assign(lines(had, 'pizza', 'Salami')[0], { quantity: 10, unit: undefined, descriptor: undefined });
    Object.assign(lines(had, 'reuben-sandwich', 'Cheese: Cheddar')[0], { quantity: '10', unit: 'g', descriptor: 'use 6 slices' });
    expect(planAgreed(had).made.map((m) => m.text)).toEqual(['Salami 10 g → 100 g (10 slices)', 'Cheese: Cheddar 10 g (use 6 slices) → 120 g (6 slices)']);
    const { source } = correctAll(had);
    expect(source.settings.agreed).toEqual([DECIDED, DECIDED_LATER]);
    expect(says(lines(source, 'pizza', 'Salami')[0])).toEqual(['100', 100, '10 slices']);
    expect(says(lines(source, 'reuben-sandwich', 'Cheese: Cheddar')[0])).toEqual(['120', 120, '6 slices']);
    expect(planAgreed(source).made).toEqual([]);
  });

  it('leaves every other recipe alone, and the file it was given', () => {
    const before = JSON.stringify(seed);
    const touched = new Set([...Object.keys(CHANGES), ...Object.keys(LATER), ...NEW_RECIPES.map((n) => n.recipe.id)]);
    const earlier = applyCorrections(seed).source;
    for (const r of done.recipes) if (!touched.has(r.id)) expect(r).toEqual(recipe(earlier, r.id));
    expect(JSON.stringify(seed)).toBe(before);
  });

  it('keeps cups for the cook, and buys what those cups weigh', () => {
    expect(says(lines(done, 'cheese-bacon-puffs', 'Cheese: Cheddar')[0])).toEqual(['2 cup', 240, '']);
    expect(says(lines(done, 'hot-chocolate', 'Cocoa')[0])).toEqual(['¾ cup', 75, '']);
    expect(listFor(done, 'cheese-bacon-puffs').get('Cheese: Cheddar')).toBe(240);
  });

  it('gives each use of a food its own line, and adds them up to buy', () => {
    expect(lines(done, 'onion-tart', 'Butter').map(says)).toEqual([['125', 125, 'for the pastry, chilled and diced'], ['75', 75, 'for the filling']]);
    expect(listFor(done, 'onion-tart').get('Butter')).toBe(200);
  });

  it('corrects the second of two lines that say the same', () => {
    expect(lines(done, 'afghan-biscuits', 'Butter').map(says)).toEqual([['200', 200, ''], ['¼ tsp', 1, 'for the icing, softened']]);
  });

  it('marks the recipe to come back to, and changes nothing else in it', () => {
    const { notes, ...rest } = recipe(done, 'albert-square');
    expect(notes).toMatch(/^To revisit: /);
    expect(rest).toEqual((({ notes: _, ...r }) => r)(recipe(seed, 'albert-square')));
  });

  it('adds the soup that shares a wiki page, and not the crumble', () => {
    expect(recipe(done, 'pea-and-ham-soup-slow-cooker')).toMatchObject({ servings: 6, slowCooker: true });
    expect(recipe(done, 'pea-and-ham-soup')).toEqual(recipe(seed, 'pea-and-ham-soup'));
    expect(done.recipes).toHaveLength(seed.recipes.length + 1);
  });

  it('leaves a line somebody has changed since, and says so', () => {
    const src = structuredClone(seed);
    lines(src, 'spicy-prawn-cocktail', 'Prawns')[0].quantity = 600;
    const out = correctAll(src);
    expect(lines(out.source, 'spicy-prawn-cocktail', 'Prawns')[0].quantity).toBe(600);
    expect(out.skipped).toContainEqual({ id: 'spicy-prawn-cocktail', recipe: 'Spicy Prawn Cocktail', name: 'Prawns', why: 'it says 600 g now' });
  });

  it('does not offer again what somebody has since undone', () => {
    const src = structuredClone(done);
    recipe(src, 'christmas-cake').ingredients = recipe(src, 'christmas-cake').ingredients.filter((l) => l.ingredientName !== 'Brandy');
    expect(planAgreed(src).made).toEqual([]);
    expect(correctAll(src).unchanged).toBe(true);
  });

  it('has nothing to say to a file of other recipes', () => {
    const src = { ingredients: [{ id: 1, name: 'Butter', shoppingUnit: 'g' }], recipes: [{ id: 'toast', name: 'Toast', servings: 1, ingredients: [{ ingredientName: 'Butter', quantity: 10 }], method: [] }] };
    expect(planAgreed(src)).toEqual({ made: [], skipped: [] });
    expect(correctAll(src).unchanged).toBe(true);
  });

  it('leaves the starter recipes that never had the amount agreed about', () => {
    // Mostly meat still down as "8 g" there, which the household's own file had put right.
    expect(skipped).toHaveLength(18);
    for (const s of skipped) expect(s.why).toMatch(/^it says .* now$/);
  });

  it('opens and saves in the editor as it is', () => {
    for (const id of Object.keys(CHANGES)) expect([id, applyDraft(done, recipeToDraft(done, id)).unchanged]).toEqual([id, true]);
  });
});

describe('editing a line with a weight of its own', () => {
  const edit = (id, name, change) => {
    const draft = recipeToDraft(done, id);
    Object.assign(draft.rows.find((r) => r.name === name), change);
    return applyDraft(done, draft).source.recipes.find((r) => r.id === id).ingredients.find((l) => l.ingredientName === (change.name ?? name));
  };

  it('keeps it when only the note changes, and that much to the cup when the cups do', () => {
    expect(edit('cheese-bacon-puffs', 'Cheese: Cheddar', { descriptor: 'grated' })).toMatchObject({ quantity: 240, displayQty: '2', descriptor: 'grated' });
    expect(edit('cheese-bacon-puffs', 'Cheese: Cheddar', { qty: '1' })).toMatchObject({ quantity: 120, displayQty: '1' });
    expect(edit('cheese-bacon-puffs', 'Cheese: Cheddar', { qty: '4', unit: 'TBsp' })).toMatchObject({ quantity: 38, displayUnit: 'TBsp' });
  });

  it('goes back to the usual weight for another food, and for rice', () => {
    expect(edit('cheese-bacon-puffs', 'Cheese: Cheddar', { name: 'Flour (Plain)' })).toMatchObject({ quantity: 500 });
    const src = structuredClone(done);
    const rice = lines(src, 'thai-chicken-mince', 'Rice: white')[0];
    Object.assign(rice, { quantity: 250, displayQty: '1', displayUnit: 'cup' });
    const draft = recipeToDraft(src, 'thai-chicken-mince');
    draft.rows.find((r) => r.name === 'Rice: white').descriptor = 'to serve';
    expect(lines(applyDraft(src, draft).source, 'thai-chicken-mince', 'Rice: white')[0].quantity).toBe(200);
  });

  it('uses the usual weight where the line had it', () => {
    expect(edit('onion-tart', 'Butter', { qty: '1', unit: 'cup' })).toMatchObject({ quantity: 250 });
    expect(findIngredient(done, 'Butter').shoppingUnit).toBe('g');
  });
});
