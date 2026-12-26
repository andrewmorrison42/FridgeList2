// The app in a real browser: one week, start to finish, at phone size.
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

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await context.newPage();
page.setDefaultTimeout(10000);
const errors = [];
page.on('pageerror', (err) => errors.push(err.message));

const button = (name) => page.getByRole('button', { name, exact: true });
const tab = (name) => page.locator('nav').getByRole('button', { name, exact: true }).tap();
const phase = (name) => page.locator('.phase', { hasText: name }).waitFor();
const MEAL = 'Mushroom Risotto';
const planMeal = async () => {
  await tab('Plan');
  await page.getByPlaceholder('Search recipes').fill(MEAL);
  await page.locator('.picker li', { hasText: MEAL }).first().getByRole('button', { name: 'Add' }).tap();
};
const mealOnList = () => page.locator('main', { hasText: MEAL }).waitFor();

const steps = {
  'opens': async () => {
    await page.goto(`http://localhost:${server.address().port}/`);
    await phase('Planning');
  },
  'a meal and a Wait List item reach the shopping list': async () => {
    await planMeal();
    await tab('Wait');
    await page.getByPlaceholder('Add something running low').fill('birthday candles');
    await button('Add as typed').tap();
    await tab('List');
    await mealOnList();
    await page.getByText('birthday candles').first().waitFor();
  },
  'the shop can be finished with the Wait List item ticked': async () => {
    await button('Menu is settled').tap();
    await phase('Shopping');
    await page.locator('label, li', { hasText: 'birthday candles' }).locator('input[type=checkbox]').first().tap();
    await button('Shopping is completed').tap();
    await button('Finish anyway').tap();
    await phase('Planning');
    await tab('Wait');
    await page.getByText('Nothing waiting.').waitFor();
  },
  'a meal that has been cooked can be planned again': async () => {
    await tab('Plan');
    await button('Cooked').tap();
    await page.locator('.sel.cooked').waitFor();
    await planMeal();
    await page.locator('.sel.planned').waitFor();
    await tab('List');
    await mealOnList();
  },
  'opens with no signal, with everything still there': async () => {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();                       // now served through the service worker
    await phase('Planning');
    await context.setOffline(true);
    server.closeAllConnections();
    await page.reload();
    await phase('Planning');
    await mealOnList();
  },
};

let failed = false;
for (const [name, step] of Object.entries(steps)) {
  try {
    await step();
    assert.deepEqual(errors, []);
    console.log(`✓ ${name}`);
  } catch (err) {
    failed = true;
    console.error(`✗ ${name}\n${err.message}`);
    if (errors.length) console.error('Errors on the page:', errors);
    break;
  }
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
