// Electron main process: an always-on-top window plus global hotkeys.
// This app never reads game memory, files or packets. It only shows public
// data from api.tarkov.dev, so there is nothing for anti-cheat to detect.
const { app, BrowserWindow, globalShortcut, ipcMain, screen, shell } = require('electron');
const { scanScreen, shutdownOcr } = require('./scan');
const path = require('path');
const fs = require('fs');

const API_URL = process.env.TKO_API_URL || 'https://api.tarkov.dev/graphql'; // override for testing
const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // refresh game data every 6 hours
const CACHE_VERSION = 2; // bump when QUERY changes so old caches are refetched

const QUERY = `
query KeepData($gm: GameMode) {
  tasks(lang: en, gameMode: $gm) {
    id name kappaRequired lightkeeperRequired factionName minPlayerLevel wikiLink
    trader { name }
    taskRequirements { task { id } status }
    objectives {
      id type optional description
      ... on TaskObjectiveItem {
        count foundInRaid
        items { id name shortName iconLink }
      }
    }
  }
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
}`;

const HOTKEYS = {
  toggle: 'CommandOrControl+Shift+K',
  search: 'CommandOrControl+Shift+F',
  clickThrough: 'CommandOrControl+Shift+L',
  scan: 'CommandOrControl+Shift+S',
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

// Keeps the last raw answer from tarkov.dev on disk, so a failed load can be diagnosed.
function saveApiDebug(status, body) {
  try {
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(file('last-api-response.txt'), `HTTP ${status} at ${new Date().toISOString()}\n\n${String(body).slice(0, 20000)}`);
  } catch {
    // diagnostics only
  }
}

async function fetchGameData(gameMode) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'tarkov-keep-overlay' },
      body: JSON.stringify({ query: QUERY, variables: { gm: gameMode } }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? 'no answer within 45 seconds' : (err.cause && err.cause.message) || err.message;
    throw new Error(`could not reach tarkov.dev (${why})`);
  }
  const body = await res.text();
  saveApiDebug(res.status, body);
  if (!res.ok) {
    // Pass on the server's own explanation, which is usually in the body.
    let why = '';
    try {
      const j = JSON.parse(body);
      why = errorMessages(j).slice(0, 3).join('; ') || j.message || j.error || '';
    } catch {
      why = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    why = String(why).slice(0, 300);
    throw new Error(`tarkov.dev answered HTTP ${res.status}${why ? ': ' + why : ''}`);
  }
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    throw new Error('tarkov.dev sent something that is not game data (maybe a firewall or antivirus page)');
  }
  const errors = errorMessages(json);
  if (!isValidGameData(json.data)) {
    throw new Error(errors.length ? `tarkov.dev reported: ${errors.slice(0, 3).join('; ')}` : 'tarkov.dev sent an empty answer');
  }
  return { data: json.data, warning: errors.length ? `tarkov.dev reported ${errors.length} problem(s) with some entries; most data loaded` : null };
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
  const fresh = usable && cached.version === CACHE_VERSION && Date.now() - cached.fetchedAt < CACHE_MAX_AGE_MS;
  if (cached && fresh && !force) return { ...cached, source: 'cache' };
  try {
    const { data, warning } = await fetchGameData(mode);
    const record = { version: CACHE_VERSION, fetchedAt: Date.now(), gameMode: mode, data };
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
