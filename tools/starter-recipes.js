// Makes data/starter-recipes.json, the recipe book a new household starts with,
// from a household's own recipe file:
//
//   node tools/starter-recipes.js <recipes-data.json> [out.json]
//
// The corrections agreed on are made first. Recipes that say they come from a
// book, a website or somebody else are left out, because they are not ours to
// hand on; so is what only meant something to this household.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { correctAll, planAgreed, lineFrom } from '../src/core/agreed.js';
import { CHANGES } from '../src/core/agreed-data.js';

// A page reference, a book's name, or an address.
const SAYS_SO = /\b(?:how to cook|cook now)\b.*\d|family cook ?book|cookbook|\bpg\.? ?\d|[–-] ?p ?\d{2,}|\(page \d+\)|https?:|www\./i;
// Named after where they came from, or in its maker's words.
const SOMEONE_ELSES = new Set(['jamie-oliver-kedgerie', 'kfc-secret-recipe', 'lactose-free-baked-cheesecake', 'honey-joys']);

// No note of it in the book, but the method was found word for word on the web.
const FOUND = {
  'ultimate-meatloaf': 'amazingribs.com',
  'smoked-pulled-beef': 'amazingribs.com',
  'meatballs-and-sauce': 'recipetineats.com',
  'garlic-butter-chicken-thighs': 'thekitchn.com',
  'baked-vegie-samosas': 'jamieoliver.com',
  'comforting-sausage-bake': 'jamieoliver.com',
  'massaman-curry': 'jamieoliver.com',
  'beef-pot-roast': 'taste.com.au',
  'golden-syrup-anzac-cheesecake': 'delicious.com.au',
  'slow-cooker-sticky-cashew-nut-chicken': 'taste.com.au',
  'italian-chocolate-cake': 'chelseawinter.co.nz',
  'roasted-cauliflower-curry': 'mccormick.com.au',
  'ham-and-sweet-potato-frittata': 'wellplated.com',
  'baba-ganoush-roasted-eggplant-dip': 'cookeatshare.com',
  'crispy-honey-chilli-beef': "Marion's Kitchen",
};
// Listed twice: the one kept is the fuller, or the first.
const TWICE = new Set(['mexican-beef-risotto-2', 'pan-fried-pork-and-water-chestnut-dumplings-2', 'caramelised-onion-marmalade']);
export const isNoted = (r) => !!r.sourceUrl || SOMEONE_ELSES.has(r.id) || r.id in FOUND
  || [r.name, r.notes, ...(r.method ?? [])].some((t) => SAYS_SO.test(String(t ?? '')));

/**
 * An older copy of the book still says "8 g" of lamb for eight chops, where the
 * household's own had been put right before the corrections were agreed. Those
 * lines are brought to what was agreed about, so that they are corrected too.
 */
function caughtUp(source) {
  const book = structuredClone(source);
  for (const { id, name } of planAgreed(source).skipped) {
    const lines = book.recipes.find((r) => r.id === id).ingredients;
    const [was, ...more] = (CHANGES[id] ?? []).filter((c) => c.was?.[0] === name).map((c) => c.was);
    const at = lines.findIndex((l) => l.ingredientName === name);
    if (was && !more.length && at >= 0) lines[at] = lineFrom(book, was, lines[at].section);
  }
  return book;
}

export function starterFrom(source) {
  const book = correctAll(caughtUp(source)).source;
  const recipes = book.recipes.filter((r) => !isNoted(r) && !TWICE.has(r.id))
    .map(({ legacyDocLink, source: from, lastCooked, lastPlanned, ...r }) => ({ ...r, notes: /^To revisit:/.test(r.notes ?? '') ? '' : r.notes ?? '' }));
  const { meta, ...rest } = book;
  return { ...rest, recipes, meta: { version: meta?.version, generatedFrom: 'The recipes of the household that made this app. See README.md.' } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , from, to = 'data/starter-recipes.json'] = process.argv;
  const source = JSON.parse(readFileSync(from, 'utf8'));
  const out = starterFrom(source);
  writeFileSync(to, `${JSON.stringify(out, null, 1)}\n`);
  console.log(`${out.recipes.length} recipes of ${source.recipes.length}`);
}
