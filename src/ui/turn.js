// One tab at a time.
//
// Every tab of the app on a phone is the same device: one id, one file in the
// folder, replaced whole at each upload. Two at work at once would hand out the
// same event ids and overwrite each other's file, and ticks would be lost. So
// the tab opened last has the turn, and any other stops and says so. This is
// ordinary use, not a corner case: on an iPhone each tap of the Home Screen
// icon can open another tab.

const LET_GO_MS = 500;           // how long the other tab gets to finish
const GIVE_UP_MS = 1500;         // never keep someone out of their own list

/**
 * Take the turn. Resolves once this tab has it.
 *
 * @param {() => Promise<void>} onLost  another tab has taken it. Stop at once;
 *   the promise settles when everything is saved, and only then is the turn let
 *   go. A tab the phone has put to sleep cannot answer, so its turn is taken
 *   from it, and it finds out when it wakes.
 */
export async function takeTurn({ onLost, name = 'fridgelist' }) {
  const locks = globalThis.navigator?.locks;
  if (!locks?.request || typeof BroadcastChannel !== 'function') return;

  const channel = new BroadcastChannel(name);
  let have = false;
  let over = false;
  let letGo;
  const untilOver = new Promise((resolve) => { letGo = resolve; });
  const lose = async () => {
    if (over) return;
    over = true;
    channel.close();
    try { await onLost(); } finally { letGo(); }
  };
  const ask = (options) => new Promise((granted, refused) => {
    locks.request(name, options, () => { have = true; granted(); return untilOver; })
      .catch((err) => (have ? lose() : refused(err)));
  });

  channel.postMessage('taking over');
  channel.onmessage = () => { if (have) lose(); };
  const patience = new AbortController();
  const timer = setTimeout(() => patience.abort(), LET_GO_MS);
  try {
    await ask({ signal: patience.signal });
  } catch {
    await Promise.race([ask({ steal: true }).catch(() => {}), new Promise((r) => setTimeout(r, GIVE_UP_MS))]);
  } finally {
    clearTimeout(timer);
  }
}
