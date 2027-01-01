// The app in a real browser, at phone size: one phone over a week, then two
// phones sharing a folder.
//
//   npm run test:browser          uses the Chrome already on this computer
//
// The unit tests cover the engine and the actions. This covers what is left:
// that the app opens at all, that its buttons do what they say, and that it
// still opens with no signal. A button whose action throws does nothing
// visible, so any error on the page fails the run.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';
import { createFakeGraph } from './fakes/graph.js';

const ROOT = new URL('../', import.meta.url);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html').slice(1);
  try {
    const body = await readFile(new URL(path, ROOT));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, 'localhost', resolve));

const HOME = `http://localhost:${server.address().port}/`;
const SEED = await readFile(new URL('test/fixtures/recipes-before.json', ROOT), 'utf8');
const MEAL = 'Mushroom Risotto';

const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

/** The things a person does, on one tab. */
function hands(page) {
  page.setDefaultTimeout(10000);
  page.on('pageerror', (err) => errors.push(err.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const box = (item) => page.locator('main li, main label', { hasText: item }).locator('input[type=checkbox]').first();
  return {
    page, button,
    tab: (name) => page.locator('nav').getByRole('button', { name, exact: true }).tap(),
    planning: (options) => page.locator('.phase[data-phase=draft]').waitFor(options),
    shopping: (options) => page.locator('.phase[data-phase=open]').waitFor(options),
    /** What is in the box beside a thing: the letter of whoever ticked it. */
    async lettered(item, letter) {
      await page.locator('main li', { hasText: item }).locator('.box', { hasText: new RegExp(`^${letter.replace('+', '\\+')}$`) }).first().waitFor();
    },
    sees: (text, options) => page.locator('main').getByText(text).filter({ visible: true }).first().waitFor(options),
    tick: (item) => box(item).tap(),
    ticked: async (item, wanted = true) => {
      for (const until = Date.now() + 12000; Date.now() < until;) {
        if (await box(item).isChecked({ timeout: 500 }).catch(() => null) === wanted) return;
        await page.waitForTimeout(100);
      }
      assert.fail(`${item} is not ${wanted ? 'ticked' : 'unticked'}`);
    },
    /** On Plan: the next shop, if nobody has started on it yet. */
    async startPlanning() {
      await page.locator('.door').first().waitFor();
      if (await button('Plan the next shop').count()) await button('Plan the next shop').tap();
      await page.getByLabel('Add a meal').waitFor();
    },
    async planMeal() {
      await this.tab('Plan');
      await this.startPlanning();
      await page.getByLabel('Add a meal').fill(MEAL);
      await page.locator('.picker li', { hasText: MEAL }).first().getByRole('button', { name: /^Add/ }).tap();
    },
    async waitFor(item) {
      await this.tab('Wait list');
      await page.getByPlaceholder('Add something running low').fill(item);
      await button('Add as typed').tap();
    },
  };
}
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

// -- one phone, a week ---------------------------------------------------------

const alone = await browser.newContext(PHONE);
const p = hands(await alone.newPage());

const week = {
  'opens': async () => {
    await p.page.goto(HOME);
    await p.planning();
  },
  'a new phone asks for the code, and can be used on its own': async () => {
    await p.page.getByPlaceholder('Paste the code').fill('no idea');
    await p.button('Connect').tap();
    await p.sees('That is not the code');
    await p.button('Use this phone on its own').tap();
    await p.page.getByPlaceholder('Paste the code').waitFor({ state: 'detached' });
  },
  'how many a meal is for can be changed, and the list follows': async () => {
    await p.planMeal();
    const leeks = () => p.page.evaluate(() => app.list().lines.find((l) => l.name === 'Leek').qty);
    const before = await leeks();
    const serves = p.page.locator('.chosen').getByLabel(`How many ${MEAL} is for`);
    // The same number can be changed on the row it was added from.
    await p.page.locator('.picker').getByLabel(`How many ${MEAL} is for`).first().waitFor();
    const was = Number(await serves.inputValue());
    await serves.selectOption(String(was * 2));
    await p.page.waitForFunction((n) => app.list().lines.find((l) => l.name === 'Leek').qty === n, before * 2);
    await serves.selectOption(String(was));
  },
  'a recipe can be read before it is chosen, and the chosen meals stay above the search': async () => {
    await p.tab('Plan');
    await p.page.getByLabel('Add a meal').fill('');
    await p.page.getByLabel('Category').selectOption('Meat (Red)');
    const top = (locator) => locator.first().evaluate((el) => el.getBoundingClientRect().top);
    assert.ok(await top(p.page.locator('.chosen li')) < await top(p.page.getByLabel('Add a meal')), 'chosen above the search');
    await p.page.locator('.picker li .link').first().tap();
    await p.sees('Ingredients');
    await p.button('Close the recipe').tap();
    await p.page.locator('.chosen .meal-name').first().tap();
    await p.sees('Ingredients');
    // Edit from here, and come back here.
    await p.button('Edit').tap();
    await p.button('Cancel').tap();
    await p.button('Close the recipe').tap();
    // The phone's Back button does what the cross does, and stays on the tab.
    await p.page.locator('.chosen .meal-name').first().tap();
    await p.sees('Ingredients');
    await p.page.goBack();
    await p.button('Close the recipe').waitFor({ state: 'detached' });
    await p.page.getByLabel('Add a meal').waitFor();
    // A tab closes it too, and Back afterwards does not bring it back.
    await p.page.locator('.chosen .meal-name').first().tap();
    await p.tab('List');
    await p.page.goBack();
    await p.page.getByLabel('Add a meal').waitFor();
    assert.equal(await p.button('Close the recipe').count(), 0);
    assert.equal(await p.page.getByLabel('Category').inputValue(), 'Meat (Red)');
    await p.page.getByLabel('Category').selectOption('');
    if (process.env.SHOT) {
      await p.page.getByLabel('Add a meal').fill('Mushroom');
      await p.page.screenshot({ path: process.env.SHOT });
      await p.page.getByLabel('Add a meal').fill('');
    }
  },
  'a meal and a Wait List item reach the shopping list': async () => {
    await p.waitFor('birthday candles');
    await p.button('Remove birthday candles').waitFor();
    await p.tab('List');
    await p.sees(MEAL);
    await p.sees('birthday candles');
  },
  'while shopping, the Wait List says when an item can be removed, rather than offering to': async () => {
    await p.button('Start shopping').tap();
    await p.shopping();
    await p.tab('Wait list');
    const top = (locator) => locator.first().evaluate((el) => el.getBoundingClientRect().top);
    const note = p.page.getByText('you can add things, but not remove them');
    await note.waitFor();
    assert.ok(await top(note) < await top(p.page.locator('.waitlist li')), 'said before the items, not after');
    assert.equal(await p.button('Remove birthday candles').count(), 0);
    await p.tab('List');
  },
  'a shop started too soon can go back to planning, until something is ticked': async () => {
    await p.page.locator('.phase', { hasText: 'Shopping, ' }).waitFor();
    await p.button('More').tap();
    await p.button('Back to planning').tap();
    await p.planning();
    await p.button('Start shopping').tap();
    await p.shopping();
    await p.tick('birthday candles');
    await p.button('Back to planning').waitFor({ state: 'detached' });
    await p.tick('birthday candles');
    await p.button('Back to planning').waitFor();
  },
  'the menu can still be read in the shop': async () => {
    await p.tab('Plan');
    await p.sees(MEAL);
    assert.equal(await p.button('Cooked').count(), 0);
    await p.tab('List');
  },
  'on paper there is the list, a box to tick and a line for a name, and nothing to tap': async () => {
    await p.page.emulateMedia({ media: 'print' });
    const paper = p.page.locator('.on-paper');
    await paper.getByText('birthday candles').waitFor();
    assert.ok(await paper.locator('.pen-box').count() > 5);
    assert.ok(await paper.locator('.whose').count() > 0);
    assert.equal(await p.page.locator('button:visible, input:visible, .status:visible').count(), 0);
    await p.page.emulateMedia({ media: null });
    assert.equal(await paper.isVisible(), false);
  },
  'the shop can be finished with the Wait List item ticked': async () => {
    await p.tick('birthday candles');
    await p.button('Finish shopping').tap();
    await p.button('Finish anyway').tap();
    await p.planning();
    await p.tab('Wait list');
    // What was ticked is gone; what was missed for the meal waits instead.
    await p.sees(`Missed for ${MEAL}`);
    assert.equal(await p.page.locator('.waitlist li', { hasText: 'birthday candles' }).count(), 0);
    // No staples, and nothing to add a meal to, until the next shop is started
    // on purpose. Started by mistake, it can be put back.
    await p.tab('Plan');
    await p.sees('Ready to cook');
    assert.equal(await p.page.getByLabel('Add a meal').count(), 0);
    await p.tab('Recipes');
    await p.page.locator('.picker .link').first().tap();
    await p.button('Edit').waitFor();
    assert.equal(await p.button('Add to next shop').count(), 0);
    await p.button('Close the recipe').tap();
    await p.tab('List');
    const staples = () => p.page.evaluate(() => app.list().lines.filter((l) => l.sources.some((x) => x.kind === 'staple')).length);
    assert.equal(await staples(), 0);
    await p.button('Plan the next shop').tap();
    await p.page.getByLabel('Add a meal').waitFor();
    assert.ok(await staples() > 0);
    await p.button('Not planning yet').tap();
    await p.button('Plan the next shop').waitFor();
    assert.equal(await staples(), 0);
    await p.button('Plan the next shop').tap();
    // Bought for already, so not offered again.
    await p.page.getByLabel('Add a meal').fill(MEAL);
    await p.page.locator('.picker li', { hasText: 'Ready to cook' }).waitFor();
  },
  'a meal that has been cooked can be planned again': async () => {
    await p.tab('Plan');
    await p.button('Cooked').tap();
    await p.page.locator('.meal.cooked').waitFor();
    await p.planMeal();
    await p.page.locator('.meal.planned').waitFor();
    assert.equal(await p.button('Cooked').count(), 0);       // not bought for yet
    await p.tab('List');
    await p.sees(MEAL);
  },
  'a cooked meal is off the menu once the next shop is finished': async () => {
    const shop = async () => {
      await p.button('Start shopping').tap();
      await p.shopping();
      await p.button('Finish shopping').tap();
      await p.button('Finish anyway').tap();
      await p.planning();
      await p.tab('Plan');
    };
    await p.tab('Plan');
    await shop();
    await p.button('Cooked').tap();
    await p.page.locator('.meal.cooked').waitFor();
    await p.startPlanning();
    await p.tab('List');
    await p.button('Start shopping').tap();
    await p.shopping();
    await p.button('Finish shopping').tap();
    await p.button('Finish anyway').tap();
    await p.planning();
    await p.tab('Plan');
    assert.equal(await p.page.locator('.meal').count(), 0);
  },
  'Plan opens on dinners, not the whole book, with the next two steps in reach': async () => {
    await p.tab('Plan');
    await p.startPlanning();
    await p.sees('Dinner ideas');
    assert.equal(await p.page.locator('.picker li').count(), 8);
    await p.button('More ideas').tap();
    assert.equal(await p.page.locator('.picker li').count(), 20);
    await p.page.getByLabel('Category').selectOption('All, A to Z');
    assert.ok(await p.page.locator('.picker li').count() > 600);
    await p.page.getByLabel('Category').selectOption('');
    for (let i = 0; i < 6; i++) await p.page.locator('.picker').getByRole('button', { name: /^Add / }).first().tap();
    await p.page.evaluate(() => scrollTo(0, 0));
    const inView = (name) => p.button(name).evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
    assert.ok(await inView('Start shopping'));
    await p.button('Add a meal').tap();
    await p.page.waitForFunction(() => document.activeElement.type === 'search');
    for (let i = 6; i > 0; i--) await p.page.locator('.chosen').getByRole('button', { name: /^Remove/ }).first().tap();
    await p.page.locator('.meal').waitFor({ state: 'detached' });
  },
  'cooking: what is got, and the step, are kept, with the ingredients to hand': async () => {
    await p.page.getByLabel('Add a meal').fill(MEAL);
    await p.page.locator('.picker .link').first().tap();
    await p.page.locator('.amounts button').first().tap();
    await p.page.locator('.method button').nth(1).tap();
    await p.page.locator('.at-hand summary').tap();
    await p.page.locator('.amounts-again button[aria-pressed=true]').waitFor();
    await p.button('Close the recipe').tap();
    await p.page.reload();
    await p.tab('Plan');
    await p.page.getByLabel('Add a meal').fill(MEAL);
    await p.page.locator('.picker .link').first().tap();
    assert.equal(await p.page.locator('.amounts button[aria-pressed=true]').count(), 1);
    await p.page.locator('.method li:nth-child(2) button[aria-pressed=true]').waitFor();
    await p.button('Close the recipe').tap();
  },
  'an edit is not lost without being asked about, whichever way they leave': async () => {
    const name = () => p.page.locator('.editor').getByLabel('Recipe name');
    const asks = () => p.page.getByRole('dialog');
    await p.tab('Recipes');
    await p.page.getByLabel('Search recipes').fill(MEAL);
    await p.page.locator('.picker .link').first().tap();
    // Nothing changed: nothing asked, and Back is the recipe, then the list.
    await p.button('Edit').tap();
    await name().waitFor();
    await p.page.goBack();
    await p.button('Close the recipe').waitFor();
    assert.equal(await asks().count(), 0);
    await p.button('Edit').tap();
    await name().fill('Changed');
    for (const leave of [() => p.button('Cancel').tap(), () => p.page.goBack(), () => p.tab('Plan')]) {
      await leave();
      await asks().waitFor();
      await p.button('Keep editing').tap();
      assert.equal(await name().inputValue(), 'Changed');
    }
    await p.page.goBack();
    await p.button("Don't save").tap();
    await p.button('Close the recipe').waitFor();
    await p.page.getByRole('heading', { name: MEAL }).waitFor();
    // Saved from the question, on the way to another tab.
    await p.button('Edit').tap();
    await name().fill(`${MEAL} again`);
    await p.tab('Plan');
    await p.button('Save').tap();
    await p.sees('Dinner ideas');
    assert.ok(await p.page.evaluate((n) => [...app.library.recipes.values()].some((r) => r.name === n), `${MEAL} again`));
    await p.tab('Recipes');
    await p.page.locator('.picker .link').first().tap();
    await p.button('Edit').tap();
    await name().fill(MEAL);
    await p.button('Save recipe').tap();
    await p.button('Close the recipe').tap();
    // A new one, left empty, then not.
    await p.button('New recipe').tap();
    await p.button('Cancel').tap();
    await p.button('New recipe').tap();
    await name().fill('Half a recipe');
    await p.page.goBack();
    await p.button("Don't save").tap();
    await p.button('New recipe').waitFor();
    await p.page.getByLabel('Search recipes').fill('');
  },
  'what was not bought for a meal goes on the Wait List, flags the recipe, and is all that carries over': async () => {
    await p.planMeal();
    await p.button('Start shopping').tap();
    await p.shopping();
    // Everything but the leek.
    await p.page.evaluate(() => app.outstanding().filter((l) => l.name !== 'Leek').forEach((l) => app.setDone(l.ingredientId, true)));
    await p.button('Finish shopping').tap();
    await p.sees('goes on the Wait list');
    await p.button('Finish anyway').tap();
    await p.planning();
    await p.tab('Wait list');
    await p.sees(`Missed for ${MEAL}`);
    await p.tab('Plan');
    await p.page.locator('.chosen .missing', { hasText: 'Leek' }).waitFor();
    await p.tab('List');
    await p.page.locator('.dept li', { hasText: 'Leek' }).waitFor();
    assert.equal(await p.page.locator('.dept li', { hasText: 'Mushrooms' }).count(), 0);
    await p.button('Start shopping').tap();
    await p.shopping();
    await p.page.evaluate(() => app.outstanding().forEach((l) => app.setDone(l.ingredientId, true)));
    await p.button('Finish shopping').tap();
    await p.button('Finish shopping').last().tap();
    await p.planning();
    await p.tab('Plan');
    assert.equal(await p.page.locator('.missing').count(), 0);
    await p.button(`Remove ${MEAL}`).tap();
    await p.page.locator('.meal').waitFor({ state: 'detached' });
  },
  'is light on a phone set to dark, until the switch in Setup says otherwise': async () => {
    const paper = () => p.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const [light, dark] = ['rgb(255, 255, 255)', 'rgb(21, 25, 28)'];
    await p.page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await paper(), light);
    await p.button('Setup').tap();
    await p.page.getByLabel('Dark colours').tap();
    await p.page.waitForFunction(() => document.documentElement.dataset.look === 'dark');
    assert.equal(await paper(), dark);
    await p.page.reload({ waitUntil: 'commit' });
    await p.page.locator('body').waitFor({ state: 'attached' });
    assert.equal(await p.page.evaluate(() => document.documentElement.dataset.look), 'dark');     // from the first moment
    await p.planning();
    assert.equal(await paper(), dark);
    await p.page.emulateMedia({ media: 'print' });
    assert.equal(await paper(), light);                                                            // paper is white
    await p.page.emulateMedia({ media: null, colorScheme: null });
    await p.button('Setup').tap();
    await p.page.getByLabel('Dark colours').tap();
    await p.page.waitForFunction(() => document.documentElement.dataset.look === 'light');
    assert.equal(await paper(), light);
  },
  'on every screen, whatever can be tapped is a fingertip high and wide, and every box has a name': async () => {
    const faults = () => p.page.evaluate(() => {
      const seen = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 0;
      const name = (e) => e.getAttribute('aria-label') ?? (e.labels?.[0]?.textContent || e.textContent || '').trim();
      const small = [...document.querySelectorAll('button, select, summary, input:not([type=checkbox]), textarea, label:has(input[type=checkbox])')]
        .filter(seen).filter((e) => { const r = e.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; });
      const nameless = [...document.querySelectorAll('button, select, input, textarea')].filter(seen).filter((e) => !name(e));
      return [...small.map((e) => `small: ${name(e) || e.className}`), ...nameless.map((e) => `no name: ${e.placeholder || e.className}`)];
    });
    for (const tab of ['List', 'Plan', 'Wait list', 'Recipes']) {
      await p.tab(tab);
      assert.deepEqual(await faults(), [], tab);
    }
    await p.page.locator('.picker .link').first().tap();
    assert.deepEqual(await faults(), [], 'a recipe');
    await p.button('Edit').tap();
    await p.page.locator('.editor').waitFor();
    assert.deepEqual(await faults(), [], 'the editor');
    await p.button('Cancel').tap();
    await p.button('Close the recipe').tap();
    await p.button('Setup').tap();
    for (const block of ['Staples', 'Ingredient list']) await p.page.locator('summary', { hasText: block }).tap();
    assert.deepEqual(await faults(), [], 'Setup');
  },
  'opens with no signal, with everything still there': async () => {
    await p.waitFor('bin bags');
    await p.page.evaluate(() => navigator.serviceWorker.ready);
    await p.page.reload();                     // now served through the service worker
    await p.planning();
    await alone.setOffline(true);
    server.closeAllConnections();
    await p.page.reload();
    await p.planning();
    await p.sees('bin bags');
    await alone.close();
  },
};

// -- two phones on one OneDrive folder ---------------------------------------------
// Microsoft is played by test/fakes/graph.js, and by a sign-in page that sends
// the person straight back, as the real one does for an account it remembers.

const graph = createFakeGraph();
graph.addPerson('dad', 'Dad');
graph.addPerson('mum', 'Mum');
graph.file('dad', 'FridgeList/recipes-data.json', SEED);
graph.share(graph.folder('dad', 'FridgeList'), 'mum');
graph.shortcut('mum', 'FridgeList', graph.folder('dad', 'FridgeList'));
const signedOut = new Set();                   // people whose sign-in Microsoft has ended
const needsPerson = new Set();                 // people Microsoft wants to see for itself
const signIns = [];                            // the sign-in pages asked for

async function connectedPhone(person) {
  const context = await browser.newContext({ ...PHONE, serviceWorkers: 'block' });
  const account = `${person}@example.test`;
  const headers = { 'access-control-allow-origin': '*' };
  await context.route((url) => !HOME.startsWith(url.origin), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/authorize')) {
      signIns.push(Object.fromEntries(url.searchParams));
      if (needsPerson.has(person) && url.searchParams.get('prompt') === 'none') {
        return route.fulfill({ status: 302, headers: { location: `${url.searchParams.get('redirect_uri')}?error=login_required&error_description=AADSTS50058` } });
      }
      signedOut.delete(person);
      return route.fulfill({ status: 302, headers: { location: `${url.searchParams.get('redirect_uri')}?code=again` } });
    }
    if (url.pathname.endsWith('/token')) {
      if (signedOut.has(person)) return route.fulfill({ status: 400, headers, json: { error: 'invalid_grant' } });
      return route.fulfill({ headers, json: { access_token: person, refresh_token: 'r', expires_in: 121,     // good for one second
        id_token: `x.${Buffer.from(JSON.stringify({ preferred_username: account })).toString('base64url')}.x` } });
    }
    const res = await graph.fetch(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() ?? undefined });
    const body = res.status === 204 || res.status === 304 ? undefined : await res.text();
    return route.fulfill({ status: res.status, headers: { ...headers, 'content-type': 'application/json' }, body });
  });
  await context.addInitScript(() => {
    if (localStorage.getItem('fridgelist.clientId')) return;
    localStorage.setItem('fridgelist.clientId', '"test"');
    localStorage.setItem('fridgelist.storageMode', '"onedrive"');
    localStorage.setItem('fridgelist.auth', JSON.stringify({ refresh_token: 'r', expiresAt: 0, requested: 'Files.ReadWrite.All' }));
  });
  return { context, ...hands(await context.newPage()) };
}
/** Everything in the shop's files in the folder: who did what, by event id. */
const written = (devices) => devices.flatMap((id) =>
  (graph.read('dad', `FridgeList/shops/shop-0001/log/${id}.jsonl`) ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const deviceId = (h) => h.page.evaluate(() => window.app.identity.id);
const SOON = { timeout: 25000 };               // between shops, a phone looks every 15 s

let dad; let mum; let dadAgain;
const LEMON = 'Lemon (fresh)';
const sharing = {
  'the amounts that ask for far too many are corrected from Setup, after a dated copy': async () => {
    dad = await connectedPhone('dad');
    await dad.page.goto(HOME);
    await dad.planning();
    await dad.page.evaluate(() => { location.hash = 'settings'; });
    const fix = dad.page.locator('.corrections');
    await fix.getByRole('button', { name: 'Save a copy, then correct 456' }).tap();
    await dad.sees('456 changes made');
    const [, where] = (await fix.locator('.ok').innerText()).match(/saved in (.*\.json)\.$/);
    assert.equal(graph.read('dad', where), SEED);
    const line = () => JSON.parse(graph.read('dad', 'FridgeList/recipes-data.json')).recipes
      .find((r) => r.id === 'chicken-asparagus-penne').ingredients.find((l) => l.ingredientName === LEMON);
    assert.deepEqual(line(), { ingredientName: LEMON, quantity: '1', unit: 'qty', descriptor: 'use 1 TBsp' });
    // The recipe page, the editor and the file now say the same thing.
    await dad.tab('Recipes');
    await dad.page.getByRole('searchbox').first().fill('Chicken Asparagus Penne');
    await dad.button('Chicken Asparagus Penne').tap();
    const shown = (await dad.page.locator('.amounts li', { hasText: LEMON }).innerText()).replace(/\s+/g, ' ');
    assert.equal(shown, '1 Lemon (fresh), use 1 TBsp');
    await dad.button('Edit').tap();
    const rows = await dad.page.locator('.ing-item').evaluateAll((els) => els.map((e) =>
      ['.ing-name', '.ing-qty', '.ing-desc'].map((c) => e.querySelector(c).value)));
    assert.deepEqual(rows.find(([name]) => name === LEMON), [LEMON, '1', 'use 1 TBsp']);
    await dad.button('Save recipe').tap();
    await dad.button('Edit').waitFor();
    assert.equal(line().descriptor, 'use 1 TBsp');
    // Rice reads in cups, and the list asks for what a cup of rice weighs.
    const rice = await dad.page.evaluate(() => { const r = app.library.recipes.get('butter-chicken'); return r.lines.find((l) => app.library.ingredients.get(l.ingredientId).name === 'Rice: white'); });
    assert.deepEqual([rice.displayQty, rice.displayUnit, rice.quantity], ['1', 'cup', 200]);
    // A meat says what size to pick up, on the screen and on paper.
    await dad.page.evaluate(() => app.planRecipe('bushman-s-corned-beef', 5));
    await dad.tab('List');
    const beef = (where) => dad.page.locator(`${where} li`, { hasText: 'Corned beef' }).locator('.size');
    assert.equal(await beef('.dept').innerText(), 'Needs a 1.25 kg piece');
    assert.equal(await beef('.on-paper').textContent(), 'Needs a 1.25 kg piece');
    // Two meals: each with its size, and neither named twice.
    await dad.page.evaluate(() => app.planRecipe('corned-beef', 6));
    const text = dad.page.locator('.dept li .grow', { has: dad.page.locator('.size') });
    await dad.page.waitForFunction(() => document.querySelector('.dept .size')?.textContent.includes(' for '));
    assert.equal((await text.innerText()).replace(/\s+/g, ' '),
      "Corned beef Needs a 1.25 kg piece for Bushman's Corned Beef, a 1.5 kg piece for Corned Beef");
    await dad.page.evaluate(() => { app.unplanRecipe('bushman-s-corned-beef'); app.unplanRecipe('corned-beef'); });
    await dad.context.close();
  },
  'a day-old sign-in is renewed on opening, unless Microsoft needs the person': async () => {
    const phone = await connectedPhone('mum');
    const age = () => phone.page.evaluate(() => {
      const t = JSON.parse(localStorage.getItem('fridgelist.auth'));
      localStorage.setItem('fridgelist.auth', JSON.stringify({ ...t, expiresAt: 0, signedInAt: Date.now() - 86400000, account: 'mum@example.test' }));
      localStorage.removeItem('fridgelist.renewal');
    });
    const fresh = () => phone.page.waitForFunction(() => Date.now() - (JSON.parse(localStorage.getItem('fridgelist.auth')).signedInAt ?? 0) < 60000);
    await phone.page.goto(HOME);
    await phone.planning();
    await phone.tab('Plan');
    // Ended by Microsoft overnight: put right with no tap, on the same screen.
    await age();
    signedOut.add('mum');
    await phone.page.reload();
    await fresh();
    await phone.page.locator('.door').first().waitFor();
    assert.equal(await phone.button('Sign in again').count(), 0);
    assert.deepEqual(signIns.map((s) => s.prompt), ['none']);
    // Microsoft wants to see them: tried once, then the button, which works.
    await age();
    signedOut.add('mum'); needsPerson.add('mum');
    await phone.page.reload();
    await phone.button('Sign in again').waitFor(SOON);
    await phone.page.reload();
    await phone.button('Sign in again').waitFor(SOON);
    assert.equal(signIns.length, 2);
    needsPerson.delete('mum');
    await phone.button('Sign in again').tap();
    await fresh();
    assert.equal(signIns.at(-1).prompt, undefined);
    signIns.length = 0;
    await phone.context.close();
  },
  'a shop started on one phone opens on the other, and ticks cross over': async () => {
    dad = await connectedPhone('dad');
    mum = await connectedPhone('mum');
    await dad.page.goto(HOME);
    await dad.planning();
    await dad.waitFor('birthday candles');
    for (const item of ['bin bags', 'light bulbs', 'string', 'matches']) await dad.waitFor(item);
    await dad.tab('List');
    await dad.button('Start shopping').tap();
    await mum.page.goto(HOME);
    await mum.shopping(SOON);
    // It opened while planning, and the shop arrived after: still at the top,
    // where it asks who is shopping.
    await mum.page.getByPlaceholder('Your name').waitFor();
    assert.equal(await mum.page.evaluate(() => scrollY), 0);
    await dad.tick('birthday candles');
    await mum.ticked('birthday candles');
  },
  'a name given on the list puts that letter on everything ticked, on every phone': async () => {
    // Dad had already ticked one: a plain tick until he says who he is.
    for (const [who, name] of [[dad, 'Andy'], [mum, 'Greta']]) {
      await who.page.getByPlaceholder('Your name').fill(name);
      await who.button('Start').tap();
      await who.page.locator('.roster', { hasText: name }).waitFor();
      assert.equal(await who.page.getByPlaceholder('Your name').count(), 0);
    }
    await dad.lettered('birthday candles', 'A');
    await mum.lettered('birthday candles', 'A');
    await mum.page.locator('.roster', { hasText: 'Andy' }).waitFor(SOON);
  },
  'when others finish a section, nothing moves under a finger': async () => {
    // Mum is part-way down the list. Dad finishes the first section, above her.
    await mum.page.evaluate(() => {
      const signs = [...document.querySelectorAll('.dept')];
      scrollTo(0, signs[1].offsetTop - 40);
    });
    const spot = () => mum.page.evaluate(() => {
      const row = [...document.querySelectorAll('.dept')][1].querySelector('li');
      return [row.dataset.line, Math.round(row.getBoundingClientRect().top)];
    });
    const [line, before] = await spot();
    const first = await dad.page.evaluate(() => {
      const dept = document.querySelector('.dept').dataset.dept;
      const ids = app.outstanding().filter((l) => l.category === dept).map((l) => l.ingredientId);
      ids.forEach((id) => app.setDone(id, true));
      return dept;
    });
    await mum.page.locator(`[data-dept="${first}"].finished`).waitFor();
    // The section folds to its sign off screen, and she has not moved.
    await mum.page.waitForFunction((d) => !document.querySelector(`[data-dept="${d}"] li`), first);
    const [same, after] = await spot();
    assert.equal(same, line);
    assert.ok(Math.abs(after - before) <= 1, `moved from ${before} to ${after}`);
    // A tap on its sign opens it again.
    await mum.page.evaluate(() => scrollTo(0, 0));
    await mum.page.locator(`[data-dept="${first}"] > .sign button`).tap();
    await mum.page.locator(`[data-dept="${first}"] li`).first().waitFor();
    await mum.page.locator(`[data-dept="${first}"] .box`, { hasText: /^A$/ }).first().waitFor();
  },
  'ticked by two people at the same moment, it shows both letters and says so': async () => {
    const at = (who) => who.page.evaluate(() => app.setDone(app.outstanding().find((l) => l.name === 'matches').ingredientId, true));
    await Promise.all([at(dad), at(mum)]);
    for (const who of [dad, mum]) {
      await who.lettered('matches', 'A+G');
      await who.sees('Got twice');
    }
    await dad.page.evaluate(() => app.setDone(app.list().lines.find((l) => l.name === 'matches').ingredientId, false));
    await mum.ticked('matches', false);
  },
  'signed out by Microsoft, a phone says so, keeps working, and one tap puts it right': async () => {
    signIns.length = 0;
    signedOut.add('mum');
    await mum.button('Sign in again').waitFor(SOON);
    await mum.tick('bin bags');
    await mum.ticked('bin bags');
    await dad.page.waitForTimeout(3500);
    await dad.ticked('bin bags', false);
    // Half-way through writing a recipe, too.
    await mum.tab('Recipes');
    await mum.button('New recipe').tap();
    await mum.page.locator('.editor .field input').first().fill('Nan\'s scones');
    await mum.button('Sign in again').tap();
    await mum.page.locator('.editor').waitFor();
    assert.equal(await mum.page.locator('.editor .field input').first().inputValue(), 'Nan\'s scones');
    assert.equal(signIns.length, 1);
    assert.equal(signIns[0].login_hint, 'mum@example.test');
    assert.equal(signIns[0].prompt, undefined);
    await dad.ticked('bin bags');
    assert.equal(await mum.button('Sign in again').count(), 0);
    // Still known to be unsaved, after going to Microsoft and back.
    await mum.tab('List');
    await mum.button("Don't save").tap();
    await mum.page.locator('.editor').waitFor({ state: 'detached' });
  },
  'opened in a second tab, the first one stops, and nothing ticked in either is lost': async () => {
    dadAgain = hands(await dad.context.newPage());
    await dadAgain.page.goto(HOME);
    await dadAgain.shopping();
    await dad.sees('Open in another tab');
    await dadAgain.ticked('birthday candles');
    await dadAgain.tick('light bulbs');
    await dad.page.bringToFront();
    await dad.button('Use this one').tap();
    await dadAgain.sees('Open in another tab');
    await dad.ticked('light bulbs');
    await dad.tick('string');
    for (const item of ['light bulbs', 'string']) await mum.tab('List').then(() => mum.ticked(item));
    const events = written([await deviceId(dad)]);
    assert.equal(new Set(events.map((e) => e.id)).size, events.length);
    for (const item of ['light bulbs', 'string']) await mum.lettered(item, 'A');
  },
  'a tab the phone has put to sleep does not keep anyone out': async () => {
    // It holds the turn and cannot answer. Stood in for by a page that will not.
    const asleep = await dad.context.newPage();
    await asleep.goto(`${HOME}icon.svg`);
    await dad.page.close();
    await dadAgain.page.close();
    await asleep.evaluate(() => new Promise((held) => {
      navigator.locks.request('fridgelist', { steal: true }, () => { held(); return new Promise(() => {}); }).catch(() => {});
    }));
    dad = { context: dad.context, ...hands(await dad.context.newPage()) };
    await dad.page.goto(HOME);
    await dad.shopping({ timeout: 3000 });
    await dad.ticked('string');
  },
  'a phone whose browser forgets everything gets it all back, and overwrites nothing': async () => {
    const before = await deviceId(dad);
    const file = written([before]);
    await dad.page.evaluate(() => new Promise((done) => {
      const open = indexedDB.open('fridgelist');
      open.onsuccess = () => { open.result.transaction('events', 'readwrite').objectStore('events').clear().onsuccess = done; };
    }));
    await dad.page.reload();
    await dad.shopping(SOON);
    await dad.ticked('string');
    await dad.tick('matches');
    // The last thing in its section: on the other phone it folds to its sign.
    await mum.page.locator('[data-dept="Other"].finished').waitFor();
    assert.notEqual(await deviceId(dad), before);
    assert.deepEqual(written([before]), file);
  },
};

let failed = false;
for (const [name, step] of Object.entries({ ...week, ...sharing })) {
  try {
    await step();
    assert.deepEqual(errors, []);
    console.log(`✓ ${name}`);
  } catch (err) {
    failed = true;
    console.error(`✗ ${name}\n${err.stack}`);
    if (errors.length) console.error('Errors on the page:', errors);
    break;
  }
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
