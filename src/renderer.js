/* global KeepLogic */
const api = window.overlay;
const $ = (sel) => document.querySelector(sel);

let gameData = null;
let progress = KeepLogic.normalizeProgress(null);
let needs = [];

// ---------- helpers ----------
function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function setStatus(msg, isError) {
  const s = $('#status');
  s.textContent = msg || '';
  s.classList.toggle('error', !!isError);
}

let saveTimer = null;
function saveProgress() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api.saveProgress(progress), 300);
}

function recompute() {
  try {
    const list = gameData ? KeepLogic.buildNeeds(gameData, progress) : [];
    needs = Array.isArray(list) ? list : [];
  } catch (err) {
    console.error('Working out the needed items failed:', err);
    needs = [];
    setStatus(`Couldn't work out which items you need: ${err.message || err}. Your progress is safe.`, true);
  }
  renderSearch();
  renderKeep();
  refreshMapQuests();
}

// "3", "3 + 1?" or "1?" where "?" marks a hand-in that any of several items can fill.
function countText(rec) {
  if (!rec.altTotal) return String(rec.total);
  return rec.total ? `${rec.total} + ${rec.altTotal}?` : `${rec.altTotal}?`;
}

function icon(item, cls) {
  return item.iconLink ? el('img', { src: item.iconLink, alt: '', class: cls, loading: 'lazy' }) : el('span');
}

// ---------- item card ----------
// The items a category row accepts, folded away so the card stays short.
function memberList(rec) {
  const names = Array.from(new Set(rec.members.map((m) => m.name))).sort((a, b) => a.localeCompare(b));
  return el('details', { class: 'members' },
    el('summary', { text: `Which items count (${rec.members.length})` }),
    el('p', { class: 'small', text: names.join(', ') + (names.length < rec.members.length ? ' (in several variants)' : '') }));
}

// ---------- collected counters ----------
// One count per keep-list row (item, or "Any ..." category), shared by every
// place it appears. Changing it updates all of them at once.
function setOwned(key, n) {
  const v = Math.max(0, Math.min(9999, Math.floor(Number(n) || 0)));
  if (v > 0) progress.owned[key] = v;
  else delete progress.owned[key];
  saveProgress();
  refreshCounters(key);
}

function refreshCounters(key) {
  const rec = needs.find((r) => r.item.id === key);
  const have = KeepLogic.ownedOf(progress, key);
  const got = rec ? KeepLogic.isCollected(progress, rec) : false;
  document.querySelectorAll('[data-count-key]').forEach((node) => {
    if (node.getAttribute('data-count-key') !== key) return;
    if (node.matches('input') && document.activeElement !== node) node.value = String(have);
    if (node.matches('.counter, [data-count-row]')) node.classList.toggle('got', got);
  });
  updateKeepSummary();
}

function counter(rec, opts) {
  const key = rec.item.id;
  const target = KeepLogic.needTarget(rec);
  const stop = (e) => e.stopPropagation();
  const input = el('input', {
    type: 'number', min: '0', max: '9999', class: 'count-in', 'data-count-key': key,
    value: String(KeepLogic.ownedOf(progress, key)), title: 'How many you have put aside. Type a number or use − and +',
    'aria-label': `How many ${rec.item.name} you have`,
  });
  input.addEventListener('click', stop);
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => { if (input.value !== '') setOwned(key, input.value); });
  input.addEventListener('change', () => { setOwned(key, input.value); input.value = String(KeepLogic.ownedOf(progress, key)); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); e.stopPropagation(); });
  const step = (d) => el('button', {
    class: 'count-btn', text: d > 0 ? '+' : '−', title: d > 0 ? 'One more (Shift: +5)' : 'One fewer (Shift: −5)', tabindex: '-1',
    onclick: (e) => { e.stopPropagation(); setOwned(key, KeepLogic.ownedOf(progress, key) + d * (e.shiftKey ? 5 : 1)); },
  });
  const box = el('span', { class: 'counter' + (opts && opts.compact ? ' compact' : '') + (KeepLogic.isCollected(progress, rec) ? ' got' : ''), 'data-count-key': key },
    step(-1), input, el('span', { class: 'of', text: '/' + target }), step(1), el('span', { class: 'tick', text: '✓' }));
  box.addEventListener('click', stop);
  return box;
}

function itemCard(rec) {
  const entries = rec.entries.map((e) =>
    el('li', null,
      el('span', { class: 'tag ' + e.kind, text: e.kind === 'quest' ? 'QUEST' : 'HIDEOUT' }),
      el('span', { class: 'what' },
        e.label + ' ',
        el('em', { text: e.sub + (e.optional ? ' · optional' : '') + (e.alternatives && !rec.group ? ` · any of ${e.alternatives} items` : '') })),
      e.fir ? el('span', { class: 'tag fir', text: 'FIR' }) : null,
      el('span', { class: 'n', text: '×' + e.count })));

  return el('div', { class: 'item' + (KeepLogic.isCollected(progress, rec) ? ' got' : ''), 'data-item-id': rec.item.id, 'data-count-row': '', 'data-count-key': rec.item.id },
    el('div', { class: 'item-head' },
      icon(rec.item),
      el('div', { class: 'item-name' },
        el('b', { text: rec.item.name }),
        el('span', { text: rec.group ? `Any one of ${rec.members.length} items counts` : rec.item.shortName })),
      el('div', { class: 'item-count' },
        'KEEP ' + countText(rec),
        counter(rec),
        rec.firTotal ? el('small', { text: `${rec.firTotal} found in raid` }) : null,
        rec.altTotal && !rec.group ? el('small', { text: `+${rec.altTotal} if picked over alternatives` }) : null)),
    el('ul', { class: 'entries' }, entries),
    rec.group ? memberList(rec) : soldBy(rec.item.id));
}

// Which traders sell an item: trader, loyalty level, price, and the quest that
// unlocks the offer; then the flea market price. Nothing if prices didn't load.
function soldBy(itemId) {
  const p = priceFor(itemId);
  if (!p) return null;
  const offers = KeepLogic.sellerOffers(p);
  const box = el('div', { class: 'sold-by' }, el('div', { class: 'sold-head', text: 'Sold by' }));
  const list = el('ul');
  for (const o of offers) {
    list.append(el('li', null,
      el('span', { class: 'who', text: o.name }),
      el('span', { class: 'll', text: 'LL' + o.level, title: `Loyalty level ${o.level}` }),
      el('span', { class: 'cond muted', text: o.quest ? `after ${o.quest}` : '' }),
      el('span', { class: 'n', text: KeepLogic.formatPrice(o.price, o.currency) })));
  }
  const flea = gameData.flea || {};
  if (p.lastLowPrice > 0 && !p.noFlea && flea.enabled !== false) {
    list.append(el('li', { class: 'flea' },
      el('span', { class: 'who', text: 'Flea market' }),
      el('span', { class: 'll', text: 'Lv' + (flea.minPlayerLevel || 15), title: `Needs player level ${flea.minPlayerLevel || 15}` }),
      el('span', { class: 'cond muted', text: p.avg24hPrice ? `24h avg ${KeepLogic.formatPrice(p.avg24hPrice)}` : '' }),
      el('span', { class: 'n', text: '~' + KeepLogic.formatPrice(p.lastLowPrice) })));
  }
  if (!list.children.length) {
    box.append(el('p', { class: 'muted small', text: p.noFlea ? 'No trader sells this and it is banned on the flea market. Find it in raid or barter for it.' : 'No trader sells this right now. Find it in raid or barter for it.' }));
  } else box.append(list);
  return box;
}

// A search result for an item nothing needs: who sells it, and that it's safe to sell.
function otherItemCard(item) {
  return el('div', { class: 'item other', 'data-item-id': item.id },
    el('div', { class: 'item-head' },
      icon(item),
      el('div', { class: 'item-name' }, el('b', { text: item.name }), el('span', { text: item.shortName || '' })),
      el('div', { class: 'item-count sell', text: 'NOT NEEDED' })),
    soldBy(item.id));
}

// ---------- search tab ----------
function renderSearch() {
  const q = $('#search').value;
  const box = $('#search-results');
  box.replaceChildren();
  if (!gameData) return;
  if (!q.trim()) {
    box.append(el('p', { class: 'muted small', text: `${needs.length} different items are still needed. Start typing to check one.` }));
    return;
  }
  const hits = KeepLogic.searchNeeds(needs, q).slice(0, 25);
  if (!hits.length) {
    box.append(el('div', { class: 'verdict', text: `Nothing matching "${q.trim()}" is needed for your remaining quests or hideout. Safe to sell.` }));
  } else box.append(...hits.map(itemCard));
  // Other matching items, so you can still see who sells them.
  const shown = new Set(hits.flatMap((r) => (r.group ? r.members.map((m) => m.id) : [r.item.id])));
  const others = KeepLogic.searchItems(priceEntries(), q, shown, hits.length ? 4 : 8);
  if (others.length) {
    box.append(el('div', { class: 'section-label', text: hits.length ? 'Other matching items' : 'Matching items' }));
    box.append(...others.map(otherItemCard));
  }
}

// ---------- keep list tab ----------
let keepShown = [];
function updateKeepSummary() {
  const box = $('#keep-summary');
  if (!box || !gameData) return;
  const got = needs.filter((r) => KeepLogic.isCollected(progress, r)).length;
  box.textContent = `${keepShown.length} items · ${keepShown.reduce((s, r) => s + r.total, 0)} pieces in total · ${got} of ${needs.length} collected`;
}

function renderKeep() {
  const box = $('#keep-list');
  box.replaceChildren();
  if (!gameData) return;
  const firOnly = $('#keep-fir').checked;
  let list = $('#keep-filter').value.trim() ? KeepLogic.searchNeeds(needs, $('#keep-filter').value) : needs.slice();
  if (firOnly) list = list.filter((r) => r.firTotal > 0 || r.entries.some((e) => e.fir));
  if ($('#keep-sort').value === 'count') list.sort((a, b) => b.total + b.altTotal - (a.total + a.altTotal));
  // Items you've collected enough of go to the bottom (or are hidden).
  if ($('#keep-hide-got').checked) list = list.filter((r) => !KeepLogic.isCollected(progress, r));
  list.sort((a, b) => KeepLogic.isCollected(progress, a) - KeepLogic.isCollected(progress, b));
  keepShown = list;
  updateKeepSummary();

  for (const rec of list) {
    const row = el('div', { class: 'row-item' + (KeepLogic.isCollected(progress, rec) ? ' got' : ''), title: 'Show details', 'data-item-id': rec.item.id, 'data-count-row': '', 'data-count-key': rec.item.id },
      icon(rec.item),
      el('span', { class: 'nm' }, rec.item.name, rec.group ? el('span', { class: 'grp', text: ` · ${rec.members.length} items` }) : null),
      rec.firTotal ? el('span', { class: 'f', title: `${rec.firTotal} must be found in raid`, text: `${rec.firTotal} FIR` }) : null,
      counter(rec, { compact: true }));
    row.addEventListener('click', () => {
      $('#search').value = rec.item.name;
      switchTab('search');
      renderSearch();
    });
    box.append(row);
  }
}

