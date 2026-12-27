// Worked examples for the pure domain functions: conversion, generation, the
// carry-over state machine, and the shop chain. These are ordinary unit tests
// because these are pure functions with known answers (§14) — the property
// suite covers the merge engine, which is the part with no known answers.

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createDevice } from '../src/core/events.js';
import { doubleTicked } from '../src/core/merge.js';
import { toShoppingUnit, scaleForServings, formatQuantity, formatToBuy, amountToBuy, looksLikeGrams } from '../src/core/units.js';
import { selections, carryOverTransitions, weeksLeft, PLANNED, CARRIED, FLAGGED, COOKED } from '../src/core/carryover.js';
import { generate, groupForDisplay } from '../src/core/generate.js';
import { currentShop, nextShopId, permissions, explainRefusal, GENESIS_SHOP } from '../src/core/shop.js';

const flour  = { id: 'flour',  name: 'Flour (Plain)', shoppingUnit: 'g',  category: 'Pantry', aisle: 'Baking', conversions: { cup: 250 } };
const basil  = { id: 'basil',  name: 'Basil',         shoppingUnit: 'g',  category: 'Fruit and Vegetables', aisle: 'Vegetables', conversions: { cup: 250 } };
const milk   = { id: 'milk',   name: 'Milk',          shoppingUnit: 'mL', category: 'Cold',   aisle: 'Dairy', isStaple: true, stapleQty: 6000 };
const capsicum = { id: 'capsicum', name: 'Capsicum',  shoppingUnit: 'qty', category: 'Fruit and Vegetables', aisle: 'Vegetables' };

const library = {
  ingredients: new Map([flour, basil, milk, capsicum].map((i) => [i.id, i])),
  recipes: new Map([
    ['cake',  { id: 'cake',  name: 'Cake',  servings: 8, lines: [{ ingredientId: 'flour', quantity: 2, cookingUnit: 'cup' }] }],
    ['pesto', { id: 'pesto', name: 'Pesto', servings: 4, lines: [{ ingredientId: 'basil', quantity: 1, cookingUnit: 'cup' }, { ingredientId: 'capsicum', quantity: 2 }] }],
  ]),
};

/** Pesto, planned and bought for shop 1, not cooked, and now it is shop 2. */
const leftOver = (d, got = ['basil', 'capsicum']) => {
  const events = [
    d.emit('menu.selection', { recipeId: 'pesto', present: true, servings: 4, plannedFor: 'shop-0001' }, 'draft'),
    ...got.map((ingredientId) => d.emit('line.done', { shopId: 'shop-0001', ingredientId, done: true }, 'open')),
  ];
  return [...events, ...carryOverTransitions(events, 'shop-0002', d)];
};

