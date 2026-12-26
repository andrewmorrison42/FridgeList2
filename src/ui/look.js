// Light or dark. Light unless this phone is told otherwise in Setup: not taken
// from the phone's own setting, which may be dark for reasons of its own.

import { local } from '../data/persist.js';

const BAR = { light: '#ffffff', dark: '#15191c' };        // --paper in styles.css

export const look = {
  get dark() { return local.get('look') === 'dark'; },
  set dark(on) { local.set('look', on ? 'dark' : 'light'); look.apply(); },
  /** index.html has already done this for the page; the browser's own bar is done here. */
  apply() {
    const now = look.dark ? 'dark' : 'light';
    document.documentElement.dataset.look = now;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[now]);
  },
};