// ---------- price check ----------
// Ctrl+Shift+P over an item: in game, the tooltip next to the mouse is read;
// over the overlay, the row the mouse points at is used. The answer appears at
// the top of the Search tab.
let itemIndex = null;
let itemIndexFor = null;
let hoveredItemId = null;

document.addEventListener('mouseover', (e) => {
  const t = e.target && e.target.closest && e.target.closest('[data-item-id]');
  hoveredItemId = t ? t.getAttribute('data-item-id') : null;
});

function priceEntries() {
  return (gameData && gameData.items) || [];
}

function priceFor(id) {
  return priceEntries().find((i) => i.id === id) || null;
}

// Every item the app knows: all items when prices loaded, otherwise the
// items your quests and hideout need, so keep advice still works.
function getItemIndex() {
  if (itemIndexFor !== gameData) {
    const list = priceEntries().length ? priceEntries() : needs.filter((r) => !r.group).map((r) => r.item);
    itemIndex = KeepLogic.buildItemIndex(list);
    itemIndexFor = gameData;
  }
  return itemIndex;
}

const rub = (n) => Math.round(n).toLocaleString() + ' ₽';

function showPriceCard(content) {
  const card = $('#price-card');
  card.replaceChildren(content);
  card.classList.remove('hidden');
  switchTab('search');
}

function closePriceCard() {
  $('#price-card').classList.add('hidden');
  $('#price-card').replaceChildren();
}

function priceMessage(title, text) {
  return el('div', { class: 'price-card' },
    el('div', { class: 'price-head' }, el('b', { text: title }), el('button', { class: 'icon', text: '×', title: 'Close', onclick: closePriceCard })),
    el('p', { class: 'muted small', text }));
}

// The answer for one item: keep or sell, and where.
function priceCard(item, others) {
  const p = priceFor(item.id);
  const rows = KeepLogic.keepRowsForItem(needs, item.id);
  const card = el('div', { class: 'price-card' });
  card.append(el('div', { class: 'price-head' },
    icon(item, 'price-icon'),
    el('div', { class: 'item-name' }, el('b', { text: item.name }), el('span', { text: item.shortName || '' })),
    el('button', { class: 'icon', text: '×', title: 'Close', onclick: closePriceCard })));

  // Keep?
  if (rows.length) {
    card.append(el('div', { class: 'verdict-keep' },
      el('b', { text: 'KEEP' }),
      el('ul', null, rows.map((r) => el('li', null,
        r.group ? `Counts toward ${r.item.name} ` : '',
        el('span', { class: 'n', text: '×' + countText(r) }),
        el('span', { class: 'muted', text: ' for ' + r.entries.map((e) => e.kind === 'hideout' ? `${e.label} ${e.sub.toLowerCase()}` : e.label).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3).join(', ') + (r.entries.length > 3 ? '…' : '') }),
        // The same counter as the Keep list: change it here and it changes everywhere.
        el('div', { class: 'price-count' }, el('span', { class: 'muted', text: r.group ? 'You have (any of these):' : 'You have:' }), counter(r)))))));
  } else {
    card.append(el('div', { class: 'verdict-sell', text: 'Not needed for your remaining quests or hideout: safe to sell.' }));
  }

  // Sell where?
  if (!priceEntries().length) {
    card.append(el('p', { class: 'muted small', text: "Prices didn't load this time, so there's no sell advice. the ⚙ Settings tab → Refresh game data to try again." }));
  } else if (!p) {
    card.append(el('p', { class: 'muted small', text: 'No price data for this item.' }));
  } else {
    const flea = gameData.flea || {};
    const a = KeepLogic.sellAdvice(p, flea);
    const box = el('div', { class: 'sell-box' });
    if (a.best) {
      box.append(el('div', { class: 'best' },
        el('span', { text: rows.length ? 'Extras sell best at ' : 'Sell at ' }),
        el('b', { text: a.best.where }),
        el('span', { text: ': ' + rub(a.best.net) + (a.best.where === 'Flea market' ? ' after fee' : '') })));
    } else {
      box.append(el('div', { class: 'best', text: 'No trader buys this and it has no flea price.' }));
    }
    const lines = el('ul', { class: 'sell-lines' });
    if (a.flea && a.flea.price) {
      lines.append(el('li', null,
        el('span', { class: 'what', text: 'Flea market' }),
        el('span', { class: 'muted', text: `lowest ${rub(a.flea.price)}` + (a.flea.avg ? ` · 24h avg ${rub(a.flea.avg)}` : '') + (a.flea.fee != null ? ` · fee ~${rub(a.flea.fee)}` : '') }),
        el('span', { class: 'n', text: rub(a.flea.net) })));
    } else if (a.flea && a.flea.reason) {
      lines.append(el('li', null, el('span', { class: 'what', text: 'Flea market' }), el('span', { class: 'muted', text: a.flea.reason })));
    }
    for (const t of a.traders.slice(0, 4)) {
      lines.append(el('li', null, el('span', { class: 'what', text: t.name }), el('span', { class: 'muted', text: '' }), el('span', { class: 'n', text: rub(t.price) })));
    }
    box.append(lines);
    box.append(el('p', { class: 'muted small', text: `Prices from tarkov.dev, a few minutes to an hour old. The flea market needs level ${flea.minPlayerLevel || 15}, and worn items sell for less.` }));
    card.append(box);
  }

  if (others && others.length) {
    card.append(el('div', { class: 'others small' }, el('span', { class: 'muted', text: 'Not this item? ' }),
      others.map((o) => el('button', { class: 'link-btn', text: o.item.name, onclick: () => showPriceCard(priceCard(o.item, others.filter((x) => x !== o).concat([{ item }]))) }))));
  }
  return card;
}

function bindPriceCheck() {
  api.onPriceCheckHovered(() => {
    if (!gameData) return;
    const id = hoveredItemId;
    const rec = id && needs.find((r) => r.item.id === id);
    if (!rec) {
      showPriceCard(priceMessage('Price check', 'Point at an item in the Keep list or Search results, or at an item in game, then press the price check hotkey.'));
    } else if (rec.group) {
      showPriceCard(priceMessage(rec.item.name, 'This row is a whole category, which has no single price. Price-check a specific item from it instead (for example by hovering it in game).'));
    } else {
      showPriceCard(priceCard(priceFor(rec.item.id) || rec.item));
    }
  });
  api.onPriceResult((res) => {
    if (res.error) {
      setStatus('Price check failed: ' + res.error, true);
      return;
    }
    setStatus('');
    if (!gameData) return;
    const matches = KeepLogic.matchItemsInText(res.text, getItemIndex(), 4);
    if (!matches.length) {
      showPriceCard(priceMessage("Couldn't read an item name",
        "Hover the item in game until its name appears next to the mouse, then press the hotkey again. The game must be in English and in Borderless mode."));
      return;
    }
    showPriceCard(priceCard(matches[0].item, matches.slice(1)));
  });
}

// Map ids -> "Customs, Woods".
function mapNamesFor(ids) {
  const maps = (gameData && gameData.maps) || [];
  const names = new Set();
  for (const id of ids || []) {
    const m = maps.find((x) => x.id === id);
    if (!m) continue;
    const meta = KeepLogic.MAPS.find((x) => x.slug === KeepLogic.mapKeyFor(m.normalizedName));
    names.add(meta ? meta.name : m.name);
  }
  return [...names].join(', ');
}

