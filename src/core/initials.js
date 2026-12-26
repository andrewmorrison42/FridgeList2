// The letter that stands for each person on the shopping list: who ticked what,
// at a glance, in a box the size of a fingertip.

// "Dad's phone" is Dad. These words say what the thing is, not whose it is.
const DEVICE_WORDS = /^(the|my|phone|iphone|ipad|android|mobile|tablet|laptop|computer|pc|mac)$/i;

/** The person in a device's name: "Dad's phone" → "Dad", "Greta iPhone" → "Greta". */
export function personIn(name) {
  const words = String(name ?? '').trim().split(/\s+/);
  const theirs = words.filter((w) => !DEVICE_WORDS.test(w)).map((w) => w.replace(/['’]s$/i, ''));
  return (theirs.join(' ') || words.join(' ')).trim();
}

/**
 * One label for each name, the same on every phone that knows the same names.
 *
 * The first letter, for most families. Where two people share it, both get
 * their first two letters that tell them apart — "An" and "Ab" — because "A"
 * for one of them would be read as either.
 *
 * @param {Iterable<string>} names
 * @returns {Map<string, string>} name → label
 */
export function initialsFor(names) {
  const people = [...new Set(names)].filter(Boolean).sort();
  const letters = (name) => [...personIn(name).replace(/[^\p{L}\p{N}]/gu, '')];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  const out = new Map();
  for (const name of people) {
    const mine = letters(name);
    const same = people.filter((p) => p !== name && cap(letters(p)[0] ?? '') === cap(mine[0] ?? ''));
    if (same.length === 0) { out.set(name, cap(mine[0] ?? '?')); continue; }
    // The first later letter where this one differs from everybody sharing the initial.
    const at = mine.findIndex((c, i) => i > 0 && same.every((p) => letters(p)[i]?.toLowerCase() !== c.toLowerCase()));
    const label = at > 0 ? cap(mine[0] + mine[at]) : null;
    out.set(name, label ?? `${cap(mine[0] ?? '?')}${people.filter((p) => p === name || same.includes(p)).indexOf(name) + 1}`);
  }
  return out;
}