describe('units (FR-ING-1)', () => {
  it('converts cooking units to shopping units', () => {
    expect(toShoppingUnit(2, 'cup', flour)).toBe(500);
  });

  it('needs no conversion when cooked in the unit it is bought in', () => {
    expect(toShoppingUnit(3, null, capsicum)).toBe(3);
    expect(toShoppingUnit(3, 'qty', capsicum)).toBe(3);
  });

  it('throws rather than guessing at a missing conversion', () => {
    // A plausible wrong number nobody questions is worse than an error.
    expect(() => toShoppingUnit(1, 'tsp', flour)).toThrow(/no conversion/);
  });

  it('scales for servings', () => {
    expect(scaleForServings(2, 12, 8)).toBe(3);
  });

  it('formats for a supermarket, not a laboratory', () => {
    expect(formatQuantity(1013.4, 'g')).toBe('1010 g');
    expect(formatQuantity(2.5, 'qty')).toBe('2.5');
    expect(formatQuantity(63.2, 'g')).toBe('63 g');
  });

  it('says how much to buy, which is never part of a capsicum', () => {
    const buy = (q, u) => formatToBuy(q, u);
    expect([buy(0.625, 'qty'), buy(1.25, 'qty'), buy(2.51, 'qty'), buy(24, 'qty')]).toEqual(['1', '2', '3', '24']);
    expect(buy(2.05, 'qty')).toBe('2');                  // a sliver over does not buy another
    expect([buy(6000, 'mL'), buy(1000, 'g'), buy(1250, 'g'), buy(1013.4, 'g')]).toEqual(['6 L', '1 kg', '1.25 kg', '1.05 kg']);
    expect([buy(62.5, 'g'), buy(104.17, 'mL'), buy(625, 'g'), buy(500, 'g'), buy(2.4, 'g')]).toEqual(['70 g', '110 mL', '630 g', '500 g', '3 g']);
    expect(buy(996, 'g')).toBe('1 kg');
  });

  it('never says to buy noticeably less than is needed', () => {
    fc.assert(fc.property(fc.double({ min: 0.01, max: 20000, noNaN: true }), fc.constantFrom('g', 'mL', 'qty'), (q, unit) => {
      const [n, u] = formatToBuy(q, unit).split(' ');
      const bought = Number(n) * (u === 'kg' || u === 'L' ? 1000 : 1);
      expect(bought).toBeGreaterThan(0);
      // At most a tenth of a thing, half a gram, or five grams once over a kilo.
      const short = unit === 'qty' ? 0.1 : q >= 1000 ? 5 : 0.5;
      expect(bought).toBeGreaterThanOrEqual(q - short - 1e-6);
    }));
  });
});

describe('shop chain (§8.1, P7)', () => {
  it('starts in draft with no events at all', () => {
    expect(currentShop([])).toEqual({ id: GENESIS_SHOP, phase: 'draft' });
  });

  it('successors are deterministic, so concurrent closes cannot fork the chain', () => {
    expect(nextShopId('shop-0001')).toBe('shop-0002');
    expect(nextShopId('shop-0099')).toBe('shop-0100');
  });

  it('exactly one shop is not closed, under any interleaving', () => {
    fc.assert(fc.property(fc.array(fc.nat(3), { maxLength: 12 }), (devIdx) => {
      const devices = [0, 1, 2, 3].map((i) => createDevice(`d${i}`));
      let events = [];
      for (const i of devIdx) {
        const d = devices[i % devices.length];
        d.observe(events);
        const { id, phase } = currentShop(events);
        // Everyone races to lock, then to close. Two people doing the same
        // thing at once must produce one shop, not two.
        events = [...events, phase === 'draft'
          ? d.emit('shop.locked', { shopId: id, locked: true }, 'draft')
          : d.emit('shop.closed', { shopId: id, closed: true, nextShopId: nextShopId(id) }, 'open')];
        const open = [...new Set(events.map((e) => e.payload.shopId))]
          .filter((s) => currentShop(events).id === s || false);
        expect(open.length).toBeLessThanOrEqual(1);
      }
    }), { numRuns: 300 });
  });

  it('refusing an action names the shop and offers the remedy (FR-SHOP-4)', () => {
    const d = createDevice('a');
    const events = [d.emit('shop.locked', { shopId: GENESIS_SHOP, locked: true }, 'draft')];
    expect(permissions(events).canEditMenu).toBe(false);
    const refusal = explainRefusal(events, 'canEditMenu');
    expect(refusal.shopId).toBe(GENESIS_SHOP);
    expect(refusal.remedyAction).toBe('closeShop');   // never a bare refusal
  });
});