// The maps where a quest has marked spots, most spots first.
function mapSpotCounts(t) {
  const maps = (gameData && gameData.maps) || [];
  const counts = new Map();
  for (const o of t.objectives || []) {
    for (const p of [...((o && o.zones) || []), ...((o && o.spots) || [])]) {
      const m = maps.find((x) => x.id === p.map);
      const key = m && KeepLogic.mapKeyFor(m.normalizedName);
      const meta = key && KeepLogic.MAPS.find((x) => x.slug === key);
      if (meta) counts.set(key, { key, name: meta.name, n: ((counts.get(key) || {}).n || 0) + 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n);
}

// Open the Maps tab on a quest: its map, only its spots, zoomed to them.
async function showQuestOnMap(t, key) {
  const which = $('#map-which');
  if (!KeepLogic.mapQuestList([t], progress, which.value).length) {
    which.value = 'all';
    saveMapPrefs({ which: 'all' });
  }
  switchTab('maps');
  if ($('#map-pick').value !== key || !mapState.def) {
    $('#map-pick').value = key;
    saveMapPrefs({ map: key });
    await loadMap();
  }
  selectMapQuest(t.id, { marks: mapState.marks.filter((m) => m.task.id === t.id) });
}

// ---------- quests tab ----------
let openQuest = null;

// The drop-down under a quest: what it takes from your stash and its wiki page.
function questPanel(t, done) {
  const rows = KeepLogic.questItemRows(t);
  const keepById = new Map(needs.map((r) => [r.item.id, r]));
  const panel = el('div', { class: 'bunker-panel quest-panel' });

  panel.append(el('div', { class: 'panel-head' },
    el('b', { text: rows.length ? 'Items to hand over' : 'No items to hand over' }),
    el('span', { class: 'muted small', text: [t.trader && t.trader.name, t.minPlayerLevel ? `level ${t.minPlayerLevel}+` : ''].filter(Boolean).join(' · ') })));

  if (rows.length) {
    panel.append(el('ul', { class: 'reqs' }, rows.map((r) => {
      const keep = keepById.get(r.key);
      const total = keep ? keep.total + keep.altTotal : 0;
      const status = done
        ? el('span', { class: 'qstate given', text: 'handed in' })
        : el('span', { class: 'qstate needed', text: 'still needed' });
      return el('li', { class: 'req item-req' + (done ? ' handed' : ''), title: r.kind === 'category' ? r.items.map((i) => i.name).filter((n, i, a) => a.indexOf(n) === i).join(', ') : r.name },
        icon(r.items[0], 'req-icon'),
        el('span', { class: 'what' },
          r.name,
          r.kind === 'choice' ? el('em', { class: 'muted', text: ' (either one)' }) : null,
          r.optional ? el('em', { class: 'muted', text: ' · optional' }) : null,
          !done && total > r.count ? el('em', { class: 'muted', title: 'Across all your unfinished quests and hideout upgrades', text: ` · keep ${countText(keep)} in total` }) : null),
        r.fir ? el('span', { class: 'tag fir', title: 'Found in Raid', text: 'FIR' }) : null,
        el('span', { class: 'n', text: '×' + r.count }),
        !done && keep ? counter(keep, { compact: true }) : status);
    })));
  } else {
    const hasObjectives = (t.objectives || []).some((o) => o && (o.description || (o.maps && o.maps.length)));
    if (!hasObjectives) panel.append(el('p', { class: 'muted small', text: 'This quest doesn\'t take any items from your stash.' }));
  }

  // Every objective, with the map it's on.
  const objectives = (t.objectives || []).filter((o) => o && (o.description || (o.maps && o.maps.length)));
  if (objectives.length) {
    panel.append(el('div', { class: 'panel-head' }, el('b', { text: 'Objectives' })));
    panel.append(el('ul', { class: 'objectives' }, objectives.map((o) => {
      const where = mapNamesFor(o.maps);
      return el('li', null,
        o.description || o.type,
        o.optional ? el('em', { class: 'muted', text: ' · optional' }) : null,
        where ? el('span', { class: 'muted', text: ` · ${where}` }) : null);
    })));
  }
  const spotMaps = mapSpotCounts(t);
  panel.append(el('div', { class: 'quest-actions' },
    !done ? el('button', {
      class: 'small-btn',
      title: 'Active quests are the ones the Maps tab shows by default. A screen scan sets them for you.',
      text: progress.activeTasks[t.id] ? 'Not active' : 'Mark as active',
      onclick: () => {
        if (progress.activeTasks[t.id]) delete progress.activeTasks[t.id];
        else progress.activeTasks[t.id] = true;
        saveProgress();
        renderQuests();
        refreshMapQuests();
      },
    }) : null,
    spotMaps.length ? el('button', { class: 'small-btn', text: `Show on map (${spotMaps.map((m) => m.name).join(', ')})`, onclick: () => showQuestOnMap(t, spotMaps[0].key) }) : null));

  const url = KeepLogic.questWikiUrl(t);
  if (url) {
    panel.append(el('a', { class: 'wiki-link', href: url, target: '_blank', rel: 'noopener noreferrer', title: url }, '📖 Open the wiki page for ' + t.name + ' ↗'));
  }
  return panel;
}
function renderQuests() {
  const box = $('#quest-list');
  box.replaceChildren();
  if (!gameData) return;
  const filter = $('#quest-filter').value.trim().toLowerCase();
  const itemsOnly = $('#quest-items-only').checked;
  const hideDone = $('#quest-hide-done').checked;

  const byTrader = new Map();
  for (const t of gameData.tasks) {
    const trader = t.trader ? t.trader.name : 'Other';
    const f = t.factionName;
    if (progress.faction !== 'Any' && f && f !== 'Any' && f !== progress.faction) continue;
    if (itemsOnly && !KeepLogic.itemNeedsFromTask(t).length) continue;
    if (hideDone && progress.completedTasks[t.id]) continue;
    if (filter && !t.name.toLowerCase().includes(filter) && !trader.toLowerCase().includes(filter)) continue;
    if (!byTrader.has(trader)) byTrader.set(trader, []);
    byTrader.get(trader).push(t);
  }

  for (const [trader, tasks] of [...byTrader].sort((a, b) => a[0].localeCompare(b[0]))) {
    box.append(el('div', { class: 'trader', text: trader }));
    tasks.sort((a, b) => (a.minPlayerLevel || 0) - (b.minPlayerLevel || 0) || a.name.localeCompare(b.name));
    for (const t of tasks) {
      const done = !!progress.completedTasks[t.id];
      const cb = el('input', { type: 'checkbox' });
      cb.checked = done;
      const isOpen = openQuest === t.id;
      // The tick box ticks; the rest of the row opens the quest's details.
      const row = el('div', { class: 'quest' + (done ? ' done' : '') + (isOpen ? ' open' : '') },
        cb,
        el('button', {
          class: 'quest-open',
          title: isOpen ? 'Hide details' : 'Show items needed and wiki link',
          onclick: () => { openQuest = isOpen ? null : t.id; renderQuests(); },
        },
          el('span', { class: 'chev', text: isOpen ? '▾' : '▸' }),
          el('span', { class: 'qn', text: t.name }),
          t.kappaRequired ? el('span', { class: 'qk', title: 'Needed for Kappa', text: 'κ' }) : null,
          progress.activeTasks[t.id] && !done ? el('span', { class: 'tag active', text: 'ACTIVE' }) : null));
      cb.addEventListener('click', (ev) => {
        const ids = [t.id];
        const chain = cb.checked && ev.shiftKey;
        if (chain) ids.push(...KeepLogic.prerequisites(gameData.tasks, t.id));
        const totalsBefore = KeepLogic.needTotals(needs);
        for (const id of ids) {
          if (cb.checked) {
            progress.completedTasks[id] = true;
            delete progress.activeTasks[id];
          } else delete progress.completedTasks[id];
        }
        // Ticking one quest = you handed its items in, so they come off what
        // you've collected; unticking gives them back. (A shift-click catch-up
        // of old quests doesn't, as those items were handed in long ago.)
        if (cb.checked && !chain) {
          const hand = KeepLogic.consumeOwned(progress.owned, totalsBefore, KeepLogic.needTotals(KeepLogic.buildNeeds(gameData, progress)));
          progress.owned = hand.owned;
          if (Object.keys(hand.used).length) progress.handIns[t.id] = hand.used;
        } else if (!cb.checked && progress.handIns[t.id]) {
          progress.owned = KeepLogic.restoreOwned(progress.owned, progress.handIns[t.id]);
          delete progress.handIns[t.id];
        }
        saveProgress();
        recompute();
        renderQuests();
      });
      box.append(row);
      if (isOpen) box.append(questPanel(t, done));
    }
  }
  if (!box.children.length) box.append(el('p', { class: 'muted small', text: 'No quests match.' }));
}

// ---------- screen scan ----------
// Quests seen across the scans of this session (scroll, scan again, they add up).
let scanSession = null; // { found: Map(taskId -> {task, line}), scans: number }

function bindScan(hotkey) {
  $('#scan-hint').textContent = `or press ${hotkey} with the in-game Tasks screen open`;
  $('#btn-scan').addEventListener('click', () => api.scan());
  api.onScanState(({ busy, what }) => {
    $('#btn-scan').disabled = busy;
    if (busy) setStatus(what === 'price' ? 'Reading the item under the mouse…' : 'Scanning the screen…');
  });
  api.onScanResult(handleScanResult);
}

function handleScanResult(res) {
  switchTab('quests');
  if (res.error) {
    setStatus('Scan failed: ' + res.error, true);
    return;
  }
  setStatus('');
  if (!gameData) return;
  const matches = KeepLogic.matchTasksInText(res.text, gameData.tasks, progress.faction);
  if (!scanSession) scanSession = { found: new Map(), scans: 0 };
  scanSession.scans++;
  let added = 0;
  for (const m of matches) {
    if (!scanSession.found.has(m.task.id)) added++;
    scanSession.found.set(m.task.id, m);
  }
  scanSession.lastAdded = added;
  scanSession.lastSeen = matches.length;
  renderScanPanel();
}

function renderScanPanel() {
  const panel = $('#scan-panel');
  panel.replaceChildren();
  panel.classList.toggle('hidden', !scanSession);
  if (!scanSession) return;

  const found = [...scanSession.found.values()].sort((a, b) => a.task.name.localeCompare(b.task.name));
  const close = () => { scanSession = null; renderScanPanel(); };

  if (!found.length) {
    panel.append(
      el('h4', { text: 'No quest names found' }),
      el('p', { class: 'muted small', text: 'Open the Tasks screen in game (Character → Tasks) so the quest list is on screen, then scan again. The game must be in Borderless mode and in English, on the monitor your mouse is on.' }),
      el('div', { class: 'actions' },
        el('button', { onclick: () => api.scan(), text: 'Scan again' }),
        el('button', { onclick: close, text: 'Close' })));
    return;
  }

  const plan = KeepLogic.planFromActive(gameData.tasks, found.map((m) => m.task.id), progress.completedTasks);
  const scansText = scanSession.scans > 1 ? ` over ${scanSession.scans} scans (last scan: ${scanSession.lastAdded} new)` : '';

  panel.append(el('h4', { text: `Found ${found.length} active quest${found.length === 1 ? '' : 's'}${scansText}` }));
  panel.append(el('p', { class: 'muted small', text: 'Remove any the scan misread. If the list scrolls, scroll in game and scan again to add the rest.' }));
  panel.append(el('ul', null, found.map((m) =>
    el('li', { title: 'Read as: ' + m.line },
      el('span', { class: 'nm' }, m.task.name, ' ', el('span', { class: 'tr', text: m.task.trader ? m.task.trader.name : '' })),
      el('button', { title: 'Not active: remove', text: '×', onclick: () => { scanSession.found.delete(m.task.id); renderScanPanel(); } })))));

  const doneList = el('details', null,
    el('summary', { text: `Will tick ${plan.newlyDone.length} earlier quest${plan.newlyDone.length === 1 ? '' : 's'} as done` + (plan.alreadyDone ? ` (${plan.alreadyDone} already ticked)` : '') }),
    el('ul', null, plan.newlyDone.sort((a, b) => a.name.localeCompare(b.name)).map((t) =>
      el('li', null, el('span', { class: 'nm' }, t.name, ' ', el('span', { class: 'tr', text: t.trader ? t.trader.name : '' }))))));
  panel.append(doneList);
  if (plan.untick.length) {
    panel.append(el('p', { class: 'small', text: `Will untick ${plan.untick.length} quest${plan.untick.length === 1 ? '' : 's'} you had ticked, because they are still active: ${plan.untick.map((t) => t.name).join(', ')}` }));
  }

  panel.append(el('div', { class: 'actions' },
    el('button', { class: 'primary', text: 'Apply', onclick: () => applyScan(found, plan) }),
    el('button', { text: 'Scan again (add)', onclick: () => api.scan() }),
    el('button', { text: 'Cancel', onclick: close })));
}

function applyScan(found, plan) {
  progress.activeTasks = {};
  for (const m of found) {
    progress.activeTasks[m.task.id] = true;
    delete progress.completedTasks[m.task.id];
  }
  for (const t of plan.newlyDone) progress.completedTasks[t.id] = true;
  saveProgress();
  scanSession = null;
  renderScanPanel();
  recompute();
  renderQuests();
  setStatus(`Scan applied: ${plan.newlyDone.length} quests ticked as done, ${found.length} marked active. Tick finished end-of-chain quests by hand.`);
}

// ---------- hideout tab ----------
// A grid of module tiles. Tapping one opens a panel under its row with what
// the next level needs, and a green Upgrade button.
let openStation = null;

function stationMax(s) {
  return Math.max(0, ...s.levels.map((l) => l.level));
}

function formatDuration(sec) {
  if (sec == null) return '';
  if (!sec) return 'Instant';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h}h${m ? ' ' + m + 'm' : ''}` : `${m}m`;
}

function levelPips(built, max) {
  return el('div', { class: 'pips', title: `Level ${built} of ${max}` },
    Array.from({ length: max }, (_, i) => el('span', { class: 'pip' + (i < built ? ' on' : '') })));
}

function requirementList(lvl) {
  const rows = [];
  const byId = new Map(gameData.hideoutStations.map((x) => [x.id, x]));
  for (const r of lvl.stationLevelRequirements || []) {
    if (!r || !r.station) continue;
    const have = progress.hideout[r.station.id] || 0;
    const ok = have >= r.level;
    rows.push(el('li', { class: 'req ' + (ok ? 'met' : 'unmet') },
      el('span', { class: 'mark', text: ok ? '✓' : '✗' }),
      el('span', { class: 'what', text: `${(byId.get(r.station.id) || r.station).name} level ${r.level}` })));
  }
  for (const r of lvl.traderRequirements || []) {
    if (!r || !r.trader) continue;
    const kind = r.requirementType === 'reputation' ? 'reputation' : 'loyalty level';
    rows.push(el('li', { class: 'req info' },
      el('span', { class: 'mark', text: '•' }),
      el('span', { class: 'what', text: `${r.trader.name} ${kind} ${r.value}` })));
  }
  for (const r of lvl.skillRequirements || []) {
    if (!r) continue;
    rows.push(el('li', { class: 'req info' },
      el('span', { class: 'mark', text: '•' }),
      el('span', { class: 'what', text: `${r.name} skill level ${r.level}` })));
  }
  for (const r of lvl.itemRequirements || []) {
    if (!r || !r.item) continue;
    const money = KeepLogic.isCurrency(r.item.id);
    const keep = money ? null : needs.find((n) => n.item.id === r.item.id);
    rows.push(el('li', { class: 'req item-req', title: r.item.name },
      icon(r.item, 'req-icon'),
      el('span', { class: 'what', text: r.item.name }),
      el('span', { class: 'n', text: money ? r.count.toLocaleString() : '×' + r.count }),
      keep ? counter(keep, { compact: true }) : null));
  }
  return rows.length ? el('ul', { class: 'reqs' }, rows) : el('p', { class: 'muted small', text: 'No requirements.' });
}

// Upgrade state: which module's confirmation is open, and the last change
// (kept so the whole batch can be undone in one click).
let confirmStation = null;
let lastHideoutChange = null; // { before: { stationId: level }, text }

function levelText(n) {
  return n === 0 ? 'not built' : `level ${n}`;
}

function applyHideoutPlanNow(s, plan) {
  const { levels, before } = KeepLogic.applyHideoutPlan(progress.hideout, plan);
  const totalsBefore = KeepLogic.needTotals(needs);
  progress.hideout = levels;
  // The items went into the build, so they come off what you've collected.
  const hand = KeepLogic.consumeOwned(progress.owned, totalsBefore, KeepLogic.needTotals(KeepLogic.buildNeeds(gameData, progress)));
  progress.owned = hand.owned;
  const target = plan.steps[plan.steps.length - 1];
  lastHideoutChange = {
    before,
    used: hand.used,
    text: plan.prerequisites
      ? `Upgraded ${s.name} to level ${target.level} and ${plan.prerequisites} module${plan.prerequisites === 1 ? '' : 's'} it needed.`
      : `Upgraded ${s.name} to level ${target.level}.`,
  };
  confirmStation = null;
  saveProgress();
  recompute();
  renderHideout();
}

function undoHideoutChange() {
  if (!lastHideoutChange) return;
  Object.assign(progress.hideout, lastHideoutChange.before);
  progress.owned = KeepLogic.restoreOwned(progress.owned, lastHideoutChange.used);
  lastHideoutChange = null;
  saveProgress();
  recompute();
  renderHideout();
}

// The confirmation shown before upgrading a module together with the modules it needs.
function upgradeConfirmation(s, plan, nextLevel) {
  const box = el('div', { class: 'confirm-box' });
  box.append(el('b', { text: `To upgrade ${s.name} to level ${nextLevel}, these will be built, in this order:` }));
  box.append(el('ol', { class: 'chain' }, plan.groups.map((g) =>
    el('li', { class: g.stationId === s.id ? 'target' : '' },
      el('span', { class: 'nm', text: g.name }),
      el('span', { class: 'lv', text: `${levelText(g.from)} → level ${g.to}` })))));

  if (plan.problems.length) {
    box.append(el('div', { class: 'problems' },
      el('b', { text: "This can't be planned automatically:" }),
      el('ul', null, plan.problems.map((p) => el('li', { text: p }))),
      el('span', { class: 'small', text: 'Upgrade the modules one at a time instead.' })));
  }

  const totals = el('div', { class: 'chain-needs' }, el('b', { text: 'In total you need:' }));
  if (plan.items.length || plan.money.length) {
    totals.append(el('ul', { class: 'reqs' },
      plan.items.map((r) => {
        const keep = needs.find((n) => n.item.id === r.item.id);
        return el('li', { class: 'req item-req', title: r.item.name },
          icon(r.item, 'req-icon'), el('span', { class: 'what', text: r.item.name }), el('span', { class: 'n', text: '×' + r.count }),
          keep ? counter(keep, { compact: true }) : null);
      }),
      plan.money.map((r) => el('li', { class: 'req item-req' },
        icon(r.item, 'req-icon'), el('span', { class: 'what', text: r.item.name }), el('span', { class: 'n', text: r.count.toLocaleString() })))));
  } else {
    totals.append(el('p', { class: 'muted small', text: 'No items.' }));
  }
  const checks = [
    ...plan.traders.map((t) => `${t.name} ${t.requirementType === 'reputation' ? 'reputation' : 'loyalty level'} ${t.value}`),
    ...plan.skills.map((k) => `${k.name} skill level ${k.level}`),
  ];
  if (checks.length) totals.append(el('p', { class: 'small', text: 'Also check: ' + checks.join(', ') + '.' }));
  if (plan.buildTime) totals.append(el('p', { class: 'muted small', text: `Total build time: ${formatDuration(plan.buildTime)}` }));
  box.append(totals);

  box.append(el('p', { class: 'muted small', text: "The overlay can't see your stash, so it can't tell what you already have. Confirm once you've built these in game." }));
  box.append(el('div', { class: 'actions' },
    el('button', { class: 'upgrade-btn', disabled: plan.problems.length > 0, text: `Confirm: upgrade all ${plan.steps.length} level${plan.steps.length === 1 ? '' : 's'}`, onclick: () => applyHideoutPlanNow(s, plan) }),
    el('button', { text: 'Cancel', onclick: () => { confirmStation = null; renderHideout(); } })));
  return box;
}

function stationPanel(s) {
  const built = progress.hideout[s.id] || 0;
  const max = stationMax(s);
  const levels = s.levels.slice().sort((a, b) => a.level - b.level);
  const next = levels.find((l) => l.level === built + 1);
  const later = levels.filter((l) => l.level > built + 1);

  const panel = el('div', { class: 'bunker-panel' });
  if (next) {
    const plan = KeepLogic.planHideoutUpgrade(gameData.hideoutStations, progress.hideout, s.id, next.level);
    const extra = plan.prerequisites;
    const label = (built === 0 ? 'Build' : `Upgrade to level ${next.level}`) + (extra ? ` (+${extra} module${extra === 1 ? '' : 's'})` : '');
    panel.append(
      el('div', { class: 'panel-head' },
        el('b', { text: built === 0 ? `Build ${s.name}` : `Upgrade to level ${next.level}` }),
        el('span', { class: 'muted small', text: next.constructionTime == null ? '' : '⏱ ' + formatDuration(next.constructionTime) })),
      requirementList(next));
    if (confirmStation === s.id) {
      panel.append(upgradeConfirmation(s, plan, next.level));
    } else {
      panel.append(el('button', {
        class: 'upgrade-btn',
        text: label,
        title: extra ? 'Shows the modules that will also be built before anything changes' : null,
        // Nothing else needed: upgrade straight away, as before.
        onclick: () => {
          if (extra || plan.problems.length) {
            confirmStation = s.id;
            renderHideout();
          } else {
            applyHideoutPlanNow(s, plan);
          }
        },
      }));
    }
  } else {
    panel.append(el('div', { class: 'panel-head' }, el('b', { text: 'Fully upgraded' })),
      el('p', { class: 'muted small', text: 'Nothing left to collect for this module.' }));
  }
  if (later.length) {
    panel.append(el('details', { class: 'later' },
      el('summary', { text: `Later levels (${later.map((l) => l.level).join(', ')})` }),
      later.map((l) => el('div', { class: 'later-level' },
        el('div', { class: 'panel-head' }, el('b', { text: `Level ${l.level}` }), el('span', { class: 'muted small', text: l.constructionTime == null ? '' : '⏱ ' + formatDuration(l.constructionTime) })),
        requirementList(l)))));
  }
  if (built > 0) {
    panel.append(el('button', {
      class: 'link-btn',
      text: `Set ${s.name} back to ${levelText(built - 1)}`,
      onclick: () => {
        lastHideoutChange = { before: { [s.id]: built }, text: `Set ${s.name} back to ${levelText(built - 1)}.` };
        progress.hideout[s.id] = built - 1;
        confirmStation = null;
        saveProgress();
        recompute();
        renderHideout();
      },
    }));
  }
  return panel;
}

function stationImage(s) {
  const plate = () => el('div', { class: 'noimg', text: s.name.slice(0, 2).toUpperCase() });
  if (!s.imageLink) return plate();
  const img = el('img', { src: s.imageLink, alt: '', loading: 'lazy' });
  img.addEventListener('error', () => img.replaceWith(plate()));
  return img;
}

function renderHideout() {
  const box = $('#hideout-list');
  box.replaceChildren();
  if (!gameData) return;
  const stations = gameData.hideoutStations.slice().sort((a, b) => a.name.localeCompare(b.name));
  if (!stations.length) {
    box.append(el('div', { class: 'verdict', text: "Hideout data didn't load this time. the ⚙ Settings tab → Refresh game data to try again." }));
    $('#hideout-summary').textContent = '';
    return;
  }
  if (lastHideoutChange) {
    box.append(el('div', { class: 'undo-bar' },
      el('span', { text: lastHideoutChange.text }),
      el('button', { text: 'Undo', onclick: undoHideoutChange }),
      el('button', { class: 'link-btn', text: 'Dismiss', onclick: () => { lastHideoutChange = null; renderHideout(); } })));
  }
  let maxed = 0;
  for (const s of stations) {
    const built = progress.hideout[s.id] || 0;
    const max = stationMax(s);
    if (built >= max) maxed++;
    const isOpen = openStation === s.id;
    const state = built >= max ? 'maxed' : built === 0 ? 'unbuilt' : 'built';
    const tile = el('button', { class: `module ${state}${isOpen ? ' open' : ''}`, title: s.name },
      stationImage(s),
      el('span', { class: 'mname', text: s.name }),
      levelPips(built, max),
      el('span', { class: 'mstate', text: built >= max ? 'MAX' : built === 0 ? 'NOT BUILT' : `LVL ${built}/${max}` }));
    tile.addEventListener('click', () => {
      openStation = isOpen ? null : s.id;
      confirmStation = null;
      renderHideout();
    });
    box.append(tile);
    if (isOpen) box.append(stationPanel(s));
  }
  $('#hideout-summary').textContent = `${maxed}/${stations.length} modules maxed`;
}

// ---------- settings tab ----------
function syncSettingsForm() {
  $('#set-mode').value = progress.gameMode;
  $('#set-faction').value = progress.faction;
  $('#set-quests').checked = progress.showQuests;
  $('#set-hideout').checked = progress.showHideout;
  $('#set-kappa').checked = progress.kappaOnly;
  $('#set-optional').checked = progress.includeOptional;
}

function bindSettings() {
  const bindCheck = (id, key) => $(id).addEventListener('change', (e) => {
    progress[key] = e.target.checked;
    saveProgress();
    recompute();
  });
  bindCheck('#set-quests', 'showQuests');
  bindCheck('#set-hideout', 'showHideout');
  bindCheck('#set-kappa', 'kappaOnly');
  bindCheck('#set-optional', 'includeOptional');

  $('#set-faction').addEventListener('change', (e) => {
    progress.faction = e.target.value;
    saveProgress();
    recompute();
    renderQuests();
  });
  $('#set-mode').addEventListener('change', (e) => {
    progress.gameMode = e.target.value;
    saveProgress();
    loadData(false);
  });
  $('#set-opacity').addEventListener('input', (e) => api.setOpacity(e.target.value));
  $('#btn-refresh').addEventListener('click', () => loadData(true));
  $('#btn-data-folder').addEventListener('click', () => api.openDataFolder());
  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('Clear all ticked quests and hideout levels?')) return;
    progress.completedTasks = {};
    progress.hideout = {};
    saveProgress();
    recompute();
    renderQuests();
    renderHideout();
  });
}

// ---------- maps tab ----------
// ---------- maps tab: an interactive map with your quests on it ----------
// Drawn the way tarkov.dev draws its maps (same settings and coordinates),
// without Leaflet: one layer for the map picture, zone outlines in an SVG,
// and markers placed on top in screen pixels so they stay the same size.
const MAP_WORLD = 2048; // the map picture is laid out this many pixels wide
const mapState = {
  defs: null, defsError: null, key: null, def: null, proj: null, scale: 1,
  zoom: 1, tx: 0, ty: 0, marks: [], general: [], selected: null, loadToken: 0,
};

function mapPrefs() {
  try { return JSON.parse(localStorage.getItem('mapPrefs') || '{}') || {}; } catch { return {}; }
}
function saveMapPrefs(p) {
  try { localStorage.setItem('mapPrefs', JSON.stringify({ ...mapPrefs(), ...p })); } catch { /* not saved */ }
}

function bindMaps() {
  const pick = $('#map-pick');
  pick.replaceChildren(...KeepLogic.MAPS.map((m) => el('option', { value: m.slug, text: m.name })));
  const prefs = mapPrefs();
  pick.value = KeepLogic.MAPS.some((m) => m.slug === prefs.map) ? prefs.map : 'customs';
  $('#map-which').value = ['active', 'available', 'all'].includes(prefs.which) ? prefs.which : '';
  pick.addEventListener('change', () => { saveMapPrefs({ map: pick.value }); mapState.selected = null; loadMap(); });
  $('#map-which').addEventListener('change', () => { saveMapPrefs({ which: $('#map-which').value }); mapState.selected = null; refreshMapQuests(); });

  const view = $('#map-view');
  let drag = null;
  view.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button, .map-popup, .map-mark')) return;
    drag = { x: e.clientX, y: e.clientY, tx: mapState.tx, ty: mapState.ty, moved: false };
    view.setPointerCapture(e.pointerId);
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    mapState.tx = drag.tx + dx;
    mapState.ty = drag.ty + dy;
    placeMap();
  });
  const end = () => {
    if (drag && !drag.moved) hideMapPopup();
    drag = null;
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
  view.addEventListener('lostpointercapture', () => { drag = null; });
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect();
    zoomMapAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  $('#map-zoom-in').addEventListener('click', () => zoomMapAt(1.4));
  $('#map-zoom-out').addEventListener('click', () => zoomMapAt(1 / 1.4));
  $('#map-zoom-fit').addEventListener('click', () => fitMap());
  // The tab starts hidden (no size), so draw when it's first shown.
  new ResizeObserver(() => { if (mapState.def && view.clientWidth) { if (!mapState.fitted) fitMap(); else placeMap(); } }).observe(view);
}

function setMapStatus(text, isError) {
  const st = $('#map-status');
  st.textContent = text || '';
  st.classList.toggle('error', !!isError);
  st.classList.toggle('hidden', !text);
}

async function loadMap() {
  const token = ++mapState.loadToken;
  const key = $('#map-pick').value;
  const meta = KeepLogic.MAPS.find((m) => m.slug === key) || { name: key, slug: key };
  const links = KeepLogic.mapLinks(meta);
  $('#map-links').replaceChildren(
    el('a', { class: 'map-link primary', href: links.interactive, target: '_blank', rel: 'noopener', text: 'Full map on tarkov.dev ↗' }),
    el('a', { class: 'map-link', href: links.wiki, target: '_blank', rel: 'noopener', text: 'Wiki ↗' }));
  mapState.key = key;
  mapState.def = null;
  mapState.fitted = false;
  $('#map-world').replaceChildren();
  $('#map-marks').replaceChildren();
  hideMapPopup();
  setMapStatus('Loading the map…');
  if (!mapState.defs) {
    try {
      mapState.defs = await api.getMapDefs(false);
    } catch (err) {
      mapState.defsError = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
  }
  if (token !== mapState.loadToken) return;
  const def = mapState.defs && mapState.defs[key];
  if (!def) {
    setMapStatus(mapState.defs ? `There's no drawn map of ${meta.name} yet. Use the tarkov.dev link below.` : `Couldn't load the map: ${mapState.defsError}. Check your internet connection, then pick the map again.`, true);
    if (!mapState.defs) mapState.defs = null;
    refreshMapQuests();
    return;
  }
  mapState.def = def;
  mapState.proj = KeepLogic.mapProjector(def);
  const rect = mapState.proj.rect;
  mapState.scale = MAP_WORLD / (rect.right - rect.left);
  const world = $('#map-world');
  const w = (r) => ({ left: (r.left - rect.left) * mapState.scale, top: (r.top - rect.top) * mapState.scale, width: (r.right - r.left) * mapState.scale, height: (r.bottom - r.top) * mapState.scale });
  const box = w(rect);
  world.style.width = box.width + 'px';
  world.style.height = box.height + 'px';
  try {
    if (def.svgPath) {
      const text = await api.getMapSvg(def.svgPath);
      if (token !== mapState.loadToken) return;
      const img = el('img', { class: 'map-img', alt: '', draggable: 'false', src: svgDataUrl(text, def.svgLayer) });
      const ir = w(mapState.proj.imageRect);
      Object.assign(img.style, { left: ir.left + 'px', top: ir.top + 'px', width: ir.width + 'px', height: ir.height + 'px' });
      world.append(img);
    } else {
      world.append(...mapTiles(def, rect));
    }
  } catch (err) {
    if (token !== mapState.loadToken) return;
    setMapStatus(`Couldn't load the map picture: ${String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}. Quest markers are still shown.`, true);
  }
  if (token !== mapState.loadToken) return;
  if (!$('#map-status').classList.contains('error')) setMapStatus('');
  world.append(el('div', { class: 'map-outlines' }));
  refreshMapQuests();
  if ($('#map-view').clientWidth) fitMap();
}

// The map drawing with only the ground floor showing, as a picture (a
// picture can't run anything). Upper floors are hidden with one CSS rule, as
// tarkov.dev does, so the file itself doesn't have to be taken apart here.
function svgDataUrl(text, baseLayer) {
  const open = text.match(/<svg\b[^>]*>/i);
  if (!open) throw new Error('not a map drawing');
  let out = text;
  if (baseLayer && /^[\w-]+$/.test(baseLayer)) {
    const css = `<style>svg > g[id]:not(#${baseLayer}):not([data-keep-with-group="${baseLayer}"]) { display: none }</style>`;
    out = text.replace(open[0], open[0] + css);
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(out);
}

// Maps that are pictures rather than drawings come in square tiles; use one
// zoom level detailed enough for the map size we draw.
function mapTiles(def, rect) {
  const span = rect.right - rect.left;
  const z = Math.max(def.minZoom, Math.min(def.maxZoom, Math.round(Math.log2((MAP_WORLD * 1.5) / span))));
  const f = 2 ** z;
  const size = def.tileSize || 256;
  const out = [];
  const [x0, x1] = [Math.floor((rect.left * f) / size), Math.ceil((rect.right * f) / size)];
  const [y0, y1] = [Math.floor((rect.top * f) / size), Math.ceil((rect.bottom * f) / size)];
  if ((x1 - x0) * (y1 - y0) > 400) return out;
  const k = mapState.scale / f;
  for (let x = x0; x < x1; x++) {
    for (let y = y0; y < y1; y++) {
      if (x < 0 || y < 0) continue;
      const img = el('img', { class: 'map-tile', alt: '', draggable: 'false', loading: 'lazy', src: def.tilePath.replace('{z}', z).replace('{x}', x).replace('{y}', y) });
      img.addEventListener('error', () => img.remove());
      Object.assign(img.style, { left: (x * size * k - rect.left * mapState.scale) + 'px', top: (y * size * k - rect.top * mapState.scale) + 'px', width: size * k + 'px', height: size * k + 'px' });
      out.push(img);
    }
  }
  return out;
}

// Game coordinates -> pixels in the laid-out map.
function mapWorldPoint(x, z) {
  const p = mapState.proj.project(x, z);
  return { x: (p.x - mapState.proj.rect.left) * mapState.scale, y: (p.y - mapState.proj.rect.top) * mapState.scale };
}

function fitMap(points) {
  const view = $('#map-view');
  if (!mapState.def || !view.clientWidth) return;
  const W = view.clientWidth;
  const H = view.clientHeight;
  let b = { left: 0, top: 0, right: parseFloat($('#map-world').style.width), bottom: parseFloat($('#map-world').style.height) };
  if (points && points.length) {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const pad = 120;
    b = { left: Math.min(...xs) - pad, top: Math.min(...ys) - pad, right: Math.max(...xs) + pad, bottom: Math.max(...ys) + pad };
  }
  const zoom = Math.min(W / (b.right - b.left), H / (b.bottom - b.top), 3);
  mapState.zoom = zoom;
  mapState.tx = W / 2 - ((b.left + b.right) / 2) * zoom;
  mapState.ty = H / 2 - ((b.top + b.bottom) / 2) * zoom;
  mapState.fitted = true;
  placeMap();
}

function zoomMapAt(factor, cx, cy) {
  const view = $('#map-view');
  if (!mapState.def) return;
  const x = cx == null ? view.clientWidth / 2 : cx;
  const y = cy == null ? view.clientHeight / 2 : cy;
  const fit = Math.min(view.clientWidth / parseFloat($('#map-world').style.width), view.clientHeight / parseFloat($('#map-world').style.height));
  const zoom = Math.max(fit * 0.8, Math.min(6, mapState.zoom * factor));
  const k = zoom / mapState.zoom;
  mapState.tx = x - (x - mapState.tx) * k;
  mapState.ty = y - (y - mapState.ty) * k;
  mapState.zoom = zoom;
  placeMap();
}

// Move the map picture and put every marker where its spot now is on screen.
function placeMap() {
  const { zoom, tx, ty } = mapState;
  $('#map-world').style.transform = `translate(${tx}px, ${ty}px) scale(${zoom})`;
  const taken = []; // place names that would overlap one already shown are left out
  for (const m of $('#map-marks').children) {
    const x = m._wx * zoom + tx;
    const y = m._wy * zoom + ty;
    m.style.transform = `translate(${x}px, ${y}px)`;
    if (m.classList.contains('map-label')) {
      const w = m._w || (m._w = m.textContent.length * 6 + 6);
      const box = { l: x - w / 2, r: x + w / 2, t: y - 7, b: y + 7 };
      const hit = taken.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t);
      m.classList.toggle('hidden', hit);
      if (!hit) taken.push(box);
    }
  }
}

function mapIdsFor(key) {
  const maps = (gameData && gameData.maps) || [];
  return maps.filter((m) => KeepLogic.mapKeyFor(m.normalizedName) === key).map((m) => m.id);
}

const MARK_COLORS = ['#e5c349', '#5fb3ff', '#ff7a59', '#7bd88f', '#d58cff', '#ffa94d', '#4dd2c9', '#ff6fa8'];

function refreshMapQuests() {
  const sel = $('#map-which');
  const list = $('#map-quests');
  const summary = $('#map-summary');
  list.replaceChildren();
  $('#map-marks').replaceChildren();
  const outlines = $('#map-world .map-outlines');
  if (outlines) outlines.replaceChildren();
  if (!gameData) { summary.textContent = "Game data isn't loaded yet."; return; }
  if (!sel.value) sel.value = Object.keys(progress.activeTasks).some((id) => !progress.completedTasks[id]) ? 'active' : 'available';
  const which = sel.value;
  const quests = KeepLogic.mapQuestList(gameData.tasks, progress, which);
  const mapIds = mapIdsFor(mapState.key);
  const { marks, general } = KeepLogic.questPlacesOnMap(quests, mapIds);
  mapState.marks = marks;
  const meta = KeepLogic.MAPS.find((m) => m.slug === mapState.key) || { name: '' };

  // One colour per quest, so its markers are easy to pick out.
  const byQuest = new Map();
  for (const m of marks) if (!byQuest.has(m.task.id)) byQuest.set(m.task.id, { task: m.task, marks: [], general: [] });
  for (const g of general) {
    if (!byQuest.has(g.task.id)) byQuest.set(g.task.id, { task: g.task, marks: [], general: [] });
    byQuest.get(g.task.id).general.push(g.objective);
  }
  for (const m of marks) byQuest.get(m.task.id).marks.push(m);
  const groups = [...byQuest.values()].sort((a, b) => b.marks.length - a.marks.length || a.task.name.localeCompare(b.task.name));
  groups.forEach((g, i) => { g.color = MARK_COLORS[i % MARK_COLORS.length]; });
  const colorOf = new Map(groups.map((g) => [g.task.id, g.color]));

  if (!mapIds.length) {
    summary.textContent = (gameData.maps || []).length ? `tarkov.dev has no quest data for ${meta.name}.` : "Map names didn't load with the game data, so quests can't be placed. ⚙ Settings → Refresh game data to try again.";
  } else if (which === 'active' && !Object.keys(progress.activeTasks).length) {
    summary.textContent = 'No active quests yet. Scan your in-game Tasks screen (Quests tab → Scan task screen), or choose "Quests I can do now".';
  } else {
    summary.textContent = groups.length
      ? `${groups.length} quest${groups.length === 1 ? '' : 's'} on ${meta.name}, ${marks.length} marked spot${marks.length === 1 ? '' : 's'}. Click a quest to show just its spots.`
      : `None of these quests need you on ${meta.name}.`;
  }

  // Markers and zone outlines.
  if (mapState.def) {
    const layer = $('#map-marks');
    for (const l of mapState.def.labels) {
      const p = mapWorldPoint(l.x, l.z);
      const lab = el('div', { class: 'map-label', text: l.text });
      lab._wx = p.x; lab._wy = p.y;
      layer.append(lab);
    }
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', $('#map-world').style.width);
    svg.setAttribute('height', $('#map-world').style.height);
    for (const m of marks) {
      if (!mapState.proj.inBounds(m.x, m.z)) continue;
      const color = colorOf.get(m.task.id);
      const faded = mapState.selected && mapState.selected !== m.task.id;
      if (m.outline.length > 2) {
        const poly = document.createElementNS(svgNS, 'polygon');
        poly.setAttribute('points', m.outline.map(([x, z]) => { const p = mapWorldPoint(x, z); return `${p.x},${p.y}`; }).join(' '));
        poly.setAttribute('class', 'zone' + (faded ? ' faded' : ''));
        poly.style.fill = color; // set through the style object: style attributes are blocked by the page's security policy
        poly.style.stroke = color;
        svg.append(poly);
      }
      const p = mapWorldPoint(m.x, m.z);
      const mark = el('button', {
        class: `map-mark ${m.kind}${faded ? ' faded' : ''}${mapState.selected === m.task.id ? ' chosen' : ''}`,
        title: `${m.task.name}: ${m.objective.description || ''}`,
        text: m.kind === 'item' ? '?' : '!',
        onclick: (e) => { e.stopPropagation(); showMapPopup(m, colorOf.get(m.task.id)); },
      });
      mark.style.setProperty('--mark', color);
      mark._wx = p.x; mark._wy = p.y;
      layer.append(mark);
    }
    if (outlines) outlines.append(svg);
    placeMap();
  }

  // The list under the map.
  for (const g of groups) {
    const chosen = mapState.selected === g.task.id;
    const objectives = new Map();
    for (const m of g.marks) objectives.set(m.objective, (objectives.get(m.objective) || 0) + 1);
    const row = el('div', { class: 'map-quest' + (chosen ? ' chosen' : '') },
      el('button', {
        class: 'map-quest-head',
        title: chosen ? 'Show every quest again' : 'Show only this quest\'s spots',
        onclick: () => selectMapQuest(chosen ? null : g.task.id, g),
      },
        el('span', { class: 'swatch', style: undefined }),
        el('span', { class: 'qn', text: g.task.name }),
        el('span', { class: 'muted small', text: g.task.trader ? g.task.trader.name : '' }),
        progress.activeTasks[g.task.id] ? el('span', { class: 'tag active', text: 'ACTIVE' }) : null),
      el('ul', { class: 'map-objectives' },
        [...objectives].map(([o, n]) => el('li', null, o.questItem ? `${o.description || 'Find ' + o.questItem}` : (o.description || o.type), n > 1 ? el('span', { class: 'muted', text: ` · ${n} possible spots` }) : null)),
        g.general.map((o) => el('li', { class: 'muted' }, (o.description || o.type), el('em', { text: ' (anywhere on the map)' })))));
    row.querySelector('.swatch').style.background = g.color;
    list.append(row);
  }
}

function selectMapQuest(id, group) {
  mapState.selected = id;
  hideMapPopup();
  refreshMapQuests();
  if (id && group && group.marks.length) fitMap(group.marks.filter((m) => mapState.proj && mapState.proj.inBounds(m.x, m.z)).map((m) => mapWorldPoint(m.x, m.z)));
  else if (!id) fitMap();
}

function showMapPopup(m, color) {
  const box = $('#map-popup');
  box.replaceChildren(
    el('div', { class: 'popup-head' },
      el('b', { text: m.task.name }),
      el('button', { class: 'icon', text: '×', title: 'Close', onclick: hideMapPopup })),
    el('div', { class: 'small muted', text: [m.task.trader && m.task.trader.name, m.task.minPlayerLevel ? `level ${m.task.minPlayerLevel}+` : '', m.kind === 'item' ? 'possible item spot' : 'objective spot'].filter(Boolean).join(' · ') }),
    el('p', { class: 'small', text: m.objective.description || (m.objective.questItem ? `Find ${m.objective.questItem}` : '') }),
    el('div', { class: 'popup-actions' },
      el('button', { class: 'small-btn', text: 'Open in Quests tab', onclick: () => { openQuest = m.task.id; renderQuests(); switchTab('quests'); } }),
      el('button', { class: 'small-btn', text: mapState.selected === m.task.id ? 'Show all quests' : 'Only this quest', onclick: () => selectMapQuest(mapState.selected === m.task.id ? null : m.task.id, { marks: mapState.marks.filter((x) => x.task.id === m.task.id) }) })));
  box.style.borderColor = color;
  box.classList.remove('hidden');
}

function hideMapPopup() {
  $('#map-popup').classList.add('hidden');
}

// ---------- tabs, title bar, hotkeys ----------
function switchTab(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
  if (name === 'search') $('#search').focus();
}

// Drag the title strip left or right to move the bar along the top edge.
function bindDrag() {
  const bar = $('#titlebar');
  let dragging = false;
  let frame = 0;
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    dragging = true;
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('dragging');
    api.dragStart();
  });
  bar.addEventListener('pointermove', () => {
    if (!dragging || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; api.dragMove(); });
  });
  const stop = (e) => {
    if (!dragging) return;
    dragging = false;
    bar.classList.remove('dragging');
    if (e.pointerId >= 0 && bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
    api.dragEnd();
  };
  bar.addEventListener('pointerup', stop);
  bar.addEventListener('pointercancel', stop);
  bar.addEventListener('lostpointercapture', stop);
  window.addEventListener('blur', () => stop({ pointerId: -1 }));
  api.onDockPosition((pos) => { $('#set-dock').value = pos; });
}

