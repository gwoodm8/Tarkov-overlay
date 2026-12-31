const assert = require('assert');
const L = require('../src/logic.js');
const { data } = require('./fixture.json');
const get = (needs, id) => needs.find((r) => r.item.id === id);

let n = L.buildNeeds(data, {});
assert.strictEqual(get(n, 'i_sh').total, 2, 'findItem+giveItem counted once');
assert.strictEqual(get(n, 'i_sh').firTotal, 2);
assert.strictEqual(get(n, 'i_bolts').total, 8, '3 quest + 5 hideout, optional excluded');
assert.ok(!get(n, '5449016a4bdc2d6f028b456f'), 'currency excluded');
assert.strictEqual(get(n, 'i_fd1').total, 0, 'alternatives not added to totals');
assert.strictEqual(get(n, 'i_fd1').altTotal, 1);
assert.strictEqual(get(n, 'i_fd1').entries[0].alternatives, 2);

n = L.buildNeeds(data, { includeOptional: true });
assert.strictEqual(get(n, 'i_bolts').total, 9);

n = L.buildNeeds(data, { faction: 'BEAR' });
assert.ok(!get(n, 'i_fd1'), 'USEC quest hidden for BEAR');

n = L.buildNeeds(data, { completedTasks: { t2: true }, hideout: { s1: 1 } });
assert.ok(!get(n, 'i_bolts'), 'done quest and built level drop out');
assert.strictEqual(get(n, 'i_gas').total, 2);

n = L.buildNeeds(data, { kappaOnly: true, showHideout: false });
assert.deepStrictEqual(n.map((r) => r.item.id).sort(), ['i_fd1', 'i_fd2', 'i_sh']);

n = L.buildNeeds(data, {});
assert.strictEqual(L.searchNeeds(n, 'gas an')[0].item.id, 'i_gas');
assert.strictEqual(L.searchNeeds(n, 'flash')[0].item.id, 'i_fd1');
assert.strictEqual(L.searchNeeds(n, 'salewa').length, 0);
assert.deepStrictEqual(L.prerequisites(data.tasks, 't3').sort(), ['t1', 't2']);
console.log('All logic tests passed');

// ---------- screen scan matching ----------
const T = (id, name, reqs = [], extra = {}) => ({ id, name, trader: { name: 'Mechanic' }, factionName: 'Any', objectives: [],
  taskRequirements: reqs.map((r) => (typeof r === 'string' ? { task: { id: r }, status: ['complete'] } : r)), ...extra });
const tasks = [
  T('g1', 'Gunsmith - Part 1'),
  T('g2', 'Gunsmith - Part 2', ['g1']),
  ...Array.from({ length: 9 }, (_, i) => T('g' + (i + 3), `Gunsmith - Part ${i + 3}`, ['g' + (i + 2)])),
  T('g12', 'Gunsmith - Part 12', ['g11']),
  T('d', 'Debut'),
  T('sc', 'Shooting Cans', ['d']),
  T('ac', 'Acquaintance', [{ task: { id: 'sc' }, status: ['active'] }]), // unlocks while sc is only active
  T('ub', 'Bear Only Thing', [], { factionName: 'BEAR' }),
  T('pc', 'The Punisher - Part 1', ['sc']),
];

// A screenshot row reads as name + trader + map + status, with OCR errors.
const ocr = [
  'TASKS',
  'Gunsmith - Part 12   Mechanic   Any   Active',
  'Shoot1ng Cans   Prapor   Customs   Active',       // 1 misread as i
  'Acquaintance   Jaeger   Any   Active',
  'The Punlsher - Part l   Prapor   Any   Active',   // l/i and l/1 confusions
  'Bear Only Thing  Prapor',
  'Requirements: Debut completed',                  // short name inside other text
].join('\n');

let m = L.matchTasksInText(ocr, tasks, 'USEC').map((x) => x.task.id).sort();
assert.deepStrictEqual(m, ['ac', 'd', 'g12', 'pc', 'sc'], 'matches: ' + m);
assert.ok(!m.includes('g1'), 'Part 1 is not read out of Part 12');
assert.ok(!m.includes('ub'), 'other faction skipped');
assert.strictEqual(L.matchTasksInText('Gunsmith - Part 1  Mechanic', tasks, 'Any')[0].task.id, 'g1');
assert.deepStrictEqual(L.matchTasksInText('Inventory  Settings  Flea market', tasks, 'Any'), []);

const plan = L.planFromActive(tasks, ['g12', 'pc', 'ac'], { pc: true });
const done = plan.newlyDone.map((t) => t.id).sort();
assert.deepStrictEqual(done, ['d', 'g1', 'g10', 'g11', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'sc'].sort());
assert.deepStrictEqual(plan.untick.map((t) => t.id), ['pc'], 'active quest ticked as done gets unticked');
assert.deepStrictEqual(L.prerequisites(tasks, 'ac'), [], '"active" requirement is not a completion');
console.log('All scan matching tests passed');

