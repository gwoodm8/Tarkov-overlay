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
