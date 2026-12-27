// Foods bought by number, in recipes that measure them another way.
//
// A lemon is bought singly and cooked by the spoon. The line keeps both: how
// many to buy as its amount, and the cook's measure in "How used". These check
// that neither is ever read as the other, on any of the ways into the file.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { importLibrary, recipeToDraft, applyDraft, settleRow, blankRow, findIngredient, parseMeasureQty, isHeading } from '../src/core/recipes-format.js';
import { countFor, amountToBuy, looksTooMany } from '../src/core/units.js';
import { CORRECTIONS, TO_DECIDE } from '../src/core/corrections.js';
import { FROM_WIKI } from '../src/core/wiki.js';
import { planCorrections, applyCorrections, linesToCount, setCounted } from '../src/core/counted.js';
import { generate } from '../src/core/generate.js';
import { draftFromImport } from '../src/core/web-import.js';
import { recipeToText } from '../src/core/recipe-text.js';
import { createDevice } from '../src/core/events.js';

const seed = JSON.parse(readFileSync(new URL('../data/recipes-data.reviewed.json', import.meta.url), 'utf8'));
const fresh = () => structuredClone(seed);
const recipe = (src, id) => src.recipes.find((r) => r.id === id);
const line = (src, id, name) => recipe(src, id).ingredients.find((l) => l.ingredientName === name);
const PENNE = 'chicken-asparagus-penne';
const LEMON = 'Lemon (fresh)';
const rowOf = (draft, name) => draft.rows.find((r) => !isHeading(r) && r.name === name);

describe('the recipe editor, for a food bought by number', () => {
  it('opens a spoonful as a number to buy, with the spoonful in How used', () => {
    const row = rowOf(recipeToDraft(seed, PENNE), LEMON);
    expect(row).toMatchObject({ qty: '1', unit: 'qty', descriptor: 'use 1 TBsp', was: 20 });
    expect(rowOf(recipeToDraft(seed, 'fish-laksa'), 'Garlic')).toMatchObject({ qty: '4', descriptor: 'use 1 TBsp' });
  });

  it('saves what it shows, and touches no other line', () => {
    const src = fresh();
    const { source } = applyDraft(src, recipeToDraft(src, PENNE));
    expect(line(source, PENNE, LEMON)).toEqual({ ingredientName: LEMON, quantity: '1', unit: 'qty', descriptor: 'use 1 TBsp' });
    const rest = (s) => recipe(s, PENNE).ingredients.filter((l) => ![LEMON, 'Thyme'].includes(l.ingredientName));
    expect(rest(source)).toEqual(rest(seed));
  });

  it('keeps the spoonful through any later edit, and what was already said about it', () => {
    let src = fresh();
    line(src, PENNE, LEMON).descriptor = 'juiced';
    src = applyDraft(src, recipeToDraft(src, PENNE)).source;
    const draft = recipeToDraft(src, PENNE);
    expect(rowOf(draft, LEMON)).toMatchObject({ qty: '1', descriptor: 'use 1 TBsp, juiced' });
    rowOf(draft, LEMON).qty = '2';
    src = applyDraft(src, draft).source;
    expect(line(src, PENNE, LEMON)).toMatchObject({ quantity: '2', unit: 'qty', descriptor: 'use 1 TBsp, juiced' });
  });

  it('leaves flour and oil measured as they were', () => {
    expect(rowOf(recipeToDraft(seed, PENNE), 'Oil: olive')).toMatchObject({ qty: '1', unit: 'TBsp', descriptor: '' });
  });

  it('reads on the recipe page and when copied as both', () => {
    const src = fresh();
    const { source } = applyDraft(src, recipeToDraft(src, PENNE));
    expect(recipeToText(source, recipe(source, PENNE))).toContain('1 Lemon (fresh), use 1 TBsp');
  });
});

describe('a measure typed in How used, for a food bought by number', () => {
  const saved = (name, note) => {
    const draft = recipeToDraft(seed, null);
    Object.assign(draft, { name: 'Test', method: 'Cook.' });
    draft.rows.push({ ...blankRow(), name, qty: '1', descriptor: note });
    const { source, recipeId } = applyDraft(fresh(), draft);
    return recipe(source, recipeId).ingredients[0].descriptor;
  };

  it('is saved as what to use, so it cannot be taken for what to buy', () => {
    for (const note of ['1 TBsp', '1/2 cup', '1 ½ cups, grated', '420g', '2 teaspoons', '1.5 kg']) expect(saved(LEMON, note)).toBe(`use ${note}`);
  });
  it('is left as typed when it says so already, or is not a measure', () => {
    for (const note of ['use 1 TBsp', 'Use ½ cup', 'finely grate rind', '3 large', '2 halves', '1 long strip']) expect(saved(LEMON, note)).toBe(note);
  });
  it('is left alone on a food bought by weight, where the note says how many', () => {
    expect(saved('Potatoes', '1 cup, diced')).toBe('1 cup, diced');
  });
});

