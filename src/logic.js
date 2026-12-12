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
  };

  function normalizeProgress(p) {
    return Object.assign({}, DEFAULT_PROGRESS, p || {}, {
      completedTasks: Object.assign({}, (p && p.completedTasks) || {}),
      hideout: Object.assign({}, (p && p.hideout) || {}),
      activeTasks: Object.assign({}, (p && p.activeTasks) || {}),
    });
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

    if (progress.showQuests) {
      for (const task of (data && data.tasks) || []) {
        if (!taskIsRelevant(task, progress)) continue;
        for (const obj of itemNeedsFromTask(task)) {
          if (obj.optional && !progress.includeOptional) continue;
          const alternatives = obj.items.length > 1 ? obj.items.length : 0;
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
      const hay = name + ' ' + short;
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

  const isCurrency = (id) => CURRENCY_IDS.has(id);

  return { isCurrency, buildNeeds, searchNeeds, prerequisites, matchTasksInText, planFromActive, similarity, normalizeProgress, taskIsRelevant, itemNeedsFromTask, DEFAULT_PROGRESS };
});
