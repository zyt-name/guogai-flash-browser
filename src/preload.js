'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browserAPI', {
  navigate: (input, id) => ipcRenderer.send('view:navigate', input, id),
  action: (name, id) => ipcRenderer.send('view:action', name, id),
  activate: (id) => ipcRenderer.send('view:activate', id),
  openHistoryItem: (url) => ipcRenderer.send('history:open', url),

  history: {
    list: (keyword) => ipcRenderer.invoke('history:list', keyword),
    clear: () => ipcRenderer.invoke('history:clear'),
    remove: (url) => ipcRenderer.invoke('history:remove', url)
  },

  app: {
    info: () => ipcRenderer.invoke('app:info'),
    demoPage: () => ipcRenderer.invoke('app:demo-page'),
    openDataDir: () => ipcRenderer.invoke('app:open-data-dir'),
    startUrl: () => ipcRenderer.invoke('app:start-url')
  },

  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch)
  },

  brand: {
    get: () => ipcRenderer.invoke('brand:get'),
    chooseLogo: () => ipcRenderer.invoke('brand:choose-logo'),
    saveLogo: (dataUrl) => ipcRenderer.invoke('brand:save-logo', dataUrl),
    resetLogo: () => ipcRenderer.invoke('brand:reset-logo'),
    syncShortcuts: () => ipcRenderer.invoke('brand:sync-shortcuts')
  },

  kernel: {
    restart: (payload) => ipcRenderer.invoke('kernel:restart', payload),
    restore: () => ipcRenderer.invoke('kernel:restore')
  },

  cache: {
    info: () => ipcRenderer.invoke('cache:info'),
    clear: () => ipcRenderer.invoke('cache:clear')
  },

  quick: {
    list: () => ipcRenderer.invoke('quick:list'),
    add: (item) => ipcRenderer.invoke('quick:add', item),
    remove: (id) => ipcRenderer.invoke('quick:remove', id)
  },

  pwd: {
    list: () => ipcRenderer.invoke('pwd:list'),
    reveal: (id) => ipcRenderer.invoke('pwd:reveal', id),
    save: (payload) => ipcRenderer.invoke('pwd:save', payload),
    remove: (id) => ipcRenderer.invoke('pwd:remove', id)
  },

  speed: {
    get: () => ipcRenderer.invoke('speed:get'),
    set: (payload) => ipcRenderer.invoke('speed:set', payload)
  },

  mem: {
    get: () => ipcRenderer.invoke('mem:get')
  },

  fxcards: {
    get: () => ipcRenderer.invoke('fxcards:get'),
    active: () => ipcRenderer.invoke('fxcards:active'),
    setEnabled: (ids) => ipcRenderer.invoke('fxcards:set-enabled', ids),
    remove: (id) => ipcRenderer.invoke('fxcards:remove', id),
    reset: () => ipcRenderer.invoke('fxcards:reset'),
    import: () => ipcRenderer.invoke('fxcards:import')
  },

  backgrounds: {
    get: () => ipcRenderer.invoke('backgrounds:get'),
    active: () => ipcRenderer.invoke('backgrounds:active'),
    setEnabled: (id) => ipcRenderer.invoke('backgrounds:set-enabled', id),
    remove: (id) => ipcRenderer.invoke('backgrounds:remove', id),
    reset: () => ipcRenderer.invoke('backgrounds:reset'),
    import: () => ipcRenderer.invoke('backgrounds:import')
  },

  workspaces: {
    load: () => ipcRenderer.invoke('ws:load'),
    save: (doc) => ipcRenderer.invoke('ws:save', doc),
    clearPartition: (id) => ipcRenderer.invoke('ws:clear-partition', id)
  },

  flashHosts: {
    list: () => ipcRenderer.invoke('flashHosts:list'),
    set: (payload) => ipcRenderer.invoke('flashHosts:set', payload),
    remove: (host) => ipcRenderer.invoke('flashHosts:remove', host),
    clear: () => ipcRenderer.invoke('flashHosts:clear')
  },

  zoom: {
    reset: () => ipcRenderer.send('zoom:set', 0),
    set: (level) => ipcRenderer.send('zoom:set', level)
  },

  onZoom: (cb) => ipcRenderer.on('zoom:changed', (_e, state) => cb(state)),

  cert: {
    answer: (allow) => ipcRenderer.send('cert:answer', !!allow)
  },

  onCertAsk: (cb) => ipcRenderer.on('cert:ask', (_e, info) => cb(info)),

  sites: {
    clear: () => ipcRenderer.invoke('sites:clear')
  },

  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close')
  },

  onState: (cb) => ipcRenderer.on('view:state', (_e, state) => cb(state)),
  onWindowState: (cb) => ipcRenderer.on('win:state', (_e, state) => cb(state)),
  onHistoryChanged: (cb) => ipcRenderer.on('history:changed', () => cb()),
  onFocusAddress: (cb) => ipcRenderer.on('ui:focus-address', () => cb()),
  onToggleHistory: (cb) => ipcRenderer.on('ui:toggle-history', () => cb()),
  onToggleSettings: (cb) => ipcRenderer.on('ui:toggle-settings', () => cb()),
  onNewTab: (cb) => ipcRenderer.on('ui:new-tab', () => cb()),
  onOpenTab: (cb) => ipcRenderer.on('ui:open-tab', (_e, url) => cb(url)),
  onCloseTab: (cb) => ipcRenderer.on('ui:close-tab', () => cb()),
  onNextTab: (cb) => ipcRenderer.on('ui:next-tab', () => cb()),
  onPrevTab: (cb) => ipcRenderer.on('ui:prev-tab', () => cb()),
  onSelectTab: (cb) => ipcRenderer.on('ui:select-tab', (_e, index) => cb(index)),
  onSettingsChanged: (cb) => ipcRenderer.on('settings:changed', (_e, values) => cb(values)),
  onBrandChanged: (cb) => ipcRenderer.on('brand:changed', (_e, info) => cb(info)),
  onEscape: (cb) => ipcRenderer.on('ui:escape', () => cb()),
  onToast: (cb) => ipcRenderer.on('ui:toast', (_e, text) => cb(text)),
  onPwdOffer: (cb) => ipcRenderer.on('pwd:offer', (_e, item) => cb(item)),
  onFlashDetected: (cb) => ipcRenderer.on('flash:detected', (_e, info) => cb(info)),
  onFlashHidden: (cb) => ipcRenderer.on('flash:hidden', (_e, info) => cb(info))
});