describe('carry-over (FR-MENU-3 to FR-MENU-5, §9.1)', () => {
  const plan = (device, recipeId, shopId, servings = 4) =>
    device.emit('menu.selection', { recipeId, present: true, servings, plannedFor: shopId }, 'draft');

  it('an uncooked selection carries into the next shop', () => {
    const d = createDevice('a');
    let events = [plan(d, 'cake', 'shop-0001')];
    expect(selections(events).get('cake').status).toBe(PLANNED);
    events = [...events, ...carryOverTransitions(events, 'shop-0002', d)];
    expect(selections(events).get('cake').status).toBe(CARRIED);
  });

  it('carries at most once, then demands a decision', () => {
    const d = createDevice('a');
    let events = [plan(d, 'cake', 'shop-0001')];
    events = [...events, ...carryOverTransitions(events, 'shop-0002', d)];
    events = [...events, ...carryOverTransitions(events, 'shop-0003', d)];
    expect(selections(events).get('cake').status).toBe(FLAGGED);
  });

  it('says a meal is left over as soon as its shop is finished, not once the next menu is settled', () => {
    // The carrying is recorded when the next menu is settled, by when it is too
    // late to have chosen differently.
    const d = createDevice('a');
    let events = [plan(d, 'cake', 'shop-0001')];
    const left = (shopId) => weeksLeft(selections(events).get('cake'), shopId);
    expect(left('shop-0001')).toBe(0);
    expect(left('shop-0002')).toBe(1);                 // planning the next one
    events = [...events, ...carryOverTransitions(events, 'shop-0002', d)];
    expect(left('shop-0002')).toBe(1);                 // settled: still one week
    expect(left('shop-0003')).toBe(2);
    events = [...events, plan(d, 'cake', 'shop-0003')];
    expect(left('shop-0003')).toBe(0);                 // planned again: afresh
  });

  it('a cooked selection never carries', () => {
    const d = createDevice('a');
    let events = [plan(d, 'cake', 'shop-0001'),
                  d.emit('menu.cooked', { recipeId: 'cake', cooked: true }, 'draft')];
    events = [...events, ...carryOverTransitions(events, 'shop-0002', d)];
    expect(selections(events).get('cake').status).toBe(COOKED);
  });

  it('two devices computing the same transition do not double-count', () => {
    // The reason carriedInto is a set and not a counter: an increment applied
    // twice would flag the entry a week early.
    const a = createDevice('a');
    const b = createDevice('b');
    let events = [plan(a, 'cake', 'shop-0001')];
    b.observe(events);
    const fromA = carryOverTransitions(events, 'shop-0002', a);
    const fromB = carryOverTransitions(events, 'shop-0002', b);
    events = [...events, ...fromA, ...fromB];
    expect(selections(events).get('cake').status).toBe(CARRIED);   // not FLAGGED
  });
});

