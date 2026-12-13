# Workshop Reference

A fast, searchable reference for machinists, fabricators, apprentices and workshop engineers. It is plain HTML, CSS and JavaScript, with no build step, no dependencies and no network requests, so it works offline once saved.

## What's in it

| Section | Tables | Calculators |
|---|---|---|
| Unit conversions | Everyday conversion factors | Converter for 13 quantities (length, pressure, torque, temperature …) |
| Drill sizes | Fractional, number, letter and metric drills, with equivalents | Nearest drill in any series |
| Tap drill charts | Metric coarse and fine (with ISO 273 clearance holes), UNC, UNF, BSP (G and Rc), NPT | Tap drill for any thread percentage |
| Thread data | Thread forms, basic dimensions and stress areas for metric, UNC, UNF and BSP | — |
| Speeds & feeds | Surface speeds for HSS and carbide, chip loads, drilling speeds, deep-hole reductions, drill and turning feeds, formulae | RPM and feed rate with material presets; drill speed and feed (RPM, feed, peck depth, cycle time and a G81/G83 line for any drill, material and depth) |
| Geometry & trig | Workshop formulae | Right triangle, bolt-hole circle, sine bar |
| Keys & keyways | ISO 773 / DIN 6885 metric keys, ANSI B17.1 inch keys | — |
| Weights & densities | 40 materials, steel bar weights | Weight of bar, tube and plate |
| Tapers & angles | Morse, other taper systems, common angles | Taper angle and tailstock set-over |
| Coolants & tips | Cutting fluid by material, coolant care, machining habits | — |
| G-code | G codes, M codes, address letters, example program | — |
| Hardness & heat treatment | HRC / HV / HB / UTS, processes, tool steels, temper colours | — |
| Sheet & wire gauges | MSG steel, galvanised, stainless, AWG, SWG | Bend allowance and deduction |
| Torque | Metric 8.8 / 10.9 / 12.9 / A2-70, SAE Grade 2 / 5 / 8 (UNC and UNF) | Torque from thread, class and nut factor |

Thread geometry, stress areas, Morse taper angles, AWG sizes and torque tables are **calculated** from the standard formulae in `js/data.js`, not typed in by hand, so they stay consistent.

## How it's laid out

It's a single HTML file that shows **one view at a time**, not one long scrolling page:

- **Home** (`#home`): an overview, with a card for every section.
- **A section** (`#tap-drills`, `#speeds` …): only that section's tables and calculators, with an "On this page" row of shortcuts at the top and Previous / Next links at the bottom.
- **Search results**: appears while you type in the search box.

Navigation uses the URL hash, so the browser's Back and Forward buttons work and every view can be bookmarked or shared. A table id opens its section scrolled to that table, e.g. `index.html#tap-unc`.

- **Sidebar:** on desktop (960 px and wider) it sits on the left. The ☰ button collapses or expands it, and the browser remembers your choice. On phones and tablets in portrait it's hidden; ☰ slides it in, and it closes when you pick a section, tap outside it or press Esc.
- **Search:** type in the top bar, or press `/`. The results list each matching table row grouped by section and table, e.g. `M8`, `1/4-20`, `G83` or `MT3`. Pick a row to open its section with that row highlighted, or press Enter to open the first result. `M8` won't match `M80`, and `M8 x 1.25` matches `M8 × 1.25`. Clearing the search returns you to where you were.
- **Print:** **Print section** prints the section you're viewing, without menus, buttons or calculators. Each table also has its own **Print** button. Choose *Save as PDF* in the print dialog to download it.
- **Copy CSV:** copies a table to the clipboard so you can paste it into a spreadsheet.
- **Inputs:** calculators accept decimals and fractions (`0.375`, `3/8`, `1-1/4`).
- **Theme:** dark by default. It switches to light when the device is set to light mode. To force one, add `data-theme="dark"` or `data-theme="light"` to the `<html>` tag.
- **Hosting:** double-click `index.html`, or put the folder on any static host (GitHub Pages, Netlify, an internal web server, a USB stick). It makes no network requests.

