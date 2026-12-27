// Foods bought by number whose recipes measure them another way. Pure.
//
// Three jobs, all on the household's recipe file: correcting the amounts agreed
// on 27 Dec 2026 (corrections.js), offering any others like them, and asking
// how many to buy when a food measured until now is changed to a counted one.

import { findIngredient, useNote, parseMeasureQty, formatMeasureQty, measureToShoppingQty, MEASURE_ML, SHOPPING_UNITS } from './recipes-format.js';
import { countFor, TOO_MANY } from './units.js';
import { CORRECTIONS, SWAPS, TO_DECIDE } from './corrections.js';
import { IN_CUPS, NOT_RICE, IN_METHOD, MORE, SERVES } from './rice.js';
import { FROM_WIKI } from './wiki.js';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const isCounted = (source, name) => (findIngredient(source, name)?.shoppingUnit || 'qty') === 'qty' && !!findIngredient(source, name);
const measureOf = (l) => (l.displayUnit ? `${l.displayQty} ${l.displayUnit}` : null);

/** "1 TBsp" and "finely chopped" → "1 TBsp, finely chopped". */
export const usedAs = (measure, said) => [measure, said].map((x) => String(x ?? '').trim()).filter(Boolean).join(', ');

/** A line as `to` says: how many to buy, and in its note, what the cook uses of it. */
function rewrite(line, { name, quantity, unit = 'qty', used }) {
  const { displayQty, displayUnit, descriptor, section, ...rest } = line;
  const note = usedAs(used && `use ${used}`, descriptor);
  return { ...rest, ingredientName: name ?? line.ingredientName, quantity: String(quantity), unit,
    ...(section ? { section } : {}), ...(note ? { descriptor: note } : {}) };
}

/** A line of rice, in cups. */
function inCups(line, { cups, note }) {
  const { displayQty, displayUnit, descriptor, section, ...rest } = line;
  const said = usedAs(note, descriptor);
  return { ...rest, quantity: measureToShoppingQty(parseMeasureQty(cups), 'cup', line.ingredientName), unit: 'g', displayQty: cups, displayUnit: 'cup',
    ...(section ? { section } : {}), ...(said ? { descriptor: said } : {}) };
}

/** Does this line still hold the wrong amount, or what the earlier app left of it? */
function holds(line, was, used) {
  const qty = parseMeasureQty(line.quantity);
  const spoon = /(cup|TBsp|tsp)$/.test(used ?? '');
  if (qty === was && (!spoon || measureOf(line) === used)) return true;
  // Saving a recipe in the earlier app kept the "1" of "1 TBsp" as the number
  // to buy, and lost the rest.
  return spoon && !line.displayUnit && !line.descriptor && qty === parseMeasureQty(used.replace(/ \S+$/, ''));
}

/** Is this the line wiki.js means, as it was or as the first correction left it? */
function asWas(line, { was, used, left, cups, note }) {
  const said = String(line.descriptor ?? '');
  if (cups) return line.displayUnit ? line.displayUnit === 'cup' && line.displayQty === cups && said.startsWith(note) : parseMeasureQty(line.quantity) === was;
  return holds(line, was, used) || (!line.displayUnit && parseMeasureQty(line.quantity) === left && said.startsWith(`use ${used}`));
}

/** A line as the wiki has it, keeping whatever else its note says. */
function asWiki(line, { measure, said, ...to }, drop) {
  const { descriptor, ...rest } = line;
  const own = String(descriptor ?? '').replace(drop, '').replace(/^[,\s]+/, '');
  const clean = { ...rest, descriptor: usedAs(said, own) };
  if (!measure) return rewrite(clean, to);
  const [qty, unit] = measure;
  return { ...rewrite(clean, { ...to, quantity: 0 }), quantity: measureToShoppingQty(parseMeasureQty(qty), unit, to.name), displayQty: qty, displayUnit: unit };
}