describe('choosing the ingredient for a line that has its measure already', () => {
  const settled = (name, qty, unit) => { const row = { ...blankRow(), name, qty, unit }; settleRow(seed, row); return row; };

  it('a website\'s spoonful of a counted food becomes a number and a note', () => {
    expect(settled('Garlic', '1', 'TBsp')).toMatchObject({ qty: '4', unit: 'qty', descriptor: 'use 1 TBsp' });
    expect(settled(LEMON, '½', 'cup')).toMatchObject({ qty: '3', unit: 'qty', descriptor: 'use ½ cup' });
  });

  it('a website\'s 400 g tin becomes one tin, not 400', () => {
    expect(settled('Chickpeas (can)', '400', 'g')).toMatchObject({ qty: '1', unit: 'qty', descriptor: 'use 400 g' });
    const draft = draftFromImport(seed, { name: 'Dahl', ingredients: ['400g chickpeas (can)'], method: ['Cook.'] });
    draft.rows[0].name = 'Chickpeas (can)';
    const { source, recipeId } = applyDraft(fresh(), draft);
    expect(line(source, recipeId, 'Chickpeas (can)')).toMatchObject({ quantity: '1', unit: 'qty', descriptor: 'use 400 g' });
  });

  it('gives the measure back when typing goes on to a food that is measured', () => {
    // "Cloves" is counted, and is on the way to "Cloves (ground)".
    const row = { ...blankRow(), name: 'Cloves', qty: '1', unit: 'tsp' };
    settleRow(seed, row);
    expect(row.unit).toBe('qty');
    row.name = 'Cloves (ground)';
    settleRow(seed, row);
    expect(row).toMatchObject({ qty: '1', unit: 'tsp', descriptor: '' });
  });

  it('settling twice changes nothing more, and an amount typed since is kept', () => {
    const row = settled('Garlic', '1', 'TBsp');
    settleRow(seed, row);
    expect(row).toMatchObject({ qty: '4', descriptor: 'use 1 TBsp' });
    row.qty = '6';
    settleRow(seed, row);
    expect(row).toMatchObject({ qty: '6', unit: 'qty', descriptor: 'use 1 TBsp' });
  });
});

