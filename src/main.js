// Electron main process: an always-on-top window plus global hotkeys.
// This app never reads game memory, files or packets. It only shows public
// data from api.tarkov.dev, so there is nothing for anti-cheat to detect.
const { app, BrowserWindow, globalShortcut, ipcMain, screen, shell } = require('electron');
const KeepLogic = require('./logic.js');
const { scanScreen, scanAroundCursor, tooltipBoundsDip, shutdownOcr } = require('./scan');
const { fetchFromJson } = require('./jsondata');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');

const API_URL = process.env.TKO_API_URL || 'https://api.tarkov.dev/graphql'; // override for testing
const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // refresh game data every 6 hours
const PARTIAL_CACHE_MAX_AGE_MS = 30 * 60 * 1000; // sooner when only part of it loaded
const CACHE_VERSION = 6; // bump when the queries change so old caches are refetched

// The data is fetched as two separate requests, each with a detailed version
// and slimmer fallbacks. tarkov.dev answers any request its main server can't
// handle (slow, overloaded or rejected) with "GraphQL server unavailable", so
// smaller requests that ask for less have a better chance of getting through.
const TASK_QUERIES = [
  `query Tasks($gm: GameMode) {
    tasks(lang: en, gameMode: $gm) {
      id name kappaRequired lightkeeperRequired factionName minPlayerLevel wikiLink
      trader { name }
      taskRequirements { task { id } status }
      objectives {
        id type optional description maps { id }
        ... on TaskObjectiveItem { count foundInRaid items { id name shortName iconLink } zones { ...Zone } }
        ... on TaskObjectiveBasic { zones { ...Zone } }
        ... on TaskObjectiveMark { zones { ...Zone } }
        ... on TaskObjectiveQuestItem { questItem { name } possibleLocations { map { id } positions { x y z } } zones { ...Zone } }
        ... on TaskObjectiveShoot { zones { ...Zone } }
        ... on TaskObjectiveUseItem { zones { ...Zone } }
      }
    }
  }
  fragment Zone on TaskZone { map { id } position { x y z } outline { x z } }`,
  `query Tasks($gm: GameMode) {
    tasks(lang: en, gameMode: $gm) {
      id name kappaRequired lightkeeperRequired factionName minPlayerLevel wikiLink
      trader { name }
      taskRequirements { task { id } status }
      objectives {
        id type optional
        ... on TaskObjectiveItem { count foundInRaid items { id name shortName iconLink } }
      }
    }
  }`,
  `query Tasks($gm: GameMode) {
    tasks(gameMode: $gm) {
      id name kappaRequired factionName minPlayerLevel
      trader { name }
      taskRequirements { task { id } }
      objectives {
        type optional
        ... on TaskObjectiveItem { count foundInRaid items { id name shortName iconLink } }
      }
    }
  }`,
  `{
    tasks {
      id name kappaRequired factionName minPlayerLevel
      trader { name }
      taskRequirements { task { id } }
      objectives {
        type optional
        ... on TaskObjectiveItem { count foundInRaid items { id name shortName iconLink } }
      }
    }
  }`,
];

// Prices for every item, for the price check (optional: the rest of the app
// works without them).
const PRICE_QUERY = `query Prices($gm: GameMode) {
  items(lang: en, gameMode: $gm) {
    id name shortName iconLink basePrice lastLowPrice avg24hPrice types
    sellFor { priceRUB vendor { name normalizedName } }
    buyFor { price currency priceRUB vendor { name normalizedName ... on TraderOffer { minTraderLevel taskUnlock { name } } } }
  }
  fleaMarket(gameMode: $gm) { enabled minPlayerLevel sellOfferFeeRate sellRequirementFeeRate }
}`;

async function fetchPricesFromApi(gameMode) {
  const { data } = await postQuery(PRICE_QUERY, gameMode);
  const raw = Array.isArray(data.items) ? data.items.filter(Boolean) : [];
  if (raw.length < 100) throw new Error('no item prices');
  const items = raw.map((it) => ({
    id: it.id,
    name: it.name,
    shortName: it.shortName || '',
    iconLink: it.iconLink || null,
    basePrice: it.basePrice || 0,
    lastLowPrice: it.lastLowPrice || 0,
    avg24hPrice: it.avg24hPrice || 0,
    noFlea: (it.types || []).includes('noFlea'),
    traders: (it.sellFor || [])
      .filter((o) => o && o.vendor && o.vendor.normalizedName !== 'flea-market' && o.priceRUB > 0)
      .map((o) => ({ name: o.vendor.name, price: o.priceRUB })),
    sellers: (it.buyFor || [])
      .filter((o) => o && o.vendor && o.vendor.normalizedName !== 'flea-market' && o.price > 0)
      .map((o) => ({
        name: o.vendor.name,
        level: o.vendor.minTraderLevel || 1,
        price: o.price,
        currency: o.currency || 'RUB',
        priceRUB: o.priceRUB || o.price,
        quest: (o.vendor.taskUnlock && o.vendor.taskUnlock.name) || null,
      })),
  }));
  const f = data.fleaMarket || {};
  return { items, flea: { enabled: f.enabled !== false, minPlayerLevel: f.minPlayerLevel || 15, sellOfferFeeRate: f.sellOfferFeeRate || 0.03, sellRequirementFeeRate: f.sellRequirementFeeRate || 0.03 } };
}

