# Tarkov Keep Overlay

A small always-on-top window for Escape from Tarkov that answers one question: **should I keep this item or sell it?**
It lists every item you still need for your unfinished quests and hideout upgrades.

## What it does

- **Search**: type part of an item's name (`gas an`, `salewa`, `bolts`) and see how many to keep, which quests and hideout levels need them, and whether they must be **Found in Raid (FIR)**. If nothing needs the item, it says it is safe to sell. Every result also shows **who sells it**: each trader with the loyalty level (LL) needed, the price, and the quest that unlocks the offer if there is one, plus the flea market price.
- **Keep list**: every item you still need, with totals. Sort by count, filter to FIR only. Each item has a **counter** (− 3 /8 +) for how many you've already put aside: click − and + (Shift for 5 at a time) or type a number. At the target it turns green with ✓ and moves to the bottom; **Hide collected** hides those. The same counter appears in Search, in a quest's drop-down and in the hideout panel, and they're all one number. When you tick a quest or press Upgrade/Build, the items you handed in come off the counter; unticking or Undo puts them back. (Shift-click catch-ups and screen scans don't, as those quests were done long ago.) Counts are saved with the rest of your progress.
- **Quests**: every quest, grouped by trader (tick **Item quests only** to see just the ones that take items). Click a quest to open a drop-down with every item it takes from your stash (Found in Raid marked, category hand-ins as one "Any ..." row, still needed or handed in, and how many you need across everything), every objective and the map it's on, **Mark as active**, **Show on map**, and a link to its page on the Escape from Tarkov wiki. Tick quests you have finished. **Shift-click** a quest to tick every quest before it in its chain too, so you can catch up fast.
- **Screen scan**: open the in-game Tasks screen and press `Ctrl+Shift+S`. The overlay reads your active quests off the screen and ticks every quest that had to be finished before them (see below).
- **Price check**: hover an item in game until its name pops up next to the mouse and press `Ctrl+Shift+P`. The overlay tells you whether to keep it (and for what), its flea market price and fee, what each trader pays, and the best place to sell. Works on rows in the overlay too: point at one and press the same hotkey. If the item is needed, the card has the same **You have** counter as the Keep list, so you can count it in right there.
- **Hideout**: a bunker-style grid of every module with its level. Tap a module to open a drop-down of everything the next upgrade needs (items, other modules, trader and skill levels, build time). Press the green **Upgrade** button once you've built it in game. If other modules have to be built first, the button says so (for example "Build (+3 modules)") and shows the whole chain in build order, raising each module only to the lowest level needed, with the total items, money and build time, before you confirm. One **Undo** reverses the whole batch. The overlay can't see your stash, so it lists what's needed rather than what's missing.
- **Maps**: an interactive map (drag to move, scroll or +/− to zoom) with your quests on it: **!** marks an objective spot (with its area outlined), **?** a place a quest item can be. Show your **Active quests** (from a screen scan or **Mark as active**), **Quests I can do now** (not done and unlocked) or **All unfinished quests**. Each quest has its own colour; click a marker for the details, or a quest in the list under the map to show only its spots. Objectives with no single spot ("kill 5 Scavs on Customs") are listed too. Maps and quest spots come from tarkov.dev, the same as its own map; the **Full map on tarkov.dev** link has extracts, loot and more.
- **Mods**: a button that opens the Weapon Modder on tarkovkit.com in your browser, to plan weapon builds.
- **Settings** (the ⚙ tab): colour themes (presets or your own colours), PvP or PvE data, BEAR or USEC (hides the other faction's quests), Kappa-only mode, optional objectives, window opacity.

Quest and hideout data comes from the community [tarkov.dev](https://tarkov.dev) API and refreshes every 6 hours (or on demand). Your progress is saved on your computer.

## Is it safe to use with BattlEye?

The app never reads the game's memory, files or network traffic. It is a separate window that shows public data, like a wiki page on a second monitor. It has no way to know what is in your stash: you look the item up yourself.

The only times it looks at the game are the screen scan and the price check, and only when you press their hotkey. It takes an ordinary screenshot of your monitor, the way OBS or Discord screen share does, and reads the text on your own PC. Screen-reading tools like this have been used by players for years, but Battlestate has not officially approved any of them, so no third-party tool can promise zero risk.

## Install (Windows 10/11)

1. Go to this repository's **Releases** page on GitHub and download **`Tarkov-Keep-Overlay-Setup-<version>.exe`**.
2. Run it. If Windows says **"Windows protected your PC"**, click **More info → Run anyway** (the app isn't code-signed, which costs money every year; it's still the same open code as here).
3. Choose where to install (the default is fine) and whether you want a desktop shortcut. No administrator rights are needed, and you don't need Node.js or anything else.
4. Start it from the **Start menu** (Tarkov Keep Overlay) or the desktop shortcut. It appears as a thin bar at the top of your screen.

**Set Tarkov to *Borderless* (Settings → Graphics → Screen mode).** An overlay cannot draw over exclusive *Fullscreen* mode.

- **A new install starts clear:** no quests or hideout levels ticked.
- **Updating:** download the newer Setup exe and run it. Your ticks and settings are kept.
- **Uninstalling:** Windows Settings → Apps → Installed apps → Tarkov Keep Overlay → Uninstall. This also removes your ticks and settings (`%APPDATA%\Tarkov Keep Overlay`), so installing again starts clear.
- **No install at all:** the Release also has `Tarkov-Keep-Overlay-Portable-<version>.exe`, which runs straight away from any folder (it starts a few seconds slower, as it unpacks itself each time).

## Updates

The installed app updates itself, like the PoE 2 overlays: a few seconds after it starts (and every 6 hours) it checks the latest Release on GitHub, downloads a newer installer in the background (checking its size and SHA-256 fingerprint against GitHub's), and then shows **Update x.y.z is ready · Restart & update** at the top of the panel. Click it when you're not in a raid: the overlay closes, installs the update silently over itself, keeps your progress and opens again. **⚙ Settings** shows the version you have, download progress and a **Check for updates** button.

Updating from 1.0.7 or older to this version has to be done once by hand (download the new Setup file and run it); from then on it's automatic. The portable exe and `npm start` can't replace themselves, so they show a download link instead. The repository it checks is set in `package.json` under `"updates"`.

## Running from source

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. Open a terminal in this folder and run `npm install`, then `npm start`.

The first `npm start` downloads Electron itself, so it takes a minute longer that once. Running from source keeps its own progress and settings (`%APPDATA%\tarkov-keep-overlay`), separate from the installed app.

## The top bar

The overlay lives in a thin gold bar at the top edge of your screen. While it's just the bar, every click goes straight through to the game.

- **Open it**: rest your mouse on the bar for a moment, or press `Ctrl+Shift+K`. The panel slides down.
- **Close it**: press **▲ Collapse** at the bottom of the panel, the ▴ button at the top, or `Ctrl+Shift+K` again.
- If you opened it with the mouse, it tucks itself away when you move the mouse off it. If you clicked into it, it tucks away when you click back into the game. If you opened it with a hotkey (or a scan or price check opened it), it stays open until you close it.
- **Move the bar**: open the panel and drag its title strip ("KEEP OR SELL?") left or right. The bar stays where you leave it, also after a restart. **Settings → Top bar position** puts it back at the left, centre or right. It sits on your main monitor.

## Themes

Change the app's colours in **⚙ Settings → Theme**. Pick a ready-made theme (Stash, Woodland, Desert, Night ops, Blood, or the light Arctic), or click any of the five colour squares (Background, Frames, Text, Accent, Highlight) to choose your own; every other shade is worked out from those five. If a combination would be hard to read, the overlay says so under the squares. **Reset to default** brings back the stash look. Your theme is remembered between restarts and isn't touched by **Reset progress**.

## Hotkeys

These are the defaults. Change any of them in **Settings → Hotkeys**: click the box, then press the new combination. The overlay warns you if a combination is already used for something else in the app, is used by Windows or another program, or would get in the way of typing or the game (for example a letter on its own). **Reset to default** puts them all back.

| Keys | Action |
| --- | --- |
| `Ctrl+Shift+K` | Open or collapse the overlay |
| `Ctrl+Shift+F` | Open the overlay and jump to the search box |
| `Ctrl+Shift+L` | Click-through on/off (clicks go to the game while it stays open) |
| `Ctrl+Shift+S` | Scan the in-game Tasks screen |
| `Ctrl+Shift+P` | Price check the item under the mouse (in game or in the overlay) |
| `Esc` (in search) | Clear the search, then collapse |

Opacity, bar position and your hotkeys are remembered.

## Screen scan

1. In game, open **Character → Tasks** so your quest list is on screen.
2. Press `Ctrl+Shift+S` (or **Scan task screen** on the Quests tab). The overlay hides for a moment, takes a screenshot of the monitor your mouse is on, and reads it. This takes a few seconds; nothing is uploaded.
3. It lists the active quests it found and the earlier quests it will tick as done. Remove any it misread with ×.
4. If your quest list scrolls, scroll in game and press **Scan again (add)**. Results add up.
5. Press **Apply**.

What it can and can't know: the Tasks screen shows only active quests. Every quest that had to be finished to unlock an active one gets ticked automatically. Finished quests that nothing active depends on, such as the last quest in a chain, aren't on screen, so tick those by hand.

Needs: Borderless mode, the game in English, and the quest names visible. If a scan finds nothing, start the app with `TKO_SCAN_DEBUG=1` and it saves the screenshot it read (`last-scan-raw.png` and `last-scan-ocr.png`) in its settings folder (`%APPDATA%\Tarkov Keep Overlay` for the installed app, `%APPDATA%\tarkov-keep-overlay` when running from source).

## Price check

1. In game, hover an item (in your stash, a container, a trader screen) until the small tooltip with its name appears.
2. Press `Ctrl+Shift+P`. The overlay screenshots a small box around your mouse only, reads the item name on your PC, and shows the answer at the top of its Search tab. It takes a second or two (a bit longer the first time).
3. If it picked the wrong item, the other likely matches are listed under **Not this item?**.

What it shows: **KEEP** with the quests and hideout levels that need the item, or **safe to sell**; the lowest flea market price, the 24-hour average, the listing fee and what you'd get after it; every trader's buy price; and the best place to sell. Prices come from tarkov.dev and can be up to an hour old. It doesn't know how many you own or the item's durability, so worn armour and weapons sell for less than shown.

Needs the same as the screen scan: Borderless mode and the game in English. If it can't read a name, start the app with `TKO_SCAN_DEBUG=1` and it saves what it read as `last-price-raw.png` and `last-price-ocr.png` in the same settings folder.

## How counts work

- A quest that says *find X then hand over X* counts once, not twice.
- When a hand-in accepts any one of several items, the count shows with a `?` (for example `1?`) and is not added to the totals.
- When a hand-in accepts a whole category (many items, or variants sharing one name, such as dogtags or Labs keycards), it shows as one row named after the category, for example **Any BEAR Dogtag ×50?**, with quests asking for the same category added together. Open its card in Search to see which items count. Searching for any item in the category finds the row.
- Roubles, dollars and euros are left out.
- Hideout levels at or below the level you set, and quests you ticked, are not counted.

## Development

### Building the installer

The easy way is to let GitHub build it on Windows:

1. Raise `"version"` in `package.json` (for example from `1.0.0` to `1.1.0`), commit and push to `main`.
2. The **Build Windows installer** workflow (Actions tab) runs the tests, builds the Setup and portable exes, installs and starts the app on a Windows machine to check it works, then publishes a **Release** called `v1.1.0` with both exes attached. It takes about 10 minutes.

A push that doesn't change `package.json` doesn't start a build. You can also start one by hand from the Actions tab (**Run workflow**); if that version already has a Release, the exes are only under the run's *Artifacts*.

To build on your own Windows PC instead:

```
npm install
npm run dist            # Setup installer   -> dist/Tarkov-Keep-Overlay-Setup-<version>.exe
npm run dist:portable   # portable exe      -> dist/Tarkov-Keep-Overlay-Portable-<version>.exe
npm run dist:all        # both
```

Packaging settings live in the `"build"` section of `package.json`; the installer's extra step (the desktop shortcut question) is in `build/installer.nsh`, and the app icon is `build/icon.png`. The OCR engine and its language data are unpacked next to the app (`asarUnpack`) because the OCR worker loads them straight from disk.

### Tests and sample data

```
npm test                                         # logic tests, no Electron needed
TKO_DATA_FILE=test/fixture.json npm start        # run with sample data instead of the API
```