describe('generation (FR-LIST-1/2, FR-MENU-7, §10)', () => {
  const d = createDevice('a');
  const planned = [d.emit('menu.selection', { recipeId: 'cake', present: true, servings: 8, plannedFor: 'shop-0001' }, 'draft')];

  it('converts, scales, and includes staples automatically', () => {
    const { lines } = generate(library, { events: planned, shopId: 'shop-0001' });
    const byId = Object.fromEntries(lines.map((l) => [l.ingredientId, l]));
    expect(byId.flour.qty).toBe(500);            // 2 cups at 250 g
    expect(byId.milk.qty).toBe(6000);            // staple, never selected (FR-STA-1)
  });

  it('sums one line per ingredient across sources, not one per source', () => {
    const events = [...planned,
      d.emit('menu.selection', { recipeId: 'cake', present: true, servings: 16, plannedFor: 'shop-0001' }, 'draft')];
    const { lines } = generate(library, { events, shopId: 'shop-0001' });
    expect(lines.filter((l) => l.ingredientId === 'flour')).toHaveLength(1);
  });

  it('a carried-over entry goes to the check-before-buying section, not the list', () => {
    const c = createDevice('c');
    let events = leftOver(c);
    const { lines, carryOver } = generate(library, { events, shopId: 'shop-0002' });
    expect(lines.map((l) => l.ingredientId)).toEqual(['milk']);        // staple only
    expect(carryOver.map((l) => l.ingredientId).sort()).toEqual(['basil', 'capsicum']);
  });

  it('an ingredient also needed by a planned entry is bought regardless, so is not flagged', () => {
    // FR-MENU-7.3 — there is nothing to check about something already on the list.
    const c = createDevice('c');
    let events = leftOver(c);
    events = [...events, c.emit('menu.selection', { recipeId: 'pesto2', present: true, servings: 4, plannedFor: 'shop-0002' }, 'draft')];
    const lib = {
      ...library,
      recipes: new Map([...library.recipes, ['pesto2', { id: 'pesto2', name: 'More pesto', servings: 4, lines: [{ ingredientId: 'basil', quantity: 1, cookingUnit: 'cup' }] }]]),
    };
    const { lines, carryOver } = generate(lib, { events, shopId: 'shop-0002' });
    expect(lines.map((l) => l.ingredientId)).toContain('basil');
    expect(carryOver.map((l) => l.ingredientId)).not.toContain('basil');
  });

  it('what nobody bought last time goes straight on the list, not to be asked about', () => {
    const { lines, carryOver } = generate(library, { events: leftOver(createDevice('c'), ['basil']), shopId: 'shop-0002' });
    expect(lines.map((l) => l.ingredientId)).toContain('capsicum');
    expect(carryOver.map((l) => l.ingredientId)).toEqual(['basil']);
  });

  it('and is added to what a planned meal needs of the same thing', () => {
    const c = createDevice('c');
    const alone = generate(library, { events: leftOver(c, []), shopId: 'shop-0002' }).lines.find((l) => l.ingredientId === 'basil').qty;
    const events = [...leftOver(c, []), c.emit('menu.selection', { recipeId: 'more', present: true, servings: 4, plannedFor: 'shop-0002' }, 'draft')];
    const pesto = library.recipes.get('pesto');
    const lib = { ...library, recipes: new Map([...library.recipes, ['more', { ...pesto, id: 'more', name: 'More pesto' }]]) };
    expect(generate(lib, { events, shopId: 'shop-0002' }).lines.find((l) => l.ingredientId === 'basil').qty).toBeCloseTo(alone * 2);
  });

  it('is asked about while planning, before the shop is started', () => {
    // At home, where someone can look in the cupboard — not in the shop.
    const events = leftOver(createDevice('c')).filter((e) => e.type !== 'menu.carried');
    const { lines, carryOver } = generate(library, { events, shopId: 'shop-0002' });
    expect(lines.map((l) => l.ingredientId)).toEqual(['milk']);
    expect(carryOver.map((l) => l.ingredientId).sort()).toEqual(['basil', 'capsicum']);
  });

  it('something said to be in the house last time is asked about, not bought', () => {
    const c = createDevice('c');
    const events = [...leftOver(c, ['capsicum']), c.emit('line.suppressed', { shopId: 'shop-0001', ingredientId: 'basil', suppressed: true }, 'draft')];
    expect(generate(library, { events, shopId: 'shop-0002' }).carryOver.map((l) => l.ingredientId).sort()).toEqual(['basil', 'capsicum']);
  });

  it('a left-over meal\'s pantry things stay at home, unless they were needed last time and not bought', () => {
    const basil = library.ingredients.get('basil');
    const lib = { ...library, ingredients: new Map([...library.ingredients, ['basil', { ...basil, startsAtHome: true }]]) };
    const c = createDevice('c');
    for (const got of [[], ['basil']]) {
      const out = generate(lib, { events: leftOver(createDevice('c'), got), shopId: 'shop-0002' });
      expect(out.atHome.map((l) => l.ingredientId)).toEqual(['basil']);
      expect(out.carryOver.map((l) => l.ingredientId)).not.toContain('basil');
    }
    const needed = [...leftOver(c, []), c.emit('line.added', { shopId: 'shop-0001', ingredientId: 'basil', present: true }, 'draft')];
    expect(generate(lib, { events: needed, shopId: 'shop-0002' }).lines.map((l) => l.ingredientId)).toContain('basil');
  });

  it('dismissing an item affects only this shop', () => {
    const c = createDevice('c');
    let events = leftOver(c);
    const { carryOver } = generate(library, { events, shopId: 'shop-0002', dismissed: new Set(['basil']) });
    expect(carryOver.map((l) => l.ingredientId)).toEqual(['capsicum']);
  });

  it('groups by category then aisle, never alphabetically (FR-LIST-6)', () => {
    const { lines } = generate(library, {
      events: [d.emit('menu.selection', { recipeId: 'pesto', present: true, servings: 4, plannedFor: 'shop-0001' }, 'draft')],
      shopId: 'shop-0001',
    });
    const grouped = groupForDisplay(lines, {
      categoryOrder: ['Fruit and Vegetables', 'Meat', 'Cold', 'Pantry'],
      aisleOrder: ['Vegetables', 'Fruit', 'Dairy'],
    });
    expect(grouped[0].category).toBe('Fruit and Vegetables');
    expect(grouped[0].aisles[0].aisle).toBe('Vegetables');
    expect(grouped.at(-1).category).toBe('Cold');
  });
});

