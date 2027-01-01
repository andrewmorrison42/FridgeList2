// The recipe book a new household starts with: data/starter-recipes.json.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { isNoted } from '../tools/starter-recipes.js';
import { importLibrary } from '../src/core/recipes-format.js';
import { planCorrections } from '../src/core/counted.js';
import { planAgreed } from '../src/core/agreed.js';

const book = JSON.parse(readFileSync(new URL('../data/starter-recipes.json', import.meta.url), 'utf8'));

describe('the starter recipes', () => {
  it('leave out what says it came from a book, a website or somebody else', () => {
    expect(book.recipes.length).toBeGreaterThan(600);
    expect(book.recipes.filter(isNoted).map((r) => r.name)).toEqual([]);
  });

  it('say nothing of the household they came from', () => {
    for (const key of ['lastCooked', 'lastPlanned', 'legacyDocLink', 'source']) expect([key, book.recipes.filter((r) => key in r).length]).toEqual([key, 0]);
    expect(book.recipes.filter((r) => /^To revisit:/.test(r.notes)).length).toBe(0);
  });

  it('are corrected already, each listed once, with every food known', () => {
    expect(planAgreed(book).made).toEqual([]);
    const plan = planCorrections(book);
    for (const kind of ['wiki', 'ready', 'found', 'reword', 'rice', 'serves']) expect([kind, plan[kind]]).toEqual([kind, []]);
    const names = book.recipes.map((r) => r.name.trim().toLowerCase());
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    const known = new Set(book.ingredients.map((i) => i.name));
    for (const r of book.recipes) for (const l of r.ingredients) expect([r.id, known.has(l.ingredientName)]).toEqual([r.id, true]);
    expect(importLibrary(book).library.recipes).toHaveLength(book.recipes.length);
  });

  it('buy enough meat to go round', () => {
    const meat = new Set(book.ingredients.filter((i) => i.shoppingUnit === 'g' && /^(steak|mince|lamb|chicken|pork|beef|sausages|prawns)/i.test(i.name)
      && !/stock|season|stuff/i.test(i.name)).map((i) => i.name));
    const thin = book.recipes.flatMap((r) => r.ingredients.filter((l) => meat.has(l.ingredientName) && Number(l.quantity) < 20).map((l) => `${r.id}: ${l.ingredientName} ${l.quantity}`));
    expect(thin).toEqual([]);
  });
});