// ---------- hideout: upgrade including prerequisites ----------
{
  const RUB = { id: '5449016a4bdc2d6f028b456f', name: 'Roubles' };
  const I = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1) });
  const lvl = (level, items = [], needs = [], extra = {}) => ({
    level, constructionTime: 3600,
    itemRequirements: items.map(([c, it]) => ({ count: c, item: it })),
    stationLevelRequirements: needs.map(([id, l]) => ({ station: { id, name: id }, level: l })),
    traderRequirements: [], skillRequirements: [], ...extra,
  });
  const stations = [
    { id: 'vents', name: 'Vents', levels: [lvl(1, [[2, I('bolts')]]), lvl(2, [[3, I('bolts')]]), lvl(3, [[1, I('wires')]])] },
    { id: 'gen', name: 'Generator', levels: [lvl(1, [[50000, RUB]]), lvl(2, [[4, I('wires')]], [['vents', 1]]), lvl(3, [[1, I('cpu')]])] },
    { id: 'water', name: 'Water collector', levels: [lvl(1, [[1, I('hose')]], [['gen', 1]])] },
    { id: 'gym', name: 'Gym', levels: [lvl(1, [[2, I('bolts')], [100000, RUB]], [['gen', 2], ['vents', 2], ['water', 1]],
      { traderRequirements: [{ trader: { name: 'Mechanic' }, value: 2, requirementType: 'level' }], skillRequirements: [{ name: 'Strength', level: 3 }] })] },
    { id: 'loopA', name: 'Loop A', levels: [lvl(1, [], [['loopB', 1]])] },
    { id: 'loopB', name: 'Loop B', levels: [lvl(1, [], [['loopA', 1]])] },
    { id: 'ghost', name: 'Ghost', levels: [lvl(1, [], [['nowhere', 1]])] },
  ];

  // Building the steps in order must never break a requirement, and must end
  // with the target reached.
  const buildable = (plan, built) => {
    const lv = Object.assign({}, built);
    const byId = Object.fromEntries(stations.map((s) => [s.id, s]));
    for (const st of plan.steps) {
      assert.strictEqual((lv[st.stationId] || 0), st.level - 1, `${st.name} ${st.level} built out of sequence`);
      const data = byId[st.stationId].levels.find((l) => l.level === st.level);
      for (const r of data.stationLevelRequirements) {
        assert.ok((lv[r.station.id] || 0) >= r.level, `${st.name} ${st.level} built before ${r.station.id} ${r.level}`);
      }
      lv[st.stationId] = st.level;
    }
    return lv;
  };

  // From nothing: Gym 1 needs Generator 2 (which needs Vents 1), Vents 2, Water 1 (needs Generator 1).
  let plan = L.planHideoutUpgrade(stations, {}, 'gym', 1);
  let after = buildable(plan, {});
  assert.deepStrictEqual(after, { vents: 2, gen: 2, water: 1, gym: 1 }, 'minimum levels only: ' + JSON.stringify(after));
  assert.strictEqual(plan.steps[plan.steps.length - 1].stationId, 'gym', 'target is built last');
  assert.strictEqual(plan.prerequisites, 3);
  assert.deepStrictEqual(plan.problems, []);
  // Totals: bolts 2+3 (vents 1,2) + 2 (gym) = 7; wires 4 (gen 2); hose 1; money kept apart.
  const count = (list, id) => (list.find((r) => r.item.id === id) || {}).count;
  assert.strictEqual(count(plan.items, 'bolts'), 7);
  assert.strictEqual(count(plan.items, 'wires'), 4);
  assert.strictEqual(count(plan.items, 'hose'), 1);
  assert.ok(!count(plan.items, 'cpu'), 'Generator 3 is not needed, so no CPU');
  assert.strictEqual(count(plan.money, RUB.id), 150000);
  assert.deepStrictEqual(plan.traders, [{ name: 'Mechanic', value: 2, requirementType: 'level' }]);
  assert.deepStrictEqual(plan.skills, [{ name: 'Strength', level: 3 }]);
  assert.strictEqual(plan.buildTime, plan.steps.length * 3600);
  // Display groups merge consecutive levels of one module.
  assert.ok(plan.groups.every((g) => g.to > g.from));

  // Already-built prerequisites are skipped.
  plan = L.planHideoutUpgrade(stations, { vents: 2, gen: 1 }, 'gym', 1);
  after = buildable(plan, { vents: 2, gen: 1 });
  assert.deepStrictEqual(plan.steps.map((s) => s.stationId + s.level), ['gen2', 'water1', 'gym1']);
  assert.strictEqual(count(plan.items, 'bolts'), 2, 'only the Gym bolts remain');

  // No prerequisites missing: just the module itself.
  plan = L.planHideoutUpgrade(stations, { vents: 1 }, 'vents', 2);
  assert.deepStrictEqual(plan.steps.map((s) => s.stationId + s.level), ['vents2']);
  assert.strictEqual(plan.prerequisites, 0);

  // Skipping levels of the target itself is planned in order.
  plan = L.planHideoutUpgrade(stations, {}, 'vents', 3);
  assert.deepStrictEqual(plan.steps.map((s) => s.level), [1, 2, 3]);
  assert.deepStrictEqual(plan.groups, [{ stationId: 'vents', name: 'Vents', from: 0, to: 3 }]);

  // Circular and missing requirements are reported, not looped on.
  plan = L.planHideoutUpgrade(stations, {}, 'loopA', 1);
  assert.ok(plan.problems.some((p) => /requires itself/.test(p)), 'cycle reported');
  plan = L.planHideoutUpgrade(stations, {}, 'ghost', 1);
  assert.ok(plan.problems.some((p) => /missing/.test(p)), 'missing module reported');

  // Applying keeps the previous levels for a one-step undo of the whole batch.
  plan = L.planHideoutUpgrade(stations, { vents: 1, lav: 2 }, 'gym', 1);
  const { levels, before } = L.applyHideoutPlan({ vents: 1, lav: 2 }, plan);
  assert.deepStrictEqual(levels, { vents: 2, gen: 2, water: 1, gym: 1, lav: 2 });
  assert.deepStrictEqual(before, { vents: 1, gen: 0, water: 0, gym: 0 });
  console.log('All hideout upgrade planning tests passed');
}

