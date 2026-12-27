// Rice in cups: 200 g of uncooked rice to a level cup, wherever it is measured.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { importLibrary, recipeToDraft, applyDraft, blankRow, isHeading } from '../src/core/recipes-format.js';
import { planCorrections, applyCorrections, correctionText } from '../src/core/counted.js';
import { IN_CUPS, NOT_RICE, MORE, SERVES } from '../src/core/rice.js';

const seed = JSON.parse(readFileSync(new URL('../data/recipes-data.reviewed.json', import.meta.url), 'utf8'));
const recipe = (src, id) => src.recipes.find((r) => r.id === id);
const line = (src, id, name) => recipe(src, id).ingredients.find((l) => l.ingredientName === name);
const plan = planCorrections(seed);
const { source: done } = applyCorrections(seed);

describe('rice recipes in grams', () => {
  it('are all found, with nothing left giving rice in grams afterwards', () => {
    expect(plan.rice).toHaveLength(IN_CUPS.length + NOT_RICE.length);
    const grams = done.recipes.flatMap((r) => r.ingredients.filter((l) => /^rice: /i.test(l.ingredientName) && !l.displayUnit).map((l) => [r.name, l.quantity]));
    // One the household has since put in cups itself, in its own copy.
    expect(grams.filter(([name]) => name !== 'Smoked Salmon & Broccoli Pilaf')).toEqual([]);
  });

  it('read in cups, and buy the same rice as before to within a tenth of a cup', () => {
    expect(line(done, 'butter-chicken', 'Rice: white')).toEqual({ ingredientName: 'Rice: white', quantity: 200, unit: 'g', displayQty: '1', displayUnit: 'cup' });
    for (const [id, name, was, cups, note] of IN_CUPS) {
      const l = line(done, id, name);
      expect([id, l.displayQty, l.displayUnit]).toEqual([id, cups, 'cup']);
      if (!note) expect(Math.abs(l.quantity - was), id).toBeLessThanOrEqual(30);
      else expect([l.descriptor, l.quantity < was / 2]).toEqual([note, true]);
    }
  });

  it('change nothing else, bar the weight written into one method and the risoni', () => {
    const touched = new Set([...IN_CUPS.map(([id]) => id), 'oven-baked-sausages-cherry-tomatoes']);
    const only = applyCorrections(applyCorrections(seed).source);
    expect(only.unchanged).toBe(true);
    for (const r of seed.recipes) {
      const after = recipe(done, r.id);
      const move = SERVES.find(([id]) => id === r.id);
      const serves = move?.[1] === r.servings ? move[2] : r.servings;
      expect({ ...after, ingredients: 0, method: 0 }).toEqual({ ...r, servings: serves, ingredients: 0, method: 0 });
      if (r.id !== 'risotto-with-bacon-peas') expect(after.method).toEqual(r.method);
      if (touched.has(r.id)) expect(after.ingredients).toHaveLength(r.ingredients.length);
    }
    expect(recipe(done, 'risotto-with-bacon-peas').method.join(' ')).toContain('Add 1 ½ cup risotto rice and 1l hot vegetable stock');
    expect(line(done, 'oven-baked-sausages-cherry-tomatoes', 'Pasta')).toMatchObject({ quantity: '375', unit: 'g', descriptor: 'risoni' });
  });
});

describe('more rice where there is little of it', () => {
  it('is offered at a quarter of a cup each, and only done when chosen', () => {
    expect(plan.more).toHaveLength(MORE.length);
    const prawn = plan.more.find((e) => e.id === 'prawn-curry');
    expect(correctionText(prawn)).toBe('½ cup → 1 cup');
    expect(line(done, 'prawn-curry', 'Rice: white').displayQty).toBe('½');
    const all = applyCorrections(seed, plan.more.map((e) => e.key));
    expect(line(all.source, 'prawn-curry', 'Rice: white')).toEqual({ ingredientName: 'Rice: white', quantity: 200, unit: 'g', displayQty: '1', displayUnit: 'cup' });
    for (const [id, , cups] of MORE) expect(recipe(all.source, id).ingredients.find((l) => /^Rice: /.test(l.ingredientName)).displayQty).toBe(cups);
    // Counted by line: all but one were being changed anyway.
    expect(all.changed).toBe(applyCorrections(seed).changed + 1);
    expect(planCorrections(all.source).more).toEqual([]);
  });

  it('is still offered after the change to cups, and not once somebody has changed the amount', () => {
    expect(planCorrections(done).more).toHaveLength(MORE.length);
    const src = structuredClone(done);
    line(src, 'prawn-curry', 'Rice: white').displayQty = '¾';
    expect(planCorrections(src).more.map((e) => e.id)).not.toContain('prawn-curry');
  });
});

