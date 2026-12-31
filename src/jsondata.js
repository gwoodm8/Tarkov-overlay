// Loads game data from json.tarkov.dev: the pre-built data files the
// tarkov.dev website itself uses. They keep working when the GraphQL API at
// api.tarkov.dev can't answer. Each file refers to items, traders and quests
// by ID and keeps text in a separate English file, so this module joins them
// back into the same shape the rest of the app gets from the GraphQL API.
const { JSONPath } = require('jsonpath-plus');
const { objectivePlaces } = require('./logic.js');

const BASE_URL = process.env.TKO_JSON_URL || 'https://json.tarkov.dev/';

async function getJson(path, onDebug) {
  const url = BASE_URL + path;
  let res;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'tarkov-keep-overlay' },
      signal: AbortSignal.timeout(60000),
    });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? 'no answer within 60 seconds' : (err.cause && err.cause.message) || err.message;
    throw new Error(`could not reach json.tarkov.dev (${why})`);
  }
  const body = await res.text();
  if (onDebug) onDebug(res.status, `json ${path}`, body);
  if (!res.ok) throw new Error(`json.tarkov.dev answered HTTP ${res.status} for ${path}`);
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`json.tarkov.dev sent something that is not data for ${path}`);
  }
}

// Fetches a data file and its English text, and puts the text in place.
async function getTranslated(path, onDebug) {
  const [main, en] = await Promise.all([getJson(path, onDebug), getJson(`${path}_en`, onDebug).catch(() => null)]);
  const text = (en && en.data) || {};
  for (const jPath of main.translations || []) {
    try {
      JSONPath({
        path: jPath,
        json: main,
        resultType: 'all',
        callback: ({ parent, parentProperty, value }) => {
          if (typeof value === 'string' && text[value] != null) parent[parentProperty] = text[value];
        },
      });
    } catch {
      // a path that doesn't match this file is not fatal
    }
  }
  return main.data || {};
}

const idOf = (v) => (v && typeof v === 'object' ? v.id : v);
const values = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);

function itemLookup(itemsData) {
  const items = (itemsData && (itemsData.items || itemsData)) || {};
  const byId = Array.isArray(items) ? Object.fromEntries(items.map((i) => [i.id, i])) : items;
  return (ref) => {
    const id = idOf(ref);
    if (!id) return null;
    const it = byId[id] || {};
    return {
      id,
      name: it.name || (ref && ref.name) || id,
      shortName: it.shortName || (ref && ref.shortName) || '',
      iconLink: it.iconLink || (ref && ref.iconLink) || `https://assets.tarkov.dev/${id}-icon.webp`,
    };
  };
}

function convertTasks(tasksData, traders, item) {
  return values(tasksData.tasks).map((t) => {
    const traderId = idOf(t.trader);
    return {
      id: t.id,
      name: t.name,
      kappaRequired: !!t.kappaRequired,
      lightkeeperRequired: !!t.lightkeeperRequired,
      factionName: t.factionName || 'Any',
      minPlayerLevel: t.minPlayerLevel || 0,
      wikiLink: t.wikiLink || null,
      trader: { name: (traders[traderId] && traders[traderId].name) || (t.trader && t.trader.name) || '' },
      taskRequirements: (t.taskRequirements || []).map((r) => ({ task: { id: idOf(r.task) }, status: r.status || [] })),
      objectives: (t.objectives || []).map((o) => {
        // Description and where on which map (for the Quests and Maps tabs).
        const out = { id: o.id, type: o.type, optional: !!o.optional, ...objectivePlaces(o) };
        if (Array.isArray(o.items) || o.item) {
          const refs = Array.isArray(o.items) && o.items.length ? o.items : o.item ? [o.item] : [];
          out.items = refs.map(item).filter(Boolean);
          out.count = o.count || 1;
          out.foundInRaid = !!o.foundInRaid;
        }
        return out;
      }),
    };
  });
}

function convertHideout(hideoutData, traders, item) {
  const stations = hideoutData.stations || hideoutData;
  const byId = Array.isArray(stations) ? Object.fromEntries(stations.map((s) => [s.id, s])) : stations;
  return values(byId)
    .filter((s) => s && s.id && Array.isArray(s.levels))
    .map((s) => ({
      id: s.id,
      name: s.name,
      imageLink: s.imageLink || null,
      levels: s.levels.map((l) => ({
        level: l.level,
        constructionTime: l.constructionTime,
        itemRequirements: (l.itemRequirements || []).map((r) => ({ count: r.count || r.quantity || 1, item: item(r.item) })).filter((r) => r.item),
        stationLevelRequirements: (l.stationLevelRequirements || []).map((r) => {
          const sid = idOf(r.station);
          return { level: r.level, station: { id: sid, name: (byId[sid] && byId[sid].name) || sid } };
        }),
        traderRequirements: (l.traderRequirements || []).map((r) => {
          const tid = idOf(r.trader);
          return {
            requirementType: r.requirementType || 'level',
            compareMethod: r.compareMethod || '>=',
            value: r.value != null ? r.value : r.level,
            trader: { name: (traders[tid] && traders[tid].name) || tid },
          };
        }),
        skillRequirements: (l.skillRequirements || []).map((r) => ({ name: r.name || idOf(r.skill) || '', level: r.level })),
      })),
    }));
}

