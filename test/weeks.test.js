// A household over several weeks, driven through the app's own actions.
//
// The merge engine has thousands of generated scenarios behind it. These are
// about the weekly routine around it — plan, shop, finish, cook, plan again —
// because two faults that stopped the app being usable lived there, with every
// other test passing.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import { createApp } from '../src/ui/app.js';
import { createMemoryStorage } from '../src/data/storage.js';
import { createDevice } from '../src/core/events.js';
import { selections, PLANNED, CARRIED, FLAGGED, COOKED } from '../src/core/carryover.js';
import { shuffle } from './harness.js';

const line = (ingredientName, quantity) => ({ ingredientName, quantity });
const BOOK = JSON.stringify({
  ingredients: [
    { id: 'noodles', name: 'Noodles', shoppingUnit: 'g', category: 'Cold', aisle: 'Rice/pasta' },
    { id: 'prawns', name: 'Prawns', shoppingUnit: 'g', category: 'Meat', aisle: 'Fish' },
    { id: 'pasta', name: 'Pasta', shoppingUnit: 'g', category: 'Cold', aisle: 'Rice/pasta' },
  ],
  recipes: [
    { id: 'laksa', name: 'Fish Laksa', servings: 4, ingredients: [line('Noodles', 400), line('Prawns', 300)] },
    { id: 'spaghetti', name: 'Spaghetti', servings: 4, ingredients: [line('Pasta', 500)] },
  ],
});

async function household(storage = createMemoryStorage()) {
  const app = await createApp({ storage });
  const lineFor = (name) => app.list().lines.find((l) => l.name === name);
  return {
    app, lineFor,
    status: (recipeId) => app.selections.get(recipeId)?.status,
    settle: () => { app.generateList(); app.lockShop(); },
    tick: (name) => app.setDone(lineFor(name).ingredientId, true),
  };
}

beforeEach(() => vi.stubGlobal('fetch', async () => new Response(BOOK)));
afterEach(() => vi.unstubAllGlobals());

describe('finishing a shop (FR-SHOP-4, FR-LIST-7)', () => {
  it('works when a Wait List item has been ticked, and takes the item off the Wait List', async () => {
    const h = await household();
    h.app.addWaitListText('bin bags');
    h.app.addWaitList([...h.app.library.ingredients.values()].find((i) => i.name === 'Prawns').id);
    h.settle();
    h.tick('bin bags');
    h.tick('Prawns');
    await h.app.closeShop();
    expect(h.app.shop).toEqual({ id: 'shop-0002', phase: 'draft' });
    expect(h.app.waitList()).toEqual([]);
  });

  it('leaves an item nobody ticked waiting for next week (FR-WAIT-2)', async () => {
    const h = await household();
    h.app.addWaitListText('bin bags');
    h.settle();
    await h.app.closeShop();
    expect(h.app.waitList().map((i) => i.text)).toEqual(['bin bags']);
    expect(h.lineFor('bin bags')).toBeTruthy();
  });

  it('buying something once does not settle the same thing asked for again later', async () => {
    const h = await household();
    h.app.addWaitListText('bin bags');
    h.settle();
    h.tick('bin bags');
    await h.app.closeShop();
    h.app.addWaitListText('bin bags');
    expect(h.app.waitList()).toHaveLength(1);
    expect(h.lineFor('bin bags')).toBeTruthy();
  });

  it('a tick that arrives from another phone after the shop is finished still counts as bought', async () => {
    const h = await household();
    h.app.addWaitListText('bin bags');
    h.settle();
    const late = createDevice('other').observe(h.app.store.events).emit('line.done',
      { shopId: 'shop-0001', ingredientId: h.lineFor('bin bags').ingredientId, done: true }, 'open');
    await h.app.closeShop();
    expect(h.app.waitList()).toHaveLength(1);
    h.app.store.apply(late);
    expect(h.app.waitList()).toEqual([]);
  });
});