describe('correcting the recipe file', () => {
  const plan = planCorrections(seed);
  // Rice, serves and the wiki's have their own tests.
  const AGREED = CORRECTIONS.length + FROM_WIKI.length + plan.rice.length + plan.serves.length;
  const NEW_FOODS = ['Cardamom (seeds)', 'Garlic (dried)', 'Mango (tin)', 'Microwave rice (pack)', 'Thyme (dried)'];

  it('finds every amount on the agreed list, and nothing it cannot account for', () => {
    expect(plan.ready).toHaveLength(CORRECTIONS.length);
    expect(plan.wiki).toHaveLength(FROM_WIKI.length);                // wiki.test.js
    expect(plan.decide).toHaveLength(TO_DECIDE.length);
    expect(plan.found).toEqual([]);
    expect(plan.skipped).toEqual([]);
  });

  it('agrees with how many the editor would suggest', () => {
    // Two ways to the same number: the list that was approved, and the rule
    // the editor uses for a line that is not on it.
    for (const [, name, was, used, buy] of CORRECTIONS) {
      if (buy === null) continue;
      const spoon = /(cup|TBsp|tsp)$/.test(used);
      expect([name, used, countFor(name, spoon ? { ml: was } : { g: was })]).toEqual([name, used, buy]);
    }
  });

  it('writes the number to buy with the measure beside it, and nothing else in the file moves', () => {
    const { source, changed } = applyCorrections(seed);
    expect(changed).toBe(AGREED);
    expect(line(source, PENNE, LEMON)).toEqual({ ingredientName: LEMON, quantity: '1', unit: 'qty', descriptor: 'use 1 TBsp' });
    expect(line(source, 'nachos', 'Kidney beans (tin)')).toMatchObject({ quantity: '1', unit: 'qty', descriptor: 'use 420 g' });
    expect(line(source, 'pfeffernusse', 'Cloves (ground)')).toMatchObject({ quantity: 4, unit: 'g', displayQty: '¾', displayUnit: 'tsp' });
    // Everything not on the list, line for line.
    const listed = new Set([...CORRECTIONS.map(([id, name]) => `${id}|${name}`), ...[...plan.rice, ...plan.wiki].map((e) => `${e.id}|${e.name}`)]);
    for (const r of seed.recipes) {
      const after = recipe(source, r.id);
      if (r.id !== 'risotto-with-bacon-peas') expect({ ...after, servings: 0, ingredients: 0 }).toEqual({ ...r, servings: 0, ingredients: 0 });
      r.ingredients.forEach((l, i) => { if (!listed.has(`${r.id}|${l.ingredientName}`)) expect(after.ingredients[i]).toEqual(l); });
    }
    // And in the ingredient list, only the foods the wiki names.
    expect({ ...source, recipes: 0, ingredients: source.ingredients.slice(0, seed.ingredients.length) }).toEqual({ ...seed, recipes: 0 });
    expect(source.ingredients.slice(seed.ingredients.length).map((i) => i.name).sort()).toEqual(NEW_FOODS);
  });

  it('leaves nothing on any list asking for far too many, bar what is still to decide', () => {
    const lib = (src) => { const { library } = importLibrary(src); return { recipes: library.recipes, ingredients: new Map(library.ingredients.map((i) => [i.id, i])), map: new Map(library.recipes.map((r) => [r.id, r])) }; };
    const { source } = applyCorrections(seed);
    const { recipes, ingredients, map } = lib(source);
    const d = createDevice('a');
    const events = recipes.map((r) => d.emit('menu.selection', { recipeId: r.id, present: true, servings: r.servings, plannedFor: 'shop-0001' }, 'draft'));
    const { lines, atHome } = generate({ recipes: map, ingredients }, { events, shopId: 'shop-0001' });
    const odd = [...lines, ...atHome].filter(looksTooMany).map((l) => l.name).sort();
    expect(odd).toEqual(['Chillies', 'Fennel', 'Tomatoes']);
  });

  it('done twice, does nothing the second time', () => {
    const { source } = applyCorrections(seed);
    const again = planCorrections(source);
    expect(again.ready).toEqual([]);
    expect(again.done).toBe(CORRECTIONS.length);
    expect(applyCorrections(source)).toMatchObject({ unchanged: true, changed: 0 });
  });

  it('puts back a spoonful the earlier app has dropped', () => {
    // Saving a recipe there turned "½ tsp" of garlic into "½" a clove.
    const src = fresh();
    Object.assign(recipe(src, 'sweet-and-sour-chicken'), { ingredients: [{ quantity: '½', unit: 'qty', ingredientName: 'Garlic' }] });
    const { source } = applyCorrections(src);
    expect(line(source, 'sweet-and-sour-chicken', 'Garlic')).toEqual({ quantity: '1', unit: 'qty', ingredientName: 'Garlic', descriptor: 'use ½ tsp' });
  });

  it('rewords a measure already in a note, on the list or not, and only there', () => {
    // As left by 0.10.0, which wrote "1 TBsp", and as typed by hand.
    const src = applyCorrections(seed).source;
    line(src, PENNE, LEMON).descriptor = '1 TBsp';
    line(src, 'nachos', 'Kidney beans (tin)').descriptor = '420 g, drained';
    src.recipes.push({ id: 'fudge', name: 'Fudge', servings: 4, method: [], ingredients: [
      { ingredientName: 'Condensed milk', quantity: '1/2', descriptor: '1/2 cup' }, { ingredientName: 'Potatoes', quantity: 750, descriptor: '5 potatoes' },
      { ingredientName: 'Onion', quantity: 3, descriptor: 'Thinly sliced' }] });
    const p = planCorrections(src);
    expect(p).toMatchObject({ ready: [], skipped: [], done: CORRECTIONS.length });
    expect(p.reword.map((r) => r.to.note).sort()).toEqual(['use 1 TBsp', 'use 1/2 cup', 'use 420 g, drained']);
    const { source, changed } = applyCorrections(src);
    expect(changed).toBe(3);
    expect(recipe(source, 'fudge').ingredients).toEqual([{ ingredientName: 'Condensed milk', quantity: '1/2', descriptor: 'use 1/2 cup' }, ...recipe(src, 'fudge').ingredients.slice(1)]);
    expect(planCorrections(source).reword).toEqual([]);
  });

  it('every note it writes says "use"', () => {
    const { source } = applyCorrections(seed, planCorrections(seed).decide.map((d) => d.key));
    const was = new Set(seed.recipes.flatMap((r) => r.ingredients.map((l) => `${r.id}|${l.ingredientName}|${l.descriptor}`)));
    const written = source.recipes.flatMap((r) => r.ingredients.filter((l) => l.descriptor && !l.displayUnit && l.ingredientName !== 'Pasta' && !was.has(`${r.id}|${l.ingredientName}|${l.descriptor}`)).map((l) => l.descriptor));
    expect(written.length).toBeGreaterThan(110);
    for (const note of written) expect(note).toMatch(/^use /);
    expect(line(source, 'bushman-s-corned-beef', 'Corned beef').descriptor).toBe('use a 2 kg piece');
  });

  it('leaves an amount somebody has changed since, and says so', () => {
    const src = fresh();
    recipe(src, 'nachos').ingredients.find((l) => l.ingredientName === 'Kidney beans (tin)').quantity = 2;
    src.recipes = src.recipes.filter((r) => r.id !== 'hollandaise-sauce');
    const p = planCorrections(src);
    expect(p.ready).toHaveLength(CORRECTIONS.length - 2);
    expect(p.skipped.map((s) => s.name).sort()).toEqual(['Kidney beans (tin)', LEMON].sort());
    expect(line(applyCorrections(src).source, 'nachos', 'Kidney beans (tin)').quantity).toBe(2);
  });

  it('offers what is wrong but not on the list, and changes it only if chosen', () => {
    const src = fresh();
    src.recipes.push({ id: 'new', name: 'New', servings: 4, method: [], ingredients: [
      { ingredientName: LEMON, quantity: 40, displayQty: '2', displayUnit: 'TBsp' }, { ingredientName: 'Onion', quantity: 350 }] });
    const p = planCorrections(src);
    expect(p.found.map((f) => [f.name, f.to.quantity, f.to.used])).toEqual([[LEMON, 1, '2 TBsp'], ['Onion', 2, '350 g']]);
    expect(line(applyCorrections(src).source, 'new', 'Onion').quantity).toBe(350);
    const { source } = applyCorrections(src, [p.found[1].key]);
    expect(line(source, 'new', 'Onion')).toMatchObject({ quantity: '2', descriptor: 'use 350 g' });
    expect(line(source, 'new', LEMON).quantity).toBe(40);
  });

  it('settles the ones to decide as offered, adding dried thyme to the ingredient list once', () => {
    const { source, changed } = applyCorrections(seed, planCorrections(seed).decide.map((d) => d.key));
    expect(changed).toBe(AGREED + TO_DECIDE.length);
    expect(line(source, 'chai', 'Fennel (seeds)')).toMatchObject({ quantity: '200', unit: 'g' });
    expect(line(source, 'mrs-balls-chutney', 'Chillies')).toMatchObject({ quantity: '0', descriptor: 'use 75 g to make it hot' });
    expect(findIngredient(source, 'Thyme (dried)')).toMatchObject({ shoppingUnit: 'g', aisle: 'Spices', shoppingCategory: 'Pantry' });
    expect(source.ingredients).toHaveLength(seed.ingredients.length + NEW_FOODS.length);
    expect(source.ingredients.filter((i) => i.name === 'Thyme (dried)')).toHaveLength(1);
    expect(planCorrections(source).decide).toEqual([]);
    // Off the shopping list, and still in the recipe with its note.
    const chutney = importLibrary(source).library.recipes.find((r) => r.id === 'mrs-balls-chutney');
    expect(chutney.lines.find((l) => l.garnish)).toMatchObject({ quantity: 0, descriptor: 'use 75 g to make it hot' });
  });
});