// Readable order: each module's levels together, dependencies first, target last.
{
  const L2 = require('../src/logic.js');
  const lvl = (level, needs = []) => ({ level, itemRequirements: [], stationLevelRequirements: needs.map(([id, l]) => ({ station: { id }, level: l })) });
  const st = [
    { id: 'vents', name: 'Vents', levels: [lvl(1), lvl(2)] },
    { id: 'gen', name: 'Generator', levels: [lvl(1), lvl(2, [['vents', 1]])] },
    { id: 'water', name: 'Water collector', levels: [lvl(1, [['gen', 1]])] },
    { id: 'gym', name: 'Gym', levels: [lvl(1, [['gen', 2], ['vents', 2], ['water', 1]])] },
    // A pair that genuinely has to alternate: A2 needs B1, B2 needs A2.
    { id: 'a', name: 'A', levels: [lvl(1), lvl(2, [['b', 1]])] },
    { id: 'b', name: 'B', levels: [lvl(1, [['a', 1]]), lvl(2, [['a', 2]])] },
    { id: 'top', name: 'Top', levels: [lvl(1, [['b', 2]])] },
  ];
  let plan = L2.planHideoutUpgrade(st, {}, 'gym', 1);
  assert.deepStrictEqual(plan.groups.map((g) => `${g.stationId} ${g.from}-${g.to}`), ['vents 0-2', 'gen 0-2', 'water 0-1', 'gym 0-1']);
  plan = L2.planHideoutUpgrade(st, {}, 'top', 1);
  // Must still be valid even when modules have to alternate.
  const have = {};
  for (const s of plan.steps) {
    const data = st.find((x) => x.id === s.stationId).levels.find((l) => l.level === s.level);
    assert.strictEqual(have[s.stationId] || 0, s.level - 1);
    for (const r of data.stationLevelRequirements) assert.ok((have[r.station.id] || 0) >= r.level, 'alternating order stays valid');
    have[s.stationId] = s.level;
  }
  assert.deepStrictEqual(have, { a: 2, b: 2, top: 1 });
  console.log('Upgrade order readability tests passed');
}

// ---------- category objectives collapse into one row ----------
{
  const L3 = require('../src/logic.js');
  const tag = (side, n) => Array.from({ length: n }, (_, i) => ({ id: `${side}${i}`, name: `Dogtag ${side}`, shortName: side }));
  const bear = tag('BEAR', 15);
  const usec = tag('USEC', 15);
  const cards = ['Red', 'Blue', 'Green', 'Black', 'Violet'].map((c) => ({ id: 'kc' + c, name: `TerraGroup Labs keycard (${c})`, shortName: c }));
  const Q = (id, name, objectives) => ({ id, name, trader: { name: 'Prapor' }, factionName: 'Any', taskRequirements: [], objectives });
  const give = (items, count, fir = false) => ({ type: 'giveItem', optional: false, count, foundInRaid: fir, items });
  const data = {
    hideoutStations: [{ id: 'h', name: 'Workbench', levels: [{ level: 1, itemRequirements: [{ count: 2, item: { id: 'bolts', name: 'Bolts', shortName: 'Bolts' } }] }] }],
    tasks: [
      Q('q1', 'Bear hunt', [give(bear, 40, true)]),
      Q('q2', 'More bears', [give(bear, 10)]),
      Q('q3', 'Any tags', [give([...bear, ...usec], 20)]),
      Q('q4', 'Keycards', [give(cards, 1)]),
      Q('q5', 'Two drives', [give([{ id: 'fd1', name: 'Secure Flash drive', shortName: 'Flash' }, { id: 'fd2', name: 'Secure Flash drive v2', shortName: 'Flash2' }], 1)]),
      Q('q6', 'Bolts', [give([{ id: 'bolts', name: 'Bolts', shortName: 'Bolts' }], 3)]),
    ],
  };
  const needs = L3.buildNeeds(data, {});
  const byName = (n) => needs.filter((r) => r.item.name === n);

  // 15 BEAR variants across two quests: one row, quantities added up.
  assert.strictEqual(needs.filter((r) => /Dogtag BEAR/.test(r.item.name)).length, 0, 'no per-variant BEAR rows');
  assert.strictEqual(byName('Any BEAR Dogtag').length, 1);
  const bearRow = byName('Any BEAR Dogtag')[0];
  assert.ok(bearRow.group);
  assert.strictEqual(bearRow.altTotal, 50, '40 + 10');
  assert.strictEqual(bearRow.members.length, 15);
  assert.strictEqual(bearRow.entries.length, 2);
  assert.ok(bearRow.entries[0].fir, 'Found in Raid is kept on the entry');
  // BEAR or USEC: its own row.
  assert.strictEqual(byName('Any Dogtag')[0].altTotal, 20);
  assert.strictEqual(byName('Any Dogtag')[0].members.length, 30);
  // Other categories.
  assert.strictEqual(byName('Any TerraGroup Labs keycard')[0].altTotal, 1);
  // Small "either of these" choices keep their own N? rows.
  assert.strictEqual(byName('Secure Flash drive').length, 1);
  assert.strictEqual(byName('Secure Flash drive')[0].altTotal, 1);
  assert.ok(!byName('Secure Flash drive')[0].group);
  // Specific items are untouched: 3 for the quest + 2 for the hideout.
  assert.strictEqual(byName('Bolts')[0].total, 5);
  assert.strictEqual(needs.length, 6);

  // Search finds a category by its name or by any item in it.
  assert.deepStrictEqual(L3.searchNeeds(needs, 'dogtag').map((r) => r.item.name).sort(), ['Any BEAR Dogtag', 'Any Dogtag']);
  assert.strictEqual(L3.searchNeeds(needs, 'labs keycard violet')[0].item.name, 'Any TerraGroup Labs keycard');
  assert.strictEqual(L3.searchNeeds(needs, 'Any BEAR Dogtag')[0].item.name, 'Any BEAR Dogtag', 'keep-list click-through search');

  // Naming.
  const nm = (...names) => L3.categoryName(names.map((name) => ({ name })));
  assert.strictEqual(nm('Dogtag USEC'), 'Any USEC Dogtag');
  assert.strictEqual(nm('Keycard with a blue marking', 'Object #11SR keycard', 'Object #21WS keycard', 'Primary clinic keycard'), 'Any Keycard');
  assert.strictEqual(nm('Salewa', 'Grizzly', 'AI-2', 'IFAK'), 'Any of 4 items');
  assert.ok(!L3.isCategoryObjective([{ name: 'A' }, { name: 'B' }]), 'two different items stay separate');
  assert.ok(L3.isCategoryObjective([{ name: 'Dogtag BEAR' }, { name: 'Dogtag BEAR' }]), 'same-named variants are grouped');
  console.log('Category grouping tests passed');
}

