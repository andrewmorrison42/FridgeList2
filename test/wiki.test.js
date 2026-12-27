// Corrections the household's recipe wiki showed to be wrong.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { importLibrary, recipeToDraft, applyDraft } from '../src/core/recipes-format.js';
import { planCorrections, applyCorrections, correctionText } from '../src/core/counted.js';
import { sizeOf } from '../src/core/size.js';
import { FROM_WIKI } from '../src/core/wiki.js';

const seed = JSON.parse(readFileSync(new URL('../data/recipes-data.reviewed.json', import.meta.url), 'utf8'));
const recipe = (src, id) => src.recipes.find((r) => r.id === id);
const line = (src, id, name) => recipe(src, id).ingredients.find((l) => l.ingredientName === name);

// What the first correction left in the household's file, on 27 Dec 2026.
const evening = structuredClone(seed);
const LEFT = {
  'slow-cooked-beef-in-beer|Garlic': { quantity: '3', unit: 'qty', descriptor: 'use 3 tsp' },
  'slow-cooked-beef-in-beer|Thyme': { quantity: '1', unit: 'qty', descriptor: 'use 3 tsp' },
  'mango-ice-cream|Mango': { quantity: '3', unit: 'qty', descriptor: 'use 800 g' },
  'no-bake-honey-ginger-jumble-slice|Malt biscuits (pack)': { quantity: '2', unit: 'qty', descriptor: 'use 400 g' },
  'chai|Cardamom pods': { quantity: '1', unit: 'qty', descriptor: 'use 150 g' },
  'pasta-salad|Tomatoes': { quantity: '1', unit: 'qty', descriptor: 'use 125 g' },
  'south-indian-bowl|Rice: brown': { quantity: 150, unit: 'g', displayQty: '¾', displayUnit: 'cup', descriptor: 'uncooked, so cook it first' },
  'cambodian-coconut-beef-curry|Rice: brown': { quantity: 100, unit: 'g', displayQty: '½', displayUnit: 'cup', descriptor: 'uncooked, so cook it first' },
};
for (const [key, left] of Object.entries(LEFT)) {
  const [id, name] = key.split('|');
  const lines = recipe(evening, id).ingredients;
  lines[lines.indexOf(line(evening, id, name))] = { ingredientName: name, ...left };
}

const WANT = [
  ['slow-cooked-beef-in-beer', { ingredientName: 'Garlic (dried)', quantity: 15, unit: 'g', displayQty: '3', displayUnit: 'tsp' }],
  ['slow-cooked-beef-in-beer', { ingredientName: 'Thyme (dried)', quantity: 15, unit: 'g', displayQty: '3', displayUnit: 'tsp' }],
  ['mango-ice-cream', { ingredientName: 'Mango (tin)', quantity: '1', unit: 'qty', descriptor: 'use 800 g, sliced, drained' }],
  ['no-bake-honey-ginger-jumble-slice', { ingredientName: 'Malt biscuits (pack)', quantity: '1', unit: 'qty', descriptor: 'use 400 g' }],
  ['chai', { ingredientName: 'Cardamom (seeds)', quantity: '150', unit: 'g' }],
  ['pasta-salad', { ingredientName: 'Cherry tomatoes', quantity: '125', unit: 'g' }],
  ['south-indian-bowl', { ingredientName: 'Microwave rice (pack)', quantity: '2', unit: 'qty', descriptor: 'use 2 x 250 g, quinoa and brown rice' }],
  ['cambodian-coconut-beef-curry', { ingredientName: 'Microwave rice (pack)', quantity: '2', unit: 'qty', descriptor: 'use 2 x 250 g, 7 ancient grains' }],
];

describe('what the recipe wiki put right', () => {
  it.each([['before any correction', seed], ['as the first correction left it', evening]])('comes out the same, %s', (_, from) => {
    expect(planCorrections(from).wiki).toHaveLength(FROM_WIKI.length);
    const { source } = applyCorrections(from);
    for (const [id, want] of WANT) {
      const { section, ...got } = line(source, id, want.ingredientName);
      expect([id, got]).toEqual([id, want]);
    }
    expect(applyCorrections(source).unchanged).toBe(true);
    for (const r of from.recipes) expect(recipe(source, r.id).ingredients).toHaveLength(r.ingredients.length);
  });

  it('says what it does in words', () => {
    expect(planCorrections(evening).wiki.map((e) => `${e.name} ${correctionText(e)}`)).toEqual([
      'Garlic 3 → 3 tsp of Garlic (dried)', 'Thyme 1 → 3 tsp of Thyme (dried)',
      'Mango 3 → 1 of Mango (tin), use 800 g, sliced, drained', 'Malt biscuits (pack) 2 → 1, use 400 g',
      'Cardamom pods 1 → 150 g of Cardamom (seeds)', 'Tomatoes 1 → 125 g of Cherry tomatoes',
      'Rice: brown ¾ cup → 2 of Microwave rice (pack), use 2 x 250 g, quinoa and brown rice',
      'Rice: brown ½ cup → 2 of Microwave rice (pack), use 2 x 250 g, 7 ancient grains']);
  });

  it('leaves a line somebody has changed since, and keeps what else its note says', () => {
    const src = structuredClone(evening);
    line(src, 'mango-ice-cream', 'Mango').quantity = '4';
    line(src, 'chai', 'Cardamom pods').descriptor = 'use 150 g, lightly crushed';
    const { source } = applyCorrections(src);
    expect(line(source, 'mango-ice-cream', 'Mango').quantity).toBe('4');
    expect(line(source, 'chai', 'Cardamom (seeds)').descriptor).toBe('lightly crushed');
  });

  it('opens in the app: new foods have an aisle, the tin says its size, and the editor saves it unchanged', () => {
    const { source } = applyCorrections(evening);
    const { library } = importLibrary(source);
    const ing = (name) => library.ingredients.find((i) => i.name === name);
    for (const [, { ingredientName }] of WANT) expect(ing(ingredientName)?.aisle, ingredientName).toBeTruthy();
    expect(sizeOf(ing('Mango (tin)'), 'use 800 g, sliced, drained')).toEqual({ size: '800 g', piece: false });
    for (const id of new Set(WANT.map(([x]) => x))) expect(applyDraft(source, recipeToDraft(source, id)), id).toMatchObject({ unchanged: true });
  });
});