/**
 * What correcting this file would do.
 *
 *   wiki     corrected wrongly, or about to be: what the recipe wiki says (wiki.js)
 *   ready    on the agreed list, and still holding the amount it was listed with
 *   decide   on the list, for someone who knows the dish to settle
 *   found    wrong in the same way, but not on the list
 *   reword   right, with a note that does not say it is what to use
 *   rice     rice in grams, to be in cups (rice.js)
 *   serves   how many it feeds put right, and the rice with it
 *   more     little rice for the number served: more is offered
 *   skipped  on the list, but changed since: left alone
 *   done     how many of the list are right already
 */
export function planCorrections(source) {
  const byId = new Map((source.recipes ?? []).map((r) => [r.id, r]));
  const seen = new Set();
  const out = { wiki: [], ready: [], decide: [], found: [], reword: [], rice: [], serves: [], more: [], skipped: [], done: 0 };
  const entry = (r, i, to, more = {}) => {
    const line = r.ingredients[i];
    seen.add(line);
    return { key: `${r.id}|${line.ingredientName}|${i}`, id: r.id, index: i, recipe: r.name, name: line.ingredientName,
      was: line.quantity, to, ...more };
  };

  for (const [id, name, was, used, buy] of CORRECTIONS) {
    const swap = buy === null ? SWAPS[name] : null;
    const to = swap ? { name: swap } : { quantity: buy, used };
    const r = byId.get(id);
    const lines = r?.ingredients ?? [];
    const i = lines.findIndex((l) => same(l.ingredientName, name) && holds(l, was, used));
    if (i >= 0) { out.ready.push(entry(r, i, to)); continue; }
    if (lines.some((l) => (swap ? same(l.ingredientName, swap)
      : same(l.ingredientName, name) && !l.displayUnit && useNote(String(l.descriptor ?? '')).startsWith(`use ${used}`)))) { out.done++; continue; }
    const other = lines.find((l) => same(l.ingredientName, name));
    if (other) seen.add(other);
    out.skipped.push({ id, recipe: r?.name ?? id, name,
      why: !r ? 'the recipe has gone' : other ? `it says ${measureOf(other) ?? other.quantity} now` : 'it is not in the recipe now' });
  }
  for (const w of FROM_WIKI) {
    const r = byId.get(w.recipe);
    const i = (r?.ingredients ?? []).findIndex((l) => same(l.ingredientName, w.name) && asWas(l, w));
    if (i < 0) continue;
    const l = r.ingredients[i];
    out.wiki.push(entry(r, i, w.to, { was: measureOf(l) ?? l.quantity, drop: w.note ?? `use ${w.used}` }));
  }
  for (const { recipe, name, was, to, why } of TO_DECIDE) {
    const r = byId.get(recipe);
    const i = (r?.ingredients ?? []).findIndex((l) => same(l.ingredientName, name) && holds(l, was, null));
    if (i >= 0) out.decide.push(entry(r, i, to, { why }));
  }
  const riceIn = (id, test) => {
    const r = byId.get(id);
    return [r, (r?.ingredients ?? []).findIndex(test)];
  };
  const grams = (name, was) => (l) => same(l.ingredientName, name) && !l.displayUnit && parseMeasureQty(l.quantity) === was;
  for (const [id, name, was, cups, note] of IN_CUPS) {
    const [r, i] = riceIn(id, grams(name, was));
    if (i >= 0) out.rice.push(entry(r, i, { cups, note }, { was: `${was} g` }));
  }
  for (const { recipe, name, was, to } of NOT_RICE) {
    const [r, i] = riceIn(recipe, grams(name, was));
    if (i >= 0) out.rice.push(entry(r, i, to, { was: `${was} g` }));
  }
  for (const [id, from, to, cups, had] of SERVES) {
    const [r, i] = riceIn(id, (l) => /^rice: /i.test(l.ingredientName));
    if (i < 0 || Number(r.servings) !== from) continue;
    // Rice somebody has set themselves is theirs.
    const l = r.ingredients[i];
    const listed = IN_CUPS.find(([x]) => x === id);
    const known = l.displayUnit === 'cup' ? had.includes(l.displayQty) : grams(listed[1], listed[2])(l);
    const e = entry(r, i, { servings: to, ...(known && { cups }) }, { was: from, name: '' });
    out.serves.push({ ...e, key: `${e.key}|serves` });
  }
  for (const [id, cups, better] of MORE) {
    const listed = IN_CUPS.find(([x]) => x === id);
    const [r, i] = riceIn(id, (l) => /^rice: /i.test(l.ingredientName)
      && ((l.displayUnit === 'cup' && l.displayQty === cups) || (listed && grams(listed[1], listed[2])(l))));
    if (i >= 0) {
      const e = entry(r, i, { cups: better }, { was: `${cups} cup`, why: `Serves ${r.servings}, at ¼ cup uncooked each.` });
      out.more.push({ ...e, key: `${e.key}|more` });
    }
  }
  for (const r of byId.values()) {
    (r.ingredients ?? []).forEach((l, i) => {
      if (seen.has(l) || !isCounted(source, l.ingredientName)) return;
      const note = useNote(l.descriptor ?? '');
      if (!l.displayUnit && note !== (l.descriptor ?? '')) out.reword.push(entry(r, i, { note }));
      const qty = parseMeasureQty(l.quantity);
      if (l.displayUnit && qty > 1) {
        const ml = parseMeasureQty(l.displayQty) * (MEASURE_ML[l.displayUnit] ?? 0);
        out.found.push(entry(r, i, { quantity: countFor(l.ingredientName, { ml }), used: measureOf(l) }));
      } else if (!l.displayUnit && qty >= TOO_MANY) {
        out.found.push(entry(r, i, { quantity: countFor(l.ingredientName, { g: qty }), used: `${formatMeasureQty(qty)} g` }));
      }
    });
  }
  return out;
}

