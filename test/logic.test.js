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