const HIDEOUT_QUERIES = [
  `query Hideout($gm: GameMode) {
    hideoutStations(lang: en, gameMode: $gm) {
      id name imageLink
      levels {
        level constructionTime
        itemRequirements { count item { id name shortName iconLink } }
        stationLevelRequirements { level station { id name } }
        traderRequirements { requirementType compareMethod value trader { name } }
        skillRequirements { name level }
      }
    }
  }`,
  `query Hideout($gm: GameMode) {
    hideoutStations(gameMode: $gm) {
      id name imageLink
      levels { level itemRequirements { count item { id name shortName iconLink } } }
    }
  }`,
  `{
    hideoutStations {
      id name
      levels { level itemRequirements { count item { id name shortName iconLink } } }
    }
  }`,
];

const DEFAULT_HOTKEYS = {
  toggle: 'Ctrl+Shift+K',
  search: 'Ctrl+Shift+F',
  clickThrough: 'Ctrl+Shift+L',
  scan: 'Ctrl+Shift+S',
  price: 'Ctrl+Shift+P',
};
const HOTKEY_LABELS = {
  toggle: 'Show / hide overlay',
  search: 'Jump to search',
  clickThrough: 'Click-through on / off',
  scan: 'Scan the Tasks screen',
  price: 'Price check item under mouse',
};
// The user's hotkeys (hotkeys.json over the defaults); set in loadHotkeys().
let HOTKEYS = { ...DEFAULT_HOTKEYS };
let failedHotkeys = []; // actions whose key another program already holds

let win = null;
let clickThrough = false;

// Where settings, progress and cached data live:
// - the installed app: %APPDATA%\Tarkov Keep Overlay (starts clear on a new
//   install; the uninstaller removes it, an update keeps it)
// - running from source (npm start): %APPDATA%\tarkov-keep-overlay
app.setPath('userData', path.join(app.getPath('appData'), app.isPackaged ? 'Tarkov Keep Overlay' : 'tarkov-keep-overlay'));
const dataDir = () => app.getPath('userData');
const file = (name) => path.join(dataDir(), name);

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(name, value) {
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(file(name), JSON.stringify(value));
}

// GraphQL errors are normally objects with a message, but tarkov.dev
// sometimes sends plain strings (e.g. "GraphQL server unavailable").
function errorMessages(json) {
  return (Array.isArray(json && json.errors) ? json.errors : [])
    .map((e) => (typeof e === 'string' ? e : e && e.message))
    .filter(Boolean);
}

function isValidGameData(data) {
  return !!data && Array.isArray(data.tasks) && Array.isArray(data.hideoutStations) && data.tasks.length > 0;
}

function clearApiDebug() {
  try {
    fs.rmSync(file('last-api-response.txt'), { force: true });
  } catch {
    // diagnostics only
  }
}

// Keeps the last raw answer from tarkov.dev on disk, so a failed load can be diagnosed.
function saveApiDebug(status, query, body) {
  try {
    fs.mkdirSync(dataDir(), { recursive: true });
    let label;
    if (query.startsWith('json ')) {
      label = query.replace('json ', 'json.tarkov.dev/');
    } else {
      const name = (query.match(/(tasks|hideoutStations)/) || [])[1] || 'request';
      const variant = query.includes('lang:') ? 'detailed' : query.includes('$gm') ? 'slim' : 'slim, PvP only';
      label = `API ${name} (${variant})`;
    }
    fs.appendFileSync(file('last-api-response.txt'), `HTTP ${status} at ${new Date().toISOString()} for ${label}\n${String(body).slice(0, 1500)}\n\n`);
  } catch {
    // diagnostics only
  }
}

async function postQuery(query, gameMode) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'tarkov-keep-overlay' },
      body: JSON.stringify(query.includes('$gm') ? { query, variables: { gm: gameMode } } : { query }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? 'no answer within 45 seconds' : (err.cause && err.cause.message) || err.message;
    throw new Error(`could not reach tarkov.dev (${why})`);
  }
  const body = await res.text();
  saveApiDebug(res.status, query, body);
  let json = null;
  try {
    json = JSON.parse(body);
  } catch {
    // handled below
  }
  if (!res.ok) {
    let why = json ? errorMessages(json).slice(0, 3).join('; ') || json.message || json.error || '' : body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    why = String(why).slice(0, 300);
    throw new Error(`tarkov.dev answered HTTP ${res.status}${why ? ': ' + why : ''}`);
  }
  if (!json) throw new Error('tarkov.dev sent something that is not game data (maybe a firewall or antivirus page)');
  return { data: json.data || {}, errors: errorMessages(json) };
}