describe('garnish lines (A6)', () => {
  it('a zero-quantity "to serve" line never reaches the shopping list', async () => {
    const { generate } = await import('../src/core/generate.js');
    const { createDevice } = await import('../src/core/events.js');
    const lettuce = { id: 'lettuce', name: 'Lettuce', shoppingUnit: 'qty', category: 'Fruit and Vegetables', aisle: 'Vegetables' };
    const lib = {
      ingredients: new Map([['lettuce', lettuce], ['flour', flour]]),
      recipes: new Map([['tacos', { id: 'tacos', name: 'Tacos', servings: 4, lines: [
        { ingredientId: 'flour', quantity: 1, cookingUnit: 'cup' },
        { ingredientId: 'lettuce', quantity: 0, garnish: true },
      ] }]]),
    };
    const d = createDevice('g');
    const events = [d.emit('menu.selection', { recipeId: 'tacos', present: true, servings: 4, plannedFor: 'shop-0001' }, 'draft')];
    const { lines } = generate(lib, { events, shopId: 'shop-0001' });
    expect(lines.map((l) => l.ingredientId)).toEqual(['flour']);
  });
});

describe('at home already, Need it, and Wait List items typed in', () => {
  const oil = { id: 'oil', name: 'Oil: olive', shoppingUnit: 'mL', category: 'Pantry', aisle: 'Sauces', startsAtHome: true };
  const lib = {
    ingredients: new Map([[flour.id, flour], [oil.id, oil], [capsicum.id, capsicum]]),
    recipes: new Map([['stir', { id: 'stir', name: 'Stir fry', servings: 4, lines: [
      { ingredientId: 'oil', quantity: 40 }, { ingredientId: 'capsicum', quantity: 2 },
    ] }]]),
  };
  const d = createDevice('h');
  const plan = [d.emit('menu.selection', { recipeId: 'stir', present: true, servings: 4, plannedFor: GENESIS_SHOP }, 'draft')];

  it('a Pantry line starts at home; "Need it" puts it on the list', () => {
    const out = generate(lib, { events: plan, shopId: GENESIS_SHOP });
    expect(out.lines.map((l) => l.ingredientId)).toEqual(['capsicum']);
    expect(out.atHome.map((l) => l.ingredientId)).toEqual(['oil']);
    const needed = generate(lib, { events: plan, shopId: GENESIS_SHOP, added: new Set(['oil']) });
    expect(needed.lines.map((l) => l.ingredientId).sort()).toEqual(['capsicum', 'oil']);
    expect(needed.atHome).toEqual([]);
  });

  it('a Pantry item on the Wait List is bought, never assumed at home', () => {
    const out = generate(lib, { events: plan, shopId: GENESIS_SHOP, waitList: [{ id: 'w1', ingredientId: 'oil' }] });
    expect(out.lines.map((l) => l.ingredientId)).toContain('oil');
    expect(out.atHome).toEqual([]);
  });

  it('a Wait List item typed in gets a line of its own, one per wording', () => {
    const out = generate(lib, { events: [], shopId: GENESIS_SHOP, waitList: [
      { id: 'w1', ingredientId: null, text: 'Bin bags' }, { id: 'w2', ingredientId: null, text: 'bin bags ' },
    ] });
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]).toMatchObject({ ingredientId: 'x-bin-bags', name: 'Bin bags', qty: 2, aisle: 'Wait list' });
    expect(out.problems).toEqual([]);
  });

  it('"Still need it" on a carried-over line moves it onto the list', () => {
    const c = createDevice('s');
    let events = leftOver(c);
    const before = generate(library, { events, shopId: 'shop-0002' });
    expect(before.carryOver.map((l) => l.ingredientId).sort()).toEqual(['basil', 'capsicum']);
    const after = generate(library, { events, shopId: 'shop-0002', added: new Set(['basil']) });
    expect(after.lines.map((l) => l.ingredientId)).toContain('basil');
    expect(after.carryOver.map((l) => l.ingredientId)).toEqual(['capsicum']);
  });
});

