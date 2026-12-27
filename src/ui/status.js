// The header: how much is left, how current this phone is, and who is shopping.
// Then finishing the shop. §8.2, §8.3, FR-SYNC-2, FR-SHOP-4.

import { h } from './dom.js';
import { personIn } from '../core/initials.js';
import { amountToBuy } from '../core/units.js';
import { groupForDisplay } from '../core/generate.js';
import { CATEGORIES } from '../core/recipes-format.js';
import { pageSign, signOf } from './sign.js';

const SLIDERS = '<svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M3 8h10M20.5 8H23M3 18h2.500M13 18h10"/><circle cx="16.800" cy="8" r="3.500"/><circle cx="9.200" cy="18" r="3.500"/></svg>';

/** Where the week is up to, and what is left to do in the shop. */
function phaseWords(app) {
  if (app.shop.phase !== 'open') return 'Planning';
  const left = app.outstanding().length;
  if (left > 0) return `Shopping, ${left} left`;
  const check = app.list().carryOver.length;
  return check > 0 ? `Shopping, ${check} to check` : 'Shopping, all got';
}

/** How current this phone is, in a few words, claiming no more than it knows. */
function syncWords(app, s) {
  // Nothing is shared at all, which "synced" would hide.
  if (!app.shared) return 'This phone only';
  if (s.selfStale) return app.sync.status().ageMs === null ? 'Not synced yet' : 'Not up to date';
  if (s.sending) return 'Sending';
  if (s.others.some((r) => r.stale)) return 'This phone is up to date';
  const ageMs = app.sync.status().ageMs;
  // A brief lag is fine and is stated; a confident-looking lie is the defect.
  if (ageMs > 20000) return `Up to date ${Math.round(ageMs / 1000)} seconds ago`;
  return s.others.length > 0 ? 'All phones up to date' : 'Up to date';
}

export function statusBar(app, { onAction }) {
  const s = app.staleness;
  const { id, phase } = app.shop;

  return h('header', { class: 'status' },
    h('div', { class: 'status-row' },
      h('div', { class: 'now' },
        h('span', { class: 'phase', title: id, dataset: { phase } }, phaseWords(app)),
        h('span', { class: 'sync' }, syncWords(app, s))),
      h('button', { class: `icon ${app.ui.tab === 'settings' ? 'on' : ''}`, 'aria-label': 'Setup', title: 'Setup',
        'aria-current': app.ui.tab === 'settings' ? 'page' : null,
        onClick: () => onAction('tab', 'settings'), html: SLIDERS }),
    ),

    app.signInNeeded
      ? h('div', { class: 'refusal' },
          h('p', {}, 'Microsoft has signed this phone out, as it does about once a day. '
            + 'Your ticks are kept on this phone. Sign in again to share them and see everyone else\'s.'),
          h('button', { class: 'primary', onClick: () => onAction('signIn') }, 'Sign in again'))
      : app.shared && s.warnText && h('div', { class: 'warn-text' }, s.warnText),
  );
}

/**
 * Who is shopping, and which letter is whose. At the top of the list, not in
 * the header: it is read once, and the space is for the list. A phone that has
 * gone quiet is named in the header's warning.
 */
export function roster(app) {
  const here = app.roster.filter((r) => !r.isSelf || app.named);     // the list asks a phone with no name for one
  if (here.length === 0) return null;
  const { letter } = app.ticks();
  return h('div', { class: 'roster', 'aria-label': 'Shopping now' }, here.map((r) => {
    const name = r.isSelf ? (app.named ? app.identity.nickname : null) : r.nickname === r.deviceId ? null : r.nickname;
    return h('span', { class: `who ${r.stale && !r.isSelf ? 'stale' : ''}` },
      h('b', { class: 'letter', 'aria-hidden': 'true' }, name ? letter.get(name) : '?'),
      h('span', {}, name ? personIn(name) : r.isSelf ? 'You' : 'No name yet'));
  }));
}