// ---------- colour theme ----------
// Kept in this window's local storage (inside the app's data folder), so it
// survives restarts and "Reset progress", and goes away on uninstall.
const THEME_STORE = 'theme';
const THEME_LABELS = { bg: 'Background', line: 'Frames', text: 'Text', accent: 'Accent', plate: 'Highlight' };
let theme = loadTheme();
applyTheme(theme);

function loadTheme() {
  try { return KeepLogic.normalizeTheme(JSON.parse(localStorage.getItem(THEME_STORE) || 'null')); } catch { return KeepLogic.normalizeTheme(null); }
}

function applyTheme(t) {
  const vars = KeepLogic.themeVars(t);
  for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
}

function setTheme(t) {
  theme = KeepLogic.normalizeTheme(t);
  applyTheme(theme);
  try { localStorage.setItem(THEME_STORE, JSON.stringify(theme)); } catch { /* not saved; still applied */ }
  syncThemeForm();
}

function syncThemeForm() {
  $('#set-theme').value = theme.id;
  for (const k of KeepLogic.THEME_KEYS) {
    const input = $(`#theme-${k}`);
    if (input) input.value = theme.colors[k];
  }
  $('#theme-msg').textContent = KeepLogic.themeWarnings(theme).join(' ');
}

function bindTheme() {
  const sel = $('#set-theme');
  sel.replaceChildren(
    ...KeepLogic.THEMES.map((t) => el('option', { value: t.id, text: t.name })),
    el('option', { value: 'custom', text: 'Custom' }));
  const wrap = $('#theme-colors');
  for (const k of KeepLogic.THEME_KEYS) {
    const input = el('input', { type: 'color', id: `theme-${k}`, title: THEME_LABELS[k] });
    // 'input' fires while dragging in the picker: preview live, save on 'change'.
    input.addEventListener('input', () => {
      applyTheme({ id: 'custom', colors: { ...theme.colors, [k]: input.value } });
    });
    input.addEventListener('change', () => setTheme({ id: 'custom', colors: { ...theme.colors, [k]: input.value } }));
    wrap.append(el('label', { class: 'theme-color' }, input, el('span', { text: THEME_LABELS[k] })));
  }
  sel.addEventListener('change', () => {
    if (sel.value === 'custom') setTheme({ id: 'custom', colors: theme.colors });
    else setTheme({ id: sel.value });
  });
  $('#btn-theme-reset').addEventListener('click', () => setTheme(null));
  syncThemeForm();
}