describe('a food changed to "counted" in Setup', () => {
  const yuzu = () => {
    const src = fresh();
    src.ingredients.push({ id: 9001, name: 'Yuzu', shoppingUnit: 'mL', aisle: 'Fruit', shoppingCategory: 'Fruit and Vegetables' });
    recipe(src, PENNE).ingredients.push({ ingredientName: 'Yuzu', quantity: 20, unit: 'mL', displayQty: '1', displayUnit: 'TBsp' });
    recipe(src, 'nachos').ingredients.push({ ingredientName: 'yuzu ', quantity: '150', descriptor: 'juiced' }, { ingredientName: 'Yuzu', quantity: 0 });
    src.settings.staples.push('Yuzu'); src.settings.stapleQty.Yuzu = 500;
    return src;
  };

  it('lists every recipe whose number to buy needs setting, and the staple', () => {
    expect(linesToCount(yuzu(), 'Yuzu').map((l) => [l.recipe, l.used, l.suggest])).toEqual([
      ['Nachos', '150 mL', 1], ['Chicken Asparagus Penne', '1 TBsp', 1], [null, '500 mL', 1]]
      .sort((a, b) => (a[0] === null) - (b[0] === null) || String(a[0]).localeCompare(String(b[0]))));
  });

  it('nothing to ask for a food already counted, or one no recipe uses', () => {
    expect(linesToCount(seed, 'Onion')).toEqual([]);
    const src = fresh(); src.ingredients.push({ id: 9002, name: 'Tealights', shoppingUnit: 'g' });
    expect(linesToCount(src, 'Tealights')).toEqual([]);
  });

  it('sets the numbers and the unit together, keeping each measure as a note', () => {
    const src = yuzu();
    const counts = Object.fromEntries(linesToCount(src, 'Yuzu').map((l) => [l.key, l.recipe === 'Nachos' ? '3' : '2']));
    const { source } = setCounted(src, 'Yuzu', counts);
    expect(findIngredient(source, 'Yuzu').shoppingUnit).toBe('qty');
    expect(line(source, PENNE, 'Yuzu')).toEqual({ ingredientName: 'Yuzu', quantity: '2', unit: 'qty', descriptor: 'use 1 TBsp' });
    expect(line(source, 'nachos', 'yuzu ')).toMatchObject({ quantity: '3', unit: 'qty', descriptor: 'use 150 mL, juiced' });
    expect(source.settings.stapleQty.Yuzu).toBe(2);
  });

  it('refuses, changing nothing, if a number is missing or a recipe has been added since', () => {
    const src = yuzu();
    const counts = Object.fromEntries(linesToCount(src, 'Yuzu').map((l) => [l.key, '1']));
    expect(setCounted(src, 'Yuzu', { ...counts, [Object.keys(counts)[0]]: 'lots' }).error).toMatch(/number/);
    recipe(src, 'fish-laksa').ingredients.push({ ingredientName: 'Yuzu', quantity: 5, unit: 'mL' });
    expect(setCounted(src, 'Yuzu', counts).error).toMatch(/Fish Laksa/);
  });
});

