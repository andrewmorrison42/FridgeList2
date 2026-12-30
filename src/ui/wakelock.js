// Keep the screen on while a recipe is open or a shop is under way.
//
// A per-device choice (it is about this phone's battery, not the household's
// data). A phone can drop the lock or refuse it, without saying why, so it is
// asked for again when dropped, when the page comes back, and on any tap.

import { local } from '../data/persist.js';

export function createWakeLock() {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  let lock = null;
  let pending = null;
  let active = false;

  function take() {
    if (lock?.released) lock = null;                 // dropped without telling us
    if (!supported || lock || pending) return;       // one request at a time
    pending = navigator.wakeLock.request('screen')
      .then((l) => {
        lock = l;
        lock.addEventListener('release', () => {
          if (lock !== l) return;                    // we let it go
          lock = null;
          setTimeout(again, 1000);
        });
        if (!(active && self.wanted)) drop();         // not wanted any more by the time it came
      })
      .catch(() => { lock = null; })                 // refused (low battery, not visible): stay dimmable
      .finally(() => { pending = null; });
  }
  function again() {
    if (document.visibilityState === 'visible' && active && self.wanted) take();
  }
  function drop() { const l = lock; lock = null; l?.release().catch(() => {}); }

  if (supported) {
    document.addEventListener('visibilitychange', again);
    window.addEventListener('pageshow', again);
    window.addEventListener('focus', again);
    document.addEventListener('click', again, true);
  }

  const self = {
    supported,
    get wanted() { return local.get('keepAwake', false); },
    set wanted(on) { local.set('keepAwake', !!on); self.apply(active); },
    /** Called on every render: is a recipe on screen right now? */
    apply(recipeOpen) {
      active = recipeOpen;
      if (active && self.wanted) take(); else drop();
    },
  };
  return self;
}