/** How many lines these touch: one can be put in cups and given more. */
export const linesIn = (entries) => new Set(entries.map((e) => `${e.id}|${e.index}`)).size;

/** What a correction does, in words: "20 → 1, use 1 TBsp". */
export function correctionText({ was, to }) {
  if (to.measure) return `${was} → ${to.measure.join(' ')} of ${to.name}`;
  if (to.servings) return `serves ${was} → ${to.servings}${to.cups ? `, with ${to.cups} cup of rice` : ''}`;
  if (to.cups) return `${was} → ${to.cups} cup${to.note ? `, ${to.note}` : ''}`;
  if (to.note) return `note becomes “${to.note}”`;
  if (to.name && to.quantity === undefined) return `becomes ${to.name}`;
  const amount = `${to.quantity}${to.unit && to.unit !== 'qty' ? ` ${to.unit}` : ''}`;
  return `${was} → ${amount}${to.name ? ` of ${to.name}` : ''}${to.used ? `, use ${to.used}` : ''}${to.said ? `, ${to.said}` : ''}`;
}

/**
 * Correct the file: everything from the `wiki`, `ready` or to `reword`, and those of the others chosen by key.
 * Worked out from the file as given, so what somebody changed a moment ago is
 * judged as it is now.
 */
export function applyCorrections(source, chosen = []) {
  const plan = planCorrections(source);
  const keys = new Set(chosen);
  // More rice after rice in cups: the same line can be in both.
  const jobs = [...plan.wiki, ...plan.ready, ...plan.reword, ...plan.rice, ...plan.serves, ...[...plan.decide, ...plan.found, ...plan.more].filter((e) => keys.has(e.key))];
  if (!jobs.length) return { source, unchanged: true, changed: 0, skipped: plan.skipped };
  const next = structuredClone(source);
  const recipes = new Map(next.recipes.map((r) => [r.id, r]));
  for (const { id, index, to, drop } of jobs) {
    const lines = recipes.get(id).ingredients;
    if (to.servings) recipes.get(id).servings = to.servings;
    if (to.servings && !to.cups) continue;
    if (to.name && !findIngredient(next, to.name)) {
      const top = Math.max(0, ...next.ingredients.map((i) => Number(i.id)).filter(Number.isFinite));
      next.ingredients.push({ id: top + 1, name: to.name, shoppingUnit: to.unit, aisle: to.aisle ?? 'Uncategorised', shoppingCategory: to.category ?? 'Other' });
    }
    if (to.cups && IN_METHOD[id]) {
      const r = recipes.get(id);
      r.method = r.method.map((step) => step.replace(...IN_METHOD[id]));
    }
    lines[index] = drop ? asWiki(lines[index], to, drop)
      : to.cups ? inCups(lines[index], to)
      : to.said ? { ...rewrite({ ...lines[index], descriptor: usedAs(to.said, lines[index].descriptor) }, to) }
      : to.note ? { ...lines[index], descriptor: to.note }
      : to.quantity === undefined
      // The same amount of the same thing, under the name it is bought by.
      ? { ...lines[index], ingredientName: to.name, unit: findIngredient(next, to.name).shoppingUnit }
      : rewrite(lines[index], to);
  }
  return { source: next, changed: linesIn(jobs), skipped: plan.skipped };
}