// ---------- quest details drop-down ----------
{
  const L4 = require('../src/logic.js');
  const tags = Array.from({ length: 6 }, (_, i) => ({ id: 'bt' + i, name: 'Dogtag BEAR' }));
  const task = {
    id: 'q', name: 'Gunsmith - Part 1', wikiLink: 'https://escapefromtarkov.fandom.com/wiki/Gunsmith_-_Part_1',
    objectives: [
      { type: 'findItem', count: 2, foundInRaid: true, items: [{ id: 'gas', name: 'Gas analyzer' }] }, // not a hand-in
      { type: 'giveItem', count: 2, foundInRaid: true, optional: false, items: [{ id: 'gas', name: 'Gas analyzer' }] },
      { type: 'giveItem', count: 1, foundInRaid: false, optional: true, items: [{ id: 'fd1', name: 'Flash drive' }, { id: 'fd2', name: 'Flash drive v2' }] },
      { type: 'giveItem', count: 10, foundInRaid: true, items: tags },
      { type: 'giveItem', count: 50000, items: [{ id: '5449016a4bdc2d6f028b456f', name: 'Roubles' }] }, // money left out
      { type: 'plantItem', count: 1, items: [{ id: 'cam', name: 'WI-FI Camera' }] },
      { type: 'shoot', description: 'Kill 5 Scavs' },
    ],
  };
  const rows = L4.questItemRows(task);
  assert.deepStrictEqual(rows.map((r) => [r.kind, r.name, r.count, r.fir, r.optional]), [
    ['item', 'Gas analyzer', 2, true, false],
    ['choice', 'Flash drive or Flash drive v2', 1, false, true],
    ['category', 'Any BEAR Dogtag', 10, true, false],
    ['item', 'WI-FI Camera', 1, false, false],
  ]);
  // Row keys match the keep list's rows, so totals can be looked up.
  const needs = L4.buildNeeds({ tasks: [task], hideoutStations: [] }, { includeOptional: true });
  for (const r of rows) assert.ok(needs.some((n) => n.item.id === r.key), 'keep-list row for ' + r.name);

  assert.strictEqual(L4.questWikiUrl(task), 'https://escapefromtarkov.fandom.com/wiki/Gunsmith_-_Part_1');
  assert.strictEqual(L4.questWikiUrl({ name: 'Shooting Cans' }), 'https://escapefromtarkov.fandom.com/wiki/Shooting_Cans');
  assert.strictEqual(L4.questWikiUrl({ name: "The Punisher - Part 1", wikiLink: null }), "https://escapefromtarkov.fandom.com/wiki/The_Punisher_-_Part_1");
  assert.strictEqual(L4.questWikiUrl({ name: 'Bad Link', wikiLink: 'javascript:alert(1)' }), 'https://escapefromtarkov.fandom.com/wiki/Bad_Link', 'unsafe links are replaced');
  assert.strictEqual(L4.questWikiUrl({ name: 'Ambulances Again?' }), 'https://escapefromtarkov.fandom.com/wiki/Ambulances_Again%3F');
  console.log('Quest details tests passed');
}