// ---------- version and updates ----------
async function bindUpdates() {
  $('#app-version').textContent = await api.getVersion();
  $('#btn-updates').addEventListener('click', async () => {
    $('#btn-updates').disabled = true;
    try {
      showUpdate(await api.checkUpdates(), true);
    } catch (err) {
      showUpdate({ status: 'error', message: String(err.message || err) }, true);
    }
    $('#btn-updates').disabled = false;
  });
  api.onUpdateState((st) => showUpdate(st, false));
  showUpdate(await api.getUpdateState(), false);
}

let bannerDismissed = null;
const mb = (n) => (n / 1048576).toFixed(n > 104857600 ? 0 : 1);

// One update state -> the Settings box and the bar under the tabs.
function showUpdate(st, fromClick) {
  const box = $('#update-result');
  // replaceChildren would print a left-out (null) part as the word "null"
  const out = { set className(c) { box.className = c; }, replaceChildren: (...parts) => box.replaceChildren(...parts.filter((x) => x != null && x !== '')) };
  const banner = $('#update-banner');
  const openBtn = (text, url, cls) => el('button', { class: cls || '', text, onclick: () => api.openUrl(url) });
  const restartBtn = (cls) => el('button', {
    class: cls || 'upgrade-btn',
    text: 'Restart & update',
    onclick: async (e) => {
      e.target.disabled = true;
      e.target.textContent = 'Updating…';
      const r = await api.installUpdate();
      if (!r.ok) { e.target.disabled = false; e.target.textContent = 'Restart & update'; setStatus(r.message, true); }
    },
  });
  const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 0;
  out.className = 'small';
  banner.classList.add('hidden');
  banner.replaceChildren();

  if (st.status === 'checking') {
    out.className = 'small muted';
    out.replaceChildren('Checking…');
  } else if (st.status === 'current') {
    out.className = 'small ok-text';
    out.replaceChildren(`You have the latest version (${st.current}).`);
  } else if (st.status === 'downloading') {
    out.replaceChildren(
      el('div', null, el('b', { text: `Downloading version ${st.latest}…` }), ` ${pct}%` + (st.total ? ` (${mb(st.done)} of ${mb(st.total)} MB)` : '')),
      el('div', { class: 'progress' }, progressFill(pct)),
      el('p', { class: 'muted', text: "Keep playing: it downloads in the background and you'll be asked before anything restarts." }));
    if (bannerDismissed !== st.latest) {
      banner.append(el('span', { text: `Downloading update ${st.latest}… ${pct}%` }), el('div', { class: 'progress slim' }, progressFill(pct)));
      banner.classList.remove('hidden');
    }
  } else if (st.status === 'ready') {
    out.className = 'small update-available';
    out.replaceChildren(
      el('div', null, el('b', { text: `Version ${st.latest} is ready to install` }), ` (you have ${st.current}).`),
      el('div', { class: 'update-actions' }, restartBtn(), st.pageUrl ? openBtn("See what's new", st.pageUrl) : null),
      el('p', { class: 'muted', text: 'The overlay closes, updates itself and opens again in a few seconds. Your progress is kept.' }));
    if (bannerDismissed !== st.latest) {
      banner.append(
        el('span', null, el('b', { text: `Update ${st.latest} is ready.` })),
        restartBtn('upgrade-btn small-btn'),
        el('button', { class: 'icon', text: '×', title: 'Later (it stays in ⚙ Settings)', onclick: () => { bannerDismissed = st.latest; banner.classList.add('hidden'); } }));
      banner.classList.remove('hidden');
    }
  } else if (st.status === 'available') {
    out.className = 'small update-available';
    out.replaceChildren(
      el('div', null, el('b', { text: `Version ${st.latest} is available` }), ` (you have ${st.current}).`),
      st.message ? el('p', { class: 'error-text', text: st.message }) : null,
      el('div', { class: 'update-actions' },
        st.selfUpdate && st.downloadUrl ? el('button', { class: 'upgrade-btn', text: 'Download and install', onclick: () => $('#btn-updates').click() }) : null,
        !st.selfUpdate && st.downloadUrl ? openBtn('Download the installer', st.downloadUrl, 'upgrade-btn') : null,
        st.pageUrl ? openBtn("See what's new", st.pageUrl) : null),
      st.selfUpdate ? null : el('p', { class: 'muted', text: 'Run the downloaded Setup file: it installs over this version and keeps your progress. (This copy updates itself only when installed with the Setup file.)' }));
  } else if (st.status === 'private') {
    out.replaceChildren(
      el('p', { text: "Couldn't check automatically: the app's releases are private on GitHub, so only someone signed in can see them." }),
      st.pageUrl ? openBtn('Open the Releases page', st.pageUrl) : null);
  } else if (st.status === 'error') {
    out.className = 'small error-text';
    out.replaceChildren(`Couldn't check for updates. ${st.message || ''}`, st.pageUrl ? el('div', null, openBtn('Open the Releases page', st.pageUrl)) : '');
  } else {
    out.replaceChildren(fromClick ? '' : (st.selfUpdate ? 'Updates download by themselves; you choose when to restart.' : ''));
    out.className = 'small muted';
  }
}