// -- changing how a food is bought ----------------------------------------

/**
 * A food bought by weight or volume, about to be counted: each amount of it in
 * the file, which would otherwise be read as a number of them (20 mL as 20).
 * `suggest` is a starting point, not an answer.
 */
export function linesToCount(source, name) {
  const ing = findIngredient(source, name);
  const unit = ing?.shoppingUnit;
  if (unit !== 'g' && unit !== 'mL') return [];
  const count = (used, amount) => ({ used, suggest: countFor(ing.name, unit === 'g' ? { g: amount } : { ml: amount }) });
  const out = [];
  for (const r of source.recipes ?? []) {
    (r.ingredients ?? []).forEach((l, i) => {
      const qty = parseMeasureQty(l.quantity);
      if (!same(l.ingredientName, ing.name) || !(qty > 0)) return;
      out.push({ key: `${r.id}|${i}`, id: r.id, index: i, recipe: r.name, ...count(measureOf(l) ?? `${formatMeasureQty(qty)} ${unit}`, qty) });
    });
  }
  out.sort((a, b) => a.recipe.localeCompare(b.recipe));
  const map = source.settings?.stapleQty ?? {};
  const staple = Object.keys(map).find((k) => same(k, ing.name));
  const qty = staple && parseMeasureQty(String(map[staple]).replace(/[a-z\s]+$/i, ''));
  if (qty > 0 && (source.settings.staples ?? []).some((s) => same(s, ing.name))) {
    out.push({ key: 'staple', recipe: null, stapleKey: staple, ...count(`${map[staple]}${/[a-z]/i.test(map[staple]) ? '' : ` ${unit}`}`, qty) });
  }
  return out;
}

/** Count this food from now on, with the number to buy for each line, by key. */
export function setCounted(source, name, counts) {
  const lines = linesToCount(source, name);
  const ing = findIngredient(source, name);
  if (!ing) return { error: `"${name}" is not in the ingredient list any more.` };
  const numbers = new Map();
  for (const l of lines) {
    const where = l.recipe ?? 'every list';
    if (!(l.key in counts)) return { error: `${where} uses ${ing.name} too, since a moment ago. Choose "${SHOPPING_UNITS.find((u) => u.value === 'qty').label}" again to include it.` };
    const n = parseMeasureQty(counts[l.key]);
    if (!(n > 0)) return { error: `How many for ${where}? It needs a number, 1 or more.` };
    numbers.set(l, String(counts[l.key]).trim());
  }
  const next = structuredClone(source);
  findIngredient(next, name).shoppingUnit = 'qty';
  const recipes = new Map(next.recipes.map((r) => [r.id, r]));
  for (const [l, n] of numbers) {
    if (l.recipe === null) { next.settings.stapleQty[l.stapleKey] = parseMeasureQty(n); continue; }
    const at = recipes.get(l.id).ingredients;
    at[l.index] = rewrite(at[l.index], { quantity: n, used: l.used });
  }
  return { source: next, changed: lines.length };
}