describe('herbs, on the list', () => {
  const herb = (...sources) => amountToBuy({ name: 'Thyme', unit: 'qty', qty: sources.reduce((n, [, q]) => n + q, 0), sources: sources.map(([kind, qty]) => ({ kind, qty })) });
  it('are bunches: recipes count sprigs, and nobody buys a sprig', () => {
    expect(herb(['recipe', 8])).toBe('1 bunch');
    expect(herb(['recipe', 8], ['recipe', 1], ['recipe', 5])).toBe('1 bunch');
    expect(herb(['recipe', 24])).toBe('2 bunches');
  });
  it('asked for by hand are as many bunches as were asked for', () => {
    expect(herb(['waitlist', 2])).toBe('2 bunches');
    expect(herb(['waitlist', 1], ['recipe', 4])).toBe('1 bunch');
  });
});

describe('an amount that cannot be right', () => {
  const day = (id) => {
    const { library } = importLibrary(seed);
    const d = createDevice('b');
    const out = generate({ recipes: new Map(library.recipes.map((r) => [r.id, r])), ingredients: new Map(library.ingredients.map((i) => [i.id, i])) },
      { events: [d.emit('menu.selection', { recipeId: id, present: true, servings: recipe(seed, id).servings, plannedFor: 'shop-0001' }, 'draft')], shopId: 'shop-0001' });
    return [...out.lines, ...out.atHome];
  };
  it('is flagged for a cup or spoon read as a count, however small', () => {
    const odd = day('beetroot-dip').filter(looksTooMany).map((l) => [l.name, l.qty]);
    expect(odd).toEqual([['Garlic', 5]]);
  });
  it('and never for a food measured in cups that is bought by weight', () => {
    expect(day('mushroom-risotto').filter(looksTooMany)).toEqual([]);
  });
});