// Tries each version of a request in turn until one returns a usable list.
// Variants without a game mode are only used for PvP, since they return PvP data.
async function fetchList(field, queries, gameMode) {
  let lastError = null;
  for (const query of queries) {
    if (gameMode !== 'regular' && !query.includes('$gm')) continue;
    try {
      const { data, errors } = await postQuery(query, gameMode);
      const list = data[field];
      if (Array.isArray(list) && list.length) {
        return { list: list.filter(Boolean), problems: errors.length, slim: query !== queries[0] };
      }
      lastError = new Error(errors.length ? `tarkov.dev reported: ${errors.slice(0, 3).join('; ')}` : 'tarkov.dev sent an empty answer');
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

// Quest spots and map ids for the Maps tab. The json files are tried first;
// anything they didn't have is asked of the GraphQL API on its own, and if
// that fails too the rest of the app works without it.
const PLACES_QUERY = `query Places($gm: GameMode) {
  tasks(lang: en, gameMode: $gm) {
    id
    objectives {
      id description maps { id }
      ... on TaskObjectiveItem { zones { ...Zone } }
      ... on TaskObjectiveBasic { zones { ...Zone } }
      ... on TaskObjectiveMark { zones { ...Zone } }
      ... on TaskObjectiveQuestItem { questItem { name } possibleLocations { map { id } positions { x y z } } zones { ...Zone } }
      ... on TaskObjectiveShoot { zones { ...Zone } }
      ... on TaskObjectiveUseItem { zones { ...Zone } }
    }
  }
}
fragment Zone on TaskZone { map { id } position { x y z } outline { x z } }`;
const MAPS_QUERY = 'query Maps($gm: GameMode) { maps(lang: en, gameMode: $gm) { id name normalizedName } }';

const looksLikeTextKey = (s) => typeof s !== 'string' || !s.trim() || /^[0-9a-f]{24}\b/.test(s);

async function fillPlaces(data, gameMode) {
  const notes = [];
  if (!Array.isArray(data.maps) || !data.maps.length) {
    try {
      const { data: d } = await postQuery(MAPS_QUERY, gameMode);
      data.maps = (d.maps || []).filter((m) => m && m.id && m.normalizedName);
    } catch {
      data.maps = [];
    }
    if (!data.maps.length) notes.push("map names didn't load, so the Maps tab can't place quests");
  }
  const objectives = data.tasks.flatMap((t) => t.objectives || []).filter(Boolean);
  const placed = objectives.filter((o) => (o.zones && o.zones.length) || (o.spots && o.spots.length)).length;
  const described = objectives.filter((o) => !looksLikeTextKey(o.description)).length;
  if (objectives.length && (!placed || described < objectives.length / 2)) {
    try {
      const { data: d } = await postQuery(PLACES_QUERY, gameMode);
      const byId = new Map();
      for (const t of d.tasks || []) for (const o of (t && t.objectives) || []) if (o && o.id) byId.set(o.id, KeepLogic.objectivePlaces(o));
      for (const o of objectives) {
        const p = byId.get(o.id);
        if (!p) continue;
        if (!placed) Object.assign(o, { maps: p.maps, zones: p.zones, spots: p.spots }, p.questItem ? { questItem: p.questItem } : {});
        if (looksLikeTextKey(o.description) && p.description) o.description = p.description;
      }
    } catch {
      if (!placed) notes.push("quest locations didn't load, so the Maps tab can't show them");
    }
  }
  return notes;
}

// First the data files the tarkov.dev website uses, then the GraphQL API.
async function fetchGameData(gameMode) {
  let jsonError;
  let result;
  try {
    const data = await fetchFromJson(gameMode, saveApiDebug);
    result = { data, warning: data.hideoutStations.length ? null : "Note: hideout data didn't load, only quests are counted" };
  } catch (err) {
    jsonError = err;
  }
  if (!result) {
    try {
      result = await fetchFromApi(gameMode);
    } catch (err) {
      throw new Error(`${jsonError.message}; and ${err.message}`);
    }
  }
  const placeNotes = await fillPlaces(result.data, gameMode);
  if (placeNotes.length) {
    const note = placeNotes.join('; ');
    result.warning = result.warning ? `${result.warning}; ${note}` : `Note: ${note}`;
  }
  // Prices are optional extras for the price check.
  if (!result.data.items) {
    try {
      Object.assign(result.data, await fetchPricesFromApi(gameMode));
    } catch (err) {
      const note = `prices didn't load (${err.message}), so the price check can't show them`;
      result.warning = result.warning ? `${result.warning}; ${note}` : `Note: ${note}`;
    }
  }
  return result;
}

async function fetchFromApi(gameMode) {
  const [tasks, hideout] = await Promise.allSettled([
    fetchList('tasks', TASK_QUERIES, gameMode),
    fetchList('hideoutStations', HIDEOUT_QUERIES, gameMode),
  ]);
  if (tasks.status === 'rejected') throw tasks.reason; // nothing useful without quests

  const notes = [];
  if (hideout.status === 'rejected') notes.push(`hideout data didn't load (${hideout.reason.message}), only quests are counted`);
  else if (hideout.value.slim) notes.push('hideout loaded without build times and non-item requirements');
  if (tasks.value.slim) notes.push('quests loaded in a simpler form');
  const problems = tasks.value.problems + (hideout.status === 'fulfilled' ? hideout.value.problems : 0);
  if (problems) notes.push(`tarkov.dev reported ${problems} problem(s) with some entries`);

  const taskList = tasks.value.list.map((t) => ({
    ...t,
    objectives: (t.objectives || []).map((o) => (o ? { ...o, ...KeepLogic.objectivePlaces(o) } : o)),
  }));
  return {
    data: { tasks: taskList, hideoutStations: hideout.status === 'fulfilled' ? hideout.value.list : [] },
    warning: notes.length ? 'Note: ' + notes.join('; ') : null,
  };
}

async function getGameData(gameMode, force) {
  const mode = gameMode === 'pve' ? 'pve' : 'regular';
  // For development: load a saved API response instead of calling tarkov.dev.
  if (process.env.TKO_DATA_FILE) {
    const data = JSON.parse(fs.readFileSync(process.env.TKO_DATA_FILE, 'utf8'));
    return { fetchedAt: Date.now(), gameMode: mode, data: data.data || data, source: 'file' };
  }
  const cacheName = `cache-${mode}.json`;
  const cached = readJson(cacheName, null);
  const usable = cached && isValidGameData(cached.data);
  const maxAge = cached && cached.partial ? PARTIAL_CACHE_MAX_AGE_MS : CACHE_MAX_AGE_MS;
  const fresh = usable && cached.version === CACHE_VERSION && Date.now() - cached.fetchedAt < maxAge;
  if (cached && fresh && !force) return { ...cached, source: 'cache' };
  try {
    clearApiDebug();
    const { data, warning } = await fetchGameData(mode);
    const record = { version: CACHE_VERSION, fetchedAt: Date.now(), gameMode: mode, data, partial: !!warning, warning };
    writeJson(cacheName, record);
    return { ...record, source: 'network', warning };
  } catch (err) {
    if (usable) return { ...cached, source: 'cache', warning: `Could not refresh: ${err.message}` };
    throw err;
  }
}


// ---------- maps for the Maps tab ----------
// How to draw each map comes from tarkov.dev's own map settings (on GitHub);
// the drawings themselves from tarkov.dev, with GitHub as a second source.
// Both are kept on disk so a map only downloads once.
const MAP_DEFS_URL = process.env.TKO_MAP_DEFS_URL || 'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json';
const MAP_DEFS_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const SVG_MIRROR = 'https://raw.githubusercontent.com/the-hideout/tarkov-dev-svg-maps/main/';

async function getMapDefs(force) {
  const cached = readJson('map-defs.json', null);
  const fresh = cached && cached.defs && Object.keys(cached.defs).length && Date.now() - cached.fetchedAt < MAP_DEFS_MAX_AGE_MS;
  if (fresh && !force) return cached.defs;
  try {
    const res = await fetch(MAP_DEFS_URL, { headers: { 'User-Agent': 'tarkov-keep-overlay' }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const defs = KeepLogic.trimMapDefs(await res.json());
    if (!Object.keys(defs).length) throw new Error('no maps in the file');
    writeJson('map-defs.json', { fetchedAt: Date.now(), defs });
    return defs;
  } catch (err) {
    if (cached && cached.defs) return cached.defs;
    throw new Error(`map settings didn't load (${err.message})`);
  }
}

// Only these hosts' map drawings are fetched.
function mapSvgSources(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return [];
  }
  if (u.protocol !== 'https:' || !/\.svg$/i.test(u.pathname)) return [];
  if (u.hostname === 'assets.tarkov.dev') return [url, SVG_MIRROR + path.posix.basename(u.pathname)];
  if (u.hostname === 'raw.githubusercontent.com' && u.pathname.startsWith('/the-hideout/')) return [url];
  return [];
}

async function getMapSvg(url) {
  const sources = mapSvgSources(String(url));
  if (!sources.length) throw new Error('not a map drawing');
  const name = 'map-' + path.posix.basename(new URL(sources[0]).pathname).replace(/[^\w.-]/g, '_');
  const dir = path.join(dataDir(), 'maps');
  const cachedFile = path.join(dir, name);
  try {
    const st = fs.statSync(cachedFile);
    if (Date.now() - st.mtimeMs < 14 * 24 * 60 * 60 * 1000) return fs.readFileSync(cachedFile, 'utf8');
  } catch {
    // not cached yet
  }
  let lastErr;
  for (const src of sources) {
    try {
      const res = await fetch(src, { headers: { 'User-Agent': 'tarkov-keep-overlay' }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!/<svg[\s>]/i.test(text.slice(0, 5000))) throw new Error('not an SVG');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(cachedFile, text);
      return text;
    } catch (err) {
      lastErr = err;
    }
  }
  if (fs.existsSync(cachedFile)) return fs.readFileSync(cachedFile, 'utf8'); // old copy beats nothing
  throw new Error(`the map drawing didn't load (${lastErr && lastErr.message})`);
}

// ---------- window: a thin bar at the top of the screen that drops down ----------
// Collapsed, the window is a small strip at the top edge that ignores the
// mouse completely, so clicks always reach the game. The app watches where the
// mouse is (just its position on screen, nothing from the game): resting it on
// the strip, or pressing the show/hide hotkey, drops the full panel down.
const BAR = { width: 240, height: 8 };
const HOVER_OPEN_MS = 250;   // rest the mouse on the bar this long to open
const HOVER_CLOSE_MS = 700;  // a hover-opened panel closes after the mouse leaves for this long
const SLIDE_MS = 200;        // matches the CSS slide animation

// mode: 'hover' (opened by resting the mouse on the bar; closes when the mouse
// leaves), 'pinned' (opened by hover, then clicked into; closes when you click
// back into the game), 'hotkey' (stays until the hotkey or Collapse button).
let dock = { open: false, mode: null };
let shrinkTimer = null;

function windowSettings() {
  return readJson('window.json', {});
}

function dockDisplay() {
  return screen.getPrimaryDisplay();
}

function panelBounds() {
  const d = dockDisplay().bounds;
  const settings = windowSettings();
  const width = Math.min(Math.max(settings.width || 420, 320), d.width - 40);
  const height = Math.min(Math.max(settings.height || 640, 240), d.height - 40);
  const pos = settings.dock || 'center';
  let x;
  if (pos === 'custom' && Number.isFinite(settings.dockX)) x = d.x + Math.min(Math.max(Math.round(settings.dockX), 0), d.width - width);
  else if (pos === 'left') x = d.x + 20;
  else if (pos === 'right') x = d.x + d.width - width - 20;
  else x = d.x + Math.round((d.width - width) / 2);
  return { x, y: d.y, width, height };
}

function barBounds() {
  const p = panelBounds();
  return { x: p.x + Math.round((p.width - BAR.width) / 2), y: p.y, width: BAR.width, height: BAR.height };
}

function applyMouseMode() {
  const ignore = !dock.open || clickThrough;
  if (ignore) win.setIgnoreMouseEvents(true, { forward: true });
  else win.setIgnoreMouseEvents(false);
}

function openDock(mode, focus) {
  if (!win || win.isDestroyed()) return;
  clearTimeout(shrinkTimer);
  if (!dock.open) {
    dock = { open: true, mode };
    win.setBounds(panelBounds());
    applyMouseMode();
    win.webContents.send('dock', { open: true });
  } else if (mode !== 'hover') {
    dock.mode = mode; // a hotkey keeps a hover-opened panel open
  }
  win.setAlwaysOnTop(true, 'screen-saver');
  if (!win.isVisible()) win.showInactive();
  if (focus) {
    win.show();
    win.focus();
  }
}

function closeDock() {
  if (!win || win.isDestroyed() || !dock.open) return;
  dock = { open: false, mode: null };
  if (clickThrough) setClickThrough(false);
  applyMouseMode();
  win.webContents.send('dock', { open: false });
  if (win.isFocused()) win.blur();
  clearTimeout(shrinkTimer);
  shrinkTimer = setTimeout(() => {
    if (!dock.open && win && !win.isDestroyed()) win.setBounds(barBounds());
  }, SLIDE_MS);
}

function toggleDock() {
  if (dock.open) closeDock();
  else openDock('hotkey');
}

function placeWindow() {
  if (!win || win.isDestroyed()) return;
  win.setBounds(dock.open ? panelBounds() : barBounds());
}

// Watch the mouse position to open on hover and close a hover-opened panel.
let hoverSince = 0;
let leftSince = 0;
function watchMouse() {
  if (!win || win.isDestroyed() || !win.isVisible() || scanning || priceChecking || capturingHotkey) return;
  const p = screen.getCursorScreenPoint();
  const now = Date.now();
  if (!dock.open) {
    const b = barBounds();
    const onBar = p.y >= b.y && p.y <= b.y + b.height + 2 && p.x >= b.x - 10 && p.x <= b.x + b.width + 10;
    hoverSince = onBar ? hoverSince || now : 0;
    if (onBar && now - hoverSince >= HOVER_OPEN_MS) {
      hoverSince = 0;
      leftSince = 0;
      openDock('hover');
    }
  } else if (dock.mode === 'hover') {
    const b = win.getBounds();
    const m = 24; // a little slack so the edge doesn't snap it shut
    const inside = p.x >= b.x - m && p.x <= b.x + b.width + m && p.y >= b.y - m && p.y <= b.y + b.height + m;
    leftSince = inside ? 0 : leftSince || now;
    if (!inside && now - leftSince >= HOVER_CLOSE_MS) {
      leftSince = 0;
      closeDock();
    }
  }
}

function createWindow() {
  const settings = windowSettings();
  const bar = barBounds();

  win = new BrowserWindow({
    ...bar,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    backgroundColor: '#00000000',
    title: 'Tarkov Keep Overlay',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // 'screen-saver' keeps it above borderless fullscreen games.
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setOpacity(settings.opacity || 0.95);
  applyMouseMode();
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    // The very first time, open the panel so the new user can see the app.
    if (!settings.introShown) {
      writeJson('window.json', { ...windowSettings(), introShown: true });
      openDock('hotkey');
      win.webContents.send('dock-intro');
    }
  });

  // Clicking into a hover-opened panel keeps it open while you use it;
  // clicking back into the game then tucks it away.
  win.on('focus', () => {
    if (dock.open && dock.mode === 'hover') dock.mode = 'pinned';
  });
  win.on('blur', () => {
    if (dock.open && dock.mode === 'pinned' && !capturingHotkey) closeDock();
  });

  setInterval(watchMouse, 80);
  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);

  // Open links (wiki) in the normal browser, never inside the overlay.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function setClickThrough(on) {
  clickThrough = on;
  applyMouseMode();
  win.webContents.send('click-through', on);
}

// ---------- hotkeys ----------
const HOTKEY_ACTIONS = {
  toggle: () => toggleDock(),
  search: () => {
    if (clickThrough) setClickThrough(false);
    openDock('hotkey', true);
    win.webContents.send('focus-search');
  },
  clickThrough: () => {
    if (!dock.open) openDock('hotkey');
    setClickThrough(!clickThrough);
  },
  scan: () => runScan(),
  price: () => runPriceCheck(),
};
let capturingHotkey = false;

function loadHotkeys() {
  const saved = readJson('hotkeys.json', {});
  const keys = { ...DEFAULT_HOTKEYS };
  for (const action of Object.keys(DEFAULT_HOTKEYS)) {
    const n = KeepLogic.normalizeHotkey(saved[action]);
    if (n) keys[action] = n;
  }
  // Anything broken or doubled up in the file goes back to its default.
  const problems = KeepLogic.hotkeyProblems(keys, HOTKEY_LABELS);
  for (const action of Object.keys(problems)) keys[action] = DEFAULT_HOTKEYS[action];
  HOTKEYS = keys;
}

function registerHotkeys() {
  globalShortcut.unregisterAll();
  failedHotkeys = [];
  for (const [action, accelerator] of Object.entries(HOTKEYS)) {
    let ok = false;
    try {
      ok = globalShortcut.register(accelerator, HOTKEY_ACTIONS[action]);
    } catch {
      ok = false;
    }
    if (!ok) failedHotkeys.push(action);
  }
}

function hotkeyInfo(extra) {
  return { keys: { ...HOTKEYS }, defaults: { ...DEFAULT_HOTKEYS }, labels: HOTKEY_LABELS, failed: failedHotkeys.slice(), ...extra };
}

function saveHotkeys() {
  writeJson('hotkeys.json', HOTKEYS);
}

// Try a new key for one action. The old one stays if anything is wrong.
function setHotkey(action, accelerator) {
  capturingHotkey = false;
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_HOTKEYS, action)) return hotkeyInfo({ error: 'Unknown hotkey.' });
  const n = KeepLogic.normalizeHotkey(accelerator);
  const problem = KeepLogic.hotkeyProblems({ ...HOTKEYS, [action]: n || '' }, HOTKEY_LABELS)[action];
  if (problem) {
    registerHotkeys();
    return hotkeyInfo({ error: problem, action });
  }
  // Is it free? Another program may already own it.
  globalShortcut.unregisterAll();
  let free = false;
  try {
    free = globalShortcut.register(n, () => {});
  } catch {
    free = false;
  }
  globalShortcut.unregisterAll();
  if (!free) {
    registerHotkeys();
    return hotkeyInfo({ error: `${KeepLogic.formatHotkey(n)} is already used by Windows or another program. Pick another combination.`, action });
  }
  HOTKEYS = { ...HOTKEYS, [action]: n };
  saveHotkeys();
  registerHotkeys();
  return hotkeyInfo({ action });
}

function resetHotkeys() {
  capturingHotkey = false;
  HOTKEYS = { ...DEFAULT_HOTKEYS };
  saveHotkeys();
  registerHotkeys();
  return hotkeyInfo();
}

// While the user is pressing a new combination in Settings, the current
// hotkeys are switched off so the keys reach the Settings box.
function setHotkeyCapture(on) {
  if (on === capturingHotkey) return;
  capturingHotkey = on;
  if (on) globalShortcut.unregisterAll();
  else registerHotkeys();
}

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Price check: if the mouse is over the overlay, the overlay checks the row
// it points at. Otherwise the item tooltip next to the mouse in game is read.
// The overlay is then shown without taking focus, so the game keeps it.
let priceChecking = false;
async function runPriceCheck() {
  if (priceChecking || !win) return;
  const point = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  const visible = win.isVisible();
  if (visible && dock.open && overlaps(bounds, { x: point.x, y: point.y, width: 1, height: 1 })) {
    win.webContents.send('price-check-hovered');
    return;
  }
  priceChecking = true;
  const covering = visible && overlaps(bounds, tooltipBoundsDip(point));
  try {
    win.webContents.send('scan-state', { busy: true, what: 'price' });
    if (covering) {
      win.setOpacity(0); // hide without losing the window's place or focus state
      await new Promise((r) => setTimeout(r, 120));
    }
    const display = screen.getDisplayNearestPoint(point);
    const result = await scanAroundCursor(display, point, { saveDebugTo: process.env.TKO_SCAN_DEBUG ? dataDir() : null });
    win.webContents.send('price-result', result);
  } catch (err) {
    win.webContents.send('price-result', { error: err.message });
  } finally {
    if (covering) win.setOpacity(readJson('window.json', {}).opacity || 0.95);
    openDock('hotkey'); // show the answer; it stays until you collapse it
    win.webContents.send('scan-state', { busy: false, what: 'price' });
    priceChecking = false;
  }
}

// Screen scan: hide the overlay, take a screenshot of the monitor the mouse is
// on, read the text, then show the overlay again with the result.
let scanning = false;
async function runScan() {
  if (scanning || !win) return;
  scanning = true;
  const wasVisible = win.isVisible();
  try {
    win.webContents.send('scan-state', { busy: true });
    if (wasVisible) {
      win.hide(); // the screenshot must not include the overlay
      await new Promise((r) => setTimeout(r, 250)); // let the window disappear first
    }
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const result = await scanScreen(display, { saveDebugTo: process.env.TKO_SCAN_DEBUG ? dataDir() : null });
    win.webContents.send('scan-result', result);
  } catch (err) {
    win.webContents.send('scan-result', { error: err.message });
  } finally {
    scanning = false;
    if (clickThrough) setClickThrough(false);
    win.showInactive();
    openDock('hotkey'); // show the results; they stay until you collapse
    win.webContents.send('scan-state', { busy: false });
  }
}

// ---------- dragging the bar along the top edge ----------
// The renderer reports when the title strip is grabbed and released; the
// window follows the mouse horizontally only, and stays on the top edge.
let drag = null;
function dragStart() {
  if (!win || !dock.open) return;
  drag = { mouseX: screen.getCursorScreenPoint().x, winX: win.getBounds().x };
  if (dock.mode === 'hover') dock.mode = 'pinned';
}
function dragMove() {
  if (!drag || !win) return;
  const d = dockDisplay().bounds;
  const b = win.getBounds();
  const x = Math.min(Math.max(drag.winX + screen.getCursorScreenPoint().x - drag.mouseX, d.x), d.x + d.width - b.width);
  if (x !== b.x) win.setBounds({ x, y: d.y, width: b.width, height: b.height });
}
function dragEnd() {
  if (!drag || !win) return;
  dragMove();
  drag = null;
  const x = win.getBounds().x - dockDisplay().bounds.x;
  writeJson('window.json', { ...windowSettings(), dock: 'custom', dockX: x });
  win.webContents.send('dock-position', 'custom');
}

// ---------- updates ----------
// Looks at the latest GitHub Release of the repository named in package.json
// ("updates.github"). A private repository can't be read without signing in,
// so then the answer is "can't check" with a link to the Releases page.
const pkg = require('../package.json');
const UPDATE_REPO = (pkg.updates && pkg.updates.github) || '';

async function checkForUpdates() {
  const current = app.getVersion();
  if (!UPDATE_REPO) return { status: 'error', current, message: 'No update source is set up.' };
  const pageUrl = `https://github.com/${UPDATE_REPO}/releases`;
  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'tarkov-keep-overlay-update-check' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    return { status: 'error', current, pageUrl, message: `Couldn't reach GitHub (${err.message}).` };
  }
  if (res.status === 404) return { status: 'private', current, pageUrl };
  if (!res.ok) return { status: 'error', current, pageUrl, message: `GitHub answered HTTP ${res.status}.` };
  const rel = await res.json();
  const latest = String(rel.tag_name || '').replace(/^v/, '');
  if (!KeepLogic.parseVersion(latest)) return { status: 'error', current, pageUrl, message: 'The latest release has no version number.' };
  if (KeepLogic.compareVersions(latest, current) <= 0) return { status: 'current', current, latest, pageUrl };
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const setup = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name));
  return {
    status: 'available',
    current,
    latest,
    pageUrl: /^https:\/\/github\.com\//.test(rel.html_url || '') ? rel.html_url : pageUrl,
    downloadUrl: setup && /^https:\/\//.test(setup.browser_download_url || '') ? setup.browser_download_url : null,
    downloadName: setup ? setup.name : null,
    downloadSize: setup && Number.isFinite(setup.size) ? setup.size : 0,
    sha256: setup && /^sha256:[0-9a-f]{64}$/i.test(setup.digest || '') ? setup.digest.slice(7).toLowerCase() : null,
    notes: typeof rel.body === 'string' ? rel.body.slice(0, 1500) : '',
  };
}

