// What the household decided about its recipes, done to its recipe file. Pure.
//
// agreed-data.js says what each line is now and what it becomes. A line is
// changed only while it is still exactly what was agreed about, so one somebody
// has edited since is left alone. Once done the file says so, in its settings:
// without that, taking brandy back out of the cake would have it offered again.

import { findIngredient, parseMeasureQty, measureToShoppingQty, MEASURE_ML } from './recipes-format.js';
import { applyCorrections } from './counted.js';
import { DECIDED, NEW_FOODS, CHANGES, DECIDED_LATER, LATER, METHODS, NEW_RECIPES } from './agreed-data.js';

const unitOf = (source, name) => findIngredient(source, name)?.shoppingUnit || 'qty';
const ROUNDS = [
  { on: DECIDED, changes: CHANGES, foods: NEW_FOODS, recipes: NEW_RECIPES },
  { on: DECIDED_LATER, changes: LATER, foods: [], recipes: [] },
];
const roundsLeft = (source) => ROUNDS.filter(({ on }) => !(source.settings?.agreed ?? []).includes(on));

function amountOf(source, line) {
  if (line.displayUnit) return `${line.displayQty} ${line.displayUnit}`;
  const unit = line.unit || unitOf(source, line.ingredientName);
  return `${line.quantity}${unit === 'qty' ? '' : ` ${unit}`}`;
}

/** Is this line of the file the one agreed about, note and all? */
const isLine = (source, line, [name, amount, note = '', weight]) => line.ingredientName === name
  && amountOf(source, line) === amount && (line.descriptor ?? '') === note
  && (weight === undefined || Number(line.quantity) === weight);

/** A line for the file, from how it is written in agreed-data.js. */
export function lineFrom(source, [name, amount, note, weight], section) {
  const extra = { ...(section ? { section } : {}), ...(note ? { descriptor: note } : {}) };
  const [, qty, unit] = /^(.*?)(?: ([a-zA-Z]+))?$/.exec(amount);
  if (!MEASURE_ML[unit]) return { ingredientName: name, quantity: qty, unit: unit ?? 'qty', ...extra };
  return { ingredientName: name, quantity: weight ?? measureToShoppingQty(parseMeasureQty(qty), unit, name),
    unit: unitOf(source, name), displayQty: qty, displayUnit: unit, ...extra };
}

const said = ([name, amount, note]) => `${name} ${amount}${note ? ` (${note})` : ''}`;

/** What a change does, in words. */
function textOf(c) {
  if (c.serves) return `serves ${c.serves[0]} → ${c.serves[1]}`;
  if (c.page) return `goes with the wiki page “${c.page[1]}”`;
  if (c.note) return `gets a note: ${c.note}`;
  if (c.method) return 'gets its own method, in place of another recipe’s';
  if (!c.was) return `${said(c.now)} added`;
  if (!c.now) return `${said(c.was)} taken out`;
  const [name, amount, note = '', weight] = c.now;
  if (c.nth) return `the second ${said(c.was)} → ${amount}${note ? ` (${note})` : ''}`;
  if (name !== c.was[0]) return `${said(c.was)} → ${said(c.now)}`;
  if (amount !== c.was[1]) return `${said(c.was)} → ${amount}${note ? ` (${note})` : ''}`;
  if (weight !== undefined) return `${name} ${amount} buys ${weight} g`;
  return `${name} ${amount}: note becomes “${note}”`;
}

/**
 * Do it, or with `source` a copy, find out what doing it would do.
 * `made` is one entry a change; `skipped` those whose line is not as it was.
 */
function change(source) {
  const all = roundsLeft(source).map((round) => changeIn(source, round));
  return { made: all.flatMap((x) => x.made), skipped: all.flatMap((x) => x.skipped) };
}

function changeIn(source, { on, changes, foods, recipes }) {
  const made = [];
  const skipped = [];
  const byId = new Map((source.recipes ?? []).map((r) => [r.id, r]));
  const known = Object.keys(changes).filter((id) => byId.has(id));
  if (!known.length) return { made, skipped };
  for (const food of foods) {
    if (findIngredient(source, food.name)) continue;
    const top = Math.max(0, ...source.ingredients.map((i) => Number(i.id)).filter(Number.isFinite));
    source.ingredients.push({ id: top + 1, ...food });
  }
  for (const id of known) {
    const r = byId.get(id);
    const lines = r.ingredients ?? (r.ingredients = []);
    for (const c of changes[id]) {
      const done = () => made.push({ id, recipe: r.name, text: textOf(c) });
      const miss = (why) => skipped.push({ id, recipe: r.name, name: (c.now ?? c.was)?.[0] ?? 'the recipe', why });
      if (c.serves) {
        if (Number(r.servings) === c.serves[0]) { r.servings = c.serves[1]; done(); }
        else if (Number(r.servings) !== c.serves[1]) miss(`it serves ${r.servings} now`);
      } else if (c.page) {
        if ((r.wikiTitle ?? null) === c.page[0]) { r.wikiTitle = c.page[1]; done(); }
      } else if (c.note) {
        if (!String(r.notes ?? '').includes(c.note)) { r.notes = [r.notes, c.note].filter(Boolean).join('\n'); done(); }
      } else if (c.method) {
        if (r.method?.[0] === c.method) { r.method = [...METHODS[id]]; done(); }
        else if (r.method?.[0] !== METHODS[id][0]) miss('its method has changed');
      } else if (c.now && lines.some((l) => isLine(source, l, c.now))) {
        // Right already.
      } else if (!c.was) {
        const at = Math.min(c.at, lines.length);
        lines.splice(at, 0, lineFrom(source, c.now, c.section ?? lines[at - 1]?.section));
        done();
      } else {
        const i = lines.map((l, at) => (isLine(source, l, c.was) ? at : -1)).filter((at) => at >= 0)[c.nth ?? 0];
        if (i !== undefined) {
          lines.splice(i, 1, ...(c.now ? [lineFrom(source, c.now, lines[i].section)] : []));
          done();
        } else if (c.now) {
          const other = lines.find((l) => l.ingredientName === c.was[0]);
          miss(other ? `it says ${amountOf(source, other)} now` : 'it is not in the recipe now');
        }
      }
    }
  }
  for (const { beside, recipe, lines, method } of recipes) {
    if (!byId.has(beside) || byId.has(recipe.id)) continue;
    source.recipes.push({ ...recipe, ingredients: lines.map((l) => lineFrom(source, l)), method: [...method] });
    made.push({ id: recipe.id, recipe: recipe.name, text: 'a new recipe, from the wiki page it shares' });
  }
  if (made.length) source.settings = { ...source.settings, agreed: [...(source.settings?.agreed ?? []), on] };
  return { made, skipped };
}

/** What is still to do of what was decided: none once it has been done. */
export function planAgreed(source) {
  if (!roundsLeft(source).length) return { made: [], skipped: [] };
  // After the earlier corrections, which it was agreed on top of.
  return change(structuredClone(applyCorrections(source).source));
}

/** Everything Setup's button does: the earlier corrections, those of the rest chosen by key, then what was decided. */
export function correctAll(source, chosen = []) {
  const first = applyCorrections(source, chosen);
  if (!roundsLeft(source).length) return first;
  const next = first.unchanged ? structuredClone(source) : first.source;
  const { made, skipped } = change(next);
  if (!made.length) return first;
  return { source: next, changed: first.changed + made.length, skipped: [...first.skipped, ...skipped] };
}
