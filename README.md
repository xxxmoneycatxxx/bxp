# Ball x Pit Evolution Helper

A fan-made companion tool for **Ball x Pit** designed to help players track inventory, discover evolutions, and plan their builds.

Full Disclosure: shit is completly vibe-coded, i'm ashamed, surpised and happy at the same time

### 🚀 **Use the Tool:** [https://xxxmoneycatxxx.github.io/bxp/](https://xxxmoneycatxxx.github.io/bxp/)

Prefer an installable offline app instead of the browser? The web assets live in `www/` and are packaged into a fully offline Android APK by a GitHub Actions workflow (`build-apk`) — see [README-APK.md](README-APK.md). Run `npm run check` before committing: it chains two gates, `scripts/check-data.ps1` (item data vs. image assets vs. i18n keys) and `scripts/check-logic.js` (display-layer logic, run headless in a Node `vm` — no browser, no dependencies). The deploy workflow runs both, so CI and local agree.

## Features
* **Complete Database:** Every ball and every passive in the game, synced with the wiki through the **Naturalist Update** — including the Flesh & Time balls, all the newest evolutions (Armageddon, Drill, Elemental, Flesh Mound, Lightning Bug, Mosquito Kingdom, Offspring, Petrify, Tumor, Zombie and more) and passives (Platinum Dumbbell, Ardent Tire, Inglorious Hammer, Remote Detonator, Windweaver…).
* **Flexible Slots:** Ball slots go up to 10 and passive slots down to 0 — so The Ballbearer and The Hoary Hoarder runs can be tracked too.
* **Smart Evolution Tracker:** Automatically calculates available evolutions based on your inventory, including multi-step chains (it picks the recipe variant closest to completion).
* **Conflict Warnings:** If two targeted evolutions compete for the same ingredient, the helper tells you which item is double-booked.
* **Inventory Management:** Drag & drop interface to replicate your current in-game run, with undo *and* redo.
* **Target Planning:** Click on any item to "target" it and see exactly which ingredients you are missing.
* **Share Builds:** One click copies a link that opens the helper with your exact inventory and targets — share your build plans with friends.
* **Game Info Panel:** Characters (with one-click starting-ball add) and all battle-relevant buildings & trophies, with unlock locations.
* **Rich Tooltips:** Status-effect tags, unlock conditions, starter characters, and "builds into" previews. On mobile, toggle ℹ️ info mode and tap any item to read about it.
* **Installable & Offline:** Works as a PWA — add it to your phone's home screen and use it as a second screen while playing, even offline.
* **中文界面:** The 中文 / EN button in the header switches every label, item name, character, building, trophy, effect tag and unlock location. It follows your browser language by default and remembers what you pick. All game-data descriptions are translated, with an automated check that every Chinese description preserves the numbers in its English source.
* **Various Surprises:** Stuff I built in but forgot to list.

### Content coverage & paid expansions

The database mirrors the **base game through The Naturalist Update**, which was the last *free* content
update. The paid expansion *Risen Ballbylon* (Nov 2026) is deliberately **not** in here yet: the upstream
wiki still has no stats, fusion recipes or icons for its items, and a plausible-but-wrong recipe is worse
for a helper than a missing one. When that data lands, entries from a paid pack carry a `dlc: '<pack name>'`
field in `www/data.js`, and the pack name must be registered in that file's `dlcPacks` list — `npm run check`
fails otherwise, including for the subtler case where a base-game recipe would depend on a hidden ingredient.
Marked entries are hidden behind a header toggle (off by default, since a base-game run can't obtain them)
and get a small corner flag when you switch it on; a saved or shared build that already contains them
reveals them automatically. The toggle is a display-only preference stored under its own `bxp_dlc` key, so it
never touches your save or existing share links.

---

## Credits & Sources

* **Game:** BALL x PIT is created by **Kenny Sun** and published by **Devolver Digital**. All game content, names, and artwork belong to them.
* **Data & images:** Item descriptions, recipes, and icons are sourced from the community-maintained [BALL x PIT Wiki](https://ballxpit.wiki.gg) (ballxpit.wiki.gg) — huge thanks to its editors for keeping the data current.
* **Chinese item names:** the 中文 entries lean on the vocabulary table from [LayneHsu/ballxpit-query-tool](https://github.com/LayneHsu/ballxpit-query-tool), another fan-made Ball x PIT helper — thanks for the groundwork. We only took the strings whose numbers could be matched one-for-one against our own data (and hand-checked the ones where the Chinese sentence reorders them).
* This tool is an unofficial fan project. It is not affiliated with or endorsed by Kenny Sun, Devolver Digital, or wiki.gg.

## Legal / Disclaimer

**Code License:**
The source code (HTML, CSS, JS) of this project is licensed under the **MIT License**. You are free to use, modify, and distribute the code as you wish.

**Assets:**
The images and game icons used in this tool are the intellectual property of the developers/publishers of BALL x PIT. They are used here for informational, non-commercial purposes only (fan content / fair use). No ownership of these assets is claimed. If you are a rights holder and want something removed, open an issue and it will be taken down.
