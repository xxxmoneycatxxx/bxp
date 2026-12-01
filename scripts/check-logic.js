/* Ball x Pit Evolution Helper -- display-layer logic gate (npm run check:logic).
   Runs www/data.js + www/i18n.js + www/app.js inside a vm with a Vue stub and drives the
   real computed / methods directly, so a regression in the visibility plumbing fails a
   check instead of a manual click-through. No browser, no dependencies.

   Keep every printed string ASCII: PowerShell 5.1 decodes a child process' UTF-8 stdout
   as GBK, which turns CJK output into mojibake (same root cause as the .ps1 BOM gotcha).

   Exit code: 0 = all assertions held, 1 = a contract broke. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const webDir = process.argv[2] || path.join(__dirname, '..', 'www');
const read = (f) => fs.readFileSync(path.join(webDir, f), 'utf8');

// --- minimal browser surface -------------------------------------------------
// NOTE: navigator deliberately has no serviceWorker, so app.js's SW registration
// block stays out of the way instead of trying to fetch('sw.js').
const store = {};
const storage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
};
let options = null;
const win = {};
const ctx = {
    console,
    window: win,
    document: { addEventListener() {}, title: '', documentElement: {} },
    navigator: { language: 'en' },
    localStorage: storage,
    location: { protocol: 'http:', hostname: 'check', hash: '', pathname: '/index.html', search: '' },
    history: { replaceState() {} },
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    confirm: () => true,
    prompt: () => '',
    setTimeout, clearTimeout,
    Vue: { createApp(o) { options = o; return { mount() {}, use() {}, component() {}, directive() {}, config: {} }; } },
};
win.window = win;
vm.createContext(ctx);
for (const f of ['data.js', 'i18n.js', 'app.js']) vm.runInContext(read(f), ctx, { filename: f });
if (!options) { console.log('[FAIL] app.js did not call Vue.createApp(options) -- shape changed?'); process.exit(1); }

// A component instance without reactivity: computed -> getters, methods -> bound fns.
function inst() {
    const self = options.data();
    for (const [k, fn] of Object.entries(options.computed)) Object.defineProperty(self, k, { get: fn.bind(self), configurable: true });
    for (const [k, fn] of Object.entries(options.methods)) self[k] = fn.bind(self);
    return self;
}
const has = (list, id) => list.some((i) => i.id === id);

let pass = 0;
let failed = 0;
function ok(cond, label) {
    if (cond) { pass++; console.log('PASS ' + label); }
    else { failed++; console.log('[FAIL] ' + label); }
}

// --- A. the mechanism must be invisible while nothing is marked (today's state) --
let a = inst();
ok(a.hasDlcContent === false, 'A1 header toggle stays hidden while no entry carries dlc');
ok(a.filteredBalls.length === win.baseBalls.length, 'A2 base lists are untouched by the filter');
ok(a.filteredLibraryBalls.length === win.evoBalls.length, 'A3 library lists are untouched by the filter');
ok(store['bxp_dlc'] === undefined, 'A4 loading the app writes no preference');

// --- B. inject marked entries (a fake base ball, a fake evolution of real inputs,
//        and a fake character) and assert the display layer honours the toggle ----
win.baseBalls.push({ id: 'Probe Beast', dlc: 'Risen Ballbylon', zh: 'Probe', desc: 'probe', img: 'Beast.png' });
win.evoBalls.push({ id: 'Probe Evo', dlc: 'Risen Ballbylon', zh: 'Probe Evo', desc: 'probe evo', img: 'Beast.png', fx: [], req: [['Bleed', 'Vampire']] });
win.characters.push({ name: 'Probe Sentinel', zh: 'Probe', img: 'Probe.png', dlc: 'Risen Ballbylon' });
const nBase = win.baseBalls.length - 1;

a = inst();
ok(a.hasDlcContent === true, 'B1 toggle appears once data marks something');
ok(!has(a.filteredBalls, 'Probe Beast'), 'B2 hidden DLC base item is out of the selection grid');
ok(!has(a.filteredLibraryBalls, 'Probe Evo'), 'B3 hidden DLC evolution is out of the target library');
ok(win.baseBalls.length === nBase + 1 && a.filteredBalls.length === nBase, 'B4 source array is never mutated, only the view');
ok(a.findItem('Probe Beast').dlc === 'Risen Ballbylon', 'B5 findItem still resolves hidden ids (save slots, share links, recipe icons)');
ok(a.visibleCharacters.length === win.characters.length - 1, 'B6 character modal honours the toggle');

a = inst();
a.searchQuery = 'probe beast';
ok(a.filteredBalls.length === 0, 'B7 search cannot be used around the toggle');
a.showDlc = true;
ok(a.filteredBalls.length === 1, 'B8 the same search hits it once the toggle is on');

function suggestsProbe(showDlc) {
    const s = inst();
    s.showDlc = showDlc;
    s.myWeapons = [{ id: 'Bleed' }, { id: 'Vampire' }, null, null];
    s.targetedIds = ['Probe Evo'];
    // has() matches on .id, so hand it the evo objects -- mapping to ids here would make
    // every lookup silently false and turn the negative case below into a vacuous pass.
    return has(s.sortedSuggestions.map((x) => x.evo), 'Probe Evo');
}
ok(suggestsProbe(false) === false, 'B9 hidden DLC evolution leaves the suggestion column');
ok(suggestsProbe(true) === true, 'B10 same target returns when DLC content is shown');

a = inst();
ok(!a.usedIn('Bleed').some((e) => e.id === 'Probe Evo'), 'B11 "builds into" preview hides the DLC child');
a.showDlc = true;
ok(a.usedIn('Bleed').some((e) => e.id === 'Probe Evo'), 'B12 and lists it when enabled');

// --- C. preference storage contract (red line: never inside the save blob) --------
a = inst();
a.toggleDlc();
ok(store['bxp_dlc'] === '1', 'C1 explicit toggle persists under bxp_dlc');
ok(store['ballxpit_vue_v1'] === undefined, 'C2 the save blob key stays untouched');
a.toggleDlc();
ok(store['bxp_dlc'] === '0', 'C3 toggling back stores 0, it does not delete the key');

store['bxp_dlc'] = '0';
a = inst();
ok(a.showDlc === false, 'C4 stored preference is read back on boot');
a.myWeapons = [{ id: 'Probe Beast' }, null, null, null];
a.revealDlcIfNeeded();
ok(a.showDlc === true, 'C5 a build owning DLC entries reveals them');
ok(store['bxp_dlc'] === '0', 'C6 that reveal is session-only and does not overwrite the choice');

a = inst();
a.myWeapons = [{ id: 'Bleed' }, null, null, null];
a.revealDlcIfNeeded();
ok(a.showDlc === false, 'C7 a base-game build keeps DLC hidden');

console.log('');
console.log('logic: ' + pass + ' passed / ' + failed + ' failed');
if (failed) { console.log('logic check failed'); process.exit(1); }
console.log('logic check passed');
process.exit(0);