// ---------- in-app updates ----------
// The installed app checks GitHub now and then, downloads a newer installer
// in the background and, when you say so, installs it silently and starts
// again: no browser, no clicking through the installer. The portable exe and
// running from source can't replace themselves, so they get a download link.
const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
// (TKO_SELF_UPDATE_TEST lets the tests try the download-and-install steps on any system.)
const canSelfUpdate = () => ((app.isPackaged && process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_DIR) || process.env.TKO_SELF_UPDATE_TEST === '1') && !process.env.TKO_NO_SELF_UPDATE;
let update = { status: 'idle', current: app.getVersion() };
let updateBusy = null;

function setUpdate(next) {
  update = { current: app.getVersion(), selfUpdate: canSelfUpdate(), ...next };
  if (win && !win.isDestroyed()) win.webContents.send('update-state', update);
}

// Check, and if there's a newer installer, download it. `manual` is a click
// on "Check for updates"; automatic checks stay quiet unless there's news.
function runUpdate(manual) {
  if (updateBusy) return updateBusy;
  updateBusy = (async () => {
    if (update.status === 'ready') return update;
    if (manual) setUpdate({ status: 'checking' });
    const r = await checkForUpdates();
    if (r.status !== 'available') {
      if (manual || update.status !== 'idle') setUpdate(r);
      return update;
    }
    if (!canSelfUpdate() || !r.downloadUrl) {
      setUpdate(r);
      return update;
    }
    try {
      const file = await downloadInstaller(r, (done, total) => setUpdate({ ...r, status: 'downloading', done, total }));
      setUpdate({ ...r, status: 'ready', file });
    } catch (err) {
      setUpdate({ ...r, status: 'available', message: `The download didn't finish (${err.message}). Try again, or download it yourself.` });
    }
    return update;
  })().finally(() => { updateBusy = null; });
  return updateBusy;
}