/**
 * A refusal that names its cause and offers the way out.
 *
 * FR-SHOP-4: the menu lock means an unfinished shop blocks next week's
 * planning. That failure is acceptable only while its remedy is immediately to
 * hand — a bare refusal would turn a loud failure into a stuck one.
 */
export function refusal(app, action, onAction) {
  const why = app.why(action);
  if (!why) return null;
  const close = why.remedyAction === 'closeShop';
  const back = close && app.can.canGoBack;
  // Outlined, not yellow: nothing is wrong. And the button is not the loudest
  // thing here, or someone looking up the menu ends the shop for everybody.
  return h('div', { class: 'notice' },
    h('p', {}, why.reason),
    h('p', { class: 'hint' }, back ? 'Nothing is ticked yet, so you can still go back and change it.' : why.remedy),
    app.ui.backError && h('p', { class: 'warn-text' }, app.ui.backError),
    h('div', { class: 'actions' },
      back && h('button', { onClick: () => onAction('unlock') }, 'Back to planning'),
      h('button', { onClick: () => onAction(close ? 'close' : 'lock') }, close ? 'Finish shopping' : 'Start shopping')),
  );
}

/** Shown before finishing: what nobody ticked, and who might not have synced. */
export function closeReport(app) {
  const outstanding = app.outstanding();
  // Under the signs, in the order of the shop, for whoever goes back.
  const bySection = (lines) => groupForDisplay(lines, { categoryOrder: CATEGORIES }).map((d) => {
    const [cls, label] = signOf(d);
    const rows = d.aisles.flatMap((a) => a.lines);
    return h('div', { class: cls },
      h('h2', { class: 'sign low' }, h('span', {}, label), h('span', { class: 'count' }, String(rows.length))),
      h('ul', {}, rows.map((l) => h('li', {}, h('span', { class: 'name grow' }, l.name), h('span', { class: 'qty' }, amountToBuy(l))))));
  });
  // Left over from a meal not cooked, and nobody has said if it is still there.
  // Not on the list, so nothing else will mention it. FR-MENU-7.
  const unchecked = app.list().carryOver;
  const twice = app.boughtTwice();
  const nameOf = new Map(app.list().lines.map((l) => [l.ingredientId, l.name]));
  const stale = app.roster.filter((r) => r.stale && !r.isSelf);
  const s = app.staleness;

  return h('div', { class: 'close-report' },
    pageSign('Finish shopping?'),

    outstanding.length === 0
      ? unchecked.length === 0 && h('p', { class: 'ok' }, 'Everything on the list is ticked.')
      : h('div', {},
          h('p', { class: 'ok' }, outstanding.length === 1 ? 'Nobody has ticked this:' : `Nobody has ticked these ${outstanding.length}:`),
          bySection(outstanding),
        ),

    unchecked.length > 0 && h('div', { class: 'unchecked' },
      h('p', { class: 'ok' }, `Nobody has said whether ${unchecked.length === 1 ? 'this is' : `these ${unchecked.length} are`} still at home:`),
      bySection(unchecked)),

    // Informational only (FR-SYNC-4.2): nothing to decide, but worth a look
    // in the trolleys before the receipt.
    twice.size > 0 && h('div', { class: 'caution twice-report' },
      h('p', {}, 'Ticked on more than one phone, so you may have two:'),
      [...twice].map(([ing, who]) => h('p', {}, `${nameOf.get(ing) ?? ing}: ${who.map((w) => (w === 'you' ? w : personIn(w))).join(' and ')}`)),
    ),

    // Informed override, never a silent one, and never a hard block a flat
    // battery can strand you behind.
    stale.length > 0 && h('p', { class: 'warn-text' },
      `${stale.map((r) => `${personIn(r.nickname)}'s phone has not been heard from for ${Math.max(1, Math.round(r.ageMs / 60000))} min`).join('. ')}. It may have ticks that are not here yet.`),

    app.shared && s.selfStale && h('p', { class: 'warn-text' },
      'This phone is not up to date, so this may be wrong.'),
  );
}
