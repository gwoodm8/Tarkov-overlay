// Pure data logic: works out which items you still need, given the game data
// from tarkov.dev and your own progress. Loaded by the overlay page and by the tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KeepLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Objective types that take items out of your stash.
  const CONSUMING_OBJECTIVES = new Set(['giveItem', 'plantItem']);

  // Roubles, dollars and euros: not worth listing as "keep" items.
  const CURRENCY_IDS = new Set([
    '5449016a4bdc2d6f028b456f',
    '5696686a4bdc2da3298b456a',
    '569668774bdc2da2298b4568',
  ]);

  const DEFAULT_PROGRESS = {
    completedTasks: {},  // taskId -> true
    activeTasks: {},     // taskId -> true, as seen by the last screen scan
    hideout: {},         // stationId -> level already built (0 = not built)
    faction: 'Any',      // 'Any' | 'BEAR' | 'USEC'
    gameMode: 'regular', // 'regular' (PvP) | 'pve'
    kappaOnly: false,    // only count quests required for Kappa
    includeOptional: false,
    showQuests: true,
    showHideout: true,
    owned: {},           // keep-row key (item id or "group:...") -> how many you have put aside
    handIns: {},         // taskId -> { key: n } taken off `owned` when that quest was ticked
  };

  function normalizeProgress(p) {
    return Object.assign({}, DEFAULT_PROGRESS, p || {}, {
      completedTasks: Object.assign({}, (p && p.completedTasks) || {}),
      hideout: Object.assign({}, (p && p.hideout) || {}),
      activeTasks: Object.assign({}, (p && p.activeTasks) || {}),
      owned: cleanCounts(p && p.owned),
      handIns: Object.fromEntries(Object.entries((p && p.handIns) || {})
        .filter(([, v]) => v && typeof v === 'object')
        .map(([k, v]) => [k, cleanCounts(v)])),
    });
  }

  // Whole numbers from 0 to 9999; zeros are left out.
  function cleanCounts(o) {
    const out = {};
    for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {})) {
      const n = Math.min(9999, Math.floor(Number(v)));
      if (n > 0) out[k] = n;
    }
    return out;
  }

  function taskIsRelevant(task, progress) {
    if (progress.completedTasks[task.id]) return false;
    const f = task.factionName;
    if (progress.faction !== 'Any' && f && f !== 'Any' && f !== progress.faction) return false;
    if (progress.kappaOnly && !task.kappaRequired) return false;
    return true;
  }

  function itemNeedsFromTask(task) {
    const out = [];
    for (const obj of task.objectives || []) {
      if (!obj || !CONSUMING_OBJECTIVES.has(obj.type) || !obj.items || !obj.items.length) continue;
      out.push(obj);
    }
    return out;
  }

  // Returns an array of { item, total, firTotal, entries: [...] } sorted by name.
  // Each entry: { kind: 'quest'|'hideout', label, sub, count, fir, alternatives, optional, taskId?, stationId? }
  // ---------- category requirements ("any BEAR dogtag", "any keycard") ----------

  // An objective that accepts many different items, or several items that
  // share one name (like the dogtag variants), is shown as one category row
  // instead of a row per item. Small "either of these 2-3 items" choices keep
  // their own rows.
  const GROUP_MIN_ITEMS = 4;

  function isCategoryObjective(items) {
    if (!items || items.length < 2) return false;
    const names = new Set(items.map((i) => i.name));
    return items.length >= GROUP_MIN_ITEMS || names.size < items.length;
  }

  // Names a category from what its items have in common:
  // "Dogtag BEAR" x15 -> "Any BEAR Dogtag"; "Dogtag BEAR" + "Dogtag USEC" -> "Any Dogtag";
  // "TerraGroup Labs keycard (Red)", "(Blue)"... -> "Any TerraGroup Labs keycard".
  function categoryName(items) {
    const names = Array.from(new Set(items.map((i) => String(i.name || '').trim()).filter(Boolean)));
    const tidy = (n) => n.replace(/[\s\-–(:,]+$/, '').trim();
    const dogtag = (n) => n.replace(/^Dogtag\s+(\S+)$/i, (_, side) => `${side} Dogtag`);
    if (!names.length) return `Any of ${items.length} items`;
    if (names.length === 1) return 'Any ' + dogtag(tidy(names[0]));

    const split = names.map((n) => n.split(/\s+/));
    // Words all names start with.
    const prefix = [];
    for (let i = 0; i < split[0].length; i++) {
      const w = split[0][i];
      if (split.every((ws) => ws[i] && ws[i].toLowerCase() === w.toLowerCase())) prefix.push(w);
      else break;
    }
    const pre = tidy(prefix.join(' '));
    if (pre.length >= 3) return 'Any ' + dogtag(pre);

    // Otherwise, words every name contains ("keycard").
    const small = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'for', 'to', '-', '(', ')']);
    const clean = (w) => w.toLowerCase().replace(/[^a-z0-9#]/g, '');
    const common = split[0].filter((w) => clean(w) && !small.has(clean(w)) &&
      split.every((ws) => ws.some((x) => clean(x) === clean(w))));
    if (common.length) return 'Any ' + common.join(' ').replace(/[()]/g, '');

    return `Any of ${items.length} items`;
  }

  function buildNeeds(data, rawProgress) {
    const progress = normalizeProgress(rawProgress);
    const byItem = new Map();

    function add(item, entry) {
      if (!item || CURRENCY_IDS.has(item.id)) return;
      let rec = byItem.get(item.id);
      if (!rec) {
        rec = { item, total: 0, firTotal: 0, altTotal: 0, entries: [] };
        byItem.set(item.id, rec);
      }
      rec.entries.push(entry);
      // An objective that accepts any of several items is not added to totals
      // of each one, which would overstate what you need.
      if (!entry.alternatives) {
        rec.total += entry.count;
        if (entry.fir) rec.firTotal += entry.count;
      } else {
        rec.altTotal += entry.count;
      }
    }

    // One row for a whole category objective; quests asking for the same
    // category add up in it.
    function addGroup(items, entry) {
      const usable = items.filter((i) => i && !CURRENCY_IDS.has(i.id));
      if (!usable.length) return;
      const name = categoryName(usable);
      const key = 'group:' + name.toLowerCase();
      let rec = byItem.get(key);
      if (!rec) {
        rec = {
          item: { id: key, name, shortName: '', iconLink: (usable.find((i) => i.iconLink) || {}).iconLink || null },
          group: true,
          members: [],
          total: 0, firTotal: 0, altTotal: 0, entries: [],
        };
        byItem.set(key, rec);
      }
      const known = new Set(rec.members.map((m) => m.id));
      for (const i of usable) if (!known.has(i.id)) rec.members.push(i);
      rec.item.shortName = `${rec.members.length} items`;
      rec.entries.push(entry);
      rec.altTotal += entry.count;
    }

    if (progress.showQuests) {
      for (const task of (data && data.tasks) || []) {
        if (!taskIsRelevant(task, progress)) continue;
        for (const obj of itemNeedsFromTask(task)) {
          if (obj.optional && !progress.includeOptional) continue;
          const alternatives = obj.items.length > 1 ? obj.items.length : 0;
          if (isCategoryObjective(obj.items)) {
            addGroup(obj.items, {
              kind: 'quest',
              label: task.name,
              sub: task.trader ? task.trader.name : '',
              count: obj.count,
              fir: !!obj.foundInRaid,
              alternatives,
              optional: !!obj.optional,
              kappa: !!task.kappaRequired,
              taskId: task.id,
              wikiLink: task.wikiLink || null,
            });
            continue;
          }
          for (const item of obj.items) {
            add(item, {
              kind: 'quest',
              label: task.name,
              sub: task.trader ? task.trader.name : '',
              count: obj.count,
              fir: !!obj.foundInRaid,
              alternatives,
              optional: !!obj.optional,
              kappa: !!task.kappaRequired,
              taskId: task.id,
              wikiLink: task.wikiLink || null,
            });
          }
        }
      }
    }

    if (progress.showHideout) {
      for (const station of (data && data.hideoutStations) || []) {
        const built = progress.hideout[station.id] || 0;
        for (const lvl of station.levels || []) {
          if (lvl.level <= built) continue;
          for (const req of lvl.itemRequirements || []) {
            add(req.item, {
              kind: 'hideout',
              label: station.name,
              sub: 'Level ' + lvl.level,
              count: req.count,
              fir: false,
              alternatives: 0,
              optional: false,
              stationId: station.id,
            });
          }
        }
      }
    }

    const list = Array.from(byItem.values());
    for (const rec of list) {
      rec.entries.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'quest' ? -1 : 1));
    }
    list.sort((a, b) => a.item.name.localeCompare(b.item.name));
    return list;
  }

  function normalize(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Matches item name or short name; every word typed must appear.
  function searchNeeds(needs, query) {
    const words = normalize(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    const scored = [];
    for (const rec of needs) {
      const name = normalize(rec.item.name);
      const short = normalize(rec.item.shortName);
      const members = rec.group ? rec.members.map((m) => normalize(m.name) + ' ' + normalize(m.shortName)).join(' ') : '';
      const hay = name + ' ' + short + ' ' + members;
      if (!words.every((w) => hay.includes(w))) continue;
      const q = words.join(' ');
      let score = 3;
      if (short === q || name === q) score = 0;
      else if (short.startsWith(q)) score = 1;
      else if (name.startsWith(q)) score = 2;
      scored.push({ rec, score });
    }
    scored.sort((a, b) => a.score - b.score || a.rec.item.name.localeCompare(b.rec.item.name));
    return scored.map((s) => s.rec);
  }

  // A requirement means "must be finished" only when its status is just "complete".
  // Some quests unlock while another is merely active or failed; those don't count.
  function requiresCompletion(req) {
    const st = req && req.status;
    if (!st || !st.length) return true; // older cached data has no status
    return st.every((x) => x === 'complete');
  }

  // All quests that must be finished before this one (transitively).
  function prerequisites(tasks, taskId) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const seen = new Set();
    const stack = [taskId];
    while (stack.length) {
      const t = byId.get(stack.pop());
      if (!t) continue;
      for (const r of t.taskRequirements || []) {
        const id = r && r.task && r.task.id;
        if (id && requiresCompletion(r) && !seen.has(id)) {
          seen.add(id);
          stack.push(id);
        }
      }
    }
    seen.delete(taskId);
    return Array.from(seen);
  }

  // ---------- screen scan: matching OCR text to quest names ----------

  function levenshtein(a, b) {
    if (a === b) return 0;
    const prev = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      let diag = prev[0];
      prev[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = prev[j];
        prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
        diag = tmp;
      }
    }
    return prev[b.length];
  }

  function similarity(a, b) {
    const len = Math.max(a.length, b.length);
    return len ? 1 - levenshtein(a, b) / len : 1;
  }

  // OCR often confuses these; map them together before comparing.
  function ocrNormalize(s) {
    return normalize(s)
      .replace(/[|!l1]/g, 'i')
      .replace(/0/g, 'o')
      .replace(/5/g, 's')
      .replace(/8/g, 'b');
  }

  // Finds quest names in OCR text. A row on the task screen holds the name
  // plus trader, map and status, so names are compared against runs of words
  // within each line rather than whole lines.
  // Returns [{ task, line, score }], best match per quest.
  function matchTasksInText(text, tasks, faction) {
    const candidates = [];
    for (const t of tasks || []) {
      const f = t.factionName;
      if (faction && faction !== 'Any' && f && f !== 'Any' && f !== faction) continue;
      const norm = ocrNormalize(t.name);
      if (!norm) continue;
      candidates.push({ task: t, norm, words: norm.split(' ').length });
    }

    const found = new Map();
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const words = ocrNormalize(line).split(' ').filter(Boolean);
      if (!words.length) continue;
      const lineBest = new Map(); // task id -> score, for this line
      for (const c of candidates) {
        // Short names must match exactly; longer ones may have a few OCR errors.
        const threshold = c.norm.length <= 5 ? 1 : c.norm.length <= 10 ? 0.86 : 0.8;
        let best = 0;
        for (let k = Math.max(1, c.words - 1); k <= c.words + 1; k++) {
          for (let i = 0; i + k <= words.length; i++) {
            const chunk = words.slice(i, i + k).join(' ');
            if (Math.abs(chunk.length - c.norm.length) > c.norm.length * 0.3 + 1) continue;
            const sim = similarity(chunk, c.norm);
            if (sim > best) best = sim;
            if (best === 1) break;
          }
          if (best === 1) break;
        }
        if (best >= threshold) lineBest.set(c.task.id, { task: c.task, score: best });
      }
      // On one line, a longer name that matches beats a shorter name hidden
      // inside it ("Gunsmith - Part 12" vs "Gunsmith - Part 1").
      let top = 0;
      for (const m of lineBest.values()) top = Math.max(top, m.score);
      for (const m of lineBest.values()) {
        if (m.score < top) continue;
        const prev = found.get(m.task.id);
        if (!prev || m.score > prev.score) found.set(m.task.id, { task: m.task, line, score: m.score });
      }
    }
    return Array.from(found.values()).sort((a, b) => a.task.name.localeCompare(b.task.name));
  }

  // Given the quests seen as active, works out what to change:
  // active quests are not done; everything that had to be finished before them is.
  function planFromActive(tasks, activeIds, completedTasks) {
    const active = new Set(activeIds);
    const toComplete = new Set();
    for (const id of active) {
      for (const p of prerequisites(tasks, id)) if (!active.has(p)) toComplete.add(p);
    }
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const done = completedTasks || {};
    return {
      newlyDone: Array.from(toComplete).filter((id) => !done[id]).map((id) => byId.get(id)).filter(Boolean),
      alreadyDone: Array.from(toComplete).filter((id) => done[id]).length,
      untick: Array.from(active).filter((id) => done[id]).map((id) => byId.get(id)).filter(Boolean),
    };
  }

  // ---------- hideout: upgrade including prerequisites ----------

  // Works out every module level that has to be built before `stationId` can
  // reach `targetLevel`, given the levels already built (`built`: id -> level).
  // Each step is one level of one module; steps come in an order that can be
  // built: a step's own earlier level and every module level it requires come
  // before it. Modules are only raised to the lowest level actually required.
  //
  // Returns {
  //   steps: [{ stationId, name, level }],          in build order
  //   groups: [{ stationId, name, from, to }],      consecutive steps merged, for display
  //   prerequisites: number of modules other than the target that get upgraded,
  //   items: [{ item, count }], money: [{ item, count }],
  //   traders: [{ name, value, requirementType }], skills: [{ name, level }],
  //   buildTime: seconds (null if unknown), problems: [text]
  // }
  function planHideoutUpgrade(stations, built, stationId, targetLevel) {
    const byId = new Map((stations || []).map((st) => [st.id, st]));
    const levelOf = (id) => (built && built[id]) || 0;
    const done = new Set(); // "id:level" already planned
    const inProgress = new Set(); // for spotting circular requirements
    const steps = [];
    const problems = [];

    function visit(id, level) {
      if (level <= levelOf(id)) return;
      const key = id + ':' + level;
      if (done.has(key)) return;
      const st = byId.get(id);
      if (!st) {
        problems.push(`A required module (${id}) is missing from the game data.`);
        done.add(key);
        return;
      }
      const lvl = (st.levels || []).find((l) => l.level === level);
      if (!lvl) {
        problems.push(`${st.name} has no level ${level} in the game data.`);
        done.add(key);
        return;
      }
      if (inProgress.has(key)) {
        problems.push(`${st.name} level ${level} requires itself through other modules.`);
        return;
      }
      inProgress.add(key);
      if (level - 1 > levelOf(id)) visit(id, level - 1);
      for (const r of lvl.stationLevelRequirements || []) {
        const rid = r && r.station && r.station.id;
        if (rid) visit(rid, r.level);
      }
      inProgress.delete(key);
      done.add(key);
      steps.push({ stationId: id, name: st.name, level, data: lvl });
    }

    visit(stationId, targetLevel);
    const ordered = keepModulesTogether(steps, stationId);

    const groups = [];
    for (const step of ordered) {
      const last = groups[groups.length - 1];
      if (last && last.stationId === step.stationId && last.to === step.level - 1) last.to = step.level;
      else groups.push({ stationId: step.stationId, name: step.name, from: step.level - 1, to: step.level });
    }

    const itemTotals = new Map();
    const traders = new Map();
    const skills = new Map();
    let buildTime = 0;
    for (const step of ordered) {
      const lvl = step.data;
      for (const r of lvl.itemRequirements || []) {
        if (!r || !r.item) continue;
        const rec = itemTotals.get(r.item.id) || { item: r.item, count: 0 };
        rec.count += r.count;
        itemTotals.set(r.item.id, rec);
      }
      for (const r of lvl.traderRequirements || []) {
        if (!r || !r.trader) continue;
        const k = r.trader.name + '|' + (r.requirementType || 'level');
        const prev = traders.get(k);
        if (!prev || r.value > prev.value) traders.set(k, { name: r.trader.name, value: r.value, requirementType: r.requirementType || 'level' });
      }
      for (const r of lvl.skillRequirements || []) {
        if (!r) continue;
        const prev = skills.get(r.name);
        if (!prev || r.level > prev.level) skills.set(r.name, { name: r.name, level: r.level });
      }
      if (buildTime != null) buildTime = lvl.constructionTime == null ? null : buildTime + lvl.constructionTime;
    }
    const all = Array.from(itemTotals.values()).sort((a, b) => a.item.name.localeCompare(b.item.name));

    return {
      steps: ordered.map(({ stationId: id, name, level }) => ({ stationId: id, name, level })),
      groups,
      prerequisites: new Set(steps.filter((x) => x.stationId !== stationId).map((x) => x.stationId)).size,
      items: all.filter((r) => !CURRENCY_IDS.has(r.item.id)),
      money: all.filter((r) => CURRENCY_IDS.has(r.item.id)),
      traders: Array.from(traders.values()),
      skills: Array.from(skills.values()),
      buildTime: ordered.length ? buildTime : 0,
      problems,
    };
  }

  // Reorders planned steps so each module's levels stay together where the
  // requirements allow it ("Vents 0 -> 2, then Generator 0 -> 2" rather than
  // alternating). Modules that others depend on come first; the target is last.
  // The result is still a valid build order: a step only comes once its own
  // earlier level and every module level it requires are in place.
  function keepModulesTogether(steps, targetId) {
    const stations = [];
    const needsOf = new Map(); // station -> stations its planned levels require
    for (const st of steps) {
      if (!needsOf.has(st.stationId)) { needsOf.set(st.stationId, new Set()); stations.push(st.stationId); }
      for (const r of st.data.stationLevelRequirements || []) {
        const rid = r && r.station && r.station.id;
        if (rid && rid !== st.stationId) needsOf.get(st.stationId).add(rid);
      }
    }
    // Rank modules: what they depend on first (depth-first; a circular pair
    // just keeps the order it was found in).
    const rank = new Map();
    const seen = new Set();
    const place = (id) => {
      if (seen.has(id)) return;
      seen.add(id);
      for (const dep of needsOf.get(id) || []) if (needsOf.has(dep)) place(dep);
      rank.set(id, rank.size);
    };
    for (const id of stations) if (id !== targetId) place(id);
    place(targetId);

    // Build in rank order, taking any step whose requirements are met.
    // Each planned module starts at its built level (one below its first planned step).
    const have = new Map();
    const levelNow = (id) => have.get(id) || 0;
    const firstLevel = new Map();
    for (const st of steps) firstLevel.set(st.stationId, Math.min(firstLevel.get(st.stationId) ?? Infinity, st.level));
    for (const [id, first] of firstLevel) have.set(id, first - 1);
    const ready = (st) => levelNow(st.stationId) === st.level - 1 &&
      (st.data.stationLevelRequirements || []).every((r) => {
        const rid = r && r.station && r.station.id;
        // Modules not in the plan already meet their requirement.
        return !rid || !needsOf.has(rid) || levelNow(rid) >= r.level;
      });
    const remaining = steps.slice();
    const out = [];
    while (remaining.length) {
      let best = -1;
      for (let i = 0; i < remaining.length; i++) {
        if (!ready(remaining[i])) continue;
        if (best < 0 || rank.get(remaining[i].stationId) < rank.get(remaining[best].stationId) ||
          (remaining[i].stationId === remaining[best].stationId && remaining[i].level < remaining[best].level)) best = i;
      }
      if (best < 0) return steps; // shouldn't happen; keep the original valid order
      const [st] = remaining.splice(best, 1);
      have.set(st.stationId, st.level);
      out.push(st);
    }
    return out;
  }

  // Applies a plan to a copy of the built levels. Returns { levels, before },
  // where `before` holds the previous level of every module it changed, so the
  // whole batch can be undone in one go.
  function applyHideoutPlan(built, plan) {
    const levels = Object.assign({}, built);
    const before = {};
    for (const step of plan.steps) {
      if (!(step.stationId in before)) before[step.stationId] = levels[step.stationId] || 0;
      levels[step.stationId] = Math.max(levels[step.stationId] || 0, step.level);
    }
    return { levels, before };
  }

  // ---------- quest details (Quests tab drop-down) ----------

  // The items a quest takes from your stash, one row per hand-in, using the
  // same rules as the keep list: category hand-ins become one "Any ..." row,
  // small "either of these" choices list their items, and money is left out.
  // Each row: { key, name, items, count, fir, optional, kind: 'item'|'choice'|'category' }
  // `key` is the keep-list row it adds to (item id, or "group:<name>").
  function questItemRows(task) {
    const rows = [];
    for (const obj of itemNeedsFromTask(task)) {
      const items = obj.items.filter((i) => i && !CURRENCY_IDS.has(i.id));
      if (!items.length) continue;
      const base = { count: obj.count, fir: !!obj.foundInRaid, optional: !!obj.optional };
      if (isCategoryObjective(items)) {
        const name = categoryName(items);
        rows.push({ ...base, kind: 'category', key: 'group:' + name.toLowerCase(), name, items });
      } else if (items.length > 1) {
        rows.push({ ...base, kind: 'choice', key: items[0].id, name: items.map((i) => i.name).join(' or '), items });
      } else {
        rows.push({ ...base, kind: 'item', key: items[0].id, name: items[0].name, items });
      }
    }
    return rows;
  }

  // The quest's page on the Escape from Tarkov wiki (Fandom). Uses the link
  // from the game data when it is a proper https wiki address, otherwise
  // builds the standard one from the quest name.
  const WIKI_BASE = 'https://escapefromtarkov.fandom.com/wiki/';
  function questWikiUrl(task) {
    const link = task && task.wikiLink;
    if (typeof link === 'string' && /^https:\/\/escapefromtarkov\.fandom\.com\/wiki\/\S+$/.test(link)) return link;
    const title = String((task && task.name) || '').trim().replace(/\s+/g, '_');
    return title ? WIKI_BASE + encodeURIComponent(title).replace(/%2F/g, '/').replace(/%3A/g, ':') : null;
  }

  // ---------- price check ----------

  // Flea market listing fee, using the game's published formula. Rates come
  // from the game data (both about 0.03). Hideout bonuses (Intelligence
  // Center) that lower the fee are not included, so this is an upper estimate.
  function fleaFee(basePrice, price, rates, count) {
    const V0 = Number(basePrice);
    const VR = Number(price);
    if (!(V0 > 0) || !(VR > 0)) return null;
    const Ti = (rates && rates.sellOfferFeeRate) || 0.03;
    const Tr = (rates && rates.sellRequirementFeeRate) || 0.03;
    const Q = count || 1;
    let PO = Math.log10(V0 / VR);
    if (VR < V0) PO = Math.pow(PO, 1.08);
    let PR = Math.log10(VR / V0);
    if (VR >= V0) PR = Math.pow(PR, 1.08);
    return Math.ceil(V0 * Ti * Math.pow(4, PO) * Q + VR * Tr * Math.pow(4, PR) * Q);
  }

  // Where to sell one item. `item` is a price entry: { basePrice, lastLowPrice,
  // avg24hPrice, noFlea, traders: [{ name, price }] } (prices in roubles).
  // Returns { flea: { price, avg, fee, net, reason } | null, traders: [...] best first,
  //           best: { where, net } | null }
  function sellAdvice(item, flea) {
    const traders = ((item && item.traders) || [])
      .filter((t) => t && t.price > 0)
      .sort((a, b) => b.price - a.price);
    let fleaInfo = null;
    if (item) {
      if (flea && flea.enabled === false) fleaInfo = { reason: 'The flea market is turned off in this game mode.' };
      else if (item.noFlea) fleaInfo = { reason: "Can't be sold on the flea market." };
      else if (item.lastLowPrice > 0) {
        // List just under the current lowest offer, which is what usually sells.
        const price = item.lastLowPrice;
        const fee = fleaFee(item.basePrice, price, flea);
        fleaInfo = { price, avg: item.avg24hPrice || null, fee, net: fee == null ? price : price - fee };
      } else fleaInfo = { reason: 'No recent flea market price.' };
    }
    const options = [];
    if (fleaInfo && fleaInfo.net > 0) options.push({ where: 'Flea market', net: fleaInfo.net });
    if (traders.length) options.push({ where: traders[0].name, net: traders[0].price });
    options.sort((a, b) => b.net - a.net);
    return { flea: fleaInfo, traders, best: options[0] || null };
  }

  // Index of item names for matching OCR text quickly: each word (and the
  // first four letters of each word, which survive OCR mistakes at the end)
  // points at the items whose name contains it.
  function buildItemIndex(items) {
    const entries = [];
    const byKey = new Map();
    const addKey = (k, i) => {
      if (!byKey.has(k)) byKey.set(k, new Set());
      byKey.get(k).add(i);
    };
    for (const item of items || []) {
      if (!item || !item.name) continue;
      const norm = ocrNormalize(item.name);
      if (!norm) continue;
      const i = entries.push({ item, norm, words: norm.split(' ').length }) - 1;
      for (const w of norm.split(' ')) {
        if (w.length >= 3) addKey(w, i);
        if (w.length >= 5) addKey(w.slice(0, 4) + '*', i);
      }
    }
    return { entries, byKey };
  }

  // Best similarity between `norm` (a name) and any run of words in `words`.
  function bestWindowScore(words, norm, nameWords) {
    let best = 0;
    for (let k = Math.max(1, nameWords - 1); k <= nameWords + 1; k++) {
      for (let i = 0; i + k <= words.length; i++) {
        const chunk = words.slice(i, i + k).join(' ');
        if (Math.abs(chunk.length - norm.length) > norm.length * 0.3 + 1) continue;
        const sim = similarity(chunk, norm);
        if (sim > best) best = sim;
        if (best === 1) return 1;
      }
    }
    return best;
  }

  // Finds item names in OCR text (the tooltip around the mouse).
  // Returns up to `limit` matches [{ item, score, line }], best first: higher
  // score, then longer names, which are more specific ("Salewa first aid kit"
  // before "Salewa").
  function matchItemsInText(text, index, limit) {
    const found = new Map();
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const words = ocrNormalize(line).split(' ').filter(Boolean);
      if (!words.length) continue;
      const candidates = new Set();
      for (const w of words) {
        for (const i of index.byKey.get(w) || []) candidates.add(i);
        if (w.length >= 5) for (const i of index.byKey.get(w.slice(0, 4) + '*') || []) candidates.add(i);
      }
      for (const i of candidates) {
        const e = index.entries[i];
        const threshold = e.norm.length <= 5 ? 1 : e.norm.length <= 10 ? 0.86 : 0.8;
        const score = bestWindowScore(words, e.norm, e.words);
        if (score < threshold) continue;
        const prev = found.get(e.item.id);
        if (!prev || score > prev.score) found.set(e.item.id, { item: e.item, score, line, len: e.norm.length });
      }
    }
    return Array.from(found.values())
      .sort((a, b) => b.score - a.score || b.len - a.len || a.item.name.localeCompare(b.item.name))
      .slice(0, limit || 5)
      .map(({ item, score, line }) => ({ item, score, line }));
  }

  // Keep-list rows that mention an item: its own row plus any category rows
  // ("Any BEAR Dogtag") it belongs to.
  function keepRowsForItem(needs, itemId) {
    return (needs || []).filter((r) => r.item.id === itemId || (r.group && r.members.some((m) => m.id === itemId)));
  }


  // ---------- hotkeys ----------
  // Hotkeys are stored as Electron accelerators, e.g. "Ctrl+Shift+K".
  const MOD_ORDER = ['Ctrl', 'Alt', 'Shift', 'Super'];
  const MOD_ALIASES = { commandorcontrol: 'Ctrl', cmdorctrl: 'Ctrl', control: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', option: 'Alt', altgr: 'Alt', shift: 'Shift', super: 'Super', meta: 'Super', command: 'Super', cmd: 'Super' };
  const CODE_KEYS = {
    Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Escape: 'Esc',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', PrintScreen: 'PrintScreen',
    Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
    Comma: ',', Period: '.', Slash: '/', Backquote: '`',
    NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
  };
  const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;

  function keyFromCode(code) {
    let m;
    if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
    if ((m = /^Digit(\d)$/.exec(code))) return m[1];
    if ((m = /^F([1-9]|1\d|2[0-4])$/.exec(code))) return 'F' + m[1];
    if ((m = /^Numpad(\d)$/.exec(code))) return 'num' + m[1];
    return CODE_KEYS[code] || null;
  }

  // Turn a keydown event ({ code, ctrlKey, altKey, shiftKey, metaKey }) into
  // an accelerator. Returns { accelerator } when a full combination was
  // pressed, { pending: 'Ctrl+Shift+' } while only modifiers are held, or
  // { error } for a key that can't be used.
  function hotkeyFromEvent(e) {
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Super');
    if (MODIFIER_CODES.test(e.code || '')) return { pending: mods.length ? mods.join('+') + '+' : '' };
    const key = keyFromCode(e.code || '');
    if (!key) return { error: "That key can't be used for a hotkey. Try a letter, number or F-key." };
    return { accelerator: mods.concat(key).join('+') };
  }

  // One spelling for each hotkey, so "CommandOrControl+shift+k" and
  // "Shift+Ctrl+K" compare equal. Returns null for something unreadable.
  function normalizeHotkey(acc) {
    if (typeof acc !== 'string' || !acc.trim()) return null;
    const parts = acc.split('+');
    // "Ctrl+Plus" style and a trailing "+" key ("Ctrl++") both mean the plus key.
    if (parts.length > 1 && parts[parts.length - 1] === '' ) { parts.pop(); parts[parts.length - 1] = 'Plus'; }
    const mods = new Set();
    let key = null;
    for (const raw of parts) {
      const p = raw.trim();
      const mod = MOD_ALIASES[p.toLowerCase()];
      if (mod) { mods.add(mod); continue; }
      if (key || !p) return null;
      key = p.length === 1 ? p.toUpperCase() : /^f\d+$/i.test(p) ? p.toUpperCase() : /^num/i.test(p) ? p.toLowerCase() : p[0].toUpperCase() + p.slice(1);
    }
    if (!key) return null;
    return MOD_ORDER.filter((m) => mods.has(m)).concat(key).join('+');
  }

  // Keys Windows keeps for itself, or that would break typing everywhere.
  const RESERVED_HOTKEYS = {
    'Alt+F4': 'Alt+F4 closes windows.',
    'Alt+Tab': 'Alt+Tab switches windows.',
    'Ctrl+Alt+Delete': 'Ctrl+Alt+Delete is reserved by Windows.',
    'Ctrl+Shift+Esc': 'Ctrl+Shift+Esc opens Task Manager.',
    'Ctrl+Esc': 'Ctrl+Esc opens the Start menu.',
    'Alt+Esc': 'Alt+Esc switches windows.',
    'Super+L': 'Windows+L locks your PC.',
    'Super+D': 'Windows+D shows the desktop.',
    'Super+Tab': 'Windows+Tab is used by Windows.',
    'Ctrl+C': 'Ctrl+C is copy.', 'Ctrl+V': 'Ctrl+V is paste.', 'Ctrl+X': 'Ctrl+X is cut.',
    'Ctrl+A': 'Ctrl+A is select all.', 'Ctrl+Z': 'Ctrl+Z is undo.', 'Ctrl+Y': 'Ctrl+Y is redo.',
  };

  // Check one hotkey on its own. Returns an error message, or null if fine.
  function hotkeyProblem(acc) {
    const n = normalizeHotkey(acc);
    if (!n) return "That isn't a key combination.";
    if (RESERVED_HOTKEYS[n]) return RESERVED_HOTKEYS[n] + ' Pick another combination.';
    const parts = n.split('+');
    const key = parts[parts.length - 1];
    const mods = parts.slice(0, -1);
    const fKey = /^F([1-9]|1\d|2[0-4])$/.test(key);
    if (!mods.length && !fKey) return `${key} on its own would stop that key working in the game. Add Ctrl or Alt (for example Ctrl+Shift+${key}).`;
    if (mods.length === 1 && mods[0] === 'Shift' && !fKey) return `Shift+${key} is just a capital letter or symbol, so you couldn't type it anymore. Add Ctrl or Alt.`;
    if (key === 'Esc' && mods.length < 2) return 'Esc is used to cancel. Pick another key.';
    return null;
  }

  // Check a full set of hotkeys ({ action: accelerator }). Returns
  // { action: message } for every action with a problem (empty if all fine).
  function hotkeyProblems(keys, labels) {
    const out = {};
    const seen = new Map();
    for (const [action, acc] of Object.entries(keys || {})) {
      const problem = hotkeyProblem(acc);
      if (problem) { out[action] = problem; continue; }
      const n = normalizeHotkey(acc);
      if (seen.has(n)) {
        const other = seen.get(n);
        out[action] = `${n} is already used for "${(labels && labels[other]) || other}".`;
      } else seen.set(n, action);
    }
    return out;
  }

  function formatHotkey(acc) {
    const n = normalizeHotkey(acc) || String(acc || '');
    return n.replace(/\bSuper\b/, 'Win').replace(/\bnum(\d)\b/, 'Num $1').replace(/\bnum(add|sub|mult|div|dec)\b/, (m, k) => 'Num ' + { add: '+', sub: '-', mult: '*', div: '/', dec: '.' }[k]);
  }


  // ---------- maps ----------
  // Every map, matching the interactive maps on tarkov.dev (December 2026).
  // `slug` is tarkov.dev's map address; `wiki` the Escape from Tarkov wiki page.
  const MAPS = [
    { name: 'Customs', slug: 'customs', short: 'CU' },
    { name: 'Factory', slug: 'factory', short: 'FA' },
    { name: 'Ground Zero', slug: 'ground-zero', short: 'GZ' },
    { name: 'Icebreaker', slug: 'icebreaker', short: 'IB' },
    { name: 'Interchange', slug: 'interchange', short: 'IC' },
    { name: 'Lighthouse', slug: 'lighthouse', short: 'LH' },
    { name: 'Reserve', slug: 'reserve', short: 'RE' },
    { name: 'Shoreline', slug: 'shoreline', short: 'SH' },
    { name: 'Streets of Tarkov', slug: 'streets-of-tarkov', short: 'ST' },
    { name: 'Terminal', slug: 'terminal', short: 'TE' },
    { name: 'The Lab', slug: 'the-lab', short: 'LA' },
    { name: 'The Labyrinth', slug: 'the-labyrinth', short: 'LY' },
    { name: 'Woods', slug: 'woods', short: 'WO' },
  ];

  function mapLinks(map) {
    return {
      interactive: 'https://tarkov.dev/map/' + encodeURIComponent(map.slug),
      wiki: 'https://escapefromtarkov.fandom.com/wiki/' + encodeURIComponent(map.name.replace(/ /g, '_')),
    };
  }


  // ---------- search every item / traders that sell it ----------
  // Items (from the price data) whose name or short name contains every word
  // of the query, best matches first. `skipIds` leaves out items already shown.
  function searchItems(items, query, skipIds, limit) {
    const words = normalize(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    const q = words.join(' ');
    const scored = [];
    for (const it of items || []) {
      if (skipIds && skipIds.has(it.id)) continue;
      const name = normalize(it.name);
      const short = normalize(it.shortName);
      const hay = name + ' ' + short;
      if (!words.every((w) => hay.includes(w))) continue;
      let score = 3;
      if (short === q || name === q) score = 0;
      else if (short.startsWith(q)) score = 1;
      else if (name.startsWith(q)) score = 2;
      scored.push({ it, score });
    }
    scored.sort((a, b) => a.score - b.score || a.it.name.length - b.it.name.length || a.it.name.localeCompare(b.it.name));
    return scored.slice(0, limit || 8).map((x) => x.it);
  }

  // Traders selling an item, cheapest first (in roubles), each once per
  // trader level (the data can list the same offer twice).
  function sellerOffers(item) {
    const seen = new Set();
    return ((item && item.sellers) || [])
      .filter((o) => o && o.name && o.price > 0)
      .filter((o) => {
        const k = `${o.name}|${o.level}|${o.price}|${o.currency}|${o.quest || ''}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => (a.priceRUB || a.price) - (b.priceRUB || b.price) || a.level - b.level);
  }

  const CURRENCY_SIGN = { RUB: '₽', USD: '$', EUR: '€' };
  function formatPrice(price, currency) {
    const n = Math.round(Number(price) || 0).toLocaleString('en-US');
    const c = currency || 'RUB';
    if (c === 'RUB') return n + ' ₽';
    return (CURRENCY_SIGN[c] || c + ' ') + n;
  }

  // ---------- versions ----------
  // "v1.2.10" -> [1, 2, 10]; returns null for anything else.
  function parseVersion(v) {
    const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || '').trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  // 1 if a is newer than b, -1 if older, 0 if the same (or unreadable).
  function compareVersions(a, b) {
    const x = parseVersion(a);
    const y = parseVersion(b);
    if (!x || !y) return 0;
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
    return 0;
  }


  // ---------- collected counters ----------
  // How many of a keep-list row you still have to hand in (the target for the
  // counter): definite needs plus the ones alternatives might cover.
  function needTarget(rec) {
    return rec ? (rec.total || 0) + (rec.altTotal || 0) : 0;
  }
  function ownedOf(progress, key) {
    return (progress && progress.owned && progress.owned[key]) || 0;
  }
  function isCollected(progress, rec) {
    const t = needTarget(rec);
    return t > 0 && ownedOf(progress, rec.item.id) >= t;
  }
  function needTotals(needs) {
    return Object.fromEntries((needs || []).map((r) => [r.item.id, needTarget(r)]));
  }
  // Items you hand in leave your stash: when a change (ticking a quest,
  // building a module) lowers what's needed, take that many off what you've
  // collected. Returns { owned, used } where `used` says what was taken, so it
  // can be given back if the change is undone.
  function consumeOwned(owned, before, after) {
    const out = Object.assign({}, owned);
    const used = {};
    for (const [key, was] of Object.entries(before || {})) {
      const drop = was - ((after && after[key]) || 0);
      const have = out[key] || 0;
      const take = Math.min(have, Math.max(0, drop));
      if (take > 0) {
        used[key] = take;
        if (have - take > 0) out[key] = have - take;
        else delete out[key];
      }
    }
    return { owned: out, used };
  }
  function restoreOwned(owned, used) {
    const out = Object.assign({}, owned);
    for (const [key, n] of Object.entries(used || {})) if (n > 0) out[key] = Math.min(9999, (out[key] || 0) + n);
    return out;
  }




  // ---------- quest locations and maps ----------
  // tarkov.dev gives quest spots in game coordinates (x, y = height, z) on a
  // map identified by its id. Some maps have variants that share one drawing.
  const MAP_ALIASES = { 'night-factory': 'factory', 'ground-zero-21': 'ground-zero', 'ground-zero-tutorial': 'ground-zero' };
  const mapKeyFor = (normalizedName) => MAP_ALIASES[normalizedName] || normalizedName;

  const refId = (v) => (v && typeof v === 'object' ? v.id : v) || null;
  const coord = (n) => (n == null || n === '' || !Number.isFinite(Number(n)) ? null : Math.round(Number(n) * 10) / 10);
  const point = (p) => (p && coord(p.x) != null && coord(p.z) != null ? { x: coord(p.x), y: coord(p.y) || 0, z: coord(p.z) } : null);
  const list = (v) => (Array.isArray(v) ? v : []);

  // The where-and-what of one objective, the same whether it came from the
  // json files or the GraphQL API. Kept small: it's saved in the cache.
  function objectivePlaces(o) {
    if (!o || typeof o !== 'object') return { description: '', maps: [], zones: [], spots: [] };
    const zones = list(o.zones).map((z) => {
      const map = refId(z && z.map);
      const p = point(z && z.position);
      if (!map || !p) return null;
      return { map, ...p, outline: list(z.outline).map(point).filter(Boolean).map((q) => [q.x, q.z]) };
    }).filter(Boolean);
    const spots = list(o.possibleLocations).flatMap((l) => {
      const map = refId(l && l.map);
      return map ? list(l.positions).map(point).filter(Boolean).map((p) => ({ map, ...p })) : [];
    });
    const maps = Array.from(new Set([...list(o.maps).map(refId).filter(Boolean), ...zones.map((z) => z.map), ...spots.map((x) => x.map)]));
    const out = { description: typeof o.description === 'string' ? o.description : '', maps, zones, spots };
    if (o.questItem && typeof o.questItem.name === 'string') out.questItem = o.questItem.name;
    return out;
  }

  // tarkov.dev's maps.json -> just what the overlay needs to draw each map.
  function trimMapDefs(raw) {
    const out = {};
    for (const group of list(raw)) {
      for (const m of list(group && group.maps)) {
        if (!m || m.projection !== 'interactive' || !Array.isArray(m.bounds) || !Array.isArray(m.transform)) continue;
        if (!m.svgPath && !m.tilePath) continue;
        out[m.key] = {
          key: m.key,
          svgPath: m.svgPath || null,
          svgLayer: m.svgLayer || null,
          svgBounds: m.svgBounds || null,
          tilePath: m.tilePath || null,
          tileSize: m.tileSize || 256,
          minZoom: m.minZoom || 1,
          maxZoom: m.maxZoom || 6,
          transform: m.transform,
          coordinateRotation: m.coordinateRotation || 0,
          bounds: m.bounds,
          labels: list(m.labels).filter((l) => l && Array.isArray(l.position) && typeof l.text === 'string')
            .map((l) => ({ x: l.position[0], z: l.position[1], text: l.text, size: l.size || 100, rotation: l.rotation || 0 })),
        };
      }
    }
    return out;
  }

  // Game (x, z) -> map pixels at zoom 0, exactly as tarkov.dev's map does it
  // (a Leaflet CRS with the map's rotation, scale and offset).
  function mapProjector(def) {
    const [sx, mx, sz, mz] = def.transform;
    const rad = ((def.coordinateRotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const project = (x, z) => {
      const rx = x * cos - z * sin;
      const rz = x * sin + z * cos;
      return { x: sx * rx + mx, y: -sz * rz + mz };
    };
    // A bounds pair [[x, z], [x, z]] -> the rectangle it covers on screen.
    const rectOf = (b) => {
      const xs = [b[0][0], b[1][0]];
      const zs = [b[0][1], b[1][1]];
      const nw = project(Math.min(...xs), Math.max(...zs));
      const se = project(Math.max(...xs), Math.min(...zs));
      return { left: Math.min(nw.x, se.x), top: Math.min(nw.y, se.y), right: Math.max(nw.x, se.x), bottom: Math.max(nw.y, se.y) };
    };
    const b = def.bounds;
    const inBounds = (x, z) => x >= Math.min(b[0][0], b[1][0]) && x <= Math.max(b[0][0], b[1][0]) && z >= Math.min(b[0][1], b[1][1]) && z <= Math.max(b[0][1], b[1][1]);
    return { project, rectOf, rect: rectOf(b), imageRect: rectOf(def.svgBounds || b), inBounds };
  }

  // Can this quest be taken now? Not done, right faction, and every quest it
  // needs finished first is done.
  function questIsAvailable(task, progress) {
    if (!task || progress.completedTasks[task.id]) return false;
    const f = task.factionName;
    if (progress.faction !== 'Any' && f && f !== 'Any' && f !== progress.faction) return false;
    return list(task.taskRequirements).every((r) => {
      const id = r && r.task && r.task.id;
      return !id || !requiresCompletion(r) || !!progress.completedTasks[id];
    });
  }

  // Which quests go on the map: 'active' (ticked as active by a screen scan),
  // 'available' (can be taken now) or 'all' (anything not done).
  function mapQuestList(tasks, progress, which) {
    return list(tasks).filter((t) => {
      if (!t || progress.completedTasks[t.id]) return false;
      const f = t.factionName;
      if (progress.faction !== 'Any' && f && f !== 'Any' && f !== progress.faction) return false;
      if (which === 'active') return !!progress.activeTasks[t.id];
      if (which === 'available') return questIsAvailable(t, progress);
      return true;
    });
  }

  // Everything those quests ask for on one map: exact spots to draw, and
  // objectives that are on the map but have no single spot ("survive and
  // extract", "kill 5 Scavs").
  function questPlacesOnMap(tasks, mapIds) {
    const ids = new Set(mapIds);
    const marks = [];
    const general = [];
    for (const t of tasks) {
      for (const o of list(t.objectives)) {
        const zones = list(o.zones).filter((z) => ids.has(z.map));
        const spots = list(o.spots).filter((x) => ids.has(x.map));
        for (const z of zones) marks.push({ task: t, objective: o, kind: 'zone', x: z.x, y: z.y, z: z.z, outline: z.outline || [] });
        for (const x of spots) marks.push({ task: t, objective: o, kind: 'item', x: x.x, y: x.y, z: x.z, outline: [] });
        if (!zones.length && !spots.length && list(o.maps).some((m) => ids.has(m))) general.push({ task: t, objective: o });
      }
    }
    return { marks, general };
  }

  // ---------- tidy downloaded data ----------
  // tarkov.dev changes now and then. Rather than let one odd quest or module
  // break everything, drop just the broken bits and keep the rest.
  const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
  const hasId = (v) => isObj(v) && (typeof v.id === 'string' || typeof v.id === 'number');
  const arr = (v) => (Array.isArray(v) ? v : []);
  const named = (v) => hasId(v) && typeof v.name === 'string';
  const goodItem = (it) => named(it);
  const goodReq = (r) => isObj(r) && goodItem(r.item) && Number.isFinite(Number(r.count));

  function cleanGameData(data) {
    let dropped = 0;
    const keep = (list, ok) => {
      const all = arr(list);
      const out = all.filter(ok);
      dropped += all.length - out.length;
      return out;
    };
    const tasks = keep(data && data.tasks, named).map((t) => ({
      ...t,
      trader: isObj(t.trader) && typeof t.trader.name === 'string' ? t.trader : { name: 'Unknown trader' },
      taskRequirements: keep(t.taskRequirements, (r) => isObj(r) && hasId(r.task)),
      objectives: keep(t.objectives, isObj).map((o) => ({ ...o, items: keep(o.items, goodItem) })),
    }));
    const hideoutStations = keep(data && data.hideoutStations, named).map((st) => ({
      ...st,
      levels: keep(st.levels, (l) => isObj(l) && Number.isFinite(Number(l.level))).map((l) => ({
        ...l,
        itemRequirements: keep(l.itemRequirements, goodReq),
        stationLevelRequirements: keep(l.stationLevelRequirements, (r) => isObj(r) && hasId(r.station)),
        traderRequirements: keep(l.traderRequirements, isObj),
        skillRequirements: keep(l.skillRequirements, isObj),
      })),
    }));
    return { data: { ...(isObj(data) ? data : {}), tasks, hideoutStations }, dropped };
  }

  // ---------- colour themes ----------
  // Five colours make a theme; the stylesheet mixes every other shade from them.
  const THEME_KEYS = ['bg', 'line', 'text', 'accent', 'plate'];
  const THEMES = [
    { id: 'stash', name: 'Stash (default)', colors: { bg: '#0b0d0e', line: '#3b3f41', text: '#c9ccc9', accent: '#c2ab78', plate: '#c4c7c3' } },
    { id: 'woodland', name: 'Woodland', colors: { bg: '#0b0f0b', line: '#364535', text: '#c9d3c2', accent: '#a9c46c', plate: '#b8c9a2' } },
    { id: 'desert', name: 'Desert', colors: { bg: '#14110d', line: '#4b4235', text: '#ddd3bf', accent: '#d9a85b', plate: '#d8c8a8' } },
    { id: 'night', name: 'Night ops', colors: { bg: '#070b13', line: '#2c3a52', text: '#c2cde2', accent: '#6fa8ff', plate: '#a9c1ea' } },
    { id: 'blood', name: 'Blood', colors: { bg: '#110a0a', line: '#4a2f2f', text: '#dcc9c7', accent: '#d65a4a', plate: '#d9b5ae' } },
    { id: 'arctic', name: 'Arctic (light)', colors: { bg: '#e9ecee', line: '#a7b0b6', text: '#1f2a30', accent: '#2f6f9f', plate: '#34444e' } },
  ];
  const isHexColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

  // A saved theme -> { id, colors } with every colour valid (missing or broken
  // ones fall back to the preset, or to the default theme).
  function normalizeTheme(saved) {
    const base = THEMES.find((t) => saved && t.id === saved.id) || THEMES[0];
    const id = saved && (saved.id === 'custom' || THEMES.some((t) => t.id === saved.id)) ? saved.id : THEMES[0].id;
    const colors = {};
    for (const k of THEME_KEYS) {
      const c = saved && saved.colors && saved.colors[k];
      colors[k] = id === 'custom' && isHexColor(c) ? c.toLowerCase() : base.colors[k]; // custom: base is the default
    }
    return { id, colors };
  }

  function luminance(hex) {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  // WCAG contrast ratio, 1 (none) to 21 (black on white).
  function contrast(a, b) {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  }

  // CSS custom properties for a theme, including the two the stylesheet can't
  // work out itself: text colour on the plate, and which way "bright" goes.
  function themeVars(theme) {
    const t = normalizeTheme(theme);
    const c = t.colors;
    const darkBg = luminance(c.bg) < 0.4;
    const darker = luminance(c.bg) < luminance(c.text) ? c.bg : c.text;
    const lighter = darker === c.bg ? c.text : c.bg;
    const plateText = luminance(c.plate) > 0.3 ? `color-mix(in srgb, ${darker}, black 40%)` : `color-mix(in srgb, ${lighter}, white 40%)`;
    return {
      '--t-bg': c.bg, '--t-line': c.line, '--t-text': c.text, '--t-accent': c.accent, '--t-plate': c.plate,
      '--t-plate-text': plateText,
      '--t-bright-to': darkBg ? 'white' : 'black',
    };
  }

  // Warnings for colours that would be hard to read.
  function themeWarnings(theme) {
    const c = normalizeTheme(theme).colors;
    const out = [];
    if (contrast(c.text, c.bg) < 4) out.push('The text is hard to read on that background.');
    if (contrast(c.plate, c.bg) < 1.6) out.push('The highlight colour barely stands out from the background.');
    if (contrast(c.line, c.bg) < 1.3) out.push('The frames will be almost invisible.');
    return out;
  }

  const isCurrency = (id) => CURRENCY_IDS.has(id);

  return { objectivePlaces, trimMapDefs, mapProjector, mapKeyFor, questIsAvailable, mapQuestList, questPlacesOnMap, cleanGameData, THEMES, THEME_KEYS, normalizeTheme, themeVars, themeWarnings, contrast, needTarget, ownedOf, isCollected, needTotals, consumeOwned, restoreOwned, searchItems, sellerOffers, formatPrice, parseVersion, compareVersions, MAPS, mapLinks, hotkeyFromEvent, normalizeHotkey, hotkeyProblem, hotkeyProblems, formatHotkey, isCurrency, fleaFee, sellAdvice, buildItemIndex, matchItemsInText, keepRowsForItem, questItemRows, questWikiUrl, isCategoryObjective, categoryName, planHideoutUpgrade, applyHideoutPlan, buildNeeds, searchNeeds, prerequisites, matchTasksInText, planFromActive, similarity, normalizeProgress, taskIsRelevant, itemNeedsFromTask, DEFAULT_PROGRESS };
});