// Returns { tasks, hideoutStations } in the GraphQL API's shape.
async function fetchFromJson(gameMode, onDebug) {
  const mode = gameMode === 'pve' ? 'pve' : 'regular';
  const [tasksData, hideoutData, itemsData, tradersRaw, mapsRaw] = await Promise.all([
    getTranslated(`${mode}/tasks`, onDebug),
    getTranslated(`${mode}/hideout`, onDebug),
    getTranslated(`${mode}/items`, onDebug),
    getTranslated(`${mode}/traders`, onDebug).catch(() => ({})),
    getTranslated(`${mode}/maps`, onDebug).catch(() => ({})),
  ]);
  const tradersList = values(tradersRaw.traders || tradersRaw);
  const traders = Object.fromEntries(tradersList.filter((t) => t && t.id).map((t) => [t.id, t]));
  const item = itemLookup(itemsData);
  const tasks = convertTasks(tasksData, traders, item);
  const hideoutStations = convertHideout(hideoutData, traders, item);

  // Check the result looks right; a change in the file format should fall
  // back to the API rather than show junk.
  const looksLikeKey = (s) => typeof s !== 'string' || !s || /^[0-9a-f]{24}\b/.test(s);
  if (!tasks.length) throw new Error('json.tarkov.dev had no quests');
  const badNames = tasks.filter((t) => looksLikeKey(t.name)).length;
  if (badNames > tasks.length / 4) throw new Error('json.tarkov.dev quest names could not be read');
  const itemObjectives = tasks.flatMap((t) => t.objectives).filter((o) => o.items && o.items.length);
  const namedItems = itemObjectives.filter((o) => !looksLikeKey(o.items[0].name)).length;
  if (!itemObjectives.length || namedItems < itemObjectives.length / 2) throw new Error('json.tarkov.dev item names could not be read');
  const maps = values(mapsRaw.maps || mapsRaw)
    .filter((m) => m && m.id && typeof m.normalizedName === 'string')
    .map((m) => ({ id: m.id, name: typeof m.name === 'string' ? m.name : m.normalizedName, normalizedName: m.normalizedName }));
  return { tasks, hideoutStations, maps, ...priceData(itemsData, traders, tasks) };
}

// Prices for every item, for the price check. Kept small: only what the
// price check uses. Any problem here leaves prices out rather than failing.
function priceData(itemsData, traders, tasks) {
  try {
    const raw = (itemsData && itemsData.items) || {};
    const taskName = Object.fromEntries((tasks || []).map((t) => [t.id, t.name]));
    const items = values(raw)
      .filter((it) => it && it.id && typeof it.name === 'string' && !/^[0-9a-f]{24}\b/.test(it.name))
      .map((it) => ({
        id: it.id,
        name: it.name,
        shortName: typeof it.shortName === 'string' ? it.shortName : '',
        iconLink: it.iconLink || `https://assets.tarkov.dev/${it.id}-icon.webp`,
        basePrice: it.basePrice || 0,
        lastLowPrice: it.lastLowPrice || 0,
        avg24hPrice: it.avg24hPrice || 0,
        noFlea: Array.isArray(it.types) && it.types.includes('noFlea'),
        traders: (it.sellToTrader || [])
          .map((o) => ({ name: (traders[idOf(o.trader)] && traders[idOf(o.trader)].name) || '', price: o.priceRUB || o.price || 0 }))
          .filter((t) => t.name && t.price > 0),
        // Traders that sell it: loyalty level, price, and the quest that unlocks it.
        sellers: (it.buyFromTrader || [])
          .map((o) => ({
            name: (traders[idOf(o.trader)] && traders[idOf(o.trader)].name) || '',
            level: o.minTraderLevel || 1,
            price: o.price || 0,
            currency: o.currency || 'RUB',
            priceRUB: o.priceRUB || o.price || 0,
            quest: (o.taskUnlock && (taskName[idOf(o.taskUnlock)] || null)) || null,
          }))
          .filter((s) => s.name && s.price > 0),
      }));
    const f = (itemsData && itemsData.fleaMarket) || {};
    const flea = {
      enabled: f.enabled !== false,
      minPlayerLevel: f.minPlayerLevel || 15,
      sellOfferFeeRate: f.sellOfferFeeRate || 0.03,
      sellRequirementFeeRate: f.sellRequirementFeeRate || 0.03,
    };
    return items.length > 100 ? { items, flea } : {};
  } catch {
    return {};
  }
}

module.exports = { fetchFromJson };