async function downloadInstaller(r, onProgress) {
  const dir = path.join(app.getPath('temp'), 'tarkov-keep-overlay-update');
  fs.mkdirSync(dir, { recursive: true });
  const name = String(r.downloadName || 'setup.exe').replace(/[^\w.-]/g, '_');
  const file = path.join(dir, name);
  // Already downloaded and checked earlier?
  if (fs.existsSync(file) && r.downloadSize && fs.statSync(file).size === r.downloadSize && (!r.sha256 || (await sha256Of(file)) === r.sha256)) return file;
  for (const old of fs.readdirSync(dir)) fs.rmSync(path.join(dir, old), { force: true });
  const res = await fetch(r.downloadUrl, { headers: { 'User-Agent': 'tarkov-keep-overlay-updater' }, signal: AbortSignal.timeout(15 * 60 * 1000) });
  if (!res.ok || !res.body) throw new Error(`GitHub answered HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || r.downloadSize || 0;
  const part = file + '.part';
  const out = fs.createWriteStream(part);
  const hash = crypto.createHash('sha256');
  let done = 0;
  let last = 0;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk);
      done += chunk.length;
      if (!out.write(chunk)) await new Promise((ok) => out.once('drain', ok));
      if (Date.now() - last > 250) { last = Date.now(); onProgress(done, total); }
    }
    await new Promise((ok, fail) => out.end((err) => (err ? fail(err) : ok())));
  } catch (err) {
    out.destroy();
    fs.rmSync(part, { force: true });
    throw err;
  }
  onProgress(done, total);
  if (r.downloadSize && done !== r.downloadSize) { fs.rmSync(part, { force: true }); throw new Error('the file came out the wrong size'); }
  if (r.sha256 && hash.digest('hex') !== r.sha256) { fs.rmSync(part, { force: true }); throw new Error("the file's checksum didn't match"); }
  fs.renameSync(part, file);
  return file;
}

function sha256Of(file) {
  return new Promise((ok, fail) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', fail);
  });
}

// Run the downloaded installer silently over this version (it keeps your
// progress, and skips its questions because it's an update) and quit; the
// installer starts the new version when it's done.
function installUpdate() {
  if (update.status !== 'ready' || !update.file || !fs.existsSync(update.file)) return { ok: false, message: 'No update is downloaded yet.' };
  try {
    const child = spawn(update.file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' });
    child.unref();
  } catch (err) {
    return { ok: false, message: `The installer wouldn't start (${err.message}).` };
  }
  setTimeout(() => app.quit(), 300);
  return { ok: true };
}