function progressFill(pct) {
  const f = el('div', { class: 'progress-fill' });
  f.style.width = pct + '%';
  return f;
}

function bindChrome() {
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('#search').addEventListener('input', renderSearch);
  $('#search').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if ($('#search').value) { $('#search').value = ''; renderSearch(); } else api.hide();
    }
  });
  $('#keep-filter').addEventListener('input', renderKeep);
  $('#keep-sort').addEventListener('change', renderKeep);
  $('#keep-fir').addEventListener('change', renderKeep);
  $('#keep-hide-got').addEventListener('change', renderKeep);
  $('#quest-filter').addEventListener('input', renderQuests);
  $('#quest-items-only').addEventListener('change', renderQuests);
  $('#quest-hide-done').addEventListener('change', renderQuests);
  $('#btn-hide').addEventListener('click', () => api.hide());
  $('#btn-collapse').addEventListener('click', () => api.hide());
  api.onDock(({ open }) => setDocked(open));
  api.onDockIntro(() => setStatus(`Tip: this panel tucks into a thin bar at the top of the screen. Rest your mouse on the bar or press ${KeepLogic.formatHotkey(hotkeys.keys.toggle)} to open it again.`));
  $('#set-dock').addEventListener('change', (e) => api.setDockPosition(e.target.value));
  $('#btn-quit').addEventListener('click', () => api.quit());
  $('#btn-lock').addEventListener('click', () => api.setClickThrough(true));

  api.onFocusSearch(() => {
    switchTab('search');
    $('#search').select();
  });
  api.onClickThrough((on) => $('#lock-badge').classList.toggle('hidden', !on));
}