## Files

```
index.html        page shell: header, search, hero, footer
css/styles.css    all styling (colours are CSS variables at the top)
js/data.js        all reference data and section definitions
js/calcs.js       calculators
js/app.js         view switching (hash routing), sidebar, search, print and copy
```

## Customising

### Change the look
Edit the variables at the top of `css/styles.css`. For example, `--acc` is the accent colour. There are two sets: dark (the default) and light.

### Edit or add a table
Each section in `WR.sections` (in `js/data.js`) holds a list of blocks. A table looks like this:

```js
T('my-table-id', 'Table title',
  ['Column 1', 'Column 2', 'Column 3'],        // headers
  [
    ['M6 × 1', '5.0', '0.1969'],                // rows: plain strings
    ['1/4-20', ['0.2500', '6.35 mm'], '#7'],    // [main, sub] shows a second line underneath
  ],
  { note: 'Shown under the table. HTML allowed.', stack: true })
```

- `stack: true` turns each row into a card on phones. Use it for text-heavy tables. Numeric tables scroll sideways instead.
- Cells that look numeric are set in a monospace font automatically.
- Give each table a unique `id` that doesn't clash with a section id. `index.html#<table-id>` opens the section scrolled to that table.

### Other block types

```js
P('A paragraph. <b>HTML</b> allowed.')
NOTE('A highlighted callout.')
L('List title', ['Item one', 'Item <b>two</b>'])
C('rpm')                                   // a calculator from js/calcs.js
{ t: 'code', title: 'Example', code: 'G21 G90\nM30' }
```

### Add a section

```js
{
  id: 'welding',                 // anchor and navigation id
  title: 'Welding',
  summary: 'One-line description shown under the heading.',
  keywords: 'mig tig stick filler wire amps',   // extra search terms
  blocks: [ /* tables, notes, lists, calculators */ ]
}
```

The sidebar link, home-page card, Previous / Next links, "On this page" shortcuts and search index are all built from `WR.sections` automatically. The order in the array is the order in the sidebar.

### Add a calculator
In `js/calcs.js`, add an entry to `C`:

```js
C.mycalc = {
  title: 'My calculator',
  html: `<div class="fields">${field('Diameter', 'd', '10')}${field('Length', 'l', '100')}</div>${out}`,
  init(root) {
    live(root, () => {                       // runs on every input change
      const d = val(root, 'd'), l = val(root, 'l');
      if (!(d > 0 && l > 0)) return show(root, hint('Enter both values.'));
      show(root, row('Volume', fmt(Math.PI * d * d / 4 * l), true));
    });
  }
};
```

Then put `C('mycalc')` in a section's blocks. The helpers `field`, `select`, `val`, `row`, `fmt`, `hint` and `show` are defined at the top of `calcs.js`.

### Change preset data
- Speeds: `WR.speeds` for turning and milling, `WR.drillSpeeds` for drilling (surface speed ranges in m/min, a feed factor `ff` and a peck factor `pk`), and `WR.drillDepth` for the deep-hole reductions. SFM is calculated.
- Materials and densities: `WR.materials` (used by the density table and the weight calculator).
- Bolt classes and proof strengths: `WR.classes` (used by the torque tables and calculator).

## Accuracy and disclaimer

The data is compiled from widely published engineering practice (ISO, ANSI/ASME, BS and DIN conventions), written and organised for this project. All values, especially speeds, feeds and torques, are **approximate starting points for guidance only**. Standards are revised and materials, tools and machines vary. Always check the current standard, your tool and fastener manufacturer's data, and your machine's manual. Nothing here replaces a qualified engineer's judgement on safety-critical work.

## Browser support

Works in current Chrome, Edge, Firefox and Safari (including iPad and Android tablets). The page has no external requests and no cookies. Nothing is stored.