// ---------- price check ----------
{
  const L5 = require('../src/logic.js');
  // Fee formula: grows when listing above the base price, never negative or fractional.
  const fee = L5.fleaFee(21000, 40000);
  assert.strictEqual(fee, 2131);
  assert.ok(L5.fleaFee(21000, 80000) > fee, 'higher price, higher fee');
  assert.strictEqual(L5.fleaFee(0, 1000), null, 'no base price, no fee');
  assert.ok(Number.isInteger(L5.fleaFee(1234, 5678)));

  const item = { basePrice: 21000, lastLowPrice: 40000, avg24hPrice: 41000, traders: [{ name: 'Therapist', price: 13000 }, { name: 'Fence', price: 8000 }, { name: 'Jaeger', price: 0 }] };
  let a = L5.sellAdvice(item, { enabled: true });
  assert.strictEqual(a.flea.net, 40000 - 2131);
  assert.deepStrictEqual(a.traders.map((t) => t.name), ['Therapist', 'Fence'], 'traders best first, zero prices dropped');
  assert.deepStrictEqual(a.best, { where: 'Flea market', net: 40000 - 2131 });
  a = L5.sellAdvice({ ...item, noFlea: true }, { enabled: true });
  assert.ok(/flea/i.test(a.flea.reason));
  assert.strictEqual(a.best.where, 'Therapist', 'banned on flea: best trader');
  a = L5.sellAdvice(item, { enabled: false });
  assert.strictEqual(a.best.where, 'Therapist', 'flea turned off: best trader');
  a = L5.sellAdvice({ basePrice: 100, lastLowPrice: 0, traders: [] }, {});
  assert.strictEqual(a.best, null);

  const items = [
    { id: 'salewa', name: 'Salewa first aid kit', shortName: 'Salewa' },
    { id: 'ai2', name: 'AI-2 medkit', shortName: 'AI-2' },
    { id: 'gpu', name: 'Graphics card', shortName: 'GPU' },
    { id: 'tushonka', name: 'Can of beef stew (Small)', shortName: 'Tushonka' },
    { id: 'tushonkaL', name: 'Can of beef stew (Large)', shortName: 'Tushonka' },
  ];
  const idx = L5.buildItemIndex(items);
  let m = L5.matchItemsInText('Salewa flrst aid klt\nExamined\n400/400', idx, 3);
  assert.strictEqual(m[0].item.id, 'salewa', 'OCR mistakes tolerated');
  m = L5.matchItemsInText('Graphlcs card\n0.3kg', idx, 3);
  assert.strictEqual(m[0].item.id, 'gpu');
  m = L5.matchItemsInText('Can of beef stew (Large)', idx, 3);
  assert.strictEqual(m[0].item.id, 'tushonkaL', 'closest variant first');
  assert.deepStrictEqual(L5.matchItemsInText('nothing useful here 12345', idx, 3), []);

  const needs = [{ item: { id: 'salewa' }, entries: [] }, { item: { id: 'group:x' }, group: true, members: [{ id: 'ai2' }], entries: [] }];
  assert.strictEqual(L5.keepRowsForItem(needs, 'salewa').length, 1);
  assert.strictEqual(L5.keepRowsForItem(needs, 'ai2')[0].group, true, 'category rows count');
  assert.deepStrictEqual(L5.keepRowsForItem(needs, 'gpu'), []);
  console.log('Price check tests passed');
}

// ---------- hotkeys ----------
{
  const L6 = require('../src/logic.js');
  assert.strictEqual(L6.normalizeHotkey('CommandOrControl+shift+k'), 'Ctrl+Shift+K');
  assert.strictEqual(L6.normalizeHotkey('Shift+Control+K'), 'Ctrl+Shift+K', 'modifier order does not matter');
  assert.strictEqual(L6.normalizeHotkey('f8'), 'F8');
  assert.strictEqual(L6.normalizeHotkey('Ctrl+K+J'), null, 'two keys');
  assert.strictEqual(L6.normalizeHotkey(''), null);
  assert.strictEqual(L6.normalizeHotkey(42), null);

  assert.deepStrictEqual(L6.hotkeyFromEvent({ code: 'KeyK', ctrlKey: true, shiftKey: true }), { accelerator: 'Ctrl+Shift+K' });
  assert.deepStrictEqual(L6.hotkeyFromEvent({ code: 'ControlLeft', ctrlKey: true }), { pending: 'Ctrl+' }, 'only modifiers so far');
  assert.deepStrictEqual(L6.hotkeyFromEvent({ code: 'F9', altKey: true }), { accelerator: 'Alt+F9' });
  assert.deepStrictEqual(L6.hotkeyFromEvent({ code: 'Numpad5', ctrlKey: true }), { accelerator: 'Ctrl+num5' });
  assert.ok(L6.hotkeyFromEvent({ code: 'AudioVolumeUp', ctrlKey: true }).error);

  assert.strictEqual(L6.hotkeyProblem('Ctrl+Shift+K'), null);
  assert.strictEqual(L6.hotkeyProblem('F8'), null, 'F-keys alone are fine');
  assert.ok(L6.hotkeyProblem('K'), 'a plain letter would break the game');
  assert.ok(L6.hotkeyProblem('Shift+K'), 'Shift+letter would break typing');
  assert.ok(L6.hotkeyProblem('Alt+F4'), 'reserved by Windows');
  assert.ok(L6.hotkeyProblem('Ctrl+C'), 'copy');
  assert.ok(L6.hotkeyProblem('Ctrl+Shift'), 'no key');

  const labels = { a: 'Show / hide' };
  assert.deepStrictEqual(L6.hotkeyProblems({ a: 'Ctrl+Shift+K', b: 'Ctrl+Shift+J' }, labels), {});
  const dup = L6.hotkeyProblems({ a: 'Ctrl+Shift+K', b: 'CommandOrControl+Shift+K' }, labels);
  assert.deepStrictEqual(Object.keys(dup), ['b']);
  assert.ok(/Show \/ hide/.test(dup.b), 'says what it clashes with');

  assert.strictEqual(L6.formatHotkey('CommandOrControl+Shift+K'), 'Ctrl+Shift+K');
  assert.strictEqual(L6.formatHotkey('Super+Alt+num5'), 'Alt+Win+Num 5');
  console.log('Hotkey tests passed');
}