describe('planning a recipe again (FR-MENU-2, FR-MENU-5)', () => {
  it('a recipe cooked last week can be planned again, and is bought for again', async () => {
    const h = await household();
    h.app.planRecipe('laksa', 4);
    h.settle();
    h.app.markCooked('laksa');
    await h.app.closeShop();

    h.app.planRecipe('laksa', 4);
    expect(h.status('laksa')).toBe(PLANNED);
    expect(h.lineFor('Noodles').qty).toBe(400);
  });

  it('...whether or not it was removed from the menu first', async () => {
    const h = await household();
    h.app.planRecipe('laksa', 4);
    h.settle();
    h.app.markCooked('laksa');
    await h.app.closeShop();

    h.app.unplanRecipe('laksa');
    h.app.planRecipe('laksa', 4);
    expect(h.status('laksa')).toBe(PLANNED);
    expect(h.lineFor('Noodles')).toBeTruthy();
  });

  it('"plan it again" settles a meal that has carried over, and it is bought for', async () => {
    const h = await household();
    h.app.planRecipe('spaghetti', 4);
    for (const expected of [CARRIED, FLAGGED]) {
      h.settle();
      await h.app.closeShop();
      h.app.generateList();
      expect(h.status('spaghetti')).toBe(expected);
    }
    h.app.planRecipe('spaghetti', 4);
    expect(h.status('spaghetti')).toBe(PLANNED);
    h.settle();                                       // and it stays so once the menu is settled
    expect(h.status('spaghetti')).toBe(PLANNED);
    expect(h.lineFor('Pasta').qty).toBe(500);
  });

  it('cooking it a second time marks it cooked again', async () => {
    const h = await household();
    for (let week = 0; week < 3; week++) {
      h.app.planRecipe('laksa', 4);
      expect(h.status('laksa')).toBe(PLANNED);
      h.settle();
      h.app.markCooked('laksa');
      expect(h.status('laksa')).toBe(COOKED);
      await h.app.closeShop();
    }
  });

  it('gives one answer whatever order the phones\' changes arrive in', () => {
    const opArb = fc.record({ dev: fc.nat(2), what: fc.constantFrom('plan', 'unplan', 'cook', 'carry', 'close', 'sync'), n: fc.integer({ min: 1, max: 4 }) });
    fc.assert(fc.property(fc.array(opArb, { minLength: 1, maxLength: 25 }), fc.nat(), (ops, seed) => {
      const devs = [0, 1, 2].map((i) => createDevice(`d${i}`));
      const all = [];
      for (const { dev, what, n } of ops) {
        const d = devs[dev];
        const shopId = `shop-000${n}`;
        if (what === 'sync') d.observe(all);
        else if (what === 'plan') all.push(d.emit('menu.selection', { recipeId: 'r', present: true, servings: n, plannedFor: shopId }));
        else if (what === 'unplan') all.push(d.emit('menu.selection', { recipeId: 'r', present: false }));
        else if (what === 'cook') all.push(d.emit('menu.cooked', { recipeId: 'r', cooked: true }));
        else if (what === 'close') all.push(d.emit('shop.closed', { shopId, closed: true }, 'open'));
        else all.push(d.emit('menu.carried', { recipeId: 'r', shopId, carried: true }));
      }
      const answer = (events) => { const s = selections(events).get('r'); return s ? [s.status, s.servings, s.plannedFor] : null; };
      expect(answer(shuffle(all, seed))).toEqual(answer(all));
    }), { numRuns: 500 });
  });
});

