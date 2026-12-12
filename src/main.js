// Electron main process: an always-on-top window plus global hotkeys.
// This app never reads game memory, files or packets. It only shows public
// data from api.tarkov.dev, so there is nothing for anti-cheat to detect.
const { app, BrowserWindow, globalShortcut, ipcMain, screen, shell } = require('electron');
const { scanScreen, scanAroundCursor, tooltipBoundsDip, shutdownOcr } = require('./scan');
const { fetchFromJson } = require('./jsondata');
const path = require('path');
const fs = require('fs');

const API_URL = process.env.TKO_API_URL || 'https://api.tarkov.dev/graphql'; // override for testing
const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // refresh game data every 6 hours
const PARTIAL_CACHE_MAX_AGE_MS = 30 * 60 * 1000; // sooner when only part of it loaded
const CACHE_VERSION = 4; // bump when the queries change so old caches are refetched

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

const HOTKEYS = {
  toggle: 'CommandOrControl+Shift+K',
  search: 'CommandOrControl+Shift+F',
  clickThrough: 'CommandOrControl+Shift+L',
  scan: 'CommandOrControl+Shift+S',
  price: 'CommandOrControl+Shift+P',
};

let win = null;
let clickThrough = false;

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

  return {
    data: { tasks: tasks.value.list, hideoutStations: hideout.status === 'fulfilled' ? hideout.value.list : [] },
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

function createWindow() {
  const settings = readJson('window.json', {});
  const area = screen.getPrimaryDisplay().workArea;
  const width = settings.width || 420;
  const height = settings.height || 640;

  win = new BrowserWindow({
    width,
    height,
    x: settings.x ?? area.x + area.width - width - 20,
    y: settings.y ?? area.y + 80,
    minWidth: 320,
    minHeight: 240,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: true,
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
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());

  const saveBounds = () => {
    if (!win || win.isDestroyed()) return;
    writeJson('window.json', { ...readJson('window.json', {}), ...win.getBounds() });
  };
  win.on('moved', saveBounds);
  win.on('resized', saveBounds);

  // Open links (wiki) in the normal browser, never inside the overlay.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function setClickThrough(on) {
  clickThrough = on;
  win.setIgnoreMouseEvents(on, { forward: true });
  win.webContents.send('click-through', on);
}

function registerHotkeys() {
  globalShortcut.register(HOTKEYS.toggle, () => {
    if (win.isVisible()) win.hide();
    else win.showInactive();
  });
  globalShortcut.register(HOTKEYS.search, () => {
    if (clickThrough) setClickThrough(false);
    win.show();
    win.focus();
    win.webContents.send('focus-search');
  });
  globalShortcut.register(HOTKEYS.clickThrough, () => setClickThrough(!clickThrough));
  globalShortcut.register(HOTKEYS.scan, () => runScan());
  globalShortcut.register(HOTKEYS.price, () => runPriceCheck());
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
  if (visible && overlaps(bounds, { x: point.x, y: point.y, width: 1, height: 1 })) {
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
    if (!win.isVisible()) win.showInactive();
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
      win.hide();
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
    win.show();
    win.webContents.send('scan-state', { busy: false });
  }
}

ipcMain.handle('get-data', (_e, gameMode, force) => getGameData(gameMode, force));
ipcMain.handle('get-progress', () => readJson('progress.json', null));
ipcMain.handle('save-progress', (_e, progress) => writeJson('progress.json', progress));
ipcMain.handle('get-hotkeys', () => HOTKEYS);
ipcMain.handle('open-data-folder', () => shell.openPath(dataDir()));
ipcMain.handle('get-opacity', () => win.getOpacity());
ipcMain.handle('set-opacity', (_e, value) => {
  const v = Math.min(1, Math.max(0.3, Number(value) || 0.95));
  win.setOpacity(v);
  writeJson('window.json', { ...readJson('window.json', {}), opacity: v });
});
ipcMain.handle('set-click-through', (_e, on) => setClickThrough(!!on));
ipcMain.handle('scan', () => runScan());
ipcMain.handle('hide', () => win.hide());
ipcMain.handle('quit', () => app.quit());

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => win && win.show());
  app.whenReady().then(() => {
    createWindow();
    registerHotkeys();
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    shutdownOcr();
  });
  app.on('window-all-closed', () => app.quit());
}