function startUpdateChecks() {
  if (!UPDATE_REPO || process.env.TKO_NO_UPDATE_CHECK) return;
  setTimeout(() => runUpdate(false), 8000);
  setInterval(() => runUpdate(false), UPDATE_CHECK_EVERY_MS);
}

ipcMain.handle('get-update-state', () => ({ ...update, current: app.getVersion(), selfUpdate: canSelfUpdate() }));
ipcMain.handle('install-update', () => installUpdate());

ipcMain.handle('get-data', (_e, gameMode, force) => getGameData(gameMode, force));
ipcMain.handle('get-map-defs', (_e, force) => getMapDefs(!!force));
ipcMain.handle('get-map-svg', (_e, url) => getMapSvg(url));
ipcMain.handle('get-progress', () => readJson('progress.json', null));
ipcMain.handle('save-progress', (_e, progress) => writeJson('progress.json', progress));
ipcMain.handle('get-hotkeys', () => hotkeyInfo());
ipcMain.handle('set-hotkey', (_e, action, accelerator) => setHotkey(String(action), String(accelerator)));
ipcMain.handle('reset-hotkeys', () => resetHotkeys());
ipcMain.handle('hotkey-capture', (_e, on) => setHotkeyCapture(!!on));
ipcMain.on('drag-start', () => dragStart());
ipcMain.on('drag-move', () => dragMove());
ipcMain.on('drag-end', () => dragEnd());
ipcMain.handle('get-version', () => app.getVersion());
ipcMain.handle('check-updates', () => runUpdate(true));
ipcMain.handle('open-url', (_e, url) => {
  if (/^https:\/\/(github\.com|tarkov\.dev|tarkovkit\.com|escapefromtarkov\.fandom\.com)\//.test(String(url))) shell.openExternal(String(url));
});
ipcMain.handle('get-dock', () => ({ open: dock.open, position: windowSettings().dock || 'center' }));
ipcMain.handle('set-dock-position', (_e, pos) => {
  const v = ['left', 'center', 'right'].includes(pos) ? pos : 'center'; // choosing a preset replaces a dragged position
  writeJson('window.json', { ...windowSettings(), dock: v });
  placeWindow();
  return v;
});
ipcMain.handle('open-data-folder', () => shell.openPath(dataDir()));
ipcMain.handle('get-opacity', () => win.getOpacity());
ipcMain.handle('set-opacity', (_e, value) => {
  const v = Math.min(1, Math.max(0.3, Number(value) || 0.95));
  win.setOpacity(v);
  writeJson('window.json', { ...readJson('window.json', {}), opacity: v });
});
ipcMain.handle('set-click-through', (_e, on) => setClickThrough(!!on));
ipcMain.handle('scan', () => runScan());
ipcMain.handle('hide', () => closeDock());
ipcMain.handle('quit', () => app.quit());

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openDock('hotkey', true));
  app.whenReady().then(() => {
    loadHotkeys();
    createWindow();
    registerHotkeys();
    startUpdateChecks();
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    shutdownOcr();
  });
  app.on('window-all-closed', () => app.quit());
}