// ---------- maps ----------
{
  const L7 = require('../src/logic.js');
  assert.ok(L7.MAPS.length >= 13, 'every map listed');
  const names = L7.MAPS.map((m) => m.name);
  for (const n of ['Customs', 'Factory', 'Ground Zero', 'Interchange', 'Lighthouse', 'Reserve', 'Shoreline', 'Streets of Tarkov', 'The Lab', 'The Labyrinth', 'Woods']) assert.ok(names.includes(n), n);
  assert.strictEqual(new Set(L7.MAPS.map((m) => m.slug)).size, L7.MAPS.length, 'no duplicate maps');
  const streets = L7.mapLinks(L7.MAPS.find((m) => m.name === 'Streets of Tarkov'));
  assert.strictEqual(streets.interactive, 'https://tarkov.dev/map/streets-of-tarkov');
  assert.strictEqual(streets.wiki, 'https://escapefromtarkov.fandom.com/wiki/Streets_of_Tarkov');
  for (const m of L7.MAPS) for (const u of Object.values(L7.mapLinks(m))) assert.ok(/^https:\/\/[^\s]+$/.test(u), u);
  console.log('Maps tests passed');
}

// ---------- traders that sell an item, item search, versions ----------
{
  const L8 = require('../src/logic.js');
  const offers = L8.sellerOffers({ sellers: [
    { name: 'Peacekeeper', level: 2, price: 85, currency: 'USD', priceRUB: 11000 },
    { name: 'Prapor', level: 1, price: 9000, currency: 'RUB', priceRUB: 9000 },
    { name: 'Prapor', level: 1, price: 9000, currency: 'RUB', priceRUB: 9000 },
    { name: 'Mechanic', level: 3, price: 0, currency: 'RUB', priceRUB: 0 },
    { name: 'Skier', level: 2, price: 12000, currency: 'RUB', priceRUB: 12000, quest: 'Friend from the West - Part 1' },
  ] });
  assert.deepStrictEqual(offers.map((o) => o.name), ['Prapor', 'Peacekeeper', 'Skier'], 'cheapest first, duplicates and zero prices dropped');
  assert.strictEqual(offers[2].quest, 'Friend from the West - Part 1');
  assert.deepStrictEqual(L8.sellerOffers({}), []);
  assert.deepStrictEqual(L8.sellerOffers(null), []);

  assert.strictEqual(L8.formatPrice(12345, 'RUB'), '12,345 ₽');
  assert.strictEqual(L8.formatPrice(85, 'USD'), '$85');
  assert.strictEqual(L8.formatPrice(99.6, 'EUR'), '€100');
  assert.strictEqual(L8.formatPrice(5), '5 ₽');

  const items = [
    { id: 'b', name: 'Bolts', shortName: 'Bolts' },
    { id: 'n', name: 'Screw nut', shortName: 'Nuts' },
    { id: 'p', name: 'Pack of bolts and nuts', shortName: 'BN' },
    { id: 'g', name: 'Graphics card', shortName: 'GPU' },
  ];
  assert.deepStrictEqual(L8.searchItems(items, 'bolt').map((i) => i.id), ['b', 'p']);
  assert.deepStrictEqual(L8.searchItems(items, 'gpu').map((i) => i.id), ['g'], 'short names match');
  assert.deepStrictEqual(L8.searchItems(items, 'bolt', new Set(['b'])).map((i) => i.id), ['p'], 'already shown items skipped');
  assert.deepStrictEqual(L8.searchItems(items, '  '), []);

  assert.strictEqual(L8.compareVersions('v1.0.10', '1.0.9'), 1, 'numeric, not alphabetical');
  assert.strictEqual(L8.compareVersions('1.0.2', 'v1.0.2'), 0);
  assert.strictEqual(L8.compareVersions('1.0.1', '1.1.0'), -1);
  assert.strictEqual(L8.compareVersions('2.0.0', '1.9.9'), 1);
  assert.strictEqual(L8.compareVersions('garbage', '1.0.0'), 0, 'unreadable is never "newer"');
  console.log('Trader offer, item search and version tests passed');
}