// ---------- top bar / drop-down ----------
let dockTimer = null;
function setDocked(open) {
  clearTimeout(dockTimer);
  const body = document.body;
  if (open) {
    body.classList.remove('docked');
    // Two frames so the slide starts from the folded-up position.
    requestAnimationFrame(() => requestAnimationFrame(() => body.classList.add('open')));
  } else {
    body.classList.remove('open');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    dockTimer = setTimeout(() => body.classList.add('docked'), 190);
  }
}

// ---------- hotkey settings ----------
let hotkeys = { keys: {}, defaults: {}, labels: {}, failed: [] };
let capturing = null; // { action, button }

function hotkeyMessage(text, kind) {
  const box = $('#hotkey-msg');
  box.className = 'small ' + (kind || '');
  box.textContent = text || '';
}

function renderHotkeys() {
  const fmt = KeepLogic.formatHotkey;
  const order = ['toggle', 'search', 'clickThrough', 'scan', 'price'];
  $('#hotkeys').replaceChildren(...order.filter((a) => hotkeys.keys[a]).map((action) => {
    const failed = hotkeys.failed.includes(action);
    const button = el('button', { class: 'key', text: fmt(hotkeys.keys[action]), title: 'Click, then press the new keys' });
    button.addEventListener('click', () => startCapture(action, button));
    return el('div', { class: 'hotkey-row' + (failed ? ' failed' : '') },
      el('span', { class: 'what', text: hotkeys.labels[action] || action }),
      button);
  }));
  $('#scan-hint').textContent = `or press ${fmt(hotkeys.keys.scan)} with the in-game Tasks screen open`;
  if (hotkeys.failed.length && !capturing) {
    hotkeyMessage(`Not working: ${hotkeys.failed.map((a) => `${fmt(hotkeys.keys[a])} (${hotkeys.labels[a]})`).join(', ')}. Another program already uses ${hotkeys.failed.length === 1 ? 'it' : 'them'}. Click ${hotkeys.failed.length === 1 ? 'it' : 'one'} to choose a different combination.`, 'error');
  }
}