describe('a cooked meal leaves the menu by itself (FR-MENU-2)', () => {
  /** Plan laksa, shop for it, and cook it during the week. */
  async function cookedLaksa() {
    const h = await household();
    h.app.planRecipe('laksa', 4);
    h.settle();
    await h.app.closeShop();
    h.app.markCooked('laksa');
    return h;
  }

  it('stays, as cooked, for the rest of the week, then goes when the next shop is finished', async () => {
    const h = await cookedLaksa();
    expect(h.status('laksa')).toBe(COOKED);         // not gone from under the finger that marked it
    h.settle();
    await h.app.closeShop();
    expect(h.status('laksa')).toBeUndefined();
  });

  it('one that was not cooked does not go', async () => {
    const h = await household();
    h.app.planRecipe('laksa', 4);
    for (let week = 0; week < 3; week++) { h.settle(); await h.app.closeShop(); }
    expect(h.status('laksa')).toBe(FLAGGED);
  });

  it('is counted in the week it was chosen for, not again at the next shop (FR-REC-3, FR-HIST-1)', async () => {
    const h = await cookedLaksa();
    h.app.planRecipe('spaghetti', 4);
    h.settle();
    await h.app.closeShop();
    const trips = h.app.store.events.filter((e) => e.type === 'shop.closed').map((e) => e.payload.selections);
    expect(trips).toEqual([['laksa'], ['spaghetti']]);
  });

  it('planned again after it has gone, it is a fresh plan', async () => {
    const h = await cookedLaksa();
    h.settle();
    await h.app.closeShop();
    h.app.planRecipe('laksa', 4);
    expect(h.status('laksa')).toBe(PLANNED);
    expect(h.lineFor('Noodles')).toBeTruthy();
  });
});

describe('the Wait List while shopping (§5.9)', () => {
  it('can be added to and removed from, and what is removed leaves the shopping list too', async () => {
    const h = await household();
    h.app.addWaitListText('bin bags');
    h.settle();
    h.app.addWaitListText('string');
    expect(h.app.can).toMatchObject({ canAddWaitList: true, canRemoveWaitList: true });
    h.app.removeWaitList(h.app.waitList().find((i) => i.text === 'bin bags').id);
    expect(h.app.waitList().map((i) => i.text)).toEqual(['string']);
    expect(h.lineFor('bin bags')).toBeFalsy();
    expect(h.lineFor('string')).toBeTruthy();
    await h.app.closeShop();
    expect(h.app.waitList().map((i) => i.text)).toEqual(['string']);      // not bought, so it waits
  });

  it('leaves the line, and its tick, when a meal needs the same thing', async () => {
    const h = await household();
    h.app.planRecipe('laksa', 4);
    const prawns = h.lineFor('Prawns');
    h.app.addWaitList(prawns.ingredientId);
    h.settle();
    h.tick('Prawns');
    h.app.removeWaitList(h.app.waitList()[0].id);
    expect(h.app.waitList()).toEqual([]);
    expect(h.lineFor('Prawns').qty).toBe(prawns.qty);
    expect(h.app.outstanding().map((l) => l.name)).not.toContain('Prawns');
  });
});

describe('two phones, taking turns', () => {
  /** Two phones on one folder, each up to date with the other after `share()`. */
  async function couple() {
    const storage = createMemoryStorage();
    const [a, b] = [await household(storage), await household(storage)];
    const share = async () => { for (const h of [a, b, a]) await h.app.sync.tick(); };
    return { a, b, share };
  }

  it('unticking what the other phone ticked works the first time', async () => {
    const { a, b, share } = await couple();
    a.app.planRecipe('laksa', 4);
    a.settle();
    await share();
    b.tick('Prawns');
    await share();
    const prawns = a.lineFor('Prawns').ingredientId;
    const ticked = () => a.app.store.get(`line:shop-0001:${prawns}:done`);
    expect(ticked()).toBe(true);
    a.app.setDone(prawns, false);
    expect(ticked()).toBe(false);
  });

  it('a meal cooked on one phone can be planned again on the other', async () => {
    const { a, b, share } = await couple();
    a.app.planRecipe('laksa', 4);
    a.settle();
    await share();
    b.app.markCooked('laksa');
    await b.app.closeShop();
    await share();
    a.app.planRecipe('laksa', 4);
    await share();
    for (const h of [a, b]) {
      expect(h.status('laksa')).toBe(PLANNED);
      expect(h.lineFor('Noodles')).toBeTruthy();
    }
  });

  it('removed from the Wait List on one phone while ticked on another, no tick is lost and both agree', async () => {
    // Why this may be done during a shop at all (§5.9): whichever way round the
    // two arrive, the item leaves the Wait List, and the tick is still a tick.
    for (const first of ['a', 'b']) {
      const { a, b, share } = await couple();
      a.app.addWaitListText('bin bags');
      a.app.planRecipe('laksa', 4);
      a.settle();
      await share();
      const line = a.lineFor('bin bags').ingredientId;
      a.app.removeWaitList(a.app.waitList()[0].id);         // neither has seen the other
      b.tick('bin bags');
      b.tick('Prawns');
      await (first === 'a' ? a : b).app.sync.tick();
      await share();
      for (const h of [a, b]) {
        expect(h.app.store.get(`line:shop-0001:${line}:done`)).toBe(true);
        expect(h.app.waitList()).toEqual([]);
        expect(h.app.outstanding().map((l) => l.name)).toEqual(expect.not.arrayContaining(['bin bags', 'Prawns']));
      }
      await a.app.closeShop();
      await share();
      for (const h of [a, b]) expect(h.app.waitList()).toEqual([]);
    }
  });

  it('something one phone put on the Wait List comes off it when the other finishes the shop', async () => {
    const { a, b, share } = await couple();
    a.app.addWaitListText('bin bags');
    await share();
    b.settle();
    b.tick('bin bags');
    await b.app.closeShop();
    await share();
    for (const h of [a, b]) expect(h.app.waitList()).toEqual([]);
  });
});

