// The signs: one for each section of the shop, and one at the top of each screen.
// What they look like, and why colour is kept for them, is in styles.css.

import { h } from './dom.js';

// The sections of the shop: the word on the sign, and the colour that means it
// everywhere in the app (styles.css).
const SECTION = {
  'Fruit and Vegetables': ['produce', 'Fruit and veg'], Meat: ['meat', 'Meat'], Cold: ['cold', 'Cold'],
  Pantry: ['pantry', 'Pantry'], Toiletries: ['toiletries', 'Toiletries'],
};
export const sectionOf = (category) => SECTION[category] ?? ['other', category || 'Other'];

/** A small sign for where something belongs, on screens other than the list. */
export function sectionChip(category) {
  if (!category || category === 'Other') return null;
  const [cls, label] = sectionOf(category);
  return h('span', { class: `chip-sign ${cls}` }, label);
}

/** The sign at the top of a screen. */
export const pageSign = (title, count = null) =>
  h('h1', { class: 'sign page' }, h('span', {}, title), count !== null && h('span', { class: 'count' }, count));

/** The sign over a section of the list as grouped for display: its class, and its words. */
export function signOf(d) {
  const [cls, label] = sectionOf(d.category);
  // Things typed on to the Wait list have no section of their own.
  return [cls, d.category === 'Other' && d.aisles.every((a) => a.aisle === 'Wait list') ? 'Wait list' : label];
}
