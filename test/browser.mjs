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
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html').slice(1);
  try {
    const body = await readFile(new URL(path, ROOT));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, 'localhost', resolve));

const HOME = `http://localhost:${server.address().port}/`;
const SEED = await readFile(new URL('data/recipes-data.reviewed.json', ROOT), 'utf8');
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
    phase: (name, options) => page.locator('.phase', { hasText: name }).waitFor(options),
    sees: (text, options) => page.locator('main').getByText(text).first().waitFor(options),
    tick: (item) => box(item).tap(),
    ticked: async (item, wanted = true) => {
      for (let i = 0; i < 100; i++) {
        if (await box(item).isChecked().catch(() => null) === wanted) return;
        await page.waitForTimeout(100);
      }
      assert.fail(`${item} is not ${wanted ? 'ticked' : 'unticked'}`);
    },
    async planMeal() {
      await this.tab('Plan');
      await page.getByPlaceholder('Search recipes').fill(MEAL);
      await page.locator('.picker li', { hasText: MEAL }).first().getByRole('button', { name: 'Add' }).tap();
    },
    async waitFor(item) {
      await this.tab('Wait');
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
    await p.phase('Planning');
  },
  'a meal and a Wait List item reach the shopping list': async () => {
    await p.planMeal();
    await p.waitFor('birthday candles');
    await p.button('Remove').waitFor();
    await p.tab('List');
    await p.sees(MEAL);
    await p.sees('birthday candles');
  },
  'while shopping, the Wait List says when an item can be removed, rather than offering to': async () => {
    await p.button('Menu is settled').tap();
    await p.phase('Shopping');
    await p.tab('Wait');
    await p.sees('Items can be removed once shopping is completed');
    assert.equal(await p.button('Remove').count(), 0);
    await p.tab('List');
  },
  'the shop can be finished with the Wait List item ticked': async () => {
    await p.tick('birthday candles');
    await p.button('Shopping is completed').tap();
    await p.button('Finish anyway').tap();
    await p.phase('Planning');
    await p.tab('Wait');
    await p.sees('Nothing waiting.');
  },
  'a meal that has been cooked can be planned again': async () => {
    await p.tab('Plan');
    await p.button('Cooked').tap();
    await p.page.locator('.sel.cooked').waitFor();
    await p.planMeal();
    await p.page.locator('.sel.planned').waitFor();
    await p.tab('List');
    await p.sees(MEAL);
  },
  'a cooked meal is off the menu once the next shop is finished': async () => {
    await p.tab('Plan');
    await p.button('Cooked').tap();
    await p.page.locator('.sel.cooked').waitFor();
    await p.button('Menu is settled').tap();
    await p.button('Shopping is completed').tap();
    await p.button('Finish anyway').tap();
    await p.phase('Planning');
    await p.tab('Plan');
    assert.equal(await p.page.locator('.sel').count(), 0);
  },
  'opens with no signal, with everything still there': async () => {
    await p.waitFor('bin bags');
    await p.page.evaluate(() => navigator.serviceWorker.ready);
    await p.page.reload();                     // now served through the service worker
    await p.phase('Planning');
    await alone.setOffline(true);
    server.closeAllConnections();
    await p.page.reload();
    await p.phase('Planning');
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
const sharing = {
  'a shop started on one phone opens on the other, and ticks cross over': async () => {
    dad = await connectedPhone('dad');
    mum = await connectedPhone('mum');
    await dad.page.goto(HOME);
    await dad.phase('Planning');
    await dad.waitFor('birthday candles');
    for (const item of ['bin bags', 'light bulbs', 'string', 'matches']) await dad.waitFor(item);
    await dad.button('Menu is settled').tap();
    await dad.tab('List');
    await mum.page.goto(HOME);
    await mum.phase('Shopping', SOON);
    await dad.tick('birthday candles');
    await mum.ticked('birthday candles');
  },
  'signed out by Microsoft, a phone says so, keeps working, and one tap puts it right': async () => {
    signedOut.add('mum');
    await mum.button('Sign in again').waitFor(SOON);
    await mum.tick('bin bags');
    await mum.ticked('bin bags');
    await dad.page.waitForTimeout(3500);
    await dad.ticked('bin bags', false);
    // Half-way through writing a recipe, too.
    await mum.tab('Recipes');
    await mum.button('+ New recipe').tap();
    await mum.page.locator('.editor .field input').first().fill('Nan\'s scones');
    await mum.button('Sign in again').tap();
    await mum.page.locator('.editor').waitFor();
    assert.equal(await mum.page.locator('.editor .field input').first().inputValue(), 'Nan\'s scones');
    assert.equal(signIns.length, 1);
    assert.equal(signIns[0].login_hint, 'mum@example.test');
    assert.equal(signIns[0].prompt, undefined);
    await dad.ticked('bin bags');
    assert.equal(await mum.button('Sign in again').count(), 0);
  },
  'opened in a second tab, the first one stops, and nothing ticked in either is lost': async () => {
    dadAgain = hands(await dad.context.newPage());
    await dadAgain.page.goto(HOME);
    await dadAgain.phase('Shopping');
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
    assert.equal(events.filter((e) => e.type === 'line.done').length, 3);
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
    await dad.phase('Shopping', { timeout: 3000 });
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
    await dad.phase('Shopping', SOON);
    await dad.ticked('string');
    await dad.tick('matches');
    await mum.ticked('matches');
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