function startCapture(action, button) {
  if (capturing) stopCapture();
  capturing = { action, button };
  button.classList.add('capturing');
  button.textContent = 'Press keys…';
  hotkeyMessage(`Press the new keys for "${hotkeys.labels[action]}". Esc cancels.`);
  api.hotkeyCapture(true);
}

function stopCapture() {
  if (!capturing) return;
  capturing = null;
  api.hotkeyCapture(false);
  renderHotkeys();
}

async function finishCapture(accelerator) {
  const { action } = capturing;
  capturing = null;
  const res = await api.setHotkey(action, accelerator);
  hotkeys = res;
  renderHotkeys();
  if (res.error) hotkeyMessage(res.error, 'error');
  else hotkeyMessage(`${hotkeys.labels[action]} is now ${KeepLogic.formatHotkey(res.keys[action])}.`, 'ok');
}

function bindHotkeySettings() {
  // Capture phase, so the keys never reach the search box or tabs.
  window.addEventListener('keydown', (e) => {
    if (!capturing) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      stopCapture();
      hotkeyMessage('');
      return;
    }
    const r = KeepLogic.hotkeyFromEvent(e);
    if (r.pending !== undefined) {
      capturing.button.textContent = (r.pending ? KeepLogic.formatHotkey(r.pending.slice(0, -1)) + '+' : '') + '…';
      return;
    }
    if (r.error) {
      hotkeyMessage(r.error, 'error');
      return;
    }
    const problem = KeepLogic.hotkeyProblems({ ...hotkeys.keys, [capturing.action]: r.accelerator }, hotkeys.labels)[capturing.action];
    if (problem) {
      // Stay in capture mode so they can just try another combination.
      hotkeyMessage(problem + ' Try again, or press Esc to cancel.', 'error');
      capturing.button.textContent = 'Press keys…';
      return;
    }
    finishCapture(r.accelerator);
  }, true);
  window.addEventListener('blur', () => {
    if (capturing) { stopCapture(); hotkeyMessage(''); }
  });
  document.addEventListener('mousedown', (e) => {
    if (capturing && e.target !== capturing.button) { stopCapture(); hotkeyMessage(''); }
  });
  $('#btn-hotkeys-reset').addEventListener('click', async () => {
    stopCapture();
    hotkeys = await api.resetHotkeys();
    renderHotkeys();
    if (!hotkeys.failed.length) hotkeyMessage('All hotkeys are back to their defaults.', 'ok');
  });
}

// ---------- data ----------
let dataError = null;
// When loading fails with nothing saved to fall back on, try again on our own:
// after 1, 2, 5, then every 10 minutes, so an outage at tarkov.dev fixes itself.
const RETRY_MINUTES = [1, 2, 5, 10];
let retryTimer = null;
let retryCount = 0;

function renderDataInfo(res) {
  const box = $('#data-info');
  const mode = progress.gameMode === 'pve' ? 'PvE' : 'PvP';
  if (gameData) {
    box.className = 'small';
    box.textContent = `Game data (${mode}): ${gameData.tasks.length} quests, ${gameData.hideoutStations.length} hideout modules, updated ${new Date(res.fetchedAt).toLocaleString()}.`;
  } else {
    box.className = 'small error-text';
    box.textContent = `Game data (${mode}) is not loaded: ${dataError || 'loading…'}`;
  }
}

function showNoData() {
  const msg = () => el('div', { class: 'verdict', text: `Game data isn't loaded yet${dataError ? ': ' + dataError : ''}. Go to the ⚙ Settings tab → Refresh game data.` });
  for (const id of ['#search-results', '#keep-list', '#quest-list', '#hideout-list']) $(id).replaceChildren(msg());
}

// ---------- drawing safety net ----------
// A mistake while drawing one tab must not blank the others, wipe the loaded
// data, or be reported as "could not load game data".
function guardRender(name, boxSel, fn, recover) {
  return function guardedRender(...args) {
    try {
      return fn.apply(this, args);
    } catch (err) {
      console.error(`Drawing the ${name} failed:`, err);
      let last = err;
      if (recover && recover()) {
        try { return fn.apply(this, args); } catch (err2) { last = err2; console.error(err2); }
      }
      const box = $(boxSel);
      if (box) {
        box.replaceChildren(el('div', { class: 'verdict', text: `Something went wrong showing the ${name}: ${last.message || last}. Your progress is safe. Try ⚙ Settings → Refresh game data, or check for an update.` }));
      }
      return undefined;
    }
  };
}
/* eslint-disable no-func-assign */
renderSearch = guardRender('search results', '#search-results', renderSearch);
renderKeep = guardRender('keep list', '#keep-list', renderKeep);
renderQuests = guardRender('quests', '#quest-list', renderQuests);
refreshMapQuests = guardRender('map quests', '#map-quests', refreshMapQuests);
// If an open upgrade plan is what failed, close it and show the plain hideout.
renderHideout = guardRender('hideout', '#hideout-list', renderHideout, () => {
  if (confirmStation == null) return false;
  confirmStation = null;
  return true;
});
/* eslint-enable no-func-assign */

async function loadData(force) {
  clearTimeout(retryTimer);
  setStatus(force ? 'Refreshing game data from tarkov.dev…' : 'Loading game data…');
  try {
    const res = await api.getData(progress.gameMode, force);
    if (!res || !res.data || !Array.isArray(res.data.tasks) || !Array.isArray(res.data.hideoutStations)) {
      throw new Error('the data came back empty');
    }
    const cleaned = KeepLogic.cleanGameData(res.data);
    if (cleaned.dropped) console.warn(`Skipped ${cleaned.dropped} malformed entries in the game data`);
    gameData = cleaned.data;
    dataError = null;
    retryCount = 0;
    const when = new Date(res.fetchedAt).toLocaleString();
    setStatus(res.warning ? `${res.warning} (data from ${when})` : '', !!res.warning && !res.warning.startsWith('Note:'));
    renderDataInfo(res);
  } catch (err) {
    const msg = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '').replace(/\.+$/, '');
    dataError = msg;
    gameData = null;
    const mins = RETRY_MINUTES[Math.min(retryCount, RETRY_MINUTES.length - 1)];
    retryCount++;
    retryTimer = setTimeout(() => loadData(false), mins * 60000);
    setStatus(`Could not load game data: ${msg}. Trying again automatically in ${mins} minute${mins === 1 ? '' : 's'}.`, true);
    renderDataInfo(null);
    showNoData();
    return;
  }
  recompute();
  renderQuests();
  renderHideout();
}

async function init() {
  progress = KeepLogic.normalizeProgress(await api.getProgress());
  syncSettingsForm();
  $('#set-opacity').value = await api.getOpacity();
  hotkeys = await api.getHotkeys();
  bindScan(KeepLogic.formatHotkey(hotkeys.keys.scan));
  renderHotkeys();
  bindHotkeySettings();
  bindDrag();
  bindUpdates();
  bindTheme();
  const dock = await api.getDock();
  $('#set-dock').value = dock.position;
  if (dock.open) setDocked(true);
  bindPriceCheck();
  bindMaps();
  loadMap();
  bindChrome();
  bindSettings();
  await loadData(false);
}

init();