// ---------- collected counters ----------
{
  const L9 = require('../src/logic.js');
  const p = L9.normalizeProgress({ owned: { a: 3, b: 'x', c: -2, d: 2.7, e: 1e9 }, handIns: { t1: { a: 1 }, bad: 5 } });
  assert.deepStrictEqual(p.owned, { a: 3, d: 2, e: 9999 }, 'counts cleaned: whole numbers, 0..9999');
  assert.deepStrictEqual(p.handIns, { t1: { a: 1 } });
  assert.deepStrictEqual(L9.normalizeProgress(null).owned, {}, 'old saves without counters still load');

  const rec = { item: { id: 'a' }, total: 3, altTotal: 0 };
  assert.strictEqual(L9.needTarget(rec), 3);
  assert.strictEqual(L9.needTarget({ item: { id: 'x' }, total: 2, altTotal: 1 }), 3, 'alternatives count toward the target');
  assert.strictEqual(L9.isCollected(p, rec), true);
  assert.strictEqual(L9.isCollected(L9.normalizeProgress({ owned: { a: 2 } }), rec), false);
  assert.strictEqual(L9.isCollected(p, { item: { id: 'z' }, total: 0, altTotal: 0 }), false, 'nothing needed is never "collected"');

  // Handing in 3 of 8 bolts takes 3 off; only what you have is taken.
  const r = L9.consumeOwned({ bolts: 5, wires: 1, gpu: 2 }, { bolts: 8, wires: 3, gpu: 2 }, { bolts: 5, gpu: 2 });
  assert.deepStrictEqual(r.owned, { bolts: 2, gpu: 2 });
  assert.deepStrictEqual(r.used, { bolts: 3, wires: 1 });
  assert.deepStrictEqual(L9.restoreOwned(r.owned, r.used), { bolts: 5, wires: 1, gpu: 2 }, 'undo gives them back exactly');
  assert.deepStrictEqual(L9.consumeOwned({}, { a: 3 }, {}).used, {}, 'nothing collected, nothing taken');
  assert.deepStrictEqual(L9.consumeOwned({ a: 3 }, { a: 3 }, { a: 5 }).owned, { a: 3 }, 'a rising need takes nothing');
  console.log('Collected counter tests passed');
}

// ---------- colour themes ----------
{
  const LT = require('../src/logic.js');
  assert.strictEqual(LT.normalizeTheme(null).id, 'stash', 'no saved theme -> default');
  assert.strictEqual(LT.normalizeTheme({ id: 'nonsense' }).id, 'stash');
  assert.deepStrictEqual(LT.normalizeTheme({ id: 'night', colors: { bg: '#ffffff' } }).colors, LT.THEMES.find((t) => t.id === 'night').colors, 'a preset ignores stray colours');
  const c = LT.normalizeTheme({ id: 'custom', colors: { bg: '#FF0000', text: 'red', line: '#123' } });
  assert.strictEqual(c.colors.bg, '#ff0000');
  assert.strictEqual(c.colors.text, LT.THEMES[0].colors.text, 'bad colours fall back to the default');
  assert.strictEqual(c.colors.line, LT.THEMES[0].colors.line);
  for (const t of LT.THEMES) {
    assert.deepStrictEqual(LT.themeWarnings(t), [], `${t.name} is readable`);
    const v = LT.themeVars(t);
    for (const k of ['--t-bg', '--t-line', '--t-text', '--t-accent', '--t-plate', '--t-plate-text', '--t-bright-to']) assert.ok(v[k], `${t.id} sets ${k}`);
  }
  assert.strictEqual(LT.themeVars({ id: 'arctic' })['--t-bright-to'], 'black', 'light theme brightens towards black');
  assert.strictEqual(LT.themeVars(null)['--t-bright-to'], 'white');
  assert.strictEqual(LT.themeWarnings({ id: 'custom', colors: { bg: '#202020', text: '#303030', line: '#3b3f41', accent: '#c2ab78', plate: '#c4c7c3' } }).length, 1, 'unreadable text is flagged');
  console.log('Theme tests passed');
}

// ---------- tidying downloaded data ----------
{
  const LC = require('../src/logic.js');
  const fixture = require('./fixture.json');
  const raw = fixture.data || fixture;
  const same = LC.cleanGameData(raw);
  assert.strictEqual(same.dropped, 0, 'good data loses nothing');
  assert.deepStrictEqual(LC.buildNeeds(same.data, LC.normalizeProgress(null)), LC.buildNeeds(raw, LC.normalizeProgress(null)));

  const broken = {
    extra: 'kept',
    tasks: [
      raw.tasks[0],
      null,
      { id: 'x' },
      { ...raw.tasks[0], id: 'odd', trader: null, objectives: 'nope', taskRequirements: [{ task: null }] },
    ],
    hideoutStations: [
      { id: 's', name: 'Odd', levels: 42 },
      { id: 's2', name: 'Half', levels: [null, { level: 1, itemRequirements: [{ count: 2, item: null }, { count: 1, item: { id: 'b', name: 'Bolts' } }] }] },
    ],
  };
  const c = LC.cleanGameData(broken);
  assert.strictEqual(c.data.extra, 'kept', 'other fields pass through');
  assert.deepStrictEqual(c.data.tasks.map((t) => t.id), [raw.tasks[0].id, 'odd'], 'only the unusable quests go');
  assert.deepStrictEqual(c.data.tasks[1].objectives, []);
  assert.strictEqual(c.data.tasks[1].trader.name, 'Unknown trader');
  assert.deepStrictEqual(c.data.hideoutStations[0].levels, []);
  assert.deepStrictEqual(c.data.hideoutStations[1].levels[0].itemRequirements.map((r) => r.item.id), ['b']);
  assert.ok(c.dropped >= 5);
  const needs = LC.buildNeeds(c.data, LC.normalizeProgress(null));
  assert.ok(Array.isArray(needs) && needs.some((r) => r.item.id === 'b'), 'the app still works out what it can');
  assert.deepStrictEqual(LC.cleanGameData(null).data.tasks, [], 'nothing at all is handled too');
  console.log('Data tidy-up tests passed');
}