describe('who ticked what (FR-SYNC-4.2)', () => {
  async function shoppers(...names) {
    const storage = createMemoryStorage();
    const phones = [];
    for (const name of names) {
      const h = await household(storage);
      if (name) h.app.setNickname(name);
      phones.push(h);
    }
    const share = async () => { for (const h of [...phones, ...phones]) await h.app.refresh(); };
    phones[0].app.planRecipe('laksa', 4);
    phones[0].settle();
    await share();
    const by = (h, item) => { const { who, letter } = h.app.ticks(); return who.get(h.lineFor(item).ingredientId)?.map((n) => letter.get(n) ?? null); };
    return { phones, share, by };
  }

  it('every phone shows the letter of the person who ticked it', async () => {
    const { phones: [a, b, c], share, by } = await shoppers('Dad', "Mum's phone", 'Theo');
    a.tick('Prawns');
    b.tick('Noodles');
    await share();
    for (const h of [a, b, c]) expect([by(h, 'Prawns'), by(h, 'Noodles')]).toEqual([['D'], ['M']]);
  });

  it('both letters, when two ticked it before either had seen the other', async () => {
    const { phones: [a, b], share, by } = await shoppers('Dad', 'Mum');
    a.tick('Prawns');
    b.tick('Prawns');
    await share();
    for (const h of [a, b]) expect(by(h, 'Prawns').sort()).toEqual(['D', 'M']);
  });

  it('the letter stays after that phone has gone home, and goes when the tick does', async () => {
    const { phones: [a, b], share, by } = await shoppers('Dad', 'Mum');
    await b.app.joinShop();
    b.tick('Prawns');
    await share();
    await b.app.presence.leave('shop-0001');
    await share();
    expect(a.app.roster.map((r) => r.nickname)).not.toContain('Mum');
    expect(by(a, 'Prawns')).toEqual(['M']);
    a.app.setDone(a.lineFor('Prawns').ingredientId, false);
    await share();
    expect(by(b, 'Prawns')).toBeUndefined();
    a.tick('Prawns');
    await share();
    expect(by(b, 'Prawns')).toEqual(['D']);
  });

  it('a phone nobody has named shows no letter, rather than one from its id', async () => {
    const { phones: [a, b], share, by } = await shoppers('Dad', null);
    await b.app.joinShop();
    b.tick('Prawns');
    await share();
    for (const h of [a, b]) expect(by(h, 'Prawns')).toEqual([null]);
  });

  it('a name given part-way through reaches the others without reopening the app', async () => {
    const { phones: [a, b], share } = await shoppers('Dad', null);
    await b.app.joinShop();
    b.app.setNickname('Greta');
    await share();
    expect(a.app.roster.map((r) => r.nickname)).toContain('Greta');
  });
});