describe('a cup of rice', () => {
  const grams = (src, id, name) => {
    const { library } = importLibrary(src);
    const ing = library.ingredients.find((i) => i.name === name);
    return library.recipes.find((r) => r.id === id).lines.find((l) => l.ingredientId === ing.id).quantity;
  };

  it('is 200 g on the list, whichever app wrote the line', () => {
    // The earlier app writes 250 for it, and the lines already in cups hold that.
    expect(line(seed, 'kedgeree', 'Rice: white').quantity).toBe(250);
    expect(grams(seed, 'kedgeree', 'Rice: white')).toBe(200);
    expect(grams(done, 'butter-chicken', 'Rice: white')).toBe(200);
  });

  it('is 200 g when typed into the editor, and other foods keep the 250 g guide', () => {
    const draft = recipeToDraft(seed, null);
    Object.assign(draft, { name: 'Test', method: 'Cook.' });
    draft.rows.push({ ...blankRow(), name: 'Rice: brown', qty: '1 ½', unit: 'cup' }, { ...blankRow(), name: 'Flour (Plain)', qty: '1 ½', unit: 'cup' });
    const { source, recipeId } = applyDraft(seed, draft);
    expect(recipe(source, recipeId).ingredients.map((l) => l.quantity)).toEqual([300, 375]);
    expect(grams(seed, 'risotto-with-bacon-peas', 'Rice: arborio')).toBe(300);       // in grams: as it says
  });

  it('opens and saves in the editor as the cook measures it', () => {
    const draft = recipeToDraft(done, 'butter-chicken');
    expect(draft.rows.find((r) => !isHeading(r) && r.name === 'Rice: white')).toMatchObject({ qty: '1', unit: 'cup', descriptor: '' });
    expect(applyDraft(done, draft)).toMatchObject({ unchanged: true });
  });
});

describe('how many a recipe serves, as the recipe wiki says', () => {
  const has = (src, id, rice) => { const l = line(src, id, rice); return [recipe(src, id).servings, l.displayQty, l.quantity]; };
  // As the household's file was on the evening of 27 Dec 2026.
  const evening = structuredClone(done);
  recipe(evening, 'caramel-tamarind-salmon').servings = 4;
  Object.assign(line(evening, 'caramel-tamarind-salmon', 'Rice: white'), { displayQty: '1', quantity: 200 });
  recipe(evening, 'baked-chicken-and-sweet-corn-risotto').servings = 4;

  it('puts the salmon back to eight, with rice for eight, and the risotto to two with its rice as it was', () => {
    const p = planCorrections(evening);
    expect(p.serves.map(correctionText)).toEqual(['serves 4 → 8, with 2 cup of rice', 'serves 4 → 2']);
    const { source, changed } = applyCorrections(evening);
    expect(changed).toBe(2);
    expect(has(source, 'caramel-tamarind-salmon', 'Rice: white')).toEqual([8, '2', 400]);
    expect(has(source, 'baked-chicken-and-sweet-corn-risotto', 'Rice: arborio')).toEqual(has(evening, 'baked-chicken-and-sweet-corn-risotto', 'Rice: arborio').with(0, 2));
    expect(applyCorrections(source).unchanged).toBe(true);
  });

  it('leaves rice somebody has set, and the two the wiki gives no number for', () => {
    const src = structuredClone(evening);
    Object.assign(line(src, 'caramel-tamarind-salmon', 'Rice: white'), { displayQty: '1 ½', quantity: 300 });
    recipe(src, 'slow-cooker-chicken-korma').servings = 4;
    recipe(src, 'slow-cooker-sticky-cashew-nut-chicken').servings = 8;
    const { source } = applyCorrections(src);
    expect(has(source, 'caramel-tamarind-salmon', 'Rice: white')).toEqual([8, '1 ½', 300]);
    expect([recipe(source, 'slow-cooker-chicken-korma').servings, recipe(source, 'slow-cooker-sticky-cashew-nut-chicken').servings]).toEqual([4, 8]);
  });
});