// ---------- quest locations and maps ----------
{
  const LM = require('../src/logic.js');
  // Places come out the same whatever shape tarkov.dev sends them in.
  const p = LM.objectivePlaces({
    description: 'Mark it', maps: [{ id: 'cu' }, 'wo'],
    zones: [{ map: { id: 'cu' }, position: { x: 1.234, y: 2, z: '3' }, outline: [{ x: 0, y: 0, z: 0 }, { x: 1, z: 1 }, null] }, { map: null, position: { x: 1, z: 1 } }],
    possibleLocations: [{ map: 'sh', positions: [{ x: 5, y: 1, z: 6 }, { x: 'bad' }] }],
    questItem: { name: 'Folder' },
  });
  assert.deepStrictEqual(p, { description: 'Mark it', maps: ['cu', 'wo', 'sh'], zones: [{ map: 'cu', x: 1.2, y: 2, z: 3, outline: [[0, 0], [1, 1]] }], spots: [{ map: 'sh', x: 5, y: 1, z: 6 }], questItem: 'Folder' });
  assert.deepStrictEqual(LM.objectivePlaces(null), { description: '', maps: [], zones: [], spots: [] });
  assert.strictEqual(LM.mapKeyFor('night-factory'), 'factory');
  assert.strictEqual(LM.mapKeyFor('ground-zero-21'), 'ground-zero');

  // Map placement matches tarkov.dev: Customs is 256 x 129 at zoom 0 (the
  // shape of its drawing), rotated 180 degrees.
  const defs = LM.trimMapDefs([{ maps: [
    { key: 'customs', projection: 'interactive', svgPath: 'https://assets.tarkov.dev/maps/svg/Customs.svg', transform: [0.23896557775529176, 168.6241482183996, 0.23896557775529176, 136.3617596092633], coordinateRotation: 180, bounds: [[705.64, -305.53], [-365.64, 235.54]], labels: [{ position: [200, 150], text: 'Dorms' }, { bad: 1 }] },
    { key: 'customs-2d', projection: '2D' },
  ] }]);
  assert.deepStrictEqual(Object.keys(defs), ['customs'], 'only interactive maps are kept');
  assert.strictEqual(defs.customs.labels.length, 1);
  const pr = LM.mapProjector(defs.customs);
  assert.ok(Math.abs(pr.rect.right - pr.rect.left - 256) < 0.01 && Math.abs(pr.rect.bottom - pr.rect.top - 129.3) < 0.1);
  const a = pr.project(0, 0);
  const b = pr.project(10, 0);
  assert.ok(b.x < a.x, 'rotated 180°: east in the game is left on the picture');
  assert.ok(pr.inBounds(200, 150) && !pr.inBounds(900, 0));

  // Which quests go on the map.
  const tasks = [
    { id: 'a', name: 'A', factionName: 'Any', taskRequirements: [], objectives: [{ zones: [{ map: 'cu', x: 1, y: 0, z: 2 }], spots: [], maps: ['cu'] }, { zones: [], spots: [], maps: ['cu'] }] },
    { id: 'b', name: 'B', factionName: 'Any', taskRequirements: [{ task: { id: 'a' }, status: ['complete'] }], objectives: [{ zones: [], spots: [{ map: 'wo', x: 3, y: 0, z: 4 }], maps: ['wo'] }] },
    { id: 'c', name: 'C', factionName: 'BEAR', taskRequirements: [], objectives: [] },
  ];
  const prog = LM.normalizeProgress({ faction: 'USEC', activeTasks: { b: true } });
  assert.deepStrictEqual(LM.mapQuestList(tasks, prog, 'available').map((t) => t.id), ['a'], 'B waits for A; C is the other faction');
  assert.deepStrictEqual(LM.mapQuestList(tasks, prog, 'active').map((t) => t.id), ['b']);
  assert.deepStrictEqual(LM.mapQuestList(tasks, prog, 'all').map((t) => t.id), ['a', 'b']);
  const done = LM.normalizeProgress({ completedTasks: { a: true } });
  assert.ok(LM.questIsAvailable(tasks[1], done), 'B opens once A is done');
  const places = LM.questPlacesOnMap(tasks, ['cu']);
  assert.strictEqual(places.marks.length, 1);
  assert.strictEqual(places.general.length, 1, '"anywhere on the map" objectives are listed, not drawn');
  assert.strictEqual(LM.questPlacesOnMap(tasks, ['wo']).marks[0].kind, 'item');
  console.log('Map tests passed');
}
