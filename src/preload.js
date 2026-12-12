const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  getData: (gameMode, force) => ipcRenderer.invoke('get-data', gameMode, force),
  getProgress: () => ipcRenderer.invoke('get-progress'),
  saveProgress: (p) => ipcRenderer.invoke('save-progress', p),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  getHotkeys: () => ipcRenderer.invoke('get-hotkeys'),
  getOpacity: () => ipcRenderer.invoke('get-opacity'),
  setOpacity: (v) => ipcRenderer.invoke('set-opacity', v),
  setClickThrough: (on) => ipcRenderer.invoke('set-click-through', on),
  scan: () => ipcRenderer.invoke('scan'),
  onScanResult: (fn) => ipcRenderer.on('scan-result', (_e, r) => fn(r)),
  onScanState: (fn) => ipcRenderer.on('scan-state', (_e, s) => fn(s)),
  onPriceResult: (fn) => ipcRenderer.on('price-result', (_e, r) => fn(r)),
  onPriceCheckHovered: (fn) => ipcRenderer.on('price-check-hovered', () => fn()),
  hide: () => ipcRenderer.invoke('hide'),
  quit: () => ipcRenderer.invoke('quit'),
  onFocusSearch: (fn) => ipcRenderer.on('focus-search', () => fn()),
  onClickThrough: (fn) => ipcRenderer.on('click-through', (_e, on) => fn(on)),
});