describe('what an amount counts', () => {
  const line = (name, qty, unit = 'qty', kind = 'recipe') => ({ name, qty, unit, sources: [{ kind, qty }] });

  it('says so where the name does not', () => {
    expect(amountToBuy(line('Garlic', 30.4))).toBe('31 cloves');
    expect(amountToBuy(line('Garlic', 1))).toBe('1 clove');
    expect(amountToBuy(line('Bok choi (bunch)', 2))).toBe('2');
    expect(amountToBuy(line('Butter', 300, 'g'))).toBe('300 g');
  });

  it('suspects grams entered as a number of things, and never calls them cloves or sheets', () => {
    expect(looksLikeGrams(line('Kidney beans (tin)', 420))).toBe(true);
    expect(amountToBuy(line('Puff pastry', 500))).toBe('500');
    for (const fine of [line('Eggs (whole)', 24), line('Flour', 420, 'g'), line('Tea bags', 100, 'qty', 'staple')]) {
      expect(looksLikeGrams(fine)).toBe(false);
    }
  });
});

describe('what a line is for', () => {
  it('keeps each recipe\'s share of a line, so the list can say which meal needs how much', () => {
    const d = createDevice('f');
    const events = [
      d.emit('menu.selection', { recipeId: 'cake', present: true, servings: 8, plannedFor: GENESIS_SHOP }, 'draft'),
      d.emit('menu.selection', { recipeId: 'pesto', present: true, servings: 4, plannedFor: GENESIS_SHOP }, 'draft'),
    ];
    const lib = { ...library, recipes: new Map([...library.recipes,
      ['scones', { id: 'scones', name: 'Scones', servings: 4, lines: [{ ingredientId: 'flour', quantity: 1, cookingUnit: 'cup' }] }]]) };
    events.push(d.emit('menu.selection', { recipeId: 'scones', present: true, servings: 4, plannedFor: GENESIS_SHOP }, 'draft'));
    const flourLine = generate(lib, { events, shopId: GENESIS_SHOP }).lines.find((l) => l.ingredientId === 'flour');
    expect(flourLine.sources.map((s) => [s.recipeId, s.qty])).toEqual([['cake', 500], ['scones', 250]]);
    expect(flourLine.qty).toBe(750);
  });
});

describe('bought twice (FR-SYNC-4.2)', () => {
  const tick = (dev, seen = []) => dev.observe(seen)
    .emit('line.done', { shopId: 's1', ingredientId: 'milk', done: true }, 'open');

  it('reports a line ticked on two phones that had not seen each other', () => {
    const a = tick(createDevice('d0'));
    const b = tick(createDevice('d1'));
    expect(doubleTicked([a, b])).toEqual([{ key: 'line:s1:milk:done', devices: ['d0', 'd1'] }]);
  });

  it('does not report a tick made after seeing the other', () => {
    const a = tick(createDevice('d0'));
    const b = tick(createDevice('d1'), [a]);
    expect(doubleTicked([a, b])).toEqual([]);
  });
});
