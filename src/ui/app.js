'use strict';

const api = window.browserAPI;
const $ = (id) => document.getElementById(id);

/* ------------------------------ 元素 ------------------------------ */

const viewsHost = $('views');
const tabstrip = $('tabstrip');
const btnNewTab = $('btnNewTab');
const startPage = $('startPage');
const startForm = $('startForm');
const startInput = $('startInput');
const addressInput = $('addressInput');
const btnBack = $('btnBack');
const btnForward = $('btnForward');
const btnReload = $('btnReload');
const btnHome = $('btnHome');
const btnHistory = $('btnHistory');
const progress = $('progress');
const securityIcon = $('securityIcon');
const lockIcon = $('lockIcon');
const globeIcon = $('globeIcon');
const zoomChip = $('zoomChip');
const tabTitleMirror = $('tabTitle');

// 原子工作台：工具栏按钮 + 左侧列表
const btnWs = $('btnWs');
const wsSidebarEl = $('wsSidebar');
const wsListEl = $('wsList');
const wsRailEl = $('wsRail');
let wsRailPop = null;
let wsRailHideTimer = null;
const wsSearchEl = $('wsSearch');
const wsNewPageBtn = $('wsNewPage');
const wsNewWsBtn = $('wsNewWs');

const historyPanel = $('historyPanel');
const hpList = $('hpList');
const hpSearch = $('hpSearch');
const hpCount = $('hpCount');
const hpClear = $('hpClear');
const hpClose = $('hpClose');
const hpFoot = $('hpFoot');

const modalMask = $('modalMask');
const modalCancel = $('modalCancel');
const modalConfirm = $('modalConfirm');
const modalTitle = $('modalTitle');
const modalDesc = $('modalDesc');

const toastEl = $('toast');

const btnSettings = $('btnSettings');
const settingsPanel = $('settingsPanel');
const spClose = $('spClose');
const btnOpenFullSettings = $('btnOpenFullSettings');
const qsSearchBtn = $('qsSearchBtn');
const qsTheme = $('qsTheme');
const qsStartFx = $('qsStartFx');
const qsCardsRow = $('qsCardsRow');
const qsFxCardsDesc = $('qsFxCardsDesc');
const qsFxCardsOpen = $('qsFxCardsOpen');
const qsBgDesc = $('qsBgDesc');
const qsBgOpen = $('qsBgOpen');
const qsQuicklinks = $('qsQuicklinks');
const qsKernelMode = $('qsKernelMode');
const qsKernelDesc = $('qsKernelDesc');
const qsKernelWarn = $('qsKernelWarn');
const qsKernelMore = $('qsKernelMore');
const qsOpenFull2 = $('qsOpenFull2');
const qsBrandOpen = $('qsBrandOpen');

// 整页设置：左侧分类 + 右侧内容 + 搜索
const settingsPage = $('settingsPage');
const setPageClose = $('setPageClose');
const setNav = $('setNav');
const setSearch = $('setSearch');
const setSearchClear = $('setSearchClear');
const setScroll = $('setScroll');
const setSearchInfo = $('setSearchInfo');
const setEmpty = $('setEmpty');

const setDownloads = $('setDownloads');
const setBlockLocalFile = $('setBlockLocalFile');
const setTrustCerts = $('setTrustCerts');
const setClearOnExit = $('setClearOnExit');
const setStartFx = $('setStartFx');
const setQuicklinks = $('setQuicklinks');
const setTheme = $('setTheme');
const setWsRate = $('setWsRate');
const setBgBoth = $('setBgBoth');
const cacheDesc = $('cacheDesc');
const btnClearCache = $('btnClearCache');
const btnClearSites = $('btnClearSites');
const btnClearHistory2 = $('btnClearHistory2');
const settingsHistoryDesc = $('settingsHistoryDesc');
const aboutEngine = $('aboutEngine');
const aboutCore = $('aboutCore');
const aboutKernel = $('aboutKernel');
const aboutBlocked = $('aboutBlocked');
const aboutData = $('aboutData');
const aboutDataPath = $('aboutDataPath');
const aboutDataMode = $('aboutDataMode');
const aboutBrand = $('aboutBrand');
const btnOpenData = $('btnOpenData');

// 自定义浏览器名称与图标
const brandLogoImg = $('brandLogoImg');
const brandTitle = $('brandTitle');
const brandNameInput = $('brandNameInput');
const brandNameSave = $('brandNameSave');
const brandNameReset = $('brandNameReset');
const brandLogoDesc = $('brandLogoDesc');
const brandLogoPreview = $('brandLogoPreview');
const brandLogoUpload = $('brandLogoUpload');
const brandLogoReset = $('brandLogoReset');
const brandShortcutSync = $('brandShortcutSync');

// 设置里的内核与 Flash 兼容区域
const setKernelMode = $('setKernelMode');
const kernelModeDesc = $('kernelModeDesc');
const kernelActualDesc = $('kernelActualDesc');
const kernelOsWarn = $('kernelOsWarn');
const kernelLegacyWarn = $('kernelLegacyWarn');
const flashHostsCount = $('flashHostsCount');
const flashHostsList = $('flashHostsList');
const flashHostsRow = $('flashHostsRow');
const flashHostsCard = $('flashHostsCard');
const btnClearFlashHosts = $('btnClearFlashHosts');
const flashCompatBar = $('flashCompatBar');
const flashBarHost = $('flashBarHost');
const flashBarRisk = $('flashBarRisk');
const flashBarNever = $('flashBarNever');

// 留影卡片：起始页的轨迹层 + 设置里的图片选择面板
const fxTrail = $('fxTrail');
const startBg = $('startBg');
const fxCardsRow = $('fxCardsRow');
const fxCardsDesc = $('fxCardsDesc');
const fxCardsOpen = $('fxCardsOpen');
const fxCardsPanel = $('fxCardsPanel');
const fxcGrid = $('fxcGrid');
const fxcCount = $('fxcCount');
const fxcClose = $('fxcClose');
const fxcDone = $('fxcDone');
const fxcUpload = $('fxcUpload');
const fxcReset = $('fxcReset');
const fxcMsg = $('fxcMsg');
const bgDesc = $('bgDesc');
const bgOpen = $('bgOpen');
const bgPanel = $('bgPanel');
const bgGrid = $('bgGrid');
const bgCount = $('bgCount');
const bgClose = $('bgClose');
const bgDone = $('bgDone');
const bgUpload = $('bgUpload');
const bgReset = $('bgReset');
const bgMsg = $('bgMsg');

/* ------------------------------ 状态 ------------------------------ */

let tabs = [];
let activeId = null;
let tabSeq = 0;

// 原子工作台（默认关闭；开启状态和列表都存在 workspaces.json）
let wsMode = false;
let wsDoc = { version: 1, enabled: false, activeId: null, workspaces: [] };
let wsExpandedId = null;
let wsFilter = '';
let wsRename = false; // 正在改名时挂起重绘，否则输入框会被重建掉
let wsSeq = 0;
let wsSaveTimer = 0;
let wsRenderTimer = 0;
let wsAudibleSig = '';
let wsPreviewTimer = 0;
let wsPreviewBusy = false;
const wsPreviews = new Map(); // wsId -> 页面缩略图 data URL

const WS_COLORS = ['#5b8def', '#34a853', '#e8710a', '#a142f4', '#00897b', '#d93025', '#f9ab00', '#1a73e8'];

let currentState = { url: '', title: '', loading: false, canGoBack: false, canGoForward: false, secure: false };
let historyOpen = false;
let settingsOpen = false;
let settingsPageOpen = false;
let settingsCat = 'appearance';
let toastTimer = null;
let flashInfo = null;
let brandState = { custom: false, dataUrl: '' };
let settingsValues = {
  downloadsEnabled: false,
  blockLocalFile: true,
  clearCacheOnExit: false,
  kernelMode: 'legacy',
  startFx: 'dino',
  showQuicklinks: true,
  theme: 'light',
  wsPreviewInterval: '500',
  bgAllowBoth: false,
  brandName: '锅盖浏览器',
  stats: { blockedDownloads: 0, blockedNavigations: 0, blockedPermissions: 0 }
};

/* ------------------------------ 工具 ------------------------------ */

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (err) {
    return url;
  }
}

function initials(url) {
  const h = hostOf(url);
  return (h[0] || '?').toUpperCase();
}

function prettyDate(ts) {
  const d = new Date(ts);
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ts >= dayStart) return '今天';
  if (ts >= dayStart - 86400000) return '昨天';
  const sameYear = d.getFullYear() === now.getFullYear();
  return sameYear
    ? `${d.getMonth() + 1}月${d.getDate()}日`
    : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function clockTime(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
}

function showStart(show) {
  startPage.classList.toggle('hidden', !show);
}

function isBlankUrl(url) {
  return !url || url === 'about:blank';
}

/* --------------------------- 品牌（名称 / 图标） --------------------------- */

function brandName() {
  const raw =
    settingsValues && typeof settingsValues.brandName === 'string' ? settingsValues.brandName.trim() : '';
  return raw || '锅盖浏览器';
}

function brandLogoSrc() {
  return brandState.custom && brandState.dataUrl ? brandState.dataUrl : 'logo.png';
}

function syncDocumentTitle() {
  const name = brandName();
  const tab = activeTab();
  document.title = !tab || tab.title === '新标签页' ? name : `${tab.title} - ${name}`;
}

function applyBrandNameUi() {
  const name = brandName();
  if (brandTitle) brandTitle.textContent = name;
  if (brandLogoImg) brandLogoImg.alt = name;
  if (brandNameInput && document.activeElement !== brandNameInput) brandNameInput.value = name;
  if (aboutBrand) aboutBrand.textContent = name;
  syncDocumentTitle();
}

function applyBrandUi() {
  const src = brandLogoSrc();
  const custom = !!(brandState.custom && brandState.dataUrl);
  if (brandLogoImg) {
    if (brandLogoImg.getAttribute('src') !== src) brandLogoImg.src = src;
    brandLogoImg.classList.toggle('brand-logo-custom', custom);
  }
  if (brandLogoPreview) {
    if (brandLogoPreview.getAttribute('src') !== src) brandLogoPreview.src = src;
    brandLogoPreview.classList.toggle('custom', custom);
  }
  if (brandLogoDesc) {
    brandLogoDesc.textContent = custom
      ? '当前使用自定义图标（已同步到起始页、标签页、工作台占位与窗口/任务栏图标）。正在运行的 exe 文件图标本身无法在运行时改写，需要重新打包才能替换。'
      : '当前使用默认图标。上传后同步到起始页、空白标签页图标、工作台占位和窗口/任务栏图标；还可以写入桌面/开始菜单快捷方式。正在运行的 exe 文件图标本身无法在运行时改写，需要重新打包才能替换。';
  }
  tabs.forEach((tab) => {
    if (!tab.favicon) setTabFavicon(tab, '');
  });
  Array.prototype.forEach.call(document.querySelectorAll('.ws-shot-logo'), (img) => {
    img.src = src;
  });
  applyBrandNameUi();
}

/* ------------------------------ 标签页 ------------------------------ */

function activeTab() {
  for (let i = 0; i < tabs.length; i += 1) {
    if (tabs[i].id === activeId) return tabs[i];
  }
  return null;
}

function guestId(tab) {
  try {
    return tab.el.getWebContentsId();
  } catch (err) {
    return null;
  }
}

function setTabLabel(tab, title) {
  tab.title = title || '新标签页';
  const el = tab.tabEl.querySelector('.tab-title');
  if (el) el.textContent = tab.title;
  if (tab.id === activeId) {
    tabTitleMirror.textContent = tab.title;
    syncDocumentTitle();
  }
  wsNoteTab(tab);
}

function setTabFavicon(tab, url) {
  if (tab) tab.favicon = url || '';
  const box = tab.tabEl.querySelector('.tab-favicon');
  if (!box) return;
  if (!url) {
    box.innerHTML = '<img alt="" />';
    if (box.firstChild) box.firstChild.src = brandLogoSrc();
    return;
  }
  const img = new Image();
  img.onload = () => {
    box.innerHTML = '';
    box.appendChild(img);
  };
  img.onerror = () => {};
  img.src = url;
  wsNoteTab(tab);
}

function setTabSpinner(tab, on) {
  const sp = tab.tabEl.querySelector('.tab-spinner');
  if (sp) sp.classList.toggle('on', !!on);
}

/* ------------------------------ 声音 ------------------------------ */

// webview 只有二值静音（Electron 11 没有 setVolume），挂载前调用会抛错，
// 统一吞掉，dom-ready 时再补一次。
function applyTabMute(tab) {
  if (!tab || !tab.el) return;
  try {
    if (typeof tab.el.setAudioMuted === 'function') tab.el.setAudioMuted(!!tab.muted);
  } catch (err) {
    /* webview 尚未挂载 */
  }
}

function paintTabSound(tab) {
  if (!tab || !tab.tabEl) return;
  tab.tabEl.classList.toggle('muted', !!tab.muted);
  const btn = tab.tabEl.querySelector('.tab-sound');
  if (!btn) return;
  btn.innerHTML = tab.muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
  btn.title = tab.muted ? '取消静音（仅此标签页）' : '静音此标签页';
}

function setTabMuted(tab, muted) {
  if (!tab) return;
  tab.muted = !!muted;
  paintTabSound(tab);
  applyTabMute(tab);
}

// 有声标签的喇叭按钮常驻（2.5s 轮询一次 isCurrentlyAudible，Flash 音频也能覆盖）
function refreshTabAudible() {
  const set = {};
  ((memSnapshot && memSnapshot.tabs) || []).forEach((t) => {
    if (t.audible) set[t.id] = true;
  });
  tabs.forEach((tab) => {
    const gid = guestId(tab);
    tab.tabEl.classList.toggle('audible', !!gid && !!set[gid] && !tab.muted);
  });
}

/* ---------------------- 标签拖动排序 ---------------------- */

let dragTab = null;

// 拖动时找“插入点”：鼠标左侧最近的那个标签之后
function dragAfterEl(x) {
  const els = Array.from(tabstrip.querySelectorAll('.tab:not(.dragging)'));
  let closest = null;
  let closestOffset = Number.NEGATIVE_INFINITY;
  els.forEach((el) => {
    const box = el.getBoundingClientRect();
    const offset = x - box.left - box.width / 2;
    if (offset < 0 && offset > closestOffset) {
      closestOffset = offset;
      closest = el;
    }
  });
  return closest;
}

// DOM 顺序变了之后，把内存里的 tabs 数组也按新顺序排一遍
function commitTabOrder() {
  const order = Array.from(tabstrip.querySelectorAll('.tab')).map((el) => Number(el.dataset.id));
  const map = new Map(tabs.map((t) => [t.id, t]));
  const next = [];
  order.forEach((id) => {
    const t = map.get(id);
    if (t) next.push(t);
  });
  if (next.length !== tabs.length) return;
  tabs.length = 0;
  Array.prototype.push.apply(tabs, next);
}

tabstrip.addEventListener('dragover', (e) => {
  if (!dragTab) return;
  e.preventDefault();
  try {
    e.dataTransfer.dropEffect = 'move';
  } catch (err) {
    /* ignore */
  }
  const after = dragAfterEl(e.clientX);
  if (after !== dragTab.tabEl.nextElementSibling) {
    tabstrip.insertBefore(dragTab.tabEl, after);
  }
});

tabstrip.addEventListener('drop', (e) => {
  if (dragTab) e.preventDefault();
});

function createTab(url, options) {
  const opts = options || {};
  tabSeq += 1;
  const id = tabSeq;

  const el = document.createElement('webview');
  el.setAttribute('plugins', '');
  // 隐藏的 webview 主动降帧：后台工作台不那么吃 CPU/GPU，内存压力也更小
  el.setAttribute('webpreferences', 'backgroundThrottling=yes');
  // 允许 window.open / target=_blank 触发 new-window，主进程会把它转成新标签页
  el.setAttribute('allowpopups', '');
  // 工作台页面用独立分区（persist:ws-xxx）隔开登录状态，必须在 src 之前挂上
  if (opts.partition) el.setAttribute('partition', opts.partition);
  el.setAttribute('src', url || 'about:blank');
  el.className = 'view';
  viewsHost.appendChild(el);

  const tabEl = document.createElement('div');
  tabEl.className = 'tab';
  tabEl.dataset.id = String(id);
  tabEl.innerHTML =
    '<span class="tab-favicon"><img alt="" /></span>' +
    '<span class="tab-title">新标签页</span>' +
    '<span class="tab-spinner"></span>' +
    '<button class="tab-sound"></button>' +
    '<button class="tab-close" title="关闭标签页">' +
    '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  const favImg = tabEl.querySelector('.tab-favicon img');
  if (favImg) favImg.src = brandLogoSrc();
  tabstrip.appendChild(tabEl);

  const tabWs = opts.wsId ? wsFind(opts.wsId) : null;
  const tab = {
    id,
    el,
    tabEl,
    title: opts.title ? String(opts.title).slice(0, 200) : '新标签页',
    url: url || '',
    pendingUrl: null,
    loading: false,
    favicon: '',
    muted: opts.muted != null ? !!opts.muted : !!(tabWs && tabWs.mute),
    wsId: opts.wsId || '',
    pageId: opts.pageId || '',
    flashPrompt: null
  };
  if (opts.title) {
    const label = tabEl.querySelector('.tab-title');
    if (label) label.textContent = tab.title;
  }
  paintTabSound(tab);

  tabEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.tab-close') || e.target.closest('.tab-sound')) return;
    activate(tab);
  });
  tabEl.addEventListener('click', (e) => {
    if (e.target.closest('.tab-sound')) {
      e.preventDefault();
      setTabMuted(tab, !tab.muted);
      return;
    }
    if (e.target.closest('.tab-close')) {
      e.preventDefault();
      closeTab(tab);
    }
  });

  // 悬停显示这个标签页的内存（学 Edge 的「内存使用量」提示）
  tabEl.addEventListener('mouseenter', () => showTabTip(tab));
  tabEl.addEventListener('mouseleave', () => hideTabTip());

  // 拖动标签调整顺序（和 Chrome/Edge 一致）
  tabEl.setAttribute('draggable', 'true');
  tabEl.addEventListener('dragstart', (e) => {
    dragTab = tab;
    tabEl.classList.add('dragging');
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(id));
    } catch (err) {
      /* ignore */
    }
  });
  tabEl.addEventListener('dragend', () => {
    tabEl.classList.remove('dragging');
    dragTab = null;
    commitTabOrder();
  });

  el.addEventListener('page-title-updated', (e) => {
    if (e.title) setTabLabel(tab, e.title);
  });

  el.addEventListener('page-favicon-updated', (e) => {
    const icons = e.favicons || [];
    if (icons.length) setTabFavicon(tab, icons[icons.length - 1]);
  });

  el.addEventListener('did-navigate', (e) => {
    tab.url = e.url || tab.url;
    tab.flashPrompt = null;
    wsNoteTab(tab);
  });

  el.addEventListener('did-start-loading', () => {
    tab.loading = true;
    setTabSpinner(tab, true);
  });

  el.addEventListener('did-stop-loading', () => {
    tab.loading = false;
    setTabSpinner(tab, false);
  });

  el.addEventListener('dom-ready', () => {
    if (tab.pendingUrl) {
      const pending = tab.pendingUrl;
      tab.pendingUrl = null;
      const gid = guestId(tab);
      if (gid) api.navigate(pending, gid);
    }
    if (tab.id === activeId) syncActiveToMain(tab);
    applyTabMute(tab);
  });

  tabs.push(tab);
  if (opts.activate !== false) activate(tab);
  return tab;
}

function syncActiveToMain(tab) {
  const gid = guestId(tab);
  if (!gid) return;
  api.activate(gid);
}

function activate(tab) {
  if (!tab) return;
  activeId = tab.id;
  tabs.forEach((t) => {
    const on = t === tab;
    t.el.classList.toggle('active', on);
    t.tabEl.classList.toggle('active', on);
  });
  if (wsMode && tab.wsId) wsFocus(tab.wsId, tab.pageId);
  syncActiveToMain(tab);
  setTabLabel(tab, tab.title);
  syncFlashBarForTab(tab);
  if (isBlankUrl(tab.url)) showStart(true);
}

// 真正销毁一个标签：拆 webview、拆横排标签，从 tabs 里摘掉
function destroyTab(tab) {
  const idx = tabs.indexOf(tab);
  if (idx < 0) return -1;
  tabs.splice(idx, 1);
  if (tab.flashPrompt) {
    tab.flashPrompt = null;
    hideFlashBar();
  }
  try {
    tab.el.remove();
  } catch (err) {
    /* ignore */
  }
  tab.tabEl.remove();
  hideTabTip();
  return idx;
}

function closeTab(tab) {
  const idx = tabs.indexOf(tab);
  if (idx < 0) return;
  // 工作台模式下关的是「页面」，侧栏记录也要一起删
  if (wsMode && tab.wsId) {
    wsClosePage(tab.wsId, tab.pageId);
    return;
  }
  const wasActive = tab.id === activeId;
  destroyTab(tab);

  if (!tabs.length) {
    createTab();
    return;
  }
  if (wasActive) {
    activate(tabs[Math.min(idx, tabs.length - 1)]);
  }
}

function cycleTab(dir) {
  if (tabs.length < 2) return;
  let idx = tabs.indexOf(activeTab());
  if (idx < 0) idx = 0;
  idx = (idx + dir + tabs.length) % tabs.length;
  activate(tabs[idx]);
}

function selectTab(index) {
  if (index >= 0 && index < tabs.length) activate(tabs[index]);
}

/* ------------------------------ 状态同步 ------------------------------ */

api.onState((state) => {
  const prev = currentState;
  currentState = state;

  const blank = isBlankUrl(state.url);
  if (document.activeElement !== addressInput) {
    addressInput.value = blank ? '' : state.url;
  }

  showStart(blank);
  btnBack.disabled = !state.canGoBack;
  btnForward.disabled = !state.canGoForward;
  progress.classList.toggle('loading', !!state.loading);

  const tab = activeTab();
  if (tab) {
    tab.url = state.url || '';
    const title = blank ? '新标签页' : state.title || hostOf(state.url);
    setTabLabel(tab, title);
    setTabSpinner(tab, false);
  }

  const secure = !!state.secure;
  lockIcon.classList.toggle('hidden', !secure);
  globeIcon.classList.toggle('hidden', secure);
  securityIcon.title = secure ? '连接已加密 (HTTPS)' : '此页面未使用 HTTPS';
  renderZoom(state.zoom);

  if (prev.url !== state.url && tab) {
    setTabFavicon(tab, null);
  }
});

/* ------------------------------ 页面缩放 ------------------------------ */

function renderZoom(percent) {
  const pct = typeof percent === 'number' && percent > 0 ? percent : 100;
  zoomChip.textContent = pct + '%';
  zoomChip.classList.toggle('hidden', pct === 100);
}

zoomChip.addEventListener('click', () => api.zoom.reset());
api.onZoom((state) => renderZoom(state && state.percent));

api.onWindowState((state) => {
  const btn = $('wcMax');
  btn.title = state.maximized ? '向下还原' : '最大化';
  btn.innerHTML = state.maximized
    ? '<svg viewBox="0 0 24 24"><rect x="4.5" y="8" width="11.5" height="11.5" rx="1.2"/><path d="M8 8V4.5h11.5V16H16"/></svg>'
    : '<svg viewBox="0 0 24 24"><rect x="5.5" y="5.5" width="13" height="13" rx="1.5"/></svg>';
});

/* ------------------------------ 地址栏 ------------------------------ */

function go(input) {
  const value = String(input == null ? '' : input).trim();
  if (!value) return;
  const tab = activeTab();
  if (!tab) return;

  showStart(false);
  addressInput.value = value;
  addressInput.blur();
  if (document.activeElement === startInput) startInput.blur();

  const gid = guestId(tab);
  if (gid) {
    api.navigate(value, gid);
  } else {
    tab.pendingUrl = value;
  }
}

addressInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    go(addressInput.value);
  } else if (e.key === 'Escape') {
    addressInput.blur();
    if (isBlankUrl(currentState.url)) addressInput.value = '';
  }
});

addressInput.addEventListener('focus', () => addressInput.select());
addressInput.addEventListener('click', () => {
  if (document.activeElement === addressInput && addressInput.selectionStart === addressInput.selectionEnd) {
    addressInput.select();
  }
});

/* ------------------------------ 首页表单 ------------------------------ */

// 首页输入框：是网址就直接打开，其它文本一律交给 Bing 搜索（只用 Bing）
const BING_SEARCH = 'https://www.bing.com/search?q=';

function looksLikeUrl(value) {
  if (/^(https?|file|about|data):/i.test(value)) return true;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return true;
  if (/\s/.test(value)) return false;
  // example.com / www.example.com/abc / 1.2.3.4:8080 这类不带协议的地址
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|:|$)/i.test(value) || /^localhost(:\d+)?(\/|$)/i.test(value);
}

function submitStart(raw) {
  const value = String(raw == null ? '' : raw).trim();
  if (!value) return;
  if (looksLikeUrl(value)) {
    go(value);
    return;
  }
  go(BING_SEARCH + encodeURIComponent(value));
}

startForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submitStart(startInput.value);
  startInput.value = '';
});

startInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') startInput.blur();
});

/* ------------------------------ 工具栏 ------------------------------ */

function act(name) {
  const tab = activeTab();
  const gid = tab ? guestId(tab) : null;
  api.action(name, gid);
}

btnBack.addEventListener('click', () => act('back'));
btnForward.addEventListener('click', () => act('forward'));
btnReload.addEventListener('click', () => act(currentState.loading ? 'stop' : 'reload'));
btnHome.addEventListener('click', () => {
  currentState.url = '';
  showStart(true);
  const tab = activeTab();
  if (tab) {
    tab.url = '';
    setTabLabel(tab, '新标签页');
    setTabFavicon(tab, null);
  }
  act('home');
  startInput.focus();
});

btnHistory.addEventListener('click', () => toggleHistory());
btnSettings.addEventListener('click', () => toggleSettings());
btnNewTab.addEventListener('click', () => {
  const tab = createTab();
  startInput.value = '';
  startInput.focus();
  void tab;
});

$('wcMin').addEventListener('click', () => api.win.minimize());
$('wcMax').addEventListener('click', () => api.win.toggleMaximize());
$('wcClose').addEventListener('click', () => api.win.close());

/* ------------------------------ 快捷方式 ------------------------------ */

document.querySelectorAll('.shortcut[data-url]').forEach((el) => {
  el.addEventListener('click', () => go(el.dataset.url));
});

/* ------------------------------ 历史记录 ------------------------------ */

function toggleHistory(force) {
  historyOpen = typeof force === 'boolean' ? force : !historyOpen;
  historyPanel.classList.toggle('hidden', !historyOpen);
  if (historyOpen) {
    if (settingsOpen) toggleSettings(false);
    if (settingsPageOpen) closeSettingsPage();
    hpSearch.value = '';
    renderHistory();
    hpSearch.focus();
  } else if (document.activeElement === hpSearch) {
    hpSearch.blur();
  }
}

const HP_RENDER_MAX = 240;

async function renderHistory(keyword) {
  const entries = await api.history.list(keyword || '');
  hpCount.textContent = entries.length ? `${entries.length} 条` : '';
  hpClear.disabled = entries.length === 0;

  if (!entries.length) {
    hpList.innerHTML = keyword
      ? '<div class="hp-empty">没有匹配的历史记录</div>'
      : '<div class="hp-empty">还没有历史记录<br />访问过的网址会自动保存在这里</div>';
    hpFoot.textContent = '历史记录保存在本机，可随时清除';
    return;
  }

  // 最多只铺 240 条：以前 2000 条一次全建 DOM（上万节点），面板一开就卡、
  // 关掉之后这些节点还挂在内存里。条数仍然照实显示，超出部分给一行提示。
  const shown = entries.length > HP_RENDER_MAX ? entries.slice(0, HP_RENDER_MAX) : entries;

  const groups = new Map();
  shown.forEach((e) => {
    const key = prettyDate(e.time);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });

  hpList.innerHTML = '';
  const frag = document.createDocumentFragment();
  groups.forEach((list, label) => {
    const head = document.createElement('div');
    head.className = 'hp-group';
    head.textContent = label;
    frag.appendChild(head);

    list.forEach((entry) => {
      const row = document.createElement('div');
      row.className = 'hp-item';
      row.dataset.url = entry.url;
      row.title = entry.url;

      const fav = document.createElement('span');
      fav.className = 'hp-fav';
      fav.textContent = initials(entry.url);

      const main = document.createElement('div');
      main.className = 'hp-main';
      const l1 = document.createElement('div');
      l1.className = 'hp-line1';
      l1.textContent = entry.title || entry.url;
      const l2 = document.createElement('div');
      l2.className = 'hp-line2';
      l2.textContent = entry.url;
      main.appendChild(l1);
      main.appendChild(l2);

      const time = document.createElement('span');
      time.className = 'hp-time';
      time.textContent = clockTime(entry.time);

      const del = document.createElement('button');
      del.className = 'hp-del';
      del.title = '删除这条记录';
      del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

      row.appendChild(fav);
      row.appendChild(main);
      row.appendChild(time);
      row.appendChild(del);
      frag.appendChild(row);
    });
  });
  if (shown.length < entries.length) {
    const more = document.createElement('div');
    more.className = 'hp-more';
    more.textContent = '还有 ' + (entries.length - shown.length) + ' 条更早的记录未显示，用上方搜索框可以精确查找';
    frag.appendChild(more);
  }
  hpList.appendChild(frag);
  hpFoot.textContent = '按 Ctrl+H 可随时打开历史记录';
}

hpList.addEventListener('click', async (e) => {
  const del = e.target.closest('.hp-del');
  const row = e.target.closest('.hp-item');
  if (!row) return;
  const url = row.dataset.url;
  if (del) {
    await api.history.remove(url);
    renderHistory(hpSearch.value);
    toast('已删除该条历史记录');
    return;
  }
  toggleHistory(false);
  go(url);
});

let searchTimer = null;
hpSearch.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => renderHistory(hpSearch.value), 120);
});

hpClose.addEventListener('click', () => toggleHistory(false));
hpClear.addEventListener('click', () => askClearHistory());

api.onHistoryChanged(() => {
  if (historyOpen) renderHistory(hpSearch.value);
});

/* ------------------------------ 确认弹窗 ------------------------------ */

let pendingConfirm = null;

function askConfirm(opts) {
  pendingConfirm = opts || {};
  modalTitle.textContent = pendingConfirm.title || '确认操作？';
  modalDesc.textContent = pendingConfirm.desc || '';
  modalConfirm.textContent = pendingConfirm.confirmText || '确定';
  if (modalCancel) modalCancel.textContent = pendingConfirm.cancelText || '取消';
  modalMask.classList.remove('hidden');
}

function closeConfirm() {
  modalMask.classList.add('hidden');
  pendingConfirm = null;
}

async function runConfirm() {
  const fn = pendingConfirm && pendingConfirm.onConfirm;
  closeConfirm();
  if (fn) {
    try {
      await fn();
    } catch (err) {
      toast('操作失败：' + err.message);
    }
  }
}

function askClearHistory() {
  askConfirm({
    title: '清除全部历史记录？',
    desc: '将删除本机保存的所有访问记录，此操作无法撤销。',
    confirmText: '清除',
    onConfirm: doClearHistory
  });
}

async function doClearHistory() {
  const res = await api.history.clear();
  if (historyOpen) renderHistory(hpSearch.value);
  toast(res && res.removed ? `已清除 ${res.removed} 条历史记录` : '当前没有历史记录');
}

function cancelConfirm() {
  const fn = pendingConfirm && pendingConfirm.onCancel;
  closeConfirm();
  if (fn) {
    try {
      fn();
    } catch (err) {
      /* ignore */
    }
  }
}

modalCancel.addEventListener('click', cancelConfirm);
modalConfirm.addEventListener('click', runConfirm);
modalMask.addEventListener('click', (e) => {
  if (e.target === modalMask) cancelConfirm();
});

/* ------------------------------ 证书提示 ------------------------------ */

// 和 Edge 的整页警告一个意思：默认信任模式，但每个站点第一次仍要用户点头。
// 关掉「信任证书」后主进程直接拒绝，这条消息就不会来。
api.onCertAsk((info) => {
  const host = (info && info.host) || '该网站';
  const reason = (info && info.reason) || '不被系统信任';
  askConfirm({
    title: '此网站的证书有问题',
    desc:
      host + ' 的证书' + reason + '。继续前往，你的账号密码和页面内容可能被第三方看到。' +
      '只有确认这是你要玩的游戏站时才继续；返回则不会加载这个网站。',
    confirmText: '继续前往',
    onConfirm: () => api.cert.answer(true),
    onCancel: () => api.cert.answer(false)
  });
});

/* ------------------------------ 设置 ------------------------------ */

function toggleSettings(force) {
  settingsOpen = typeof force === 'boolean' ? force : !settingsOpen;
  settingsPanel.classList.toggle('hidden', !settingsOpen);
  if (settingsOpen) {
    if (historyOpen) toggleHistory(false);
    if (settingsPageOpen) closeSettingsPage();
    refreshAbout();
  }
}

/* ---------------- 整页设置（类似 Edge：左侧分类 + 右侧内容 + 全局搜索） ---------------- */

const SET_NAV_CATS = ['appearance', 'startpage', 'workspace', 'kernel', 'security', 'data', 'tools', 'passwords', 'about'];

function settingsRefreshData() {
  refreshCacheInfo();
  refreshAbout();
  refreshPwdList();
  refreshFlashHosts();
}

function openSettingsPage(opts) {
  const o = opts || {};
  if (settingsOpen) toggleSettings(false);
  if (historyOpen) toggleHistory(false);
  settingsPageOpen = true;
  settingsPage.classList.remove('hidden');
  if (o.cat && SET_NAV_CATS.indexOf(o.cat) >= 0) settingsCat = o.cat;
  if (setSearch) {
    if (o.query != null) setSearch.value = String(o.query);
    else if (o.focusSearch || o.cat) setSearch.value = '';
  }
  applySettingsFilter(setSearch ? setSearch.value : '');
  syncSettingsNav();
  settingsRefreshData();
  if (setScroll) setScroll.scrollTop = 0;
  if (o.focusSearch && setSearch) {
    setTimeout(() => {
      if (!settingsPageOpen) return;
      setSearch.focus();
      setSearch.select();
    }, 30);
  }
}

function closeSettingsPage() {
  if (!settingsPageOpen) return;
  settingsPageOpen = false;
  settingsPage.classList.add('hidden');
  if (setSearch) setSearch.value = '';
  applySettingsFilter('');
}

function syncSettingsNav() {
  if (!setNav) return;
  const searching = !!(setSearch && setSearch.value.trim());
  Array.prototype.forEach.call(setNav.querySelectorAll('.set-nav-item'), (btn) => {
    const on = btn.dataset.cat === settingsCat && !searching;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-current', on ? 'page' : 'false');
  });
}

function selectSettingsCat(cat) {
  if (SET_NAV_CATS.indexOf(cat) < 0) return;
  settingsCat = cat;
  if (setSearch) setSearch.value = '';
  applySettingsFilter('');
  syncSettingsNav();
  if (setScroll) setScroll.scrollTop = 0;
}

function settingsItemMatches(el, tokens) {
  const hay = (((el.dataset && el.dataset.search) || '') + ' ' + (el.textContent || '')).toLowerCase();
  for (let i = 0; i < tokens.length; i += 1) {
    if (hay.indexOf(tokens[i]) < 0) return false;
  }
  return true;
}

// 搜索时只加 set-search-hide，不动 .hidden —— 否则会把「仅卡片模式显示」「没有兼容站点时隐藏」这类条件行放出来
function applySettingsFilter(raw) {
  if (!settingsPage) return;
  const q = String(raw == null ? '' : raw).trim();
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = tokens.length > 0;
  const cats = Array.prototype.slice.call(settingsPage.querySelectorAll('.set-cat'));
  let hits = 0;
  let visibleCats = 0;

  cats.forEach((cat) => {
    const items = Array.prototype.slice.call(cat.querySelectorAll('[data-search]'));
    let catHits = 0;
    items.forEach((el) => {
      const match = !searching || settingsItemMatches(el, tokens);
      el.classList.toggle('set-search-hide', searching && !match);
      if (searching && match && !el.classList.contains('hidden')) catHits += 1;
    });
    const cards = Array.prototype.slice.call(cat.querySelectorAll('.set-card'));
    cards.forEach((card) => {
      if (!searching) {
        card.classList.remove('set-search-hide');
        return;
      }
      const inner = Array.prototype.slice.call(card.querySelectorAll('[data-search]'));
      const any = inner.some(
        (el) => !el.classList.contains('hidden') && !el.classList.contains('set-search-hide')
      );
      const textMatch = !inner.length && settingsItemMatches(card, tokens);
      card.classList.toggle('set-search-hide', !(any || textMatch));
    });
    let show;
    if (searching) {
      show = catHits > 0;
      if (show) {
        visibleCats += 1;
        hits += catHits;
      }
    } else {
      show = cat.dataset.cat === settingsCat;
    }
    cat.classList.toggle('set-search-hide', !show);
  });

  if (setSearchClear) setSearchClear.classList.toggle('hidden', !q);
  if (setSearchInfo) {
    setSearchInfo.classList.toggle('hidden', !searching);
    if (searching) {
      setSearchInfo.textContent =
        hits > 0
          ? '找到 ' + hits + ' 项匹配「' + q + '」的设置，分布在 ' + visibleCats + ' 个分类'
          : '没有找到匹配「' + q + '」的设置';
    }
  }
  if (setEmpty) setEmpty.classList.toggle('hidden', !searching || hits > 0);
  settingsPage.classList.toggle('searching', searching);
  syncSettingsNav();
}

if (setNav) {
  setNav.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.set-nav-item') : null;
    if (!btn || !btn.dataset.cat) return;
    selectSettingsCat(btn.dataset.cat);
  });
}

if (setSearch) {
  setSearch.addEventListener('input', () => applySettingsFilter(setSearch.value));
  setSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && setSearch.value) {
      e.stopPropagation();
      setSearch.value = '';
      applySettingsFilter('');
    }
  });
}
if (setSearchClear) {
  setSearchClear.addEventListener('click', () => {
    if (!setSearch) return;
    setSearch.value = '';
    applySettingsFilter('');
    setSearch.focus();
  });
}
if (setPageClose) setPageClose.addEventListener('click', closeSettingsPage);
if (btnOpenFullSettings) btnOpenFullSettings.addEventListener('click', () => openSettingsPage());
if (qsSearchBtn) qsSearchBtn.addEventListener('click', () => openSettingsPage({ focusSearch: true }));
if (qsOpenFull2) qsOpenFull2.addEventListener('click', () => openSettingsPage());
if (qsKernelMore) {
  qsKernelMore.addEventListener('click', () => openSettingsPage({ cat: 'kernel' }));
}

// 自测 / 排查用
window.__settingsUi = () => {
  const cats = settingsPage
    ? Array.prototype.slice.call(settingsPage.querySelectorAll('.set-cat'))
    : [];
  return {
    quickOpen: settingsOpen,
    pageOpen: settingsPageOpen,
    cat: settingsCat,
    query: setSearch ? setSearch.value : '',
    activeNav: setNav
      ? (setNav.querySelector('.set-nav-item.active') || { dataset: {} }).dataset.cat || ''
      : '',
    navCount: setNav ? setNav.querySelectorAll('.set-nav-item').length : 0,
    visibleCats: cats
      .filter((c) => !c.classList.contains('set-search-hide'))
      .map((c) => c.dataset.cat),
    visibleRows: settingsPage
      ? Array.prototype.filter.call(settingsPage.querySelectorAll('[data-search]'), (el) => {
          return !el.classList.contains('hidden') &&
            !el.classList.contains('set-search-hide') &&
            !el.closest('.set-cat.set-search-hide') &&
            !el.closest('.set-card.set-search-hide');
        }).length
      : 0,
    totalCats: cats.length,
    info: setSearchInfo && !setSearchInfo.classList.contains('hidden') ? setSearchInfo.textContent : '',
    empty: !!(setEmpty && !setEmpty.classList.contains('hidden')),
    quick: {
      theme: qsTheme ? (qsTheme.querySelector('.sp-seg-btn.active') || { dataset: {} }).dataset.theme || '' : '',
      fx: qsStartFx ? (qsStartFx.querySelector('.sp-seg-btn.active') || { dataset: {} }).dataset.fx || '' : '',
      kernel: qsKernelMode
        ? (qsKernelMode.querySelector('.qs-km-btn.active') || { dataset: {} }).dataset.kernelMode || ''
        : '',
      quicklinks: qsQuicklinks ? qsQuicklinks.checked : null,
      cardsRowHidden: qsCardsRow ? qsCardsRow.classList.contains('hidden') : null,
      kernelDesc: qsKernelDesc ? qsKernelDesc.textContent : ''
    }
  };
};
window.__openSettingsPage = openSettingsPage;
window.__closeSettingsPage = closeSettingsPage;

// 设置里的「显示快捷方式」：关掉后整排卡片不占位，logo/标题/搜索栏回到正中
function applyQuicklinks(show) {
  if (!startPage) return;
  startPage.classList.toggle('no-quicklinks', !show);
}

function syncSwitches(values) {
  settingsValues = values;
  setDownloads.checked = !!values.downloadsEnabled;
  if (setBlockLocalFile) setBlockLocalFile.checked = !!values.blockLocalFile && values.blockLocalFile !== false;
  setTrustCerts.checked = values.trustAllCerts !== false;
  if (setClearOnExit) setClearOnExit.checked = !!values.clearCacheOnExit;
  const showQuick = values.showQuicklinks !== false;
  if (setQuicklinks) setQuicklinks.checked = showQuick;
  if (qsQuicklinks) qsQuicklinks.checked = showQuick;
  if (setBgBoth) setBgBoth.checked = !!values.bgAllowBoth;
  applyQuicklinks(showQuick);
  applyTheme(values.theme || 'light');
  applyBrandNameUi();

  const mode = normStartFx(values.startFx);
  if (window.__startFxState && typeof applyStartFxMode === 'function') {
    applyStartFxMode(mode, true); // 设置面板里改了，首页立刻换
  }
  syncFxButtons(mode);
  syncWsRateButtons(values.wsPreviewInterval || '500');
  if (wsPreviewTimer) wsRestartPreview(); // 改了刷新频率立刻生效
  if (flashInfo && values.kernelMode && !flashInfo.osLegacyOnly) {
    flashInfo.kernelMode = values.kernelMode;
  }
  syncKernelButtons(values.kernelMode || 'legacy');
  updateKernelWarnings();
}

// 设置里的「粒子效果」分段按钮：快速设置和整页设置两处一起高亮
function syncFxButtons(mode) {
  const cur = mode || startFxMode;
  if (fxCardsRow) fxCardsRow.classList.toggle('hidden', cur !== 'cards');
  if (qsCardsRow) qsCardsRow.classList.toggle('hidden', cur !== 'cards');
  [setStartFx, qsStartFx].forEach((box) => {
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('.sp-seg-btn'), (btn) => {
      btn.classList.toggle('active', btn.dataset.fx === cur);
    });
  });
}

// 设置里的「缩略图刷新频率」分段按钮
const WS_RATE_LABELS = { '500': '0.5 秒', '1000': '1 秒', '2000': '2 秒', '4000': '4 秒', '8000': '8 秒' };

function syncWsRateButtons(rate) {
  if (!setWsRate) return;
  const cur = String(rate || '500');
  Array.prototype.forEach.call(setWsRate.querySelectorAll('.sp-seg-btn'), (btn) => {
    btn.classList.toggle('active', btn.dataset.rate === cur);
  });
}

async function chooseWsRate(rate) {
  const next = String(rate);
  syncWsRateButtons(next); // 先给反馈，别等 IPC
  try {
    const values = await api.settings.set({ wsPreviewInterval: next });
    syncSwitches(values);
    toast('缩略图刷新：' + (WS_RATE_LABELS[next] || next + ' 毫秒'));
  } catch (err) {
    toast('设置保存失败：' + err.message);
    syncSwitches(settingsValues);
  }
}

const FX_NAMES = { field: '力场胶囊', links: '点线网络', cards: '留影卡片', dino: '恐龙闯关', none: '无' };

async function chooseStartFx(mode) {
  const next = normStartFx(mode);
  syncFxButtons(next); // 先给反馈，别等 IPC
  applyStartFxMode(next, true);
  try {
    const values = await api.settings.set({ startFx: next });
    syncSwitches(values);
    toast('起始页粒子效果：' + FX_NAMES[next]);
    // 默认背景和粒子只能开一个；选了粒子就把背景关掉
    if (next !== 'none' && (await disableBackgroundForFx())) {
      toast('背景与粒子默认不同时开启，已关闭背景');
    }
  } catch (err) {
    toast('设置保存失败：' + err.message);
    syncFxButtons(settingsValues.startFx);
    applyStartFxMode(settingsValues.startFx, true);
  }
}

async function refreshCacheInfo() {
  try {
    const info = await api.cache.info();
    cacheDesc.textContent = info.size > 0 ? `当前占用 ${info.human}，清除后需要重新加载网页资源。` : '当前没有缓存。';
  } catch (err) {
    cacheDesc.textContent = '无法读取缓存占用。';
  }
}

async function refreshAbout() {
  try {
    flashInfo = await api.app.info();
  } catch (err) {
    if (!flashInfo) flashInfo = {};
  }
  aboutEngine.textContent = flashInfo.engine
    ? `${flashInfo.engine} ${flashInfo.engineVersion}（内置）`
    : `Ruffle ${flashInfo.engineVersion}（内置）`;
  aboutCore.textContent = `Chromium ${flashInfo.chrome} · Electron ${flashInfo.electron}`;
  if (aboutKernel) {
    const kmName = KERNEL_MODE_NAMES[flashInfo.kernelMode] || flashInfo.kernelMode || '兼容版';
    const actual = flashInfo.actualKernel === 'legacy' ? '兼容版内核' : '现代版内核';
    aboutKernel.textContent = `${kmName} · 当前运行${actual}${flashInfo.osLegacyOnly ? '（系统强制）' : ''}`;
  }
  aboutDataPath.textContent = flashInfo.userData || '—';
  aboutDataPath.title = flashInfo.userData || '';
  if (aboutBrand) aboutBrand.textContent = brandName();
  aboutDataMode.classList.toggle('hidden', !flashInfo.dataPortable);
  syncKernelButtons(flashInfo.kernelMode || 'legacy');
  updateKernelWarnings();
  const s = settingsValues.stats || {};
  aboutBlocked.textContent =
    `下载 ${s.blockedDownloads || 0} 次 · 跳转 ${s.blockedNavigations || 0} 次 · 权限 ${s.blockedPermissions || 0} 次`;
  try {
    const entries = await api.history.list();
    settingsHistoryDesc.textContent = entries.length
      ? `本机保存了 ${entries.length} 条访问记录。`
      : '当前没有历史记录。';
  } catch (err) {
    settingsHistoryDesc.textContent = '访问记录保存在本机，可随时清除。';
  }
}

const SETTING_LABELS = {
  downloadsEnabled: '下载功能',
  blockLocalFile: '禁止网页打开本机文件',
  trustAllCerts: '信任证书有问题的网站',
  clearCacheOnExit: '退出时自动清除缓存',
  showQuicklinks: '显示快捷方式',
  theme: '主题',
  bgAllowBoth: '同时显示背景和粒子效果'
};

async function updateSetting(key, value) {
  try {
    const values = await api.settings.set({ [key]: value });
    syncSwitches(values);
    refreshAbout();
    const label = SETTING_LABELS[key] || key;
    toast(`${label}：${value ? '已开启' : '已关闭'}`);
  } catch (err) {
    toast('设置保存失败：' + err.message);
    syncSwitches(settingsValues);
  }
}

setDownloads.addEventListener('change', () => {
  if (setDownloads.checked) {
    setDownloads.checked = false;
    askConfirm({
      title: '开启下载功能？',
      desc: '开启后网页可以把文件保存到电脑的“下载”文件夹，病毒也可能借此落地。可执行文件（exe / msi / bat 等）仍然会被强制拦截。确定开启吗？',
      confirmText: '仍然开启',
      onConfirm: () => updateSetting('downloadsEnabled', true)
    });
    return;
  }
  updateSetting('downloadsEnabled', false);
});

if (setBlockLocalFile) setBlockLocalFile.addEventListener('change', () => updateSetting('blockLocalFile', setBlockLocalFile.checked));
setTrustCerts.addEventListener('change', () => updateSetting('trustAllCerts', setTrustCerts.checked));
if (setClearOnExit) setClearOnExit.addEventListener('change', () => updateSetting('clearCacheOnExit', setClearOnExit.checked));
if (setQuicklinks) {
  setQuicklinks.addEventListener('change', () => updateSetting('showQuicklinks', setQuicklinks.checked));
}
if (qsQuicklinks) {
  qsQuicklinks.addEventListener('change', () => updateSetting('showQuicklinks', qsQuicklinks.checked));
}
if (setBgBoth) {
  setBgBoth.addEventListener('change', () => {
    if (setBgBoth.checked) {
      // 先别勾上，用户确认后再落盘
      setBgBoth.checked = false;
      askConfirm({
        title: '允许背景和粒子同时显示？',
        desc:
          '粒子动画会叠在背景图片/视频上面：视频解码加上粒子的物理运算会明显增加 CPU / GPU 占用，' +
          '低配电脑可能卡顿；两种动态画面叠在一起也容易显得杂乱。确定开启吗？',
        confirmText: '仍然开启',
        onConfirm: () => setBgBothAllowed(true)
      });
      return;
    }
    setBgBothAllowed(false);
  });
}

if (setTheme) {
  setTheme.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.sp-seg-btn') : null;
    if (!btn || !btn.dataset.theme) return;
    if (btn.dataset.theme === (settingsValues.theme || 'light')) return;
    chooseTheme(btn.dataset.theme);
  });
}
if (qsTheme) {
  qsTheme.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.sp-seg-btn') : null;
    if (!btn || !btn.dataset.theme) return;
    if (btn.dataset.theme === (settingsValues.theme || 'light')) return;
    chooseTheme(btn.dataset.theme);
  });
}

if (setStartFx) {
  setStartFx.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.sp-seg-btn') : null;
    if (!btn || !btn.dataset.fx) return;
    if (btn.dataset.fx === (settingsValues.startFx || 'field')) return;
    chooseStartFx(btn.dataset.fx);
  });
}
if (qsStartFx) {
  qsStartFx.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.sp-seg-btn') : null;
    if (!btn || !btn.dataset.fx) return;
    if (btn.dataset.fx === (settingsValues.startFx || 'field')) return;
    chooseStartFx(btn.dataset.fx);
  });
}

if (setWsRate) {
  setWsRate.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.sp-seg-btn') : null;
    if (!btn || !btn.dataset.rate) return;
    if (btn.dataset.rate === String(settingsValues.wsPreviewInterval || '500')) return;
    chooseWsRate(btn.dataset.rate);
  });
}

if (btnClearCache) {
  btnClearCache.addEventListener('click', async () => {
    btnClearCache.disabled = true;
    btnClearCache.textContent = '清除中…';
    try {
      const res = await api.cache.clear();
      await refreshCacheInfo();
      toast(res.freed > 0 ? `已清除缓存，释放 ${res.human}` : '缓存已清除');
    } catch (err) {
      toast('清除缓存失败：' + err.message);
    } finally {
      btnClearCache.disabled = false;
      btnClearCache.textContent = '清除缓存';
    }
  });
}

btnOpenData.addEventListener('click', async () => {
  try {
    const res = await api.app.openDataDir();
    if (res && res.error) toast('打不开数据目录：' + res.error);
  } catch (err) {
    toast('打不开数据目录：' + err.message);
  }
});

btnClearSites.addEventListener('click', () => {
  askConfirm({
    title: '清除 Cookie 与网站数据？',
    desc: '将清除所有网站的登录状态、Cookie 和本地存储，部分网站需要重新登录。此操作无法撤销。',
    confirmText: '清除',
    onConfirm: async () => {
      await api.sites.clear();
      await refreshCacheInfo();
      toast('已清除 Cookie 与网站数据');
    }
  });
});

btnClearHistory2.addEventListener('click', () => askClearHistory());
spClose.addEventListener('click', () => toggleSettings(false));

/* ------------------------------ 快捷键 ------------------------------ */

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (fxCardsPanel && !fxCardsPanel.classList.contains('hidden')) {
      closeFxPicker();
      return;
    }
    if (bgPanel && !bgPanel.classList.contains('hidden')) {
      closeBgPicker();
      return;
    }
    if (qkMask && !qkMask.classList.contains('hidden')) {
      closeQuickDialog();
      return;
    }
    if (!modalMask.classList.contains('hidden')) {
      cancelConfirm();
      return;
    }
    if (settingsPageOpen) {
      closeSettingsPage();
      return;
    }
    if (settingsOpen) {
      toggleSettings(false);
      return;
    }
    if (historyOpen) {
      toggleHistory(false);
      return;
    }
    if (document.activeElement === addressInput) addressInput.blur();
    if (document.activeElement === startInput) startInput.blur();
  }
});

api.onFocusAddress(() => {
  addressInput.focus();
  addressInput.select();
});

api.onEscape(() => {});

if (api.onToggleHistory) api.onToggleHistory(() => toggleHistory());
if (api.onToggleSettings) api.onToggleSettings(() => toggleSettings());
if (api.onSettingsChanged) api.onSettingsChanged((values) => syncSwitches(values));

if (api.onNewTab) {
  api.onNewTab(() => {
    if (wsMode) {
      wsNewPage();
      startInput.value = '';
      startInput.focus();
      return;
    }
    createTab();
    startInput.value = '';
    startInput.focus();
  });
}
// 页面里 target=_blank / window.open 的链接：开新标签，别顶掉当前页
if (api.onOpenTab) {
  api.onOpenTab((url) => {
    if (!url) return;
    if (wsMode) {
      wsOpenUrl(url);
      return;
    }
    createTab(url, { activate: true });
  });
}
if (api.onCloseTab) {
  api.onCloseTab(() => {
    const tab = activeTab();
    if (!tab) return;
    closeTab(tab);
  });
}
if (api.onNextTab) api.onNextTab(() => cycleTab(1));
if (api.onPrevTab) api.onPrevTab(() => cycleTab(-1));
if (api.onSelectTab) api.onSelectTab((index) => selectTab(index));

/* 主进程的安全提示 */
api.onToast((text) => toast(text));

/* --------------------------- 首页快捷方式 --------------------------- */

const quickLinksEl = $('quickLinks');
const qkMask = $('qkMask');
const qkName = $('qkName');
const qkUrl = $('qkUrl');
const qkHint = $('qkHint');

const EYE_SVG =
  '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG =
  '<svg viewBox="0 0 24 24"><path d="M4 4l16 16"/><path d="M9.9 5.9A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.6 4.3"/><path d="M6.4 7.6A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 3.4-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const TRASH_SVG =
  '<svg viewBox="0 0 24 24"><path d="M4.5 7h15"/><path d="M9.5 7V5.2h5V7"/><path d="M6.6 7l1 12.3h8.8L17.4 7"/></svg>';
const SOUND_ON_SVG =
  '<svg viewBox="0 0 24 24"><path d="M4.5 9.5h3L12 6v12l-4.5-3.5h-3z"/><path d="M15.2 9.2a4 4 0 0 1 0 5.6"/><path d="M17.6 6.9a7.4 7.4 0 0 1 0 10.2"/></svg>';
const SOUND_OFF_SVG =
  '<svg viewBox="0 0 24 24"><path d="M4.5 9.5h3L12 6v12l-4.5-3.5h-3z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/></svg>';

function escapeHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shortHost(url) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch (err) {
    return String(url || '').replace(/^https?:\/\//, '').split('/')[0];
  }
}

function iconColor(text) {
  let h = 0;
  const s = String(text || '?');
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 360;
  return `hsl(${h} 52% 46%)`;
}

function quickItemEl(item, custom) {
  const el = document.createElement('div');
  el.className = 'ql-item' + (custom ? ' custom' : '');
  el.title = item.url;
  const ch = String(item.name || '?').trim().charAt(0).toUpperCase() || '?';
  el.innerHTML =
    `<span class="ql-icon" style="background:${iconColor(item.name)}">${escapeHtml(ch)}</span>` +
    `<span class="ql-label">${escapeHtml(item.name)}</span>`;
  if (custom) {
    // 删除按钮：只有手动加的卡片有，「添加」卡片不受影响
    const del = document.createElement('span');
    del.className = 'ql-del';
    del.title = '删除这个快捷方式';
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      e.preventDefault();
      del.style.pointerEvents = 'none'; // 防连点
      try {
        await api.quick.remove(item.id);
      } catch (err) {
        toast('删除失败：' + err.message);
      }
      renderQuickLinks();
      toast('已删除「' + item.name + '」');
    });
    el.appendChild(del);
  }
  el.addEventListener('click', () => go(item.url));
  return el;
}

async function renderQuickLinks() {
  if (!quickLinksEl) return;
  let custom = [];
  try {
    custom = (await api.quick.list()) || [];
  } catch (err) {
    custom = [];
  }

  // 默认状态就是空的：只有自定义卡片 + 一个「添加」，不自动塞最近访问的站点
  quickLinksEl.innerHTML = '';
  custom.forEach((q) => quickLinksEl.appendChild(quickItemEl(q, true)));

  ensureGlassFilter();

  const add = document.createElement('div');
  add.className = 'ql-item ql-add';
  add.title = '添加快捷方式';
  add.innerHTML = '<span class="ql-icon">+</span><span class="ql-label">添加快捷</span>';
  add.addEventListener('click', openQuickDialog);
  quickLinksEl.appendChild(add);
}

function openQuickDialog() {
  if (!qkMask) return;
  qkHint.textContent = '';
  qkName.value = '';
  qkUrl.value = '';
  qkMask.classList.remove('hidden');
  qkName.focus();
}

function closeQuickDialog() {
  if (qkMask) qkMask.classList.add('hidden');
}

async function submitQuick() {
  const name = qkName.value.trim();
  const url = qkUrl.value.trim();
  if (!name) {
    qkHint.textContent = '请填写名称';
    qkName.focus();
    return;
  }
  if (!url) {
    qkHint.textContent = '请填写网址';
    qkUrl.focus();
    return;
  }
  const res = await api.quick.add({ name, url });
  if (!res || !res.ok) {
    qkHint.textContent =
      res && res.error === 'url'
        ? '网址不正确，只支持 http / https'
        : res && res.error === 'full'
          ? '最多只能放 12 个快捷方式'
          : '这个网址已经存在了';
    return;
  }
  closeQuickDialog();
  renderQuickLinks();
  toast('已添加快捷方式');
}

if (qkMask) {
  $('qkCancel').addEventListener('click', closeQuickDialog);
  $('qkConfirm').addEventListener('click', submitQuick);
  qkMask.addEventListener('click', (e) => {
    if (e.target === qkMask) closeQuickDialog();
  });
  [qkName, qkUrl].forEach((input) => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitQuick();
    });
  });
}

/* --------------------------- 保存密码提示条 --------------------------- */

const pwdBar = $('pwdBar');
const pwdBarHost = $('pwdBarHost');
const pwdBarUser = $('pwdBarUser');
let pendingPwd = null;

function hidePwdBar() {
  pendingPwd = null;
  if (pwdBar) pwdBar.classList.add('hidden');
}

if (pwdBar) {
  $('pwdBarNo').addEventListener('click', hidePwdBar);
  $('pwdBarSave').addEventListener('click', async () => {
    const item = pendingPwd;
    hidePwdBar();
    if (!item) return;
    const res = await api.pwd.save({ origin: item.origin, username: item.username });
    if (res && res.ok) {
      toast('已保存这个网站的密码');
      refreshPwdList();
    } else {
      toast('保存失败');
    }
  });
}

if (api.onPwdOffer) {
  api.onPwdOffer((item) => {
    if (!item || !pwdBar) return;
    pendingPwd = item;
    pwdBarHost.textContent = shortHost(item.origin);
    pwdBarUser.textContent = item.username || '';
    pwdBar.classList.remove('hidden');
  });
}

/* --------------------------- 内核模式与 Flash 兼容 --------------------------- */

const KERNEL_MODE_NAMES = { legacy: '兼容版', modern: '现代版' };
const KERNEL_MODE_DESCS = {
  legacy: '兼容版（默认）：使用旧版内核 Electron 11.5.0（Chromium 87 + 真 PPAPI Flash），页游兼容性最好；缺少最新安全补丁，不建议登录敏感账号。',
  modern: '现代版：使用新版内核（Chromium 现代版本），安全性更好；不加载真 PPAPI Flash，Flash 内容由内置 Ruffle 兜底。'
};
const KERNEL_SWITCH_ERRORS = {
  denied: '无权限',
  'bad-target': '目标内核无效',
  'os-locked': 'Windows 7 / 8 只能使用兼容版内核',
  selftest: '自测模式不切换',
  'runtime-missing': '缺少对应的内核运行时',
  'same-runtime': '目标运行时与当前相同',
  'write-failed': '无法保存切换状态',
  'spawn-failed': '无法启动新内核',
  'bad-payload': '切换数据无效'
};

function kernelInfo() {
  return flashInfo || { kernelMode: 'legacy', actualKernel: '', osLegacyOnly: false, chrome: '', electron: '' };
}

function syncKernelButtons(mode) {
  const info = kernelInfo();
  const cur = info.osLegacyOnly ? 'legacy' : mode || info.kernelMode || 'legacy';
  if (setKernelMode) {
    Array.prototype.forEach.call(setKernelMode.querySelectorAll('.kernel-mode-item'), (btn) => {
      const on = btn.dataset.kernelMode === cur;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.disabled = !!info.osLegacyOnly;
    });
    if (kernelModeDesc) {
      const names = KERNEL_MODE_NAMES;
      kernelModeDesc.textContent =
        (info.osLegacyOnly ? '系统强制使用：' : '当前模式：') + (names[cur] || cur);
    }
  }
  syncQuickKernel();
  syncKernelActual();
}

function syncQuickKernel() {
  const info = kernelInfo();
  const cur = info.osLegacyOnly ? 'legacy' : info.kernelMode || 'legacy';
  if (qsKernelMode) {
    Array.prototype.forEach.call(qsKernelMode.querySelectorAll('.qs-km-btn'), (btn) => {
      const on = btn.dataset.kernelMode === cur;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.disabled = !!info.osLegacyOnly;
    });
  }
  if (qsKernelDesc) {
    const names = KERNEL_MODE_NAMES;
    const actual = info.actualKernel === 'legacy' ? '兼容版内核' : '现代版内核';
    qsKernelDesc.textContent =
      (info.osLegacyOnly ? '系统强制使用：' : '当前模式：') + (names[cur] || cur) + ' · 运行' + actual;
  }
  if (qsKernelWarn) {
    const legacyWarn = cur === 'legacy' || info.actualKernel === 'legacy' || info.osLegacyOnly;
    qsKernelWarn.classList.toggle('hidden', !legacyWarn);
    qsKernelWarn.textContent = info.osLegacyOnly
      ? 'Windows 7 / 8 只能使用兼容版内核（Chromium 87），缺少最新安全补丁，请勿登录网银等敏感账号。'
      : '兼容版内核（Chromium 87）缺少最新安全补丁，请勿登录网银等敏感账号。';
  }
}

function updateKernelWarnings() {
  const info = kernelInfo();
  if (kernelOsWarn) kernelOsWarn.classList.toggle('hidden', !info.osLegacyOnly);
  if (kernelLegacyWarn) {
    const legacy = info.actualKernel === 'legacy';
    kernelLegacyWarn.classList.toggle('hidden', !legacy || !!info.osLegacyOnly);
  }
  syncQuickKernel();
  syncKernelActual();
}

function syncKernelActual() {
  if (!kernelActualDesc) return;
  const info = kernelInfo();
  const actual = info.actualKernel;
  const chrome = info.chrome || '—';
  const actualName =
    actual === 'legacy'
      ? '兼容版内核（Chromium ' + chrome + '，支持 Flash）'
      : '现代版内核（Chromium ' + chrome + '）';
  kernelActualDesc.textContent =
    '当前实际运行：' + actualName + (info.osLegacyOnly ? '。系统强制使用兼容版，无法切换。' : '。');
}

function targetKernelForMode(mode) {
  if (mode === 'legacy') return 'legacy';
  if (mode === 'modern') return 'modern';
  return kernelInfo().osLegacyOnly ? 'legacy' : 'modern';
}

function askKernelRestart(target) {
  const name = target === 'legacy' ? '兼容版（旧版内核，支持 Flash）' : '现代版（新版内核）';
  askConfirm({
    title: '切换到' + name + '？',
    desc:
      `需要重启窗口切换到${name}生效。重启后会保留当前标签页与工作台；` +
      '两套内核的登录状态相互独立，切换后可能需要重新登录。',
    confirmText: '立即重启切换',
    cancelText: '稍后',
    onConfirm: () => requestKernelRestart(target, ''),
    onCancel: () => toast('设置已保存，下次启动时生效')
  });
}

async function collectKernelSession(target, triggerUrl) {
  const url = typeof triggerUrl === 'string' ? triggerUrl : '';
  const inWs = !!(wsMode && wsDoc);
  let wsInfo = null;
  if (inWs) {
    wsSyncDocFromTabs();
    const cur = activeTab();
    if (cur && cur.wsId && cur.pageId && url) {
      const targetWs = wsFind(cur.wsId);
      if (targetWs && Array.isArray(targetWs.pages)) {
        for (let i = 0; i < targetWs.pages.length; i += 1) {
          if (targetWs.pages[i].id === cur.pageId) {
            targetWs.pages[i].url = url;
            break;
          }
        }
      }
    }
    const activeWs = wsFind(wsDoc.activeId) || wsDoc.workspaces[0];
    wsInfo = {
      activeId: wsDoc.activeId || '',
      activePageId: (activeWs && activeWs.activePageId) || ''
    };
    try {
      await api.workspaces.save(JSON.parse(JSON.stringify(wsDoc)));
    } catch (err) {
      /* 存不下也继续切换，至少标签页还在 */
    }
  }
  const cur = activeTab();
  const snap = tabs.map((t) => ({
    url: t === cur && url ? url : isBlankUrl(t.url) ? 'about:blank' : t.url,
    title: t.title || '',
    muted: !!t.muted,
    active: t === cur
  }));
  return { target, triggerUrl: url, wsMode: inWs, ws: wsInfo, tabs: snap };
}

async function requestKernelRestart(target, triggerUrl) {
  if (!api.kernel || typeof api.kernel.restart !== 'function') {
    toast('设置已保存，下次启动时生效');
    return false;
  }
  try {
    const payload = await collectKernelSession(target, triggerUrl || '');
    const res = await api.kernel.restart(payload);
    if (res && res.ok === false && !res.switching) {
      const reason = KERNEL_SWITCH_ERRORS[res.error] || res.error || '未知错误';
      toast('切换内核失败：' + reason);
      return false;
    }
    if (res && res.noop) {
      try {
        flashInfo = await api.app.info();
      } catch (err) {
        /* ignore */
      }
      syncKernelButtons(flashInfo && flashInfo.kernelMode);
      updateKernelWarnings();
      toast('当前已运行在目标内核');
      return true;
    }
    return true;
  } catch (err) {
    toast('切换内核失败：' + err.message);
    return false;
  }
}

async function chooseKernelMode(mode) {
  if (!KERNEL_MODE_DESCS[mode]) return;
  const info = kernelInfo();
  if (info.osLegacyOnly) {
    syncKernelButtons('legacy');
    toast('Windows 7 / 8 只能使用兼容版内核，无法切换');
    return;
  }
  const current = info.kernelMode || 'legacy';
  if (mode === current) {
    const target = targetKernelForMode(mode);
    if (target && target !== info.actualKernel) {
      askKernelRestart(target);
    } else {
      toast('当前已是：' + (KERNEL_MODE_NAMES[mode] || mode));
    }
    return;
  }
  syncKernelButtons(mode);
  try {
    const values = await api.settings.set({ kernelMode: mode });
    syncSwitches(values);
    try {
      flashInfo = await api.app.info();
    } catch (err) {
      /* 保留旧信息，按钮已按新值同步 */
    }
    syncKernelButtons(mode);
    updateKernelWarnings();
    refreshAbout();
    const target = targetKernelForMode(mode);
    if (target === info.actualKernel) {
      toast('内核模式已更新：' + (KERNEL_MODE_NAMES[mode] || mode));
    } else {
      askKernelRestart(target);
    }
  } catch (err) {
    toast('设置保存失败：' + err.message);
    syncKernelButtons(info.kernelMode || 'legacy');
  }
}

if (setKernelMode) {
  setKernelMode.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.kernel-mode-item') : null;
    if (!btn || !btn.dataset.kernelMode || btn.disabled) return;
    chooseKernelMode(btn.dataset.kernelMode);
  });
}
if (qsKernelMode) {
  qsKernelMode.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.qs-km-btn') : null;
    if (!btn || !btn.dataset.kernelMode || btn.disabled) return;
    chooseKernelMode(btn.dataset.kernelMode);
  });
}

/* --------------------------- Flash 兼容站点记忆 --------------------------- */

function renderFlashHosts(hosts) {
  if (!flashHostsList) return;
  const list = hosts || [];
  if (flashHostsCount) flashHostsCount.textContent = list.length + ' 个';
  if (btnClearFlashHosts) btnClearFlashHosts.disabled = !list.length;
  if (flashHostsRow) flashHostsRow.classList.toggle('hidden', !list.length);
  if (flashHostsCard) flashHostsCard.classList.toggle('hidden', !list.length);
  flashHostsList.classList.toggle('hidden', !list.length);
  flashHostsList.innerHTML = '';
  if (!list.length) return;
  list.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'flash-host-item';
    const info = document.createElement('div');
    info.className = 'flash-host-info';
    const host = document.createElement('b');
    host.textContent = item.host;
    const mode = document.createElement('span');
    mode.className = 'flash-host-mode ' + (item.mode === 'legacy' ? 'legacy' : 'ignore');
    mode.textContent = item.mode === 'legacy' ? '兼容版内核' : '不再提示';
    info.appendChild(host);
    info.appendChild(mode);
    const del = document.createElement('button');
    del.className = 'flash-host-del';
    del.type = 'button';
    del.title = '删除这条记录';
    del.textContent = '删除';
    del.addEventListener('click', async () => {
      del.disabled = true;
      try {
        const res = await api.flashHosts.remove(item.host);
        renderFlashHosts((res && res.hosts) || []);
        toast('已删除 ' + item.host + ' 的兼容记录');
      } catch (err) {
        del.disabled = false;
        toast('删除失败：' + err.message);
      }
    });
    row.appendChild(info);
    row.appendChild(del);
    flashHostsList.appendChild(row);
  });
}

async function refreshFlashHosts() {
  let hosts = [];
  try {
    const res = await api.flashHosts.list();
    hosts = (res && res.hosts) || [];
  } catch (err) {
    hosts = [];
  }
  renderFlashHosts(hosts);
}

if (btnClearFlashHosts) {
  btnClearFlashHosts.addEventListener('click', () => {
    askConfirm({
      title: '清空已记住的兼容站点？',
      desc: '清空后，之前选择「此站不再提示」的站点会重新弹出 Flash 兼容提示。',
      confirmText: '清空',
      onConfirm: async () => {
        try {
          const res = await api.flashHosts.clear();
          renderFlashHosts((res && res.hosts) || []);
          toast('已清空兼容站点记录');
        } catch (err) {
          toast('清空失败：' + err.message);
        }
      }
    });
  });
}

/* --------------------------- Flash 兼容提示条 --------------------------- */

let currentFlashPrompt = null;

function hideFlashBar() {
  currentFlashPrompt = null;
  if (flashCompatBar) flashCompatBar.classList.add('hidden');
}

function flashTabOf(info) {
  if (!info) return null;
  if (info.tabId) {
    for (let i = 0; i < tabs.length; i += 1) {
      if (guestId(tabs[i]) === info.tabId) return tabs[i];
    }
  }
  return activeTab();
}

function renderFlashBar(info, tab) {
  if (!flashCompatBar) return;
  currentFlashPrompt = info;
  if (tab) tab.flashPrompt = info;
  if (flashBarHost) flashBarHost.textContent = (info.host || '').replace(/^www\./, '');
  if (flashBarRisk) flashBarRisk.classList.toggle('hidden', !info.sensitive);
  if (flashBarNever) {
    flashBarNever.classList.toggle('hidden', !info.canRemember);
    flashBarNever.disabled = !info.canRemember;
  }
  flashCompatBar.classList.remove('hidden');
}

function syncFlashBarForTab(tab) {
  if (!flashCompatBar) return;
  if (tab && tab.flashPrompt && tab.id === activeId && guestId(tab) === tab.flashPrompt.tabId) {
    renderFlashBar(tab.flashPrompt, tab);
  } else {
    hideFlashBar();
  }
}

if (flashCompatBar) {
  const flashBarSwitch = $('flashBarSwitch');
  const flashBarOnce = $('flashBarOnce');
  if (flashBarSwitch) {
    flashBarSwitch.addEventListener('click', async () => {
      const info = currentFlashPrompt;
      if (!info) return;
      flashBarSwitch.disabled = true;
      try {
        if (info.canRemember) {
          try {
            await api.flashHosts.set({ host: info.site || info.host, mode: 'legacy' });
          } catch (err) {
            /* 记忆写不进去也继续切换 */
          }
        }
        const targetTab = flashTabOf(info);
        const targetUrl = info.url || (targetTab && targetTab.url) || '';
        hideFlashBar();
        const ok = await requestKernelRestart('legacy', targetUrl);
        if (ok) toast('正在切换到 Flash 兼容模式…');
      } finally {
        flashBarSwitch.disabled = false;
        refreshFlashHosts();
      }
    });
  }
  if (flashBarOnce) flashBarOnce.addEventListener('click', hideFlashBar);
  if (flashBarNever) {
    flashBarNever.addEventListener('click', async () => {
      const info = currentFlashPrompt;
      if (!info) return;
      const host = info.site || info.host;
      hideFlashBar();
      try {
        const res = await api.flashHosts.set({ host, mode: 'ignore' });
        if (res && res.ok === false) {
          toast('未能记住该站点');
          return;
        }
        toast('已记住：' + host + ' 不再提示');
        refreshFlashHosts();
      } catch (err) {
        toast('保存失败：' + err.message);
      }
    });
  }
}

if (api.onFlashDetected) {
  api.onFlashDetected((info) => {
    if (!info) return;
    const tab = flashTabOf(info);
    if (!tab) return;
    if (tab.id !== activeId) {
      tab.flashPrompt = info;
      return;
    }
    renderFlashBar(info, tab);
  });
}

if (api.onFlashHidden) {
  api.onFlashHidden((info) => {
    const tabId = info && info.tabId;
    tabs.forEach((t) => {
      if (!tabId || guestId(t) === tabId) t.flashPrompt = null;
    });
    if (currentFlashPrompt && (!tabId || currentFlashPrompt.tabId === tabId)) hideFlashBar();
  });
}

window.__kernelState = () => {
  const info = kernelInfo();
  const activeBtn = setKernelMode
    ? setKernelMode.querySelector('.kernel-mode-item.active')
    : null;
  const modeBtns = setKernelMode
    ? Array.prototype.filter.call(setKernelMode.querySelectorAll('.kernel-mode-item'), () => true)
    : [];
  const disabledBtns = modeBtns.filter((b) => b.disabled).length;
  return {
    kernelMode: info.kernelMode || '',
    actualKernel: info.actualKernel || '',
    osLegacyOnly: !!info.osLegacyOnly,
    chrome: info.chrome || '',
    active: activeBtn ? activeBtn.dataset.kernelMode : '',
    modeCount: modeBtns.length,
    disabledBtns,
    desc: kernelModeDesc ? kernelModeDesc.textContent : '',
    osWarnVisible: !!(kernelOsWarn && !kernelOsWarn.classList.contains('hidden')),
    legacyWarnVisible: !!(kernelLegacyWarn && !kernelLegacyWarn.classList.contains('hidden')),
    about: aboutKernel ? aboutKernel.textContent : '',
    actualDesc: kernelActualDesc ? kernelActualDesc.textContent : ''
  };
};

window.__flashUiState = () => ({
  barHidden: !flashCompatBar || flashCompatBar.classList.contains('hidden'),
  host: flashBarHost ? flashBarHost.textContent : '',
  riskHidden: !flashBarRisk || flashBarRisk.classList.contains('hidden'),
  neverHidden: !flashBarNever || flashBarNever.classList.contains('hidden'),
  prompt: currentFlashPrompt ? Object.assign({}, currentFlashPrompt) : null,
  hostsCount: flashHostsCount ? flashHostsCount.textContent : '',
  hostsRendered: flashHostsList ? flashHostsList.querySelectorAll('.flash-host-item').length : 0
});


/* --------------------------- 已保存的密码 --------------------------- */

async function refreshPwdList() {
  const box = $('pwdList');
  if (!box) return;
  let list = [];
  try {
    list = (await api.pwd.list()) || [];
  } catch (err) {
    list = [];
  }
  box.innerHTML = '';
  if (!list.length) {
    box.innerHTML = '<div class="pwd-empty">还没有保存过密码。在网站登录时会询问是否保存。</div>';
    return;
  }
  list.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'pwd-item';

    const site = document.createElement('div');
    site.className = 'pwd-site';
    site.innerHTML =
      `<b>${escapeHtml(item.host)}</b><span>${escapeHtml(item.username || '（无账号）')}</span>`;

    const secret = document.createElement('span');
    secret.className = 'pwd-secret';
    secret.textContent = '••••••';

    const eye = document.createElement('button');
    eye.className = 'pwd-act';
    eye.title = '显示密码';
    eye.innerHTML = EYE_SVG;
    eye.addEventListener('click', async () => {
      if (eye.dataset.shown === '1') {
        secret.textContent = '••••••';
        eye.dataset.shown = '0';
        eye.innerHTML = EYE_SVG;
        eye.title = '显示密码';
        return;
      }
      const value = await api.pwd.reveal(item.id);
      secret.textContent = value == null ? '（解密失败）' : value;
      eye.dataset.shown = '1';
      eye.innerHTML = EYE_OFF_SVG;
      eye.title = '隐藏密码';
    });

    const del = document.createElement('button');
    del.className = 'pwd-act';
    del.title = '删除';
    del.innerHTML = TRASH_SVG;
    del.addEventListener('click', async () => {
      await api.pwd.remove(item.id);
      refreshPwdList();
      toast('已删除这条密码');
    });

    row.appendChild(site);
    row.appendChild(secret);
    row.appendChild(eye);
    row.appendChild(del);
    box.appendChild(row);
  });
}

/* --------------------------- 变速 --------------------------- */

const speedSelect = $('speedSelect');
const btnSpeed = $('btnSpeed');
const speedBadge = $('speedBadge');
const speedMenu = $('speedMenu');
const speedMenuList = $('speedMenuList');

let speedValue = 1;

function renderSpeed(value) {
  const v = Number(value) || 1;
  speedValue = v;
  const on = Math.abs(v - 1) > 0.001;
  if (speedBadge) {
    speedBadge.textContent = v + '×';
    speedBadge.classList.toggle('hidden', !on);
  }
  if (btnSpeed) btnSpeed.classList.toggle('on', on);
  if (speedSelect) speedSelect.value = String(v);
  if (speedMenuList) {
    Array.prototype.forEach.call(speedMenuList.children, (b) => {
      b.classList.toggle('active', Math.abs(Number(b.dataset.speed) - v) < 0.001);
    });
  }
}

async function applySpeedValue(value) {
  const res = await api.speed.set({ speed: value });
  renderSpeed((res && res.speed) || value);
  toast(value === 1 ? '已恢复正常速度' : `已设为 ${value}×，刷新页面后完全生效`);
}

// 非 1× 一律先过一遍风险确认：变速被反作弊判定为作弊的案例不少
function changeSpeed(value) {
  if (value === 1) {
    applySpeedValue(1).catch((err) => toast('变速设置失败：' + err.message));
    return;
  }
  askConfirm({
    title: '确定开启变速？',
    desc:
      '很多游戏把「变速」判定为作弊，开启后可能被反作弊检测，甚至封号。' +
      '请只在你确认安全的单机游戏里使用。真 Flash 插件游戏不受此设置影响。',
    confirmText: '我知道风险，开启',
    onConfirm: () => applySpeedValue(value),
    onCancel: () => renderSpeed(speedValue)
  });
}

api.speed
  .get()
  .then((info) => renderSpeed(Number((info && info.speed) || 1)))
  .catch(() => {});

if (btnSpeed) {
  btnSpeed.addEventListener('click', (e) => {
    e.stopPropagation();
    speedMenu.classList.toggle('hidden');
  });
}

if (speedMenuList) {
  speedMenuList.addEventListener('click', (e) => {
    const hit = e.target.closest('[data-speed]');
    if (!hit) return;
    speedMenu.classList.add('hidden');
    changeSpeed(Number(hit.dataset.speed));
  });
}

document.addEventListener('click', () => {
  if (speedMenu) speedMenu.classList.add('hidden');
});

if (speedSelect) {
  speedSelect.addEventListener('change', () => changeSpeed(Number(speedSelect.value)));
}

/* --------------------------- 内存占用 --------------------------- */

const btnMem = $('btnMem');
const memTip = $('memTip');
const memTipValue = $('memTipValue');
const memTipBar = $('memTipBar');
const memTipMeta = $('memTipMeta');
const memTipGroups = $('memTipGroups');
const memTipList = $('memTipList');
const memTipReload = $('memTipReload');
const memTipCloseOthers = $('memTipCloseOthers');
const memTipTip = $('memTipTip');
const tabTip = $('tabTip');
const tabTipMem = $('tabTipMem');
const tabTipTitle = $('tabTipTitle');

const MEM_POLL_MS = 2500;
const MEM_FALLBACK_WARN = 900;
let memSnapshot = null;
let memHideTimer = 0;
let tabTipTab = null;

function fmtMB(mb) {
  const n = Number(mb) || 0;
  return n >= 1024 ? (n / 1024).toFixed(2) + ' GB' : n + ' MB';
}

function currentGuestId() {
  const tab = activeTab();
  return tab ? guestId(tab) : null;
}

// 浮层贴着触发元素摆，越界自动翻到上方 / 夹回窗口内
function placeTip(el, anchor) {
  if (!el || !anchor) return;
  el.classList.remove('hidden');
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  let left = Math.round(r.left + r.width / 2 - w / 2);
  left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
  let top = Math.round(r.bottom + 6);
  if (top + h > window.innerHeight - 8) top = Math.max(8, Math.round(r.top - h - 6));
  el.style.left = left + 'px';
  el.style.top = top + 'px';
}

const MEM_GROUP_DOTS = {
  tab: '#1a73e8',
  plugin: '#e8710a',
  gpu: '#7c4dff',
  browser: '#5f6368',
  ui: '#00897b',
  utility: '#34a853',
  base: '#9aa0a6'
};
const MEM_RELOAD_SVG =
  '<svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 5v4.2h-4.2"/></svg>';
const MEM_CLOSE_SVG = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function memUiTab(gid) {
  for (let i = 0; i < tabs.length; i += 1) {
    if (guestId(tabs[i]) === gid) return tabs[i];
  }
  return null;
}

// 进程构成：页面 / Flash 插件 / GPU / 主进程……先说清楚内存被谁占了
function memRenderGroups(snap) {
  if (!memTipGroups) return;
  memTipGroups.innerHTML = '';
  const groups = (snap && snap.groups) || [];
  groups.forEach((g) => {
    const chip = document.createElement('span');
    chip.className = 'mem-chip';
    chip.dataset.key = g.key || '';
    const dot = document.createElement('i');
    dot.className = 'mem-chip-dot';
    dot.style.background = MEM_GROUP_DOTS[g.key] || '#9aa0a6';
    const label = document.createElement('span');
    label.textContent = g.label;
    const val = document.createElement('b');
    val.textContent = fmtMB(g.mb);
    chip.appendChild(dot);
    chip.appendChild(label);
    chip.appendChild(val);
    chip.title = g.label + ' · ' + g.count + ' 个进程';
    memTipGroups.appendChild(chip);
  });
}

function memMakeAct(kind, title, svg) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mem-act';
  b.dataset.act = kind;
  b.title = title;
  b.innerHTML = svg;
  return b;
}

function memMakeRow(m) {
  const ui = memUiTab(m.id);
  const ws = ui && ui.wsId ? wsFind(ui.wsId) : null;
  const row = document.createElement('div');
  row.className =
    'mem-row' +
    (wsMode && ui && ui.wsId ? ' in-ws' : '') +
    (m.id === currentGuestId() ? ' is-active' : '');
  row.dataset.gid = String(m.id);
  if (ui) {
    row.dataset.ws = ui.wsId || '';
    row.dataset.page = ui.pageId || '';
  }
  const dot = document.createElement('i');
  dot.className = 'mem-row-dot';
  dot.style.background = ws ? ws.color || '#5b8def' : '#c5c9cf';
  const name = document.createElement('span');
  name.className = 'mem-row-name';
  name.textContent = String(m.title || m.url || '新标签页').trim() || '新标签页';
  name.title = (ws ? ws.name + ' · ' : '') + (m.url || '');
  const val = document.createElement('b');
  val.className = 'mem-row-mb';
  val.textContent = m.mb ? fmtMB(m.mb) : '—';
  const acts = document.createElement('span');
  acts.className = 'mem-row-acts';
  if (ui) {
    acts.appendChild(memMakeAct('reload', '刷新这个页面，释放内存', MEM_RELOAD_SVG));
    acts.appendChild(memMakeAct('close', '关闭这个页面', MEM_CLOSE_SVG));
  }
  row.appendChild(dot);
  row.appendChild(name);
  row.appendChild(val);
  row.appendChild(acts);
  return row;
}

function memMakeWsHead(ws, rows) {
  const head = document.createElement('div');
  head.className = 'mem-ws-head' + (ws.id === wsDoc.activeId ? ' on' : '');
  head.dataset.ws = ws.id;
  const dot = document.createElement('i');
  dot.className = 'mem-row-dot';
  dot.style.background = ws.color || '#5b8def';
  const name = document.createElement('span');
  name.className = 'mem-ws-name';
  name.textContent = ws.name || '未命名工作台';
  const cnt = document.createElement('span');
  cnt.className = 'mem-ws-count';
  cnt.textContent = rows.length + ' 页';
  const val = document.createElement('b');
  val.className = 'mem-row-mb';
  val.textContent = fmtMB(memRowsTotal(rows));
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mem-act mem-ws-close';
  close.dataset.wsclose = ws.id;
  close.title = '关闭整个工作台（连同登录状态）';
  close.innerHTML = MEM_CLOSE_SVG;
  head.appendChild(dot);
  head.appendChild(name);
  head.appendChild(cnt);
  head.appendChild(val);
  head.appendChild(close);
  return head;
}

function memRowsTotal(rows) {
  return rows.reduce((n, m) => n + (Number(m.mb) || 0), 0);
}

// 列表签名：只有“有哪些页、归属哪个工作台、谁在前台”变了才重建 DOM，
// 否则每 2.5s 全量重绘会把鼠标下的按钮换掉，点不中。
let memRowsSig = '';

function memRowsSignature(snap) {
  const parts = ((snap && snap.tabs) || []).map((m) => {
    const ui = memUiTab(m.id);
    return m.id + ':' + (ui ? (ui.wsId || '') + ':' + (ui.pageId || '') : '-') + ':' + (ui ? ui.title : '');
  });
  return (wsMode ? 'ws|' : 'flat|') + parts.join(',');
}

function memRenderRows(snap) {
  if (!memTipList) return;
  const list = (snap && snap.tabs) || [];
  if (!list.length) {
    memRowsSig = '';
    memTipList.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'mem-empty';
    empty.textContent = '还没打开网页';
    memTipList.appendChild(empty);
    return;
  }

  const sig = memRowsSignature(snap);
  if (sig === memRowsSig && memTipList.querySelector('.mem-row')) {
    // 结构没变，只刷新数字
    const byId = {};
    list.forEach((m) => { byId[m.id] = m; });
    Array.prototype.forEach.call(memTipList.querySelectorAll('.mem-row'), (row) => {
      const m = byId[row.dataset.gid];
      if (!m) return;
      const b = row.querySelector('.mem-row-mb');
      if (b) b.textContent = m.mb ? fmtMB(m.mb) : '—';
      row.classList.toggle('is-active', m.id === currentGuestId());
    });
    Array.prototype.forEach.call(memTipList.querySelectorAll('.mem-ws-head'), (head) => {
      const ws = wsFind(head.dataset.ws);
      if (!ws) return;
      head.classList.toggle('on', ws.id === wsDoc.activeId);
      const total = list.reduce((n, m) => {
        const ui = memUiTab(m.id);
        return n + (ui && ui.wsId === ws.id ? Number(m.mb) || 0 : 0);
      }, 0);
      const b = head.querySelector('.mem-row-mb');
      if (b) b.textContent = fmtMB(total);
    });
    return;
  }
  memRowsSig = sig;
  memTipList.innerHTML = '';

  const wsModeOn = wsMode && wsDoc.workspaces.length > 0;
  if (!wsModeOn) {
    list.forEach((m) => memTipList.appendChild(memMakeRow(m)));
    return;
  }

  // 工作台模式：按工作台分组，先给组头（名称 + 合计 + 关闭整个工作台）
  const grouped = new Map();
  const loose = [];
  list.forEach((m) => {
    const ui = memUiTab(m.id);
    if (ui && ui.wsId && wsFind(ui.wsId)) {
      if (!grouped.has(ui.wsId)) grouped.set(ui.wsId, []);
      grouped.get(ui.wsId).push(m);
    } else {
      loose.push(m);
    }
  });
  grouped.forEach((rows, wsId) => {
    const ws = wsFind(wsId);
    if (!ws) return;
    memTipList.appendChild(memMakeWsHead(ws, rows));
    rows.forEach((m) => memTipList.appendChild(memMakeRow(m)));
  });
  loose.forEach((m) => memTipList.appendChild(memMakeRow(m)));
}

function renderMem(snap) {
  if (!snap || !snap.ok) return;
  memSnapshot = snap;
  refreshTabAudible();
  // 有声标签的小橙点（工作台侧栏）：只有状态变化才重绘，避免每 2.5s 闪一下
  if (wsMode) {
    const sig = wsAudibleGids().join(',');
    if (sig !== wsAudibleSig) {
      wsAudibleSig = sig;
      wsRenderSoon();
    }
  }
  const high = !!snap.high;

  if (btnMem) {
    btnMem.classList.toggle('mem-high', high);
    btnMem.title = '浏览器内存 ' + fmtMB(snap.totalMB) + (high ? '（偏高，建议刷新页面释放）' : '');
  }

  paintWsCardMem(snap);
  if (!memTip) return;

  memTip.classList.toggle('mem-warn', high);
  if (memTipValue) memTipValue.textContent = fmtMB(snap.totalMB);
  if (memTipBar) {
    const warn = Number(snap.warnMB) || MEM_FALLBACK_WARN;
    const pct = Math.min(100, Math.round((snap.totalMB / (warn * 1.5)) * 100));
    memTipBar.style.width = pct + '%';
  }
  if (memTipMeta) {
    memTipMeta.textContent =
      snap.processCount +
      ' 个进程 · 占整机 ' +
      (snap.systemPercent || 0) +
      '% · 系统可用 ' +
      fmtMB(snap.systemFreeMB);
  }
  memRenderGroups(snap);
  memRenderRows(snap);
  if (memTipCloseOthers) {
    const n = ((snap && snap.tabs) || []).length;
    memTipCloseOthers.disabled = n <= 1;
    memTipCloseOthers.title = n <= 1 ? '现在只有这一个页面' : '关闭除当前页面外的所有页面';
  }

  // 高占用但页面本身不大时，直接点明大头在 Flash/GPU，避免误以为多开了页面
  if (memTipTip) {
    const tabMB = Number(snap.tabMB) || 0;
    const rest = Math.max(0, (Number(snap.totalMB) || 0) - tabMB);
    if (high && rest > tabMB) {
      memTipTip.textContent =
        '页面本身只占 ' + fmtMB(tabMB) + '，大部分是 Flash 插件和系统进程的固定开销。' +
        '这时关标签页意义不大，刷新页面能回收一部分。';
    } else {
      memTipTip.textContent = 'Flash 页面玩久了会一路涨，刷新页面能把内存还给系统。';
    }
  }

  // 行数变化后浮层高度会变，重新贴一次锚点
  if (!memTip.classList.contains('hidden') && btnMem) placeTip(memTip, btnMem);
}

// 工作台卡片角上挂一个内存合计，不用打开浮层也能看出谁最占
function paintWsCardMem(snap) {
  if (!wsMode || !wsListEl) return;
  const sums = {};
  ((snap && snap.tabs) || []).forEach((m) => {
    const ui = memUiTab(m.id);
    if (!ui || !ui.wsId) return;
    sums[ui.wsId] = (sums[ui.wsId] || 0) + (Number(m.mb) || 0);
  });
  Array.prototype.forEach.call(wsListEl.querySelectorAll('.ws-item'), (item) => {
    const el = item.querySelector('.ws-mem');
    if (el) el.textContent = sums[item.dataset.ws] ? fmtMB(sums[item.dataset.ws]) : '';
  });
}

async function refreshMem(force) {
  if (!api.mem) return;
  if (!force && document.hidden) return;
  try {
    const snap = await api.mem.get();
    renderMem(snap);
    if (tabTipTab && tabTip && !tabTip.classList.contains('hidden')) {
      paintTabTip(tabTipTab, snap);
    }
  } catch (err) {
    /* 取不到就保持上一次的数字，不打扰用户 */
  }
}

function tabMemOf(tab, snap) {
  const gid = guestId(tab);
  const list = (snap && snap.tabs) || (memSnapshot && memSnapshot.tabs) || [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === gid) return list[i];
  }
  return null;
}

function paintTabTip(tab, snap) {
  const hit = tabMemOf(tab, snap);
  if (tabTipMem) {
    tabTipMem.textContent = hit && hit.mb ? '内存 ' + fmtMB(hit.mb) : '内存 读取中…';
    tabTipMem.classList.toggle('high', !!(snap && snap.high));
  }
  if (tabTipTitle) tabTipTitle.textContent = tab.title || '新标签页';
}

function showTabTip(tab) {
  if (!tabTip || !tab) return;
  tabTipTab = tab;
  paintTabTip(tab, memSnapshot);
  placeTip(tabTip, tab.tabEl);
  refreshMem(true);
}

function hideTabTip() {
  tabTipTab = null;
  if (tabTip) tabTip.classList.add('hidden');
}

function showMemTip() {
  if (!memTip || !btnMem) return;
  clearTimeout(memHideTimer);
  placeTip(memTip, btnMem);
  refreshMem(true).then(() => {
    if (memTip && !memTip.classList.contains('hidden')) placeTip(memTip, btnMem);
  });
}

function hideMemTip(now) {
  if (!memTip) return;
  clearTimeout(memHideTimer);
  if (now) {
    memTip.classList.add('hidden');
    return;
  }
  memHideTimer = setTimeout(() => memTip.classList.add('hidden'), 200);
}

if (btnMem) {
  btnMem.addEventListener('mouseenter', showMemTip);
  btnMem.addEventListener('mouseleave', () => hideMemTip(false));
}

if (memTip) {
  // 鼠标从图标挪进浮层时不要立刻收起，否则点不到「刷新」按钮
  memTip.addEventListener('mouseenter', () => clearTimeout(memHideTimer));
  memTip.addEventListener('mouseleave', () => hideMemTip(false));
}

if (memTipReload) {
  memTipReload.addEventListener('click', () => {
    act('reload');
    hideMemTip(true);
    if (typeof toast === 'function') toast('已刷新当前页，内存正在回收');
    setTimeout(() => refreshMem(true), 900);
  });
}

if (memTipCloseOthers) {
  memTipCloseOthers.addEventListener('click', () => {
    const active = activeTab();
    const others = tabs.filter((t) => t !== active);
    if (!others.length) {
      if (typeof toast === 'function') toast('现在只有这一个页面');
      return;
    }
    hideMemTip(true);
    askConfirm({
      title: '关闭其他 ' + others.length + ' 个页面？',
      desc: '只在内存吃紧时用。被关掉的页面不会保留，Flash 游戏进度会丢失。',
      confirmText: '关闭',
      onConfirm: () => {
        others.forEach((t) => closeTab(t));
        if (typeof toast === 'function') toast('已关闭 ' + others.length + ' 个页面');
        refreshMem(true);
      }
    });
  });
}

// 明细行：点名称切过去，右侧按钮单独刷新 / 关闭
if (memTipList) {
  memTipList.addEventListener('click', (e) => {
    const wsClose = e.target.closest('.mem-ws-close');
    if (wsClose) {
      e.preventDefault();
      e.stopPropagation();
      const wsId = wsClose.dataset.wsclose || '';
      hideMemTip(true);
      wsAskDelete(wsId);
      return;
    }
    const actBtn = e.target.closest('.mem-act');
    if (actBtn) {
      e.preventDefault();
      e.stopPropagation();
      const row = actBtn.closest('.mem-row');
      if (!row) return;
      const gid = Number(row.dataset.gid) || 0;
      if (actBtn.dataset.act === 'reload') {
        api.action('reload', gid);
        const label = row.querySelector('.mem-row-name');
        if (typeof toast === 'function') toast('已刷新「' + ((label && label.textContent) || '页面') + '」');
        setTimeout(() => refreshMem(true), 800);
      } else if (actBtn.dataset.act === 'close') {
        const target = memUiTab(gid);
        if (target) closeTab(target);
        setTimeout(() => refreshMem(true), 350);
      }
      return;
    }
    const head = e.target.closest('.mem-ws-head');
    if (head) {
      if (head.dataset.ws) {
        wsActivateWorkspace(head.dataset.ws);
        setTimeout(() => refreshMem(true), 250);
      }
      return;
    }
    const row = e.target.closest('.mem-row');
    if (!row) return;
    const target = memUiTab(Number(row.dataset.gid) || 0);
    if (!target) return;
    if (wsMode && target.wsId) {
      wsActivateWorkspace(target.wsId);
      wsOpenPage(target.wsId, target.pageId);
    } else {
      activate(target);
    }
    setTimeout(() => refreshMem(true), 250);
  });
}

document.addEventListener('click', (e) => {
  if (memTip && btnMem && !memTip.contains(e.target) && e.target !== btnMem && !btnMem.contains(e.target)) {
    hideMemTip(true);
  }
});

window.addEventListener('resize', () => hideMemTip(true));

// 自测/调试用
window.__memState = () => ({
  mb: memSnapshot ? memSnapshot.totalMB : 0,
  high: !!(memSnapshot && memSnapshot.high),
  cls: btnMem ? btnMem.className : '',
  color: btnMem ? getComputedStyle(btnMem).color : '',
  tipColor: memTipValue ? getComputedStyle(memTipValue).color : '',
  tipText: memTip ? String(memTip.textContent).replace(/\s+/g, ' ').trim() : '',
  tipOpen: memTip ? !memTip.classList.contains('hidden') : false,
  tabTipOpen: tabTip ? !tabTip.classList.contains('hidden') : false,
  tabTipText: tabTip ? String(tabTip.textContent).replace(/\s+/g, ' ').trim() : '',
  tabs: (memSnapshot && memSnapshot.tabs) || [],
  groups: (memSnapshot && memSnapshot.groups) || []
});
// 浮层里实际渲染出来的构成 / 明细 / 工作台分组，供自测断言
window.__memPanel = () => {
  const chips = [];
  if (memTipGroups) {
    Array.prototype.forEach.call(memTipGroups.querySelectorAll('.mem-chip'), (c) => {
      chips.push({
        key: c.dataset.key || '',
        label: String(c.textContent || '').replace(/\s+/g, ' ').trim()
      });
    });
  }
  const rows = [];
  if (memTipList) {
    Array.prototype.forEach.call(memTipList.querySelectorAll('.mem-row'), (r) => {
      const name = r.querySelector('.mem-row-name');
      const mb = r.querySelector('.mem-row-mb');
      rows.push({
        gid: Number(r.dataset.gid) || 0,
        title: name ? name.textContent : '',
        mb: mb ? mb.textContent : '',
        ws: r.dataset.ws || '',
        reload: !!r.querySelector('.mem-act[data-act="reload"]'),
        close: !!r.querySelector('.mem-act[data-act="close"]'),
        active: r.classList.contains('is-active')
      });
    });
  }
  const heads = [];
  if (memTipList) {
    Array.prototype.forEach.call(memTipList.querySelectorAll('.mem-ws-head'), (h) => {
      const name = h.querySelector('.mem-ws-name');
      const mb = h.querySelector('.mem-row-mb');
      heads.push({
        ws: h.dataset.ws || '',
        name: name ? name.textContent : '',
        mb: mb ? mb.textContent : '',
        close: !!h.querySelector('.mem-ws-close')
      });
    });
  }
  return {
    open: memTip ? !memTip.classList.contains('hidden') : false,
    chips,
    rows,
    heads,
    closeOthers: !!memTipCloseOthers
  };
};
window.__memRefresh = () => refreshMem(true).then(() => window.__memPanel());
window.__memSimulate = (mb) => {
  const base = memSnapshot || { tabs: [], groups: [], processCount: 5, systemTotalMB: 16384, systemFreeMB: 9000 };
  renderMem({
    ok: true,
    totalMB: Number(mb) || 0,
    warnMB: MEM_FALLBACK_WARN,
    high: (Number(mb) || 0) >= MEM_FALLBACK_WARN,
    processCount: base.processCount || 5,
    groups: base.groups || [],
    tabMB: base.tabMB || 0,
    tabs: base.tabs || [],
    systemTotalMB: base.systemTotalMB || 16384,
    systemFreeMB: base.systemFreeMB || 9000,
    systemPercent: Math.round(((Number(mb) || 0) / (base.systemTotalMB || 16384)) * 1000) / 10
  });
  return window.__memState();
};

refreshMem(true);
setInterval(() => refreshMem(false), MEM_POLL_MS);

/* ---------------- 起始页粒子力场（按 antigravity 参考稿移植） ---------------- */

// 逻辑照搬参考实现，只改了三处为了适配本程序：
//   1) 尺寸取起始页画布自身的矩形，不是 window.innerWidth/Height；
//   2) Chromium 87 没有 ctx.roundRect，圆角胶囊自己拼路径；
//   3) 接进起始页显隐：切到网页时暂停，回首页再继续，尺寸变了重新播种。
//
// 效果要点：
//   - 粒子按带抖动的网格铺开，每颗的「家」被一个缓慢变化的流场推着漂；
//   - 鼠标是斥力场：R 以内按 (1-d/R)^1.2 往外推，越近推得越猛，
//     于是光标处被清出一圈空腔、外侧堆成一圈密边 —— 就是参考稿的环形观感；
//   - 粒子远看是圆点，被推着跑时沿速度方向拉长成胶囊；
//   - 颜色按位置 + 时间在蓝紫粉之间流动；
//   - 鼠标静止 3.2 秒后自动漫游，页面没人动也是活的。

const startFxCanvas = $('startFx');
window.__startFxTicks = 0; // 自测用：动画真的在跑

const FX_SPACING = { 1: 64, 2: 49, 3: 35 }; // 密度档位对应的网格间距
const FX_CELL = 40; // 空间网格边长（粒子互斥用）
const FX_MIN_DIST = 40; // 互斥作用距离
const FX_MIN_DIST_SQ = FX_MIN_DIST * FX_MIN_DIST;
const FX_REPULSE_K = 0.08; // 互斥力强度

const fx = {
  ctx: null,
  raf: 0,
  running: false,
  w: 0,
  h: 0,
  dpr: 1,
  particles: [],
  colsGrid: 0,
  rowsGrid: 0,
  grid: [],
  time: 0,
  near: 0, // 当前帧落在力场半径内的粒子数（自测用）
  dark: false, // 深色主题：粒子颜色取反色
  mouse: {
    x: -9999,
    y: -9999,
    smoothX: -9999,
    smoothY: -9999,
    vx: 0,
    vy: 0,
    speed: 0,
    active: false,
    lastMoveTime: 0
  },
  force: { x: -9999, y: -9999, targetX: -9999, targetY: -9999 },
  auto: { enabled: true, idleDelay: 3200, x: 0, y: 0, originX: 0, originY: 0, ready: false },
  radius: { time: 0, current: 400, fixed: null, fixedUntil: 0 }
};

const FX_CFG = {
  densityLevel: 2,
  springStiffness: 0.00225,
  damping: 0.925,
  maxSpeed: 6.5, // 速度上限，防止弹射
  repulseMax: 0.32, // 单帧累计排斥力上限，防止密集区抖
  turbulence: 0.018 // 微湍流，让运动更有机
};

const fxReduced =
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fxHslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) {
    r1 = c;
    g1 = x;
  } else if (hp < 2) {
    r1 = x;
    g1 = c;
  } else if (hp < 3) {
    g1 = c;
    b1 = x;
  } else if (hp < 4) {
    g1 = x;
    b1 = c;
  } else if (hp < 5) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  const m = l - c / 2;
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255)
  };
}

// 位置 + 时间共同决定色相，整体在蓝 → 紫 → 粉之间流动；
// 深色主题取反色（蓝紫 → 黄绿、粉 → 青），黑底上才立得起来
function fxInvertColor(c) {
  return { r: 255 - c.r, g: 255 - c.g, b: 255 - c.b };
}

function fxParticleColors(x, y, t, seed) {
  const wave1 = Math.sin(x * 0.004 + y * 0.002 + t * 0.6);
  const wave2 = Math.cos(x * 0.002 - y * 0.004 - t * 0.5);
  const baseHue = 260 + wave1 * 40 + wave2 * 30 + t * 20;
  let hue1 = baseHue + (seed - 0.5) * 10;
  let hue2 = hue1 + 15;
  hue1 = 210 + (Math.abs(hue1) % 130);
  hue2 = 210 + (Math.abs(hue2) % 130);
  let c1 = fxHslToRgb(hue1, 0.85, 0.6);
  let c2 = fxHslToRgb(hue2, 0.85, 0.6);
  if (fx.dark) {
    c1 = fxInvertColor(c1);
    c2 = fxInvertColor(c2);
  }
  return { c1, c2 };
}

// 缓慢变化的流场：粒子「家」的位置偏移 + 梯度方向（决定胶囊朝向）
function fxFieldDisplacement(x, y, t) {
  const a1 = x * 0.016 + t * 1.05;
  const s1 = Math.sin(a1);
  const c1 = Math.cos(a1);
  const a2 = y * 0.019 - t * 0.85;
  const s2 = Math.sin(a2);
  const c2 = Math.cos(a2);
  const a3 = (x + y) * 0.011 + t * 1.35;
  const s3 = Math.sin(a3);
  const c3 = Math.cos(a3);
  const a4 = x * 0.006 - y * 0.005 + t * 0.62;
  const s4 = Math.sin(a4);
  const c4 = Math.cos(a4);

  let ox = 7.5 * s1 + 3.2 * s3 + 4.5 * s4;
  let oy = 6.5 * c2 + 2.6 * s3 - 3.5 * s4;

  let gx = 7.5 * 0.016 * c1 + 3.2 * 0.011 * c3 + 4.5 * 0.006 * c4;
  let gy = -6.5 * 0.019 * s2 + 2.6 * 0.011 * c3 + 3.5 * 0.005 * c4;

  // 以画布中心为原点的呼吸 + 涟漪，让整片粒子有起伏
  const dx = x - fx.w * 0.5;
  const dy = y - fx.h * 0.5;
  const dist = Math.hypot(dx, dy) || 0.001;
  const ux = dx / dist;
  const uy = dy / dist;
  const radialAmp = Math.sin(t * 0.6) * 16 + Math.sin(dist * 0.011 - t * 1.1) * 10;

  ox += ux * radialAmp;
  oy += uy * radialAmp;
  gx += ux * radialAmp * 0.04;
  gy += uy * radialAmp * 0.04;

  return { ox, oy, gx, gy };
}

// 交互半径自动波动：鼠标在动时收窄，静下来时缓慢张合
function fxUpdateRadius(now) {
  fx.radius.time += 0.016;
  const moving = fx.mouse.active && now - fx.mouse.lastMoveTime < 500 && !fx.auto.enabled;
  let target = moving
    ? 425 + Math.sin(fx.radius.time * 0.8) * 25
    : 400 + Math.sin(fx.radius.time * 1.4) * 100;

  if (fx.radius.fixed !== null) {
    if (now < fx.radius.fixedUntil) target = fx.radius.fixed;
    else fx.radius.fixed = null;
  }

  fx.radius.current += (target - fx.radius.current) * 0.02;
  return fx.radius.current;
}

function fxSeed() {
  const particles = [];
  const spacing = FX_SPACING[FX_CFG.densityLevel] || 49;
  const cols = Math.ceil(fx.w / spacing) + 2;
  const rows = Math.ceil(fx.h / spacing) + 2;
  const offsetX = (fx.w - (cols - 1) * spacing) * 0.5;
  const offsetY = (fx.h - (rows - 1) * spacing) * 0.5;
  const centerX = fx.w / 2;
  const centerY = fx.h / 2;
  const maxRadius = Math.hypot(centerX, centerY) || 1;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const homeX = offsetX + c * spacing + (Math.random() - 0.5) * spacing * 0.82;
      const homeY = offsetY + r * spacing + (Math.random() - 0.5) * spacing * 0.82;

      // 中间那一圈稀疏一点，留出首页标题和搜索框的空间
      const normDist = Math.hypot(homeX - centerX, homeY - centerY) / maxRadius;
      let keep = 1;
      if (normDist > 0.18 && normDist < 0.65) keep = 0.45;
      else if (normDist >= 0.65) keep = 0.9;
      keep *= 0.85;
      if (Math.random() > keep) continue;

      const w = fxFieldDisplacement(homeX, homeY, 0);
      particles.push({
        homeX,
        homeY,
        x: homeX,
        y: homeY,
        vx: 0,
        vy: 0,
        angle: Math.atan2(w.gy, w.gx),
        angularVel: 0,
        currentLen: 2.2,
        currentThick: 1.8,
        currentAlpha: 0,
        lifeAlpha: 0,
        phase: Math.random() * Math.PI * 2,
        driftSpeed: 0.4 + Math.random() * 0.6,
        colorSeed: Math.random(),
        sizeVariation: 0.78 + Math.random() * 0.52
      });
    }
  }

  fx.particles = particles;
  fx.time = 0;
  fx.near = 0;
  fx.mouse.x = fx.w * 0.5;
  fx.mouse.y = fx.h * 0.48;
  fx.mouse.smoothX = -9999;
  fx.mouse.smoothY = -9999;
  fx.mouse.active = true;
  fx.auto.enabled = true;
  fx.auto.originX = fx.w * 0.5;
  fx.auto.originY = fx.h * 0.48;
  fx.auto.x = fx.auto.originX;
  fx.auto.y = fx.auto.originY;
  fx.auto.ready = true;
}

function fxResize() {
  if (!startFxCanvas) return;
  const rect = startFxCanvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (w < 2 || h < 2) return; // 起始页隐藏时量不到尺寸，先不动

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const same = w === fx.w && h === fx.h && fx.particles.length && fx.ctx;
  fx.w = w;
  fx.h = h;
  fx.dpr = dpr;
  startFxCanvas.width = Math.floor(w * dpr);
  startFxCanvas.height = Math.floor(h * dpr);
  fx.ctx = startFxCanvas.getContext('2d');
  fx.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  fx.colsGrid = Math.ceil(w / FX_CELL);
  fx.rowsGrid = Math.ceil(h / FX_CELL);

  if (!same) fxSeed();
}

// 胶囊就是一截「圆头描边」：lineCap=round 的两个端头是标准半圆，
// 比用路径拼圆角干净（之前用二次贝塞尔近似，端头看着发方）。
function fxDrawCapsule(x, y, len, thick, angle, c1, c2, alpha) {
  const ctx = fx.ctx;
  const half = len * 0.5;
  const r = thick * 0.5;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  if (len <= thick * 1.35) {
    // 够短就直接当圆点，别画成一小段线
    ctx.fillStyle = 'rgba(' + c1.r + ', ' + c1.g + ', ' + c1.b + ', ' + alpha + ')';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const grad = ctx.createLinearGradient(-half, 0, half, 0);
    grad.addColorStop(0, 'rgba(' + c1.r + ', ' + c1.g + ', ' + c1.b + ', ' + alpha + ')');
    grad.addColorStop(1, 'rgba(' + c2.r + ', ' + c2.g + ', ' + c2.b + ', ' + alpha + ')');
    ctx.strokeStyle = grad;
    ctx.lineWidth = thick;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-half + r, 0);
    ctx.lineTo(half - r, 0);
    ctx.stroke();
  }
  ctx.restore();
}

// 画质/帧率：物理按屏幕刷新率走（手感和原来一致），但画布最多 72fps 重绘一次。
// 144Hz 屏上等于把整屏 canvas 的重绘、以及卡片毛玻璃的重新取样直接砍掉一半，
// 悬停时的掉帧就是这么来的。
const FX_PAINT_MS = 1000 / 72;
let fxLastPaint = 0;
let fxPaintCount = 0;

function fxFrame(paint) {
  fx.time += 0.016;
  const time = fx.time;
  const slowTime = time * 0.033;
  const ctx = fx.ctx;
  if (!ctx) return;

  const now = performance.now();
  const R = fxUpdateRadius(now);
  const auto = fx.auto;
  const mouse = fx.mouse;
  const force = fx.force;

  // 鼠标静止够久 → 自动漫游（围着最后的位置慢慢晃）
  if (!auto.enabled && mouse.lastMoveTime > 0 && now - mouse.lastMoveTime > auto.idleDelay) {
    auto.enabled = true;
    auto.originX = mouse.smoothX > -1000 ? mouse.smoothX : fx.w * 0.5;
    auto.originY = mouse.smoothY > -1000 ? mouse.smoothY : fx.h * 0.5;
    auto.x = auto.originX;
    auto.y = auto.originY;
  }
  if (auto.enabled) {
    if (!auto.ready) {
      auto.originX = fx.w * 0.5;
      auto.originY = fx.h * 0.48;
      auto.x = auto.originX;
      auto.y = auto.originY;
      auto.ready = true;
    }
    const t = time * 0.042;
    auto.x += (auto.originX + Math.cos(t) * 50 - auto.x) * 0.02;
    auto.y += (auto.originY + Math.sin(t * 1.27) * 50 - auto.y) * 0.02;
    mouse.x = auto.x;
    mouse.y = auto.y;
    mouse.active = true;
  }

  ctx.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
  if (paint) ctx.clearRect(0, 0, fx.w, fx.h); // 不画的帧保留上一帧像素，不闪

  /* ---------- 空间网格重建（粒子互斥只看邻居格子） ---------- */
  if (fx.grid.length !== fx.colsGrid || (fx.colsGrid > 0 && fx.grid[0] && fx.grid[0].length !== fx.rowsGrid)) {
    fx.grid = Array.from({ length: fx.colsGrid }, () => Array.from({ length: fx.rowsGrid }, () => []));
  } else {
    for (let i = 0; i < fx.colsGrid; i += 1) {
      for (let j = 0; j < fx.rowsGrid; j += 1) fx.grid[i][j].length = 0;
    }
  }

  const particles = fx.particles;
  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i];
    if (p.lifeAlpha > 0.01 && p.currentAlpha > 0.01) {
      const gx = Math.max(0, Math.min(fx.colsGrid - 1, Math.floor(p.x / FX_CELL)));
      const gy = Math.max(0, Math.min(fx.rowsGrid - 1, Math.floor(p.y / FX_CELL)));
      fx.grid[gx][gy].push(p);
    }
  }

  /* ---------- 光标平滑（带速度预测，跟踪更紧） ---------- */
  if (mouse.active) {
    if (mouse.smoothX < -1000) {
      mouse.smoothX = mouse.x;
      mouse.smoothY = mouse.y;
    }
    const prevX = mouse.smoothX;
    const prevY = mouse.smoothY;
    mouse.smoothX += (mouse.x - mouse.smoothX) * 0.085 + mouse.vx * 0.35;
    mouse.smoothY += (mouse.y - mouse.smoothY) * 0.085 + mouse.vy * 0.35;
    mouse.vx = mouse.smoothX - prevX;
    mouse.vy = mouse.smoothY - prevY;
    mouse.speed = Math.hypot(mouse.vx, mouse.vy);

    // 力场中心在光标周围画一个小圆，环带因此是个活的形状，不是死圆
    const orbitT = time * 0.5;
    force.targetX = mouse.smoothX + Math.cos(orbitT * 1.3) * 50;
    force.targetY = mouse.smoothY + Math.sin(orbitT * 1.7) * 50;
    if (force.x < -1000) {
      force.x = force.targetX;
      force.y = force.targetY;
    } else {
      force.x += (force.targetX - force.x) * 0.05;
      force.y += (force.targetY - force.y) * 0.05;
    }
  } else {
    mouse.speed *= 0.9;
  }

  /* ---------- 逐粒子推进 ---------- */
  let near = 0;
  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i];

    const w = fxFieldDisplacement(p.homeX, p.homeY, slowTime);
    const flowAngle = Math.atan2(w.gy, w.gx);

    let targetX = p.homeX + w.ox;
    let targetY = p.homeY + w.oy;
    let targetLen = 1.4;
    let targetThick = 1.2 * p.sizeVariation;
    let targetAlpha = 0.15;
    let targetAngle = flowAngle;
    let targetVisibility = 0;

    if (mouse.active) {
      const dx = targetX - force.x;
      const dy = targetY - force.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const normDist = dist / R;
      const relAngle = Math.atan2(dy, dx);

      // 每颗粒子沿径向有一点自己的呼吸，边界不至于排得太整齐
      const radialDrift = Math.sin(time * 0.5 * p.driftSpeed + p.phase) * 12;
      targetX += (dx / dist) * radialDrift;
      targetY += (dy / dist) * radialDrift;

      targetVisibility = Math.max(0, Math.min(1, (R - dist + 50) / 100));

      if (dist < R + 120) {
        if (dist < R) near += 1;

        // 斥力：越近越强，把光标周围顶出一圈空腔
        const repel = Math.pow(1 - Math.min(1, normDist), 1.2) * 35;
        targetX += (dx / dist) * repel;
        targetY += (dy / dist) * repel;

        // 近处圆点、稍远拉成朝外的胶囊，形成那圈「辐射」观感
        const nearT = Math.max(0, Math.min(1, (0.55 - normDist) / 0.45));
        const roundness = nearT * nearT * (3 - 2 * nearT);
        const distScale = 1 + Math.max(0, 1 - normDist) * 1.5;
        const baseThick = 2.2 * distScale * p.sizeVariation;
        const roundThick = baseThick + roundness * 3;
        const centerFade = Math.max(0, Math.min(1, (normDist - 0.08) / 0.22));

        targetThick = (roundThick * roundness + baseThick * (1 - roundness)) * centerFade;
        targetLen = targetThick * (1 + (1 - roundness) * 1.44);
        targetAngle = relAngle + Math.PI;
        targetAlpha = (0.15 + Math.max(0, 1 - normDist) * 0.8) * centerFade;
      } else {
        targetVisibility = 0;
      }
    }

    p.lifeAlpha += (targetVisibility - p.lifeAlpha) * 0.04;

    let diffAngle = targetAngle - p.angle;
    while (diffAngle > Math.PI) diffAngle -= Math.PI * 2;
    while (diffAngle < -Math.PI) diffAngle += Math.PI * 2;

    // 转向大的粒子先缩一下，避免甩出一条长尾巴
    const shrink = 1 - Math.min(1, Math.abs(diffAngle) / 1.5) * 0.4;
    targetLen *= shrink;
    targetThick *= shrink;

    /* ---------- 邻居互斥，防止堆成一坨 ---------- */
    let repulseX = 0;
    let repulseY = 0;
    const gx = Math.max(0, Math.min(fx.colsGrid - 1, Math.floor(p.x / FX_CELL)));
    const gy = Math.max(0, Math.min(fx.rowsGrid - 1, Math.floor(p.y / FX_CELL)));
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        const nx = gx + ox;
        const ny = gy + oy;
        if (nx < 0 || nx >= fx.colsGrid || ny < 0 || ny >= fx.rowsGrid) continue;
        const cell = fx.grid[nx][ny];
        for (let k = 0; k < cell.length; k += 1) {
          const other = cell[k];
          if (p === other) continue;
          const dx2 = p.x - other.x;
          const dy2 = p.y - other.y;
          const d2 = dx2 * dx2 + dy2 * dy2;
          if (d2 > 0 && d2 < FX_MIN_DIST_SQ) {
            const d = Math.sqrt(d2);
            const f = Math.pow((FX_MIN_DIST - d) / FX_MIN_DIST, 1.6);
            repulseX += (dx2 / d) * f * FX_REPULSE_K;
            repulseY += (dy2 / d) * f * FX_REPULSE_K;
          }
        }
      }
    }
    const repMag = Math.hypot(repulseX, repulseY);
    if (repMag > FX_CFG.repulseMax) {
      repulseX = (repulseX / repMag) * FX_CFG.repulseMax;
      repulseY = (repulseY / repMag) * FX_CFG.repulseMax;
    }

    // 微湍流：每颗点有自己的小漂移，运动更像活的
    const turbX = Math.sin(time * 1.7 + p.phase * 3.1) * FX_CFG.turbulence;
    const turbY = Math.cos(time * 1.3 + p.phase * 2.3) * FX_CFG.turbulence;

    const ax = (targetX - p.x) * FX_CFG.springStiffness + repulseX + turbX;
    const ay = (targetY - p.y) * FX_CFG.springStiffness + repulseY + turbY;

    p.vx = (p.vx + ax) * FX_CFG.damping;
    p.vy = (p.vy + ay) * FX_CFG.damping;

    const spd = Math.hypot(p.vx, p.vy);
    if (spd > FX_CFG.maxSpeed) {
      p.vx = (p.vx / spd) * FX_CFG.maxSpeed;
      p.vy = (p.vy / spd) * FX_CFG.maxSpeed;
    }
    p.x += p.vx;
    p.y += p.vy;

    // 速度拉伸：跑得越快越扁长，并且逐步朝速度方向倒过去
    const spdNow = Math.hypot(p.vx, p.vy);
    if (spdNow > 1) {
      targetLen += Math.min(7, (spdNow - 1) * 1.7);
      targetThick *= 1 - Math.min(0.3, spdNow * 0.03);
      const velAngle = Math.atan2(p.vy, p.vx);
      let dA = velAngle - targetAngle;
      while (dA > Math.PI) dA -= Math.PI * 2;
      while (dA < -Math.PI) dA += Math.PI * 2;
      targetAngle += dA * Math.min(1, spdNow / FX_CFG.maxSpeed) * 0.55;
      diffAngle = targetAngle - p.angle;
      while (diffAngle > Math.PI) diffAngle -= Math.PI * 2;
      while (diffAngle < -Math.PI) diffAngle += Math.PI * 2;
    }

    p.currentLen += (targetLen - p.currentLen) * 0.06;
    p.currentThick += (targetThick - p.currentThick) * 0.06;
    p.currentAlpha += (targetAlpha - p.currentAlpha) * 0.06;

    // 角速度带惯性，转向才顺滑
    p.angularVel = p.angularVel * 0.78 + diffAngle * 0.11;
    p.angle += p.angularVel;

    const speedGlow = Math.min(0.2, spdNow * 0.035) * p.lifeAlpha;
    const finalAlpha = Math.min(1, p.currentAlpha * p.lifeAlpha + speedGlow);
    if (paint && finalAlpha > 0.15 && p.currentThick > 2) {
      const colors = fxParticleColors(p.homeX, p.homeY, time, p.colorSeed);
      fxDrawCapsule(p.x, p.y, p.currentLen, p.currentThick, p.angle, colors.c1, colors.c2, finalAlpha);
    }
  }

  fx.near = near;
  window.__startFxTicks += 1;
}

function fxLoop() {
  if (!fx.running) return;
  const now = performance.now();
  let paint = false;
  if (now - fxLastPaint >= FX_PAINT_MS) {
    fxLastPaint = now;
    paint = true;
    fxPaintCount += 1;
  }
  fxFrame(paint);
  fx.raf = window.requestAnimationFrame(fxLoop);
}

function fxStart(tries) {
  if (fxReduced) return;
  if (fx.running) return;
  if (document.hidden || startPage.classList.contains('hidden')) return;
  fxResize();

  // 刚把起始页显示出来时，样式可能还没生效、量到的尺寸是 0，
  // 这时别放弃，等下一帧再量（最多试 40 帧）。
  if (!fx.ctx || fx.w < 2 || fx.h < 2) {
    const n = tries || 0;
    if (n < 40) window.requestAnimationFrame(() => fxStart(n + 1));
    return;
  }

  fx.running = true;
  fxLoop();
}

function fxStop() {
  fx.running = false;
  if (fx.raf) {
    window.cancelAnimationFrame(fx.raf);
    fx.raf = 0;
  }
}

/* -------------------- 起始页效果二：点线网络（星座） -------------------- */

// 另一种观感：几十颗淡绿点在画面上慢慢漂，距离够近就在两点之间拉一条线，
// 鼠标靠近时把附近的点和线吸亮、并直接连到光标上。
// 配色是一层"蒙版"的浅绿：色相锁在薄荷绿一带，明度偏高、饱和度偏低，
// 画完再盖一层半透明浅绿（LK_VEIL），整层网络像隔着一片薄绿玻璃，不抢内容。

const LK_COLORS = [
  'rgb(102, 192, 157)',
  'rgb(124, 204, 170)',
  'rgb(146, 214, 183)',
  'rgb(168, 224, 196)',
  'rgb(190, 233, 209)',
  'rgb(134, 209, 194)',
  'rgb(157, 220, 178)'
];

// 深色主题：不用反色，直接给一层灰白（略带冷调）。黑底上白色最干净，
// 反色出来的粉紫在黑底上发脏、也容易和深色 UI 打架。
const LK_COLORS_DARK = [
  'rgb(206, 210, 214)',
  'rgb(216, 220, 224)',
  'rgb(226, 229, 233)',
  'rgb(236, 239, 242)',
  'rgb(246, 248, 250)',
  'rgb(197, 202, 209)',
  'rgb(231, 235, 240)'
];

// 蒙版层的颜色/浓度：只作用在已经画出的点线上（source-atop）。
// 浅色主题是一层薄绿"增亮"，深色主题反过来罩一层中性暗色，把白点压成灰白。
const LK_VEIL = 'rgba(226, 247, 235, 0.26)';
const LK_VEIL_DARK = 'rgba(17, 18, 21, 0.24)';

function lkPickColor(dark) {
  const list = dark ? LK_COLORS_DARK : LK_COLORS;
  return list[Math.floor(Math.random() * list.length)];
}

const LK_LINK = 132; // 两点之间超过这个距离就不连线
const LK_CURSOR = 126; // 光标连线 / 吸附半径：收小一圈，只有真的靠近才被牵过去
const LK_DAMP = 0.9935; // 每帧保留的速度比例（原来 0.985）：越接近 1 越滑，惯性越明显
const LK_MAX_SPD = 2.2; // 速度上限（原来 1.1）：留出被甩出去再滑回来的空间

const lk = {
  ctx: null,
  raf: 0,
  running: false,
  w: 0,
  h: 0,
  dpr: 1,
  dots: [],
  lastPaint: 0,
  paints: 0,
  time: 0,
  ticks: 0,
  links: 0
};

function lkSeed() {
  const area = fx.w * fx.h;
  const n = Math.max(46, Math.min(130, Math.round(area / 9200)));
  lk.dots = [];
  for (let i = 0; i < n; i += 1) {
    lk.dots.push({
      x: Math.random() * fx.w,
      y: Math.random() * fx.h,
      vx: (Math.random() - 0.5) * 0.34,
      vy: (Math.random() - 0.5) * 0.34,
      r: 1.3 + Math.random() * 1.4,
      c: lkPickColor(fx.dark),
      ph: Math.random() * Math.PI * 2
    });
  }
  lk.time = 0;
  lk.links = 0;
}

function lkResize() {
  if (!startFxCanvas) return;
  const rect = startFxCanvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (w < 2 || h < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const same = w === fx.w && h === fx.h && lk.dots.length && lk.ctx;
  fx.w = w;
  fx.h = h;
  fx.dpr = dpr;
  startFxCanvas.width = Math.floor(w * dpr);
  startFxCanvas.height = Math.floor(h * dpr);
  lk.ctx = startFxCanvas.getContext('2d');
  lk.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!same) lkSeed();
}

function lkFrame(paint) {
  const ctx = lk.ctx;
  if (!ctx) return;
  lk.time += 0.016;
  const t = lk.time;
  const w = fx.w;
  const h = fx.h;
  const dots = lk.dots;
  const mouse = fx.mouse;
  const mouseOn = mouse.active && !document.hidden;

  ctx.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
  if (paint) ctx.clearRect(0, 0, w, h);

  // 推进：慢漂 + 边界反弹 + 光标附近的吸附。
  // 关键改动是「惯性」：阻尼从 0.985 放到 0.9935、速度上限抬到 2.2，
  // 吸力用 (1-d/R)^2 平方衰减——靠近时被拽一把，离开半径后靠自己滑一段才停，
  // 而不是像之前那样一松手就被摩擦立刻按住。
  for (let i = 0; i < dots.length; i += 1) {
    const p = dots[i];
    if (mouseOn) {
      const dx = mouse.x - p.x;
      const dy = mouse.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < LK_CURSOR) {
        const k = 1 - d / LK_CURSOR;
        const pull = k * k * 0.16;
        p.vx += (dx / d) * pull;
        p.vy += (dy / d) * pull;
      }
    }
    p.vx *= LK_DAMP;
    p.vy *= LK_DAMP;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > LK_MAX_SPD) {
      p.vx = (p.vx / sp) * LK_MAX_SPD;
      p.vy = (p.vy / sp) * LK_MAX_SPD;
    }
    p.x += p.vx + Math.sin(t * 0.5 + p.ph) * 0.05;
    p.y += p.vy + Math.cos(t * 0.42 + p.ph) * 0.05;

    if (p.x < p.r) {
      p.x = p.r;
      p.vx = Math.abs(p.vx) * 0.9;
    } else if (p.x > w - p.r) {
      p.x = w - p.r;
      p.vx = -Math.abs(p.vx) * 0.9;
    }
    if (p.y < p.r) {
      p.y = p.r;
      p.vy = Math.abs(p.vy) * 0.9;
    } else if (p.y > h - p.r) {
      p.y = h - p.r;
      p.vy = -Math.abs(p.vy) * 0.9;
    }
  }

  // 不绘制的帧到这儿就收工：点已经动过了，下一帧接着画
  if (!paint) {
    lk.ticks += 1;
    return;
  }

  // 连线：只画够近的两点，越近越实
  let links = 0;
  ctx.lineWidth = 1;
  for (let i = 0; i < dots.length; i += 1) {
    const a = dots[i];
    for (let j = i + 1; j < dots.length; j += 1) {
      const b = dots[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > LK_LINK * LK_LINK) continue;
      const d = Math.sqrt(d2);
      const k = 1 - d / LK_LINK;
      ctx.globalAlpha = k * k * 0.8;
      ctx.strokeStyle = a.c;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      links += 1;
    }

    // 再连到光标：靠近的点会被"牵"出一条短线
    if (mouseOn) {
      const mdx = a.x - mouse.x;
      const mdy = a.y - mouse.y;
      const md = Math.hypot(mdx, mdy);
      if (md < LK_CURSOR) {
        const k = 1 - md / LK_CURSOR;
        ctx.globalAlpha = k * k * 0.85;
        ctx.strokeStyle = a.c;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.stroke();
        links += 1;
      }
    }
  }

  // 点画在最上面
  ctx.globalAlpha = 1;
  for (let i = 0; i < dots.length; i += 1) {
    const p = dots[i];
    const near = mouseOn && Math.hypot(p.x - mouse.x, p.y - mouse.y) < LK_CURSOR;
    ctx.globalAlpha = near ? 1 : 0.8;
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 蒙版：只在已画出的点线范围内叠一层半透明浅绿（source-atop 不会碰到空白背景），
  // 把七种绿统一压成一片雾感薄荷，像整体盖了张薄纱
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = fx.dark ? LK_VEIL_DARK : LK_VEIL;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  lk.links = links;
  lk.ticks += 1;
}

function lkLoop() {
  if (!lk.running) return;
  const now = performance.now();
  let paint = false;
  if (now - lk.lastPaint >= FX_PAINT_MS) {
    lk.lastPaint = now;
    paint = true;
    lk.paints += 1;
  }
  lkFrame(paint);
  lk.raf = window.requestAnimationFrame(lkLoop);
}

function lkStart(tries) {
  if (fxReduced) return;
  if (lk.running) return;
  if (document.hidden || startPage.classList.contains('hidden')) return;
  lkResize();
  if (!lk.ctx || fx.w < 2 || fx.h < 2) {
    const n = tries || 0;
    if (n < 40) window.requestAnimationFrame(() => lkStart(n + 1));
    return;
  }
  lk.running = true;
  lkLoop();
}

function lkStop() {
  lk.running = false;
  if (lk.raf) {
    window.cancelAnimationFrame(lk.raf);
    lk.raf = 0;
  }
}

/* -------------------- 留影卡片：鼠标滑过留下照片 --------------------
   做法参照 trae 社区首页的鼠标留影：
   - 光标移动距离超过阈值就在落点生成一张照片卡片
   - 卡片自己走「弹入 → 停一会儿 → 淡出下坠 → 销毁」
   - 同屏最多几张，多了就顶掉最早的
   图片来自图库（内置 10 张 + 用户自己传的），随机抽已启用的。 */

const CARD_W = 168;
const CARD_H = 126;
// 和 styles.css 里 .trail-card.out 的 animation-duration 对齐（0.18s）
const CARD_OUT_MS = 180;

const CARDS = {
  urls: [],
  alive: [],
  spawned: 0,
  lastPick: -1,
  lastX: null,
  lastY: null,
  cfg: {
    spacing: 92,
    life: 500, // 松手后最老那张停留 0.5s 再开始淡出
    exitGap: 205, // 相邻两张错开 205ms，逐张消失的感觉更明显
    max: 5 // 5 张全部走完：500 + 4×205 + 180 = 1500ms
  }
};

function cardsSetImages(urls) {
  CARDS.urls = Array.isArray(urls) ? urls.filter((u) => typeof u === 'string' && u) : [];
  if (CARDS.lastPick >= CARDS.urls.length) CARDS.lastPick = -1;
  updateFxCardsDesc();
}

function updateFxCardsDesc() {
  const n = CARDS.urls.length;
  const text = n
    ? '已启用 ' + n + ' 张（至少 1 张，最多 20 张）'
    : '还没有可用的图片，去「选择图片」里勾几张';
  if (fxCardsDesc) fxCardsDesc.textContent = text;
  if (qsFxCardsDesc) qsFxCardsDesc.textContent = text;
}

function cardsPickSrc() {
  const n = CARDS.urls.length;
  if (!n) return '';
  if (n === 1) return CARDS.urls[0];
  let i = Math.floor(Math.random() * n);
  // 别连着出同一张，看着像卡住了
  if (i === CARDS.lastPick) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
  CARDS.lastPick = i;
  return CARDS.urls[i];
}

// 入场/出场都交给 CSS 动画：rAF 在窗口被遮挡时会整个停掉，
// 纯 JS 逐帧驱动的话卡片会一直停在 opacity:0 上看不见。
function cardsSpawn(cx, cy) {
  if (!fxTrail || fxReduced) return null;
  const src = cardsPickSrc();
  if (!src) return null;
  const rect = fxTrail.getBoundingClientRect();
  const x = cx - rect.left;
  const y = cy - rect.top;
  if (x < -40 || y < -40 || x > rect.width + 40 || y > rect.height + 40) return null;

  while (CARDS.alive.length >= CARDS.cfg.max) cardsRemove(CARDS.alive[0]);

  const el = document.createElement('div');
  el.className = 'trail-card';
  const inner = document.createElement('div');
  inner.className = 'trail-card-inner';
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.draggable = false;
  inner.appendChild(img);
  el.appendChild(inner);

  const tilt = Math.random() * 18 - 9;
  const start = tilt + (Math.random() > 0.5 ? 5 : -5);
  const left = x - CARD_W / 2 - (Math.random() - 0.5) * 16;
  const top = y - CARD_H / 2 - (Math.random() - 0.5) * 12;

  // 位置和角度走 CSS 变量，动画里的关键帧直接复用
  el.style.setProperty('--tx', left.toFixed(1) + 'px');
  el.style.setProperty('--ty', top.toFixed(1) + 'px');
  el.style.setProperty('--r0', start.toFixed(2) + 'deg');
  el.style.setProperty('--r1', tilt.toFixed(2) + 'deg');

  const entry = { el, timers: [] };
  CARDS.alive.push(entry);
  CARDS.spawned += 1;
  fxTrail.appendChild(el);

  // 每次新卡进来都重新排一次：从最新一张算起，越老的越早走。
  // 关键点：exitAt 永远锚定「现在」，不累积。连续划动时老卡被上限顶掉，
  // 剩下的卡也只是重新排队；不会出现寿命越堆越长、最后撞到上限又一起消失。
  cardsScheduleExits();
  return entry;
}

// 让还活着的卡片一张接一张地淡出。
// 硬约束：最后一张从「松手」算起 1.5s 内必须彻底消失。
// 5 张最多错开 4×205=820ms，加 0.5s 停留 + 180ms 淡出 = 1500ms，正好卡在线上。
// 注意淡出中的卡不能再被重排：否则 out 动画会被重置成「没消失」的样子。
function cardsScheduleExits() {
  const now = performance.now();
  const n = CARDS.alive.length;
  for (let i = 0; i < n; i += 1) {
    const entry = CARDS.alive[i];
    if (entry.fading) continue;
    // i=0 是最老的一张 → 它先走；i=n-1 是刚生成的那张 → 最后走
    const fadeAt = CARDS.cfg.life + i * CARDS.cfg.exitGap;
    (entry.timers || []).forEach((t) => window.clearTimeout(t));
    entry.timers = [];
    entry.fadeAt = fadeAt;
    entry.totalLife = Math.round(fadeAt + CARD_OUT_MS);
    entry.timers.push(
      window.setTimeout(() => {
        entry.fading = true;
        entry.el.classList.add('out');
      }, fadeAt)
    );
    entry.timers.push(window.setTimeout(() => cardsRemove(entry), fadeAt + CARD_OUT_MS));
  }
}

function cardsRemove(entry) {
  if (!entry) return;
  const i = CARDS.alive.indexOf(entry);
  if (i >= 0) CARDS.alive.splice(i, 1);
  (entry.timers || []).forEach((t) => window.clearTimeout(t));
  entry.timers = [];
  if (entry.el && entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
}

function cardsClear() {
  while (CARDS.alive.length) cardsRemove(CARDS.alive[0]);
  CARDS.spawned = 0;
  CARDS.lastX = null;
  CARDS.lastY = null;
}

function cardsMove(cx, cy) {
  if (startFxMode !== 'cards' || !CARDS.urls.length) return;
  if (CARDS.lastX === null || CARDS.lastY === null) {
    CARDS.lastX = cx;
    CARDS.lastY = cy;
    cardsSpawn(cx, cy);
    return;
  }
  const dx = cx - CARDS.lastX;
  const dy = cy - CARDS.lastY;
  if (Math.sqrt(dx * dx + dy * dy) >= CARDS.cfg.spacing) {
    CARDS.lastX = cx;
    CARDS.lastY = cy;
    cardsSpawn(cx, cy);
  }
}

async function loadFxCards() {
  try {
    const res = await api.fxcards.active();
    cardsSetImages(res && res.ok ? res.urls : []);
  } catch (err) {
    cardsSetImages([]);
  }
}

/* -------------------- 图片图库面板（挑哪些图会出现在轨迹里） -------------------- */

let fxcCatalog = null;
let fxcSel = [];

function fxcSay(text, warn) {
  if (!fxcMsg) return;
  fxcMsg.textContent = text || '';
  fxcMsg.classList.toggle('warn', !!warn);
}

function fxcShake(id) {
  const tile = fxcGrid && fxcGrid.querySelector('.fxc-tile[data-id="' + id + '"]');
  if (!tile) return;
  tile.classList.remove('shake');
  void tile.offsetWidth;
  tile.classList.add('shake');
}

function renderFxPicker() {
  if (!fxcGrid || !fxcCatalog) return;
  const enabled = new Set(fxcSel);
  const all = fxcCatalog.builtin.concat(fxcCatalog.uploads);
  fxcGrid.innerHTML = '';

  if (!all.length) {
    const empty = document.createElement('div');
    empty.className = 'fxc-empty';
    empty.textContent = '图库里一张图片都没有了，点「恢复默认」拿回内置的 10 张。';
    fxcGrid.appendChild(empty);
  }

  all.forEach((item) => {
    const on = enabled.has(item.id);
    const tile = document.createElement('div');
    tile.className = 'fxc-tile ' + (on ? 'on' : 'off');
    tile.dataset.id = item.id;
    tile.title = (on ? '点击取消：' : '点击启用：') + item.name;

    const img = document.createElement('img');
    img.src = item.url;
    img.alt = item.name;
    img.draggable = false;
    tile.appendChild(img);

    const check = document.createElement('div');
    check.className = 'fxc-check';
    check.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
    tile.appendChild(check);

    if (item.kind === 'upload') {
      const del = document.createElement('button');
      del.className = 'fxc-del';
      del.type = 'button';
      del.title = '删除这张自己上传的图片';
      del.dataset.del = item.id;
      del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      tile.appendChild(del);

      const tag = document.createElement('span');
      tag.className = 'fxc-tag';
      tag.textContent = '我的';
      tile.appendChild(tag);
    }

    fxcGrid.appendChild(tile);
  });

  const max = (fxcCatalog.limits && fxcCatalog.limits.max) || 20;
  fxcCount.textContent = '已启用 ' + fxcSel.length + '/' + max;
  fxcCount.classList.toggle('full', fxcSel.length >= max);
}

async function loadFxCatalog() {
  try {
    const cat = await api.fxcards.get();
    if (!cat || !cat.ok) throw new Error('read');
    fxcCatalog = cat;
    fxcSel = cat.enabled.slice();
    renderFxPicker();
  } catch (err) {
    fxcSay('读取图库失败：' + err.message, true);
  }
}

// 把当前勾选结果同步给主进程，并立刻换掉起始页在用的图
async function fxcPersist() {
  try {
    const res = await api.fxcards.setEnabled(fxcSel);
    if (!res || !res.ok) {
      if (res && res.error === 'min') fxcSay('至少要保留 1 张图片', true);
      else if (res && res.error === 'max') fxcSay('最多只能启用 20 张图片', true);
      else fxcSay('保存失败，请重试', true);
      await loadFxCatalog();
      return;
    }
    fxcCatalog = res;
    fxcSel = res.enabled.slice();
    renderFxPicker();
    applyFxFromCatalog();
    fxcSay('');
  } catch (err) {
    fxcSay('保存失败：' + err.message, true);
  }
}

function applyFxFromCatalog() {
  if (!fxcCatalog) return;
  const map = new Map();
  fxcCatalog.builtin.concat(fxcCatalog.uploads).forEach((a) => map.set(a.id, a.url));
  cardsSetImages(fxcSel.map((id) => map.get(id)).filter(Boolean));
}

async function fxcToggle(id) {
  const i = fxcSel.indexOf(id);
  if (i >= 0) {
    if (fxcSel.length <= 1) {
      fxcSay('至少要保留 1 张图片', true);
      fxcShake(id);
      return;
    }
    fxcSel.splice(i, 1);
  } else {
    if (fxcSel.length >= ((fxcCatalog.limits && fxcCatalog.limits.max) || 20)) {
      fxcSay('最多只能启用 20 张图片，先取消几张', true);
      fxcShake(id);
      return;
    }
    fxcSel.push(id);
  }
  await fxcPersist();
}

async function openFxPicker() {
  if (!fxCardsPanel) return;
  fxCardsPanel.classList.remove('hidden');
  fxcSay('正在读取图库…');
  await loadFxCatalog();
  fxcSay('');
}

function closeFxPicker() {
  if (!fxCardsPanel) return;
  fxCardsPanel.classList.add('hidden');
  fxcSay('');
}

if (fxcGrid) {
  fxcGrid.addEventListener('click', (e) => {
    const target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    const del = target.closest('.fxc-del');
    if (del) {
      e.stopPropagation();
      const id = del.dataset.del;
      const item = fxcCatalog && fxcCatalog.uploads.find((u) => u.id === id);
      askConfirm({
        title: '删除这张图片？',
        desc:
          '会把它从本机图库里删掉，之后想用只能重新上传。' +
          (item ? '（' + item.name + '）' : ''),
        confirmText: '删除',
        onConfirm: async () => {
          const res = await api.fxcards.remove(id);
          if (!res || !res.ok) {
            fxcSay('删除失败', true);
            return;
          }
          fxcCatalog = res;
          fxcSel = res.enabled.slice();
          renderFxPicker();
          applyFxFromCatalog();
          fxcSay('已删除 1 张图片');
        }
      });
      return;
    }
    const tile = target.closest('.fxc-tile');
    if (tile && tile.dataset.id) fxcToggle(tile.dataset.id);
  });
}

if (fxCardsOpen) fxCardsOpen.addEventListener('click', openFxPicker);
if (qsFxCardsOpen) qsFxCardsOpen.addEventListener('click', openFxPicker);
if (fxcClose) fxcClose.addEventListener('click', closeFxPicker);
if (fxcDone) fxcDone.addEventListener('click', closeFxPicker);
if (fxCardsPanel) {
  fxCardsPanel.addEventListener('click', (e) => {
    if (e.target === fxCardsPanel) closeFxPicker();
  });
}

if (fxcUpload) {
  fxcUpload.addEventListener('click', async () => {
    fxcSay('正在添加…');
    try {
      const res = await api.fxcards.import();
      if (!res || !res.ok) {
        if (res && res.error === 'canceled') fxcSay('');
        else fxcSay('添加失败，请重试', true);
        return;
      }
      fxcCatalog = res;
      fxcSel = res.enabled.slice();
      renderFxPicker();
      applyFxFromCatalog();
      const skipped = res.skipped || [];
      if (res.added) {
        fxcSay(
          '已添加 ' + res.added + ' 张' +
            (skipped.length ? '，跳过 ' + skipped.length + ' 张（太大或格式不支持）' : '')
        );
      } else if (skipped.length) {
        fxcSay('没有可添加的图片：' + skipped.map((s) => s.name).join('、').slice(0, 80), true);
      } else {
        fxcSay('');
      }
    } catch (err) {
      fxcSay('添加失败：' + err.message, true);
    }
  });
}

if (fxcReset) {
  fxcReset.addEventListener('click', () => {
    askConfirm({
      title: '恢复默认图片？',
      desc: '会删掉你上传的所有图片，只留下内置的 10 张，并全部启用。',
      confirmText: '恢复',
      onConfirm: async () => {
        const res = await api.fxcards.reset();
        if (!res || !res.ok) {
          fxcSay('恢复失败', true);
          return;
        }
        fxcCatalog = res;
        fxcSel = res.enabled.slice();
        renderFxPicker();
        applyFxFromCatalog();
        fxcSay('已恢复默认');
      }
    });
  });
}

/* -------------------- 起始页自定义背景 --------------------
   用户上传的图片 / GIF / 视频复制到 userData/backgrounds，
   只有主动删除才会消失；同一时间最多启用一个。
   默认与粒子效果互斥，用户在设置里打开「同时显示」才允许叠加。 */

let bgCatalog = null; // { uploads: [...], enabled }
let bgActive = null; // { id, name, kind, url } | null
let bgMedia = null; // <video> 元素，用来在页面隐藏时暂停
let settingsLoaded = false;

function bgSay(text, warn) {
  if (!bgMsg) return;
  bgMsg.textContent = text || '';
  bgMsg.classList.toggle('warn', !!warn);
}

function bgSyncMedia() {
  if (!bgMedia || !bgMedia.play) return;
  const visible = !document.hidden && !startPage.classList.contains('hidden');
  if (visible && !fxReduced) {
    const p = bgMedia.play();
    if (p && p.catch) p.catch(() => {});
  } else if (!bgMedia.paused) {
    bgMedia.pause();
  }
}

function applyStartBackground(item) {
  bgActive = item || null;
  if (!startBg) return;
  if (bgMedia && bgMedia.pause) {
    try {
      bgMedia.pause();
    } catch (err) {
      /* ignore */
    }
  }
  bgMedia = null;
  startBg.innerHTML = '';
  if (!item) {
    startBg.classList.add('hidden');
    return;
  }
  startBg.classList.remove('hidden');
  if (item.kind === 'video') {
    const video = document.createElement('video');
    video.className = 'start-bg-media';
    video.src = item.url;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.autoplay = !fxReduced;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    startBg.appendChild(video);
    bgMedia = video;
    bgSyncMedia();
  } else {
    const img = document.createElement('img');
    img.className = 'start-bg-media';
    img.src = item.url;
    img.alt = '';
    img.draggable = false;
    startBg.appendChild(img);
  }
}

function updateBgDesc() {
  if (bgDesc) {
    if (bgActive) {
      bgDesc.textContent =
        '当前背景：' + bgActive.name + (bgActive.kind === 'video' ? '（视频）' : '') +
        '。文件保存在本机，只有你删除才会移除。';
    } else {
      bgDesc.textContent =
        '未启用背景。支持图片、GIF 动图和视频；上传后一直保存在本机，只有你删除才会移除。';
    }
  }
  if (qsBgDesc) {
    qsBgDesc.textContent = bgActive
      ? '当前背景：' + bgActive.name + (bgActive.kind === 'video' ? '（视频）' : '')
      : '未启用背景。支持图片、GIF 动图和视频，仅保存在本机。';
  }
  if (bgCount) bgCount.textContent = bgActive ? '已启用 1 个' : '未启用';
}

function bgCatalogSet(res) {
  if (!res || !res.ok) return false;
  bgCatalog = res;
  const item = (res.uploads || []).find((u) => u.id === res.enabled) || null;
  applyStartBackground(item);
  updateBgDesc();
  return true;
}

function renderBgPicker() {
  if (!bgGrid || !bgCatalog) return;
  const uploads = bgCatalog.uploads || [];
  const enabled = bgCatalog.enabled || null;
  bgGrid.innerHTML = '';

  // 「不使用背景」永远排第一个
  const noneTile = document.createElement('div');
  noneTile.className = 'fxc-tile none-tile ' + (enabled ? 'off' : 'on');
  noneTile.dataset.id = '';
  noneTile.title = '不使用背景';
  const noneLabel = document.createElement('span');
  noneLabel.textContent = '不使用背景';
  noneTile.appendChild(noneLabel);
  const noneCheck = document.createElement('div');
  noneCheck.className = 'fxc-check';
  noneCheck.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
  noneTile.appendChild(noneCheck);
  bgGrid.appendChild(noneTile);

  if (!uploads.length) {
    const empty = document.createElement('div');
    empty.className = 'fxc-empty';
    empty.textContent = '还没有背景。点「上传图片 / 视频」选一张图片、GIF 或一段视频。';
    bgGrid.appendChild(empty);
  }

  uploads.forEach((item) => {
    const on = item.id === enabled;
    const tile = document.createElement('div');
    tile.className = 'fxc-tile ' + (on ? 'on' : 'off');
    tile.dataset.id = item.id;
    tile.title = (on ? '当前使用：' : '点击启用：') + item.name;

    if (item.kind === 'video') {
      const video = document.createElement('video');
      video.src = item.url;
      video.muted = true;
      video.preload = 'metadata';
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      tile.appendChild(video);
    } else {
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.name;
      img.draggable = false;
      tile.appendChild(img);
    }

    const check = document.createElement('div');
    check.className = 'fxc-check';
    check.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
    tile.appendChild(check);

    const tag = document.createElement('span');
    tag.className = 'fxc-tag';
    tag.textContent = item.kind === 'video' ? '视频' : '图片';
    tile.appendChild(tag);

    const del = document.createElement('button');
    del.className = 'fxc-del';
    del.type = 'button';
    del.title = '删除这个背景文件';
    del.dataset.del = item.id;
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    tile.appendChild(del);

    bgGrid.appendChild(tile);
  });
}

async function loadBgCatalog() {
  try {
    const cat = await api.backgrounds.get();
    if (!cat || !cat.ok) throw new Error('read');
    bgCatalog = cat;
    renderBgPicker();
  } catch (err) {
    bgSay('读取背景库失败：' + err.message, true);
  }
}

async function loadBackgroundState() {
  try {
    const res = await api.backgrounds.active();
    const item = res && res.ok ? res.item : null;
    applyStartBackground(item);
    updateBgDesc();
    // 老配置 / 手改文件可能让「背景 + 粒子」同时存在，按默认规则关掉背景
    if (settingsLoaded && item && !settingsValues.bgAllowBoth && normStartFx(settingsValues.startFx) !== 'none') {
      const cleared = await api.backgrounds.setEnabled(null);
      if (cleared && cleared.ok) bgCatalogSet(cleared);
    }
  } catch (err) {
    applyStartBackground(null);
    updateBgDesc();
  }
}

// 选了粒子效果时调用：默认不允许叠加，把背景关掉
async function disableBackgroundForFx() {
  if (!bgActive || settingsValues.bgAllowBoth) return false;
  try {
    const res = await api.backgrounds.setEnabled(null);
    if (!res || !res.ok) return false;
    bgCatalogSet(res);
    renderBgPicker();
    return true;
  } catch (err) {
    return false;
  }
}

// 启用背景后：默认不允许叠加，把粒子效果切到「无」
async function disableFxForBackground() {
  if (!bgActive || settingsValues.bgAllowBoth) return;
  if (normStartFx(settingsValues.startFx) === 'none') return;
  applyStartFxMode('none', true);
  syncFxButtons('none');
  try {
    const values = await api.settings.set({ startFx: 'none' });
    syncSwitches(values);
    toast('已关闭粒子效果：背景与粒子默认不同时开启');
  } catch (err) {
    toast('设置保存失败：' + err.message);
  }
}

async function bgPick(id) {
  try {
    const res = await api.backgrounds.setEnabled(id || null);
    if (!res || !res.ok) {
      bgSay('保存失败，请重试', true);
      return;
    }
    bgCatalogSet(res);
    renderBgPicker();
    bgSay(id ? '已启用背景' : '已关闭背景');
    if (id) await disableFxForBackground();
  } catch (err) {
    bgSay('保存失败：' + err.message, true);
  }
}

async function setBgBothAllowed(allow) {
  try {
    const values = await api.settings.set({ bgAllowBoth: !!allow });
    syncSwitches(values);
    // 关掉「同时显示」时如果两者都在，按默认规则保留粒子、关掉背景
    if (!allow && bgActive && normStartFx(settingsValues.startFx) !== 'none') {
      const res = await api.backgrounds.setEnabled(null);
      if (res && res.ok) {
        bgCatalogSet(res);
        renderBgPicker();
      }
      toast('已关闭背景：背景与粒子默认不同时开启');
      return;
    }
    toast('同时显示背景和粒子效果：' + (allow ? '已开启' : '已关闭'));
  } catch (err) {
    toast('设置保存失败：' + err.message);
    syncSwitches(settingsValues);
  }
}

async function openBgPicker() {
  if (!bgPanel) return;
  bgPanel.classList.remove('hidden');
  bgSay('正在读取…');
  await loadBgCatalog();
  await loadBackgroundState();
  bgSay('');
}

function closeBgPicker() {
  if (!bgPanel) return;
  bgPanel.classList.add('hidden');
  bgSay('');
}

if (bgGrid) {
  bgGrid.addEventListener('click', (e) => {
    const target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    const del = target.closest('.fxc-del');
    if (del) {
      e.stopPropagation();
      const id = del.dataset.del;
      const item = bgCatalog && (bgCatalog.uploads || []).find((u) => u.id === id);
      askConfirm({
        title: '删除这个背景文件？',
        desc:
          '会把这个文件从本机删掉，之后想用只能重新上传。' +
          (item ? '（' + item.name + '）' : ''),
        confirmText: '删除',
        onConfirm: async () => {
          const res = await api.backgrounds.remove(id);
          if (!res || !res.ok) {
            bgSay('删除失败', true);
            return;
          }
          bgCatalogSet(res);
          renderBgPicker();
          bgSay('已删除 1 个背景文件');
        }
      });
      return;
    }
    const tile = target.closest('.fxc-tile');
    if (!tile) return;
    bgPick(tile.dataset.id || null);
  });
}

if (bgOpen) bgOpen.addEventListener('click', openBgPicker);
if (qsBgOpen) qsBgOpen.addEventListener('click', openBgPicker);
if (bgClose) bgClose.addEventListener('click', closeBgPicker);
if (bgDone) bgDone.addEventListener('click', closeBgPicker);
if (bgPanel) {
  bgPanel.addEventListener('click', (e) => {
    if (e.target === bgPanel) closeBgPicker();
  });
}

if (bgUpload) {
  bgUpload.addEventListener('click', async () => {
    bgSay('正在添加…');
    try {
      const res = await api.backgrounds.import();
      if (!res || !res.ok) {
        if (res && res.error === 'canceled') bgSay('');
        else bgSay('添加失败，请重试', true);
        return;
      }
      bgCatalogSet(res);
      renderBgPicker();
      const skipped = res.skipped || [];
      if (res.added) {
        bgSay(
          '已添加 ' + res.added + ' 个' +
            (skipped.length ? '，跳过 ' + skipped.length + ' 个（太大或格式不支持）' : '')
        );
        await disableFxForBackground();
      } else if (skipped.length) {
        bgSay('没有可添加的文件：' + skipped.map((s) => s.name).join('、').slice(0, 80), true);
      } else {
        bgSay('');
      }
    } catch (err) {
      bgSay('添加失败：' + err.message, true);
    }
  });
}

if (bgReset) {
  bgReset.addEventListener('click', () => {
    askConfirm({
      title: '删除全部背景？',
      desc: '会删掉你上传的所有背景文件，之后想用只能重新上传。此操作无法撤销。',
      confirmText: '全部删除',
      onConfirm: async () => {
        const res = await api.backgrounds.reset();
        if (!res || !res.ok) {
          bgSay('删除失败', true);
          return;
        }
        bgCatalogSet(res);
        renderBgPicker();
        bgSay('已删除全部背景');
      }
    });
  });
}

// 自测 / 排查用
window.__bgReload = loadBackgroundState;
window.__bgState = () => ({
  active: bgActive ? { id: bgActive.id, name: bgActive.name, kind: bgActive.kind } : null,
  video: !!bgMedia,
  paused: !!(bgMedia && bgMedia.paused),
  allowBoth: !!settingsValues.bgAllowBoth,
  startFx: startFxMode
});

/* -------------------- 两种效果的切换 + 统一初始化 -------------------- */

let startFxMode = 'dino'; // field = 力场胶囊；links = 点线网络；cards = 留影卡片；dino = 恐龙闯关；none = 不显示
let dinoGameControl = null;

// 只认这五种，写别的（含 undefined）一律回落力场
function normStartFx(m) {
  return m === 'links' || m === 'cards' || m === 'dino' || m === 'none' ? m : 'field';
}

function startFxState() {
  if (startFxMode === 'dino') {
    const ds = typeof window.__dinoState === 'function' ? window.__dinoState() : {};
    return {
      mode: 'dino',
      ticks: ds.dist || 0,
      paints: 0,
      running: !!ds.raf,
      fxRunning: fx.running,
      lkRunning: lk.running,
      cardsAlive: CARDS.alive.length,
      dots: 0,
      links: 0,
      dark: fx.dark,
      size: (ds.gameW || 0) + 'x' + (ds.gameH || 0)
    };
  }
  if (startFxMode === 'none') {
    return {
      mode: 'none',
      ticks: 0,
      paints: 0,
      running: false,
      dark: fx.dark,
      dots: 0,
      size: fx.w + 'x' + fx.h
    };
  }
  if (startFxMode === 'cards') {
    return {
      mode: 'cards',
      ticks: CARDS.spawned,
      paints: CARDS.spawned,
      running: CARDS.alive.length > 0,
      spawned: CARDS.spawned,
      alive: CARDS.alive.length,
      enabled: CARDS.urls.length,
      hasPointer: CARDS.lastX !== null,
      dark: fx.dark,
      size: fx.w + 'x' + fx.h
    };
  }
  if (startFxMode === 'links') {
    return {
      mode: 'links',
      ticks: lk.ticks,
      running: lk.running,
      hasPointer: fx.mouse.active,
      mx: Math.round(fx.mouse.x),
      my: Math.round(fx.mouse.y),
      dots: lk.dots.length,
      links: lk.links,
      dark: fx.dark,
      paints: lk.paints,
      size: fx.w + 'x' + fx.h
    };
  }
  return {
    mode: 'field',
    ticks: window.__startFxTicks,
    dark: fx.dark,
    paints: fxPaintCount,
    running: fx.running,
    hasPointer: fx.mouse.active,
    mx: Math.round(fx.mouse.x),
    my: Math.round(fx.mouse.y),
    dots: fx.particles.length,
    near: fx.near,
    paintMs: FX_PAINT_MS,
    size: fx.w + 'x' + fx.h,
    docHidden: document.hidden,
    pageHidden: startPage.classList.contains('hidden'),
    hasCtx: !!fx.ctx
  };
}

// 把画布彻底擦掉：停掉循环后最后一帧会留在上面，切「无」时必须抹掉
function fxClearCanvas() {
  if (!startFxCanvas) return;
  const ctx = fx.ctx || startFxCanvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, startFxCanvas.width, startFxCanvas.height);
}

// 切效果：先把另一套停掉，避免两层画布互相擦除
function applyStartFxMode(mode, silent) {
  const next = normStartFx(mode);
  const changed = next !== startFxMode;
  if (changed && fx.running) fxStop();
  if (changed && lk.running) lkStop();
  // 留影卡片是 DOM，切走时得把现有的都清掉，否则会留在页面上
  if (changed && CARDS.alive.length) cardsClear();
  startFxMode = next;
  if (dinoGameControl) dinoGameControl.setActive(next === 'dino');

  if (next === 'none') {
    fxStop();
    lkStop();
    cardsClear();
    fxClearCanvas();
    if (!silent) syncFxButtons();
    return;
  }

  if (next === 'dino') {
    fxStop();
    lkStop();
    cardsClear();
    fxClearCanvas();
    if (!silent) syncFxButtons();
    return;
  }

  if (next === 'cards') {
    fxStop();
    lkStop();
    fxClearCanvas();
    if (startPage.classList.contains('hidden') || document.hidden) {
      if (!silent) syncFxButtons();
      return;
    }
    CARDS.lastX = null;
    CARDS.lastY = null;
    if (!CARDS.urls.length) loadFxCards();
    if (!silent) syncFxButtons();
    return;
  }

  if (startPage.classList.contains('hidden') || document.hidden) {
    if (!silent) syncFxButtons();
    return;
  }
  if (next === 'links') {
    fxStop();
    lkStart();
  } else {
    lkStop();
    fxStart();
  }
  if (!silent) syncFxButtons();
}

/* ------------------------------ 主题（白 / 黑 / 跟随系统） ------------------------------ */

let themePref = 'light';

function systemPrefersDark() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch (err) {
    return false;
  }
}

// 主题一换，粒子要跟着换色：力场是按帧算颜色的（读 fx.dark 就够），
// 点线网络的颜色是撒点时就定死的，得把现有点重染一遍，位置不动。
function applyStartFxTheme(dark) {
  fx.dark = !!dark;
  if (lk.dots.length) {
    for (let i = 0; i < lk.dots.length; i += 1) lk.dots[i].c = lkPickColor(fx.dark);
  }
  // 动效被系统关掉时没有循环，手动补一帧，否则要等到下次切页面才变色
  if (fxReduced && (startFxMode === 'links' || startFxMode === 'field')) {
    if (startFxMode === 'links' && lk.ctx && fx.w > 2) lkFrame(true);
    else if (startFxMode === 'field' && fx.ctx && fx.w > 2) fxFrame(true);
  }
  if (dinoGameControl && startFxMode === 'dino') dinoGameControl.refresh();
}

function applyTheme(pref, silent) {
  themePref = pref === 'dark' ? 'dark' : pref === 'system' ? 'system' : 'light';
  const dark = themePref === 'dark' || (themePref === 'system' && systemPrefersDark());
  document.body.classList.toggle('theme-dark', dark);
  try {
    localStorage.setItem('gg-theme', dark ? 'dark' : 'light');
  } catch (err) {
    /* 隐私模式下写不了也无所谓 */
  }
  syncThemeButtons(themePref);
  // 只在明暗真的变了才重染粒子，改别的设置不该让点线网络重新随机配色
  if (fx.dark !== dark) applyStartFxTheme(dark);
  window.__themeState = () => ({ pref: themePref, dark });
}

function syncThemeButtons(pref) {
  [setTheme, qsTheme].forEach((box) => {
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('.sp-seg-btn'), (btn) => {
      btn.classList.toggle('active', btn.dataset.theme === pref);
    });
  });
}

async function chooseTheme(pref) {
  const next = pref === 'dark' ? 'dark' : pref === 'system' ? 'system' : 'light';
  applyTheme(next);
  const label = next === 'dark' ? '黑色' : next === 'system' ? '跟随系统' : '白色';
  try {
    const values = await api.settings.set({ theme: next });
    syncSwitches(values);
    toast('主题：' + label);
  } catch (err) {
    toast('设置保存失败：' + err.message);
    applyTheme(settingsValues.theme || 'light');
  }
}

window.__setTheme = (pref) => applyTheme(pref);

/* ------------------------------ 自定义名称与图标 ------------------------------ */

async function loadBrand() {
  try {
    const info = await api.brand.get();
    brandState = {
      custom: !!(info && info.custom),
      dataUrl: (info && info.dataUrl) || ''
    };
  } catch (err) {
    brandState = { custom: false, dataUrl: '' };
  }
  applyBrandUi();
}

function normalizeLogoDataUrl(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve('');
          return;
        }
        const size = 512;
        const pad = 16;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, size, size);
        const box = size - pad * 2;
        const scale = Math.min(box / w, box / h);
        const dw = Math.max(1, Math.round(w * scale));
        const dh = Math.max(1, Math.round(h * scale));
        const dx = Math.round((size - dw) / 2);
        const dy = Math.round((size - dh) / 2);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, dx, dy, dw, dh);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

async function chooseBrandLogo() {
  let picked;
  try {
    picked = await api.brand.chooseLogo();
  } catch (err) {
    toast('选择图片失败：' + err.message);
    return;
  }
  if (!picked || !picked.ok) {
    if (picked && picked.error === 'toobig') toast('图片太大了，请选择 8MB 以内的图片');
    else if (picked && picked.error && picked.error !== 'canceled') toast('无法读取这张图片');
    return;
  }
  const png = await normalizeLogoDataUrl(picked.dataUrl);
  if (!png) {
    toast('无法读取这张图片');
    return;
  }
  try {
    const res = await api.brand.saveLogo(png);
    if (!res || !res.ok) {
      toast('图标保存失败');
      return;
    }
    brandState = { custom: !!res.custom, dataUrl: res.dataUrl || '' };
    applyBrandUi();
    toast('已更新浏览器图标');
  } catch (err) {
    toast('图标保存失败：' + err.message);
  }
}

async function resetBrandLogo() {
  try {
    const res = await api.brand.resetLogo();
    if (!res || !res.ok) {
      toast('恢复默认图标失败');
      return;
    }
    brandState = { custom: !!res.custom, dataUrl: res.dataUrl || '' };
    applyBrandUi();
    toast('已恢复默认图标');
  } catch (err) {
    toast('恢复默认图标失败：' + err.message);
  }
}

async function saveBrandName() {
  if (!brandNameInput) return;
  try {
    const values = await api.settings.set({ brandName: brandNameInput.value });
    syncSwitches(values);
    brandNameInput.value = brandName();
    toast('浏览器名称已更新');
  } catch (err) {
    toast('名称保存失败：' + err.message);
  }
}

async function resetBrandName() {
  if (brandNameInput) brandNameInput.value = '锅盖浏览器';
  try {
    const values = await api.settings.set({ brandName: '锅盖浏览器' });
    syncSwitches(values);
    if (brandNameInput) brandNameInput.value = brandName();
    toast('已恢复默认名称');
  } catch (err) {
    toast('名称保存失败：' + err.message);
  }
}

async function syncBrandShortcuts() {
  if (brandShortcutSync) brandShortcutSync.disabled = true;
  try {
    const res = await api.brand.syncShortcuts();
    if (!res || !res.ok) {
      if (res && res.error === 'unsupported') toast('只有 Windows 支持同步快捷方式图标');
      else toast('同步快捷方式图标失败');
      return;
    }
    if (res.updated && res.updated.length) toast('已更新 ' + res.updated.length + ' 个快捷方式图标');
    else toast('没有找到指向本浏览器的桌面/开始菜单快捷方式');
  } catch (err) {
    toast('同步快捷方式图标失败：' + err.message);
  } finally {
    if (brandShortcutSync) brandShortcutSync.disabled = false;
  }
}

if (qsBrandOpen) qsBrandOpen.addEventListener('click', () => openSettingsPage({ cat: 'appearance' }));
if (brandLogoUpload) brandLogoUpload.addEventListener('click', chooseBrandLogo);
if (brandLogoReset) brandLogoReset.addEventListener('click', resetBrandLogo);
if (brandShortcutSync) brandShortcutSync.addEventListener('click', syncBrandShortcuts);
if (brandNameSave) brandNameSave.addEventListener('click', saveBrandName);
if (brandNameReset) brandNameReset.addEventListener('click', resetBrandName);
if (brandNameInput) {
  brandNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveBrandName();
    }
  });
}
if (api.onBrandChanged) {
  api.onBrandChanged((info) => {
    brandState = {
      custom: !!(info && info.custom),
      dataUrl: (info && info.dataUrl) || ''
    };
    applyBrandUi();
  });
}

window.__brandState = () => ({
  name: brandName(),
  custom: !!(brandState.custom && brandState.dataUrl),
  logoSrc: brandLogoSrc() === 'logo.png' ? 'logo.png' : 'custom',
  documentTitle: document.title,
  startTitle: brandTitle ? brandTitle.textContent : '',
  startLogoCustom: !!(brandLogoImg && brandLogoImg.classList.contains('brand-logo-custom')),
  inputValue: brandNameInput ? brandNameInput.value : '',
  previewCustom: !!(brandLogoPreview && brandLogoPreview.classList.contains('custom')),
  desc: brandLogoDesc ? brandLogoDesc.textContent : ''
});

// 自测用：走和「选择文件」完全相同的压缩 + 保存 + 界面同步链路
window.__brandApplyLogo = async (dataUrl) => {
  const png = await normalizeLogoDataUrl(dataUrl);
  if (!png) return { ok: false, error: 'decode' };
  const res = await api.brand.saveLogo(png);
  if (res && res.ok) {
    brandState = { custom: !!res.custom, dataUrl: res.dataUrl || '' };
    applyBrandUi();
  }
  return res;
};

// 跟随系统：系统换主题时立刻跟上（Electron 的 prefers-color-scheme 就是系统的）
if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onSystemTheme = () => {
    if (themePref === 'system') applyTheme('system');
  };
  if (mq.addEventListener) mq.addEventListener('change', onSystemTheme);
  else if (mq.addListener) mq.addListener(onSystemTheme);
}

function initStartFx() {
  if (!startFxCanvas || !startPage) return;
  fxResize();

  // 自测/排查用
  window.__startFxState = startFxState;
  window.__setStartFxMode = applyStartFxMode;
  window.__lkDotColors = () => lk.dots.slice(0, 3).map((p) => p.c);
  window.__lkCfg = () => ({ link: LK_LINK, cursor: LK_CURSOR, damp: LK_DAMP, maxSpd: LK_MAX_SPD });
  window.__cardsSpawn = (x, y) => {
    const e = cardsSpawn(x, y);
    return e ? { left: e.left, top: e.top, total: CARDS.alive.length } : null;
  };
  window.__cardsInfo = () => ({
    urls: CARDS.urls.length,
    alive: CARDS.alive.length,
    spawned: CARDS.spawned,
    max: CARDS.cfg.max,
    spacing: CARDS.cfg.spacing,
    life: CARDS.cfg.life,
    exitGap: CARDS.cfg.exitGap,
    // 每张卡从出生到彻底消失的时长（毫秒），用来验证是否一张接一张地走
    lives: CARDS.alive.map((e) => Math.round(e.totalLife)),
    lastX: CARDS.lastX
  });

  // 自测用：手动推 n 帧。窗口被遮挡 / 息屏时 rAF 会被系统彻底停掉，
  // 这时候靠 sleep 等 ticks 自己涨是等不到的，测试就会莫名其妙挂掉。
  // 注意：这里绕过 document.hidden 的启动拦截，直接重播种 + 打帧。
  window.__fxPump = (n) => {
    const k = Math.max(1, Math.min(600, Number(n) || 60));
    const mode = startFxMode;
    if (mode === 'cards') {
      // 卡片靠 CSS 动画自己活，推帧没用；这里直接在页面上撒几张，供测试观察
      const r = fxTrail ? fxTrail.getBoundingClientRect() : { width: 800, height: 600, left: 0, top: 0 };
      for (let i = 0; i < Math.min(5, k); i += 1) {
        cardsSpawn(r.left + r.width * (0.3 + i * 0.1), r.top + r.height * 0.45);
      }
      return startFxState();
    }
    if (mode === 'links') {
      lkResize();
      lk.running = true;
      for (let i = 0; i < k; i += 1) {
        lk.paints = (lk.paints || 0) + 1;
        lkFrame(true);
      }
      return startFxState();
    }
    fxResize();
    fx.running = true;
    for (let i = 0; i < k; i += 1) {
      fxPaintCount += 1;
      fxFrame(true);
    }
    return startFxState();
  };

  const move = (cx, cy) => {
    const rect = startFxCanvas.getBoundingClientRect();
    fx.mouse.x = cx - rect.left;
    fx.mouse.y = cy - rect.top;
    fx.mouse.active = true;
    fx.mouse.lastMoveTime = performance.now();
    if (fx.auto.enabled) fx.auto.enabled = false;
  };

  startPage.addEventListener(
    'pointermove',
    (e) => {
      move(e.clientX, e.clientY);
      if (startFxMode === 'cards') cardsMove(e.clientX, e.clientY);
    },
    { passive: true }
  );
  startPage.addEventListener(
    'pointerleave',
    () => {
      if (!fx.auto.enabled) fx.mouse.active = false;
      CARDS.lastX = null;
      CARDS.lastY = null;
    },
    { passive: true }
  );

  window.addEventListener('resize', () => {
    if (startPage.classList.contains('hidden')) return;
    if (startFxMode === 'none' || startFxMode === 'dino') return;
    if (startFxMode === 'cards') {
      // 卡片位置是绝对像素，窗口一变就全歪了，干脆清掉
      cardsClear();
      return;
    }
    if (startFxMode === 'links') lkResize();
    else fxResize();
  });

  const sync = () => {
    bgSyncMedia();
    const hidden = startPage.classList.contains('hidden') || document.hidden;
    if (hidden) {
      fxStop();
      lkStop();
      return;
    }
    if (startFxMode === 'none' || startFxMode === 'dino') return;
    if (startFxMode === 'cards') return; // 有图像时点鼠标才动，不用起循环
    if (startFxMode === 'links') lkStart();
    else fxStart();
  };
  // 放到下一拍：class 刚变的时候布局还没刷新，这时候量尺寸会是 0
  const syncSoon = () => setTimeout(sync, 0);
  new MutationObserver(syncSoon).observe(startPage, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', syncSoon);
  window.addEventListener('focus', syncSoon);

  if (fxReduced && (startFxMode === 'links' || startFxMode === 'field')) {
    // 关掉动效的机器上只画一帧静态画面，别留个空白
    if (startFxMode === 'links') {
      lkResize();
      if (lk.ctx && fx.w > 2) lkFrame(true);
    } else {
      fxResize();
      if (fx.ctx && fx.w > 2) fxFrame(true);
    }
  }

  applyStartFxMode(settingsValues.startFx, true);
  sync();
  syncFxButtons();
  // 图库（10 张内置图，data URL）在主进程里只读一次，这里直接取
  loadFxCards();
}

/* ---------------------- 起始页简笔画小恐龙闯关 ----------------------
   下半区是横版跑酷：小恐龙定在左侧，地面/障碍/远景往后滚。
   点击空白处跳跃，空中再点一次二段跳；越过一个障碍 +1 分，撞到就失败，
   再点一下等 3 秒重新开始。远景（云/山/坡/树）画在 #dinoSky 透明画布上，
   上半区的 logo / 搜索框 / 粒子照旧叠在上面。 */
function initDinoGame() {
  const gameEl = $('dinoGame');
  const canvas = $('dinoCanvas');
  const skyCanvas = $('dinoSky');
  const overBoxEl = $('dinoOverBox');
  const countEl = $('dinoCount');
  const countNumEl = $('dinoCountNum');
  const startBtnEl = $('dinoStartBtn');
  const restartBtnEl = $('dinoRestartBtn');
  const quitBtnEl = $('dinoQuitBtn');
  const overScoreEl = $('dinoOverScore');
  const nowEl = $('dinoScoreNow');
  const bestEl = $('dinoScoreBest');
  if (!gameEl || !canvas || !skyCanvas || !startPage) return;
  const gctx = canvas.getContext('2d');
  const sctx = skyCanvas.getContext('2d');
  if (!gctx || !sctx) return;

  const BEST_KEY = 'gg-dino-best';
  const GRAVITY = 2600;
  const JUMP_V = 790;
  const JUMP2_V = 730;
  const BASE_SPEED = 330;
  const MAX_EXTRA_SPEED = 230;
  const SPEED_STEP = 16;
  const DAY_DURATION = 26;
  const NIGHT_DURATION = 20;
  const CYCLE_DURATION = DAY_DURATION + NIGHT_DURATION;
  const STAR_COUNT = 46;
  const OBST = {
    rock: { w: 42, h: 28 },
    crate: { w: 40, h: 36 },
    stump: { w: 34, h: 44 },
    pillar: { w: 36, h: 135 }
  };

  const dino = {
    active: false,
    mode: 'demo',
    alive: true,
    countdown: 0,
    lastCountSec: 0,
    score: 0,
    best: 0,
    dy: 0,
    vy: 0,
    jumps: 0,
    speed: BASE_SPEED,
    dist: 0,
    phase: 0,
    time: 0,
    obstacles: [],
    puffs: [],
    pops: [],
    spawnGap: 420,
    needFirst: true,
    dustT: 0,
    cycle: 0,
    lastSkyTs: 0,
    auto: true,
    loop: true,
    dpr: 1,
    scale: 1,
    groundY: 0,
    dinoX: 90,
    gameW: 0,
    gameH: 0,
    skyW: 0,
    skyH: 0,
    horizon: 0,
    measured: false
  };
  let rafId = 0;

  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    if (n > 0 && isFinite(n)) dino.best = n;
  } catch (err) {
    /* localStorage 不可用就算了 */
  }

  /* ---------- 尺寸与布局 ---------- */

  function measure() {
    const gw = gameEl.clientWidth;
    const gh = gameEl.clientHeight;
    const pw = startPage.clientWidth;
    const ph = startPage.clientHeight;
    dino.gameW = gw;
    dino.gameH = gh;
    dino.skyW = pw;
    dino.skyH = ph;
    const gr = gameEl.getBoundingClientRect();
    const pr = startPage.getBoundingClientRect();
    dino.horizon = Math.max(0, Math.round(gr.top - pr.top));
    if (gw < 20 || gh < 20) {
      dino.measured = false;
      return false;
    }
    dino.measured = true;
    dino.scale = Math.max(0.78, Math.min(1.22, gh / 250));
    dino.groundY = Math.round(gh * 0.86);
    dino.dinoX = Math.max(58, Math.min(150, Math.round(gw * 0.085)));
    return true;
  }

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    dino.dpr = dpr;
    const sw = Math.max(1, Math.round(startPage.clientWidth * dpr));
    const sh = Math.max(1, Math.round(startPage.clientHeight * dpr));
    if (canvas.width !== sw || canvas.height !== sh) {
      canvas.width = sw;
      canvas.height = sh;
    }
    if (skyCanvas.width !== sw || skyCanvas.height !== sh) {
      skyCanvas.width = sw;
      skyCanvas.height = sh;
    }
  }

  function refreshLayout() {
    const ok = measure();
    resizeCanvases();
    dino.lastSkyTs = 0;
    return ok;
  }

  /* ---------- 分数与状态 ---------- */

  function updateScoreDom() {
    if (nowEl) nowEl.textContent = String(dino.score);
    if (bestEl) bestEl.textContent = String(dino.best);
    if (overScoreEl) overScoreEl.textContent = '本次得分 ' + dino.score + ' · 最高 ' + dino.best;
  }

  function saveBest() {
    try {
      localStorage.setItem(BEST_KEY, String(dino.best));
    } catch (err) {}
  }

  function syncOverlay() {
    const mode = dino.mode;
    if (startBtnEl) startBtnEl.classList.toggle('hidden', mode !== 'demo');
    if (overBoxEl) overBoxEl.classList.toggle('hidden', mode !== 'dead');
    if (countEl) countEl.classList.toggle('hidden', mode !== 'countdown');
  }

  // demo：电脑自己跳的演示；countdown：3-2-1 倒计时；play：玩家操控；dead：失败等待选择
  function resetRun(mode) {
    dino.mode = mode === 'demo' ? 'demo' : mode === 'countdown' ? 'countdown' : 'play';
    dino.alive = dino.mode !== 'dead';
    dino.countdown = 0;
    dino.lastCountSec = 0;
    dino.score = 0;
    dino.dy = 0;
    dino.vy = 0;
    dino.jumps = 0;
    dino.speed = BASE_SPEED;
    dino.obstacles.length = 0;
    dino.puffs.length = 0;
    dino.pops.length = 0;
    dino.spawnGap = 420;
    dino.needFirst = true;
    dino.dustT = 0;
    syncOverlay();
    updateScoreDom();
  }

  function startCountdown(clearWorld) {
    if (dino.mode !== 'demo' && dino.mode !== 'dead') return;
    if (clearWorld) resetRun('countdown');
    else {
      dino.mode = 'countdown';
      dino.countdown = 3;
    }
    dino.countdown = 3;
    dino.lastCountSec = 3;
    if (countNumEl) countNumEl.textContent = '3';
    syncOverlay();
    updateScoreDom();
  }

  function quitToDemo() {
    resetRun('demo');
    paint();
  }

  function die() {
    if (dino.mode !== 'play' || !dino.alive) return;
    dino.alive = false;
    dino.mode = 'dead';
    dino.countdown = 0;
    if (dino.vy > 0) dino.vy = 0;
    if (dino.score > dino.best) {
      dino.best = dino.score;
      saveBest();
    }
    updateScoreDom();
    syncOverlay();
    addBurst(dino.dinoX + 6 * dino.scale, dino.groundY - dino.dy - 34 * dino.scale, 8);
  }

  /* ---------- 物理与逻辑 ---------- */

  function addPuff(x, y, r, life) {
    dino.puffs.push({ x, y, r, life, max: life });
  }

  function addBurst(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      addPuff(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 2.5 + Math.random() * 2.5, 0.36);
    }
  }

  function pickObstacleType() {
    const r = Math.random();
    if (r < 0.32) return 'rock';
    if (r < 0.58) return 'crate';
    if (r < 0.8) return 'stump';
    return 'pillar';
  }

  function addObstacleAt(type, x) {
    const s = dino.scale || 1;
    const t = OBST[type] ? type : pickObstacleType();
    const spec = OBST[t];
    const o = { type: t, x, w: spec.w * s, h: spec.h * s, passed: false };
    dino.obstacles.push(o);
    return o;
  }

  function jump() {
    if (!dino.alive || dino.countdown > 0) return false;
    if (dino.jumps >= 2) return false;
    const s = dino.scale || 1;
    dino.vy = (dino.jumps === 0 ? JUMP_V : JUMP2_V) * s;
    dino.jumps += 1;
    if (dino.jumps === 1) {
      for (let i = 0; i < 4; i++) {
        addPuff(dino.dinoX - 14 * s + i * 7 * s, dino.groundY - 2, 2.5 + Math.random() * 2.5, 0.32);
      }
    } else {
      // 二段跳：脚下补一圈小气浪
      const cy = dino.groundY - dino.dy - 22 * s;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addPuff(dino.dinoX + Math.cos(a) * 16 * s, cy + Math.sin(a) * 8 * s, 2 + Math.random() * 2, 0.3);
      }
    }
    return true;
  }

  function press() {
    if (!dino.active || dino.mode !== 'play') return;
    jump();
  }

  function settleDino(dt) {
    if (dino.dy > 0 || dino.vy > 0) {
      const ds = dino.scale || 1;
      dino.vy -= GRAVITY * ds * dt;
      dino.dy += dino.vy * dt;
      if (dino.dy <= 0) {
        dino.dy = 0;
        dino.vy = 0;
      }
    }
  }

  function step(dt) {
    if (!(dt > 0)) return;
    dino.time += dt;
    dino.cycle = (dino.cycle + dt) % CYCLE_DURATION;

    for (let i = dino.puffs.length - 1; i >= 0; i--) {
      const p = dino.puffs[i];
      p.life -= dt;
      p.r += dt * 12;
      p.x -= dino.speed * dt * 0.25;
      if (p.life <= 0) dino.puffs.splice(i, 1);
    }
    for (let i = dino.pops.length - 1; i >= 0; i--) {
      const p = dino.pops[i];
      p.life -= dt;
      p.y -= dt * 30;
      p.x -= dino.speed * dt * 0.35;
      if (p.life <= 0) dino.pops.splice(i, 1);
    }

    if (dino.mode === 'dead' || dino.mode === 'countdown') {
      settleDino(dt);
      if (dino.mode === 'countdown') {
        dino.countdown -= dt;
        if (dino.countdown <= 0) {
          resetRun('play');
        } else {
          const sec = Math.max(1, Math.ceil(dino.countdown - 1e-4));
          if (sec !== dino.lastCountSec) {
            dino.lastCountSec = sec;
            if (countNumEl) countNumEl.textContent = String(sec);
          }
        }
      }
      return;
    }

    const s = dino.scale || 1;
    dino.speed = BASE_SPEED + Math.min(MAX_EXTRA_SPEED, dino.score * SPEED_STEP);
    dino.dist += dino.speed * dt;
    dino.phase += dt * (dino.speed / 34);

    // 跳跃物理（dy 向上为正）
    if (dino.dy > 0 || dino.vy > 0) {
      dino.vy -= GRAVITY * s * dt;
      dino.dy += dino.vy * dt;
      if (dino.dy <= 0) {
        dino.dy = 0;
        dino.vy = 0;
        dino.jumps = 0;
        for (let i = 0; i < 5; i++) {
          addPuff(dino.dinoX - 16 * s + i * 8 * s, dino.groundY - 2, 2.5 + Math.random() * 3, 0.34);
        }
      }
    }

    if (dino.dy <= 0) {
      dino.dustT -= dt;
      if (dino.dustT <= 0) {
        dino.dustT = 0.13;
        addPuff(dino.dinoX - 26 * s, dino.groundY - 2, 1.8 + Math.random() * 1.6, 0.26);
      }
    }

    // 出障碍
    if (dino.auto) {
      if (dino.needFirst) {
        if (dino.gameW > 40) {
          addObstacleAt(pickObstacleType(), dino.gameW + 30);
          dino.needFirst = false;
          dino.spawnGap = 260 + Math.random() * 200 + dino.speed * 0.35;
        }
      } else {
        dino.spawnGap -= dino.speed * dt;
        if (dino.spawnGap <= 0) {
          addObstacleAt(pickObstacleType(), dino.gameW + 30);
          dino.spawnGap = 260 + Math.random() * 220 + dino.speed * 0.35;
        }
      }
    }

    const dl = dino.dinoX - 12 * s;
    const dr = dino.dinoX + 26 * s;
    const demoAi = dino.mode === 'demo';
    for (let i = dino.obstacles.length - 1; i >= 0; i--) {
      const o = dino.obstacles[i];
      o.x -= dino.speed * dt;
      if (demoAi && dino.alive) {
        const gap = o.x - dr;
        const tall = o.type === 'pillar';
        if (dino.jumps === 0 && dino.dy <= 0 && gap <= dino.speed * (tall ? 0.42 : 0.17) && gap > -o.w) {
          jump();
        } else if (tall && dino.jumps === 1 && dino.vy <= 0 && gap > -o.w && gap <= dino.speed * 0.3) {
          // 高柱需要靠近最高点再补一次二段跳
          jump();
        }
      }
      if (!o.passed && o.x + o.w < dino.dinoX - 30 * s) {
        o.passed = true;
        if (!demoAi) {
          dino.score += 1;
          if (dino.score > dino.best) {
            dino.best = dino.score;
            saveBest();
          }
          updateScoreDom();
          dino.pops.push({
            x: dino.dinoX + 16 * s,
            y: dino.groundY - dino.dy - 86 * s,
            life: 0.8,
            max: 0.8
          });
        }
      }
      if (o.x + o.w < -80) {
        dino.obstacles.splice(i, 1);
        continue;
      }
      if (!demoAi && o.x + o.w - 5 * s > dl && o.x + 5 * s < dr && dino.dy < o.h - 5 * s) {
        die();
        return;
      }
    }
  }

  /* ---------- 画风：黑白简笔画 ---------- */

  function palette() {
    if (document.body.classList.contains('theme-dark')) {
      return {
        ink: '#e8eaed',
        paper: '#141518',
        paperFill: 'rgba(20,21,24,0.86)',
        soft: 'rgba(232,234,237,0.34)',
        mid: 'rgba(232,234,237,0.6)',
        faint: 'rgba(232,234,237,0.22)'
      };
    }
    return {
      ink: '#1f1f1f',
      paper: '#ffffff',
      paperFill: 'rgba(255,255,255,0.88)',
      soft: 'rgba(31,31,31,0.32)',
      mid: 'rgba(31,31,31,0.58)',
      faint: 'rgba(31,31,31,0.2)'
    };
  }

  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function cycleInfo() {
    const t = ((dino.cycle % CYCLE_DURATION) + CYCLE_DURATION) % CYCLE_DURATION;
    if (t < DAY_DURATION) return { phase: 'day', t: t, p: t / DAY_DURATION };
    return { phase: 'night', t: t - DAY_DURATION, p: (t - DAY_DURATION) / NIGHT_DURATION };
  }

  function skyBodyPos(w, hor, p) {
    const cap = Math.min(hor * 0.42, 210);
    return {
      x: -70 + (w + 140) * p,
      y: hor - 30 - Math.sin(Math.PI * p) * Math.max(20, cap - 20)
    };
  }

  function drawSun(c, cx, cy, r, pal) {
    c.save();
    c.strokeStyle = pal.mid;
    c.fillStyle = pal.paper;
    c.lineWidth = 2.4;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.lineWidth = 2;
    const rays = 10;
    const rot = dino.time * 0.2;
    for (let i = 0; i < rays; i++) {
      const a = rot + (i / rays) * Math.PI * 2;
      const r0 = r + 7;
      const r1 = r + (i % 2 === 0 ? 18 : 12);
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      c.stroke();
    }
    c.restore();
  }

  function drawMoon(c, cx, cy, r, pal) {
    c.save();
    c.strokeStyle = pal.mid;
    c.fillStyle = pal.paper;
    c.lineWidth = 2.4;
    c.beginPath();
    c.arc(cx, cy, r, Math.PI * 0.5, Math.PI * 1.5, false);
    c.quadraticCurveTo(cx - r * 0.95, cy, cx, cy + r);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  function drawStars(c, w, hor, pal, alpha) {
    if (alpha <= 0.01) return;
    c.save();
    c.strokeStyle = pal.mid;
    c.fillStyle = pal.mid;
    const maxY = Math.max(24, hor - 46);
    for (let i = 0; i < STAR_COUNT; i++) {
      const sx = 14 + hash(i * 2.13 + 1.7) * (w - 28);
      const sy = 12 + hash(i * 5.71 + 8.2) * maxY;
      const size = 0.9 + hash(i * 3.37 + 2.4) * 1.8;
      const tw = 0.62 + 0.38 * Math.sin(dino.time * (0.9 + hash(i + 9) * 1.4) + i * 1.7);
      c.globalAlpha = alpha * (0.35 + 0.55 * hash(i * 4.1 + 6.3)) * tw;
      if (i % 7 === 0) {
        const rr = size * 2.4;
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(sx - rr, sy);
        c.lineTo(sx + rr, sy);
        c.moveTo(sx, sy - rr);
        c.lineTo(sx, sy + rr);
        c.stroke();
        c.beginPath();
        c.arc(sx, sy, 1.1, 0, Math.PI * 2);
        c.fill();
      } else {
        c.beginPath();
        c.arc(sx, sy, size, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }

  function drawCloud(c, cx, cy, cs) {
    c.beginPath();
    c.moveTo(cx - 32 * cs, cy + 10 * cs);
    c.bezierCurveTo(cx - 48 * cs, cy + 10 * cs, cx - 46 * cs, cy - 8 * cs, cx - 26 * cs, cy - 8 * cs);
    c.bezierCurveTo(cx - 24 * cs, cy - 26 * cs, cx + 2 * cs, cy - 30 * cs, cx + 10 * cs, cy - 14 * cs);
    c.bezierCurveTo(cx + 30 * cs, cy - 20 * cs, cx + 42 * cs, cy + 2 * cs, cx + 22 * cs, cy + 10 * cs);
    c.closePath();
    c.stroke();
  }

  // 远景地形：一条连续可导的平滑曲线，高处视为山，低处是缓坡
  const TERRAIN_SCROLL = 0.08;
  const TERRAIN_TILE = 700;

  function terrainHeightAt(wx, hor) {
    let hgt = 14 + 6 * Math.sin(wx * 0.0051 + 0.6) + 3.5 * Math.sin(wx * 0.0113 + 2.3);
    const k0 = Math.floor(wx / TERRAIN_TILE);
    for (let k = k0 - 1; k <= k0 + 1; k++) {
      if (hash(k * 5.7 + 1.9) < 0.22) continue;
      const c = k * TERRAIN_TILE + 110 + hash(k * 2.3 + 4.1) * 460;
      const hw = 200 + hash(k * 3.9 + 7.7) * 80;
      const ad = Math.abs(wx - c);
      if (ad >= hw) continue;
      const mh = Math.min(hor * 0.48, 66 + hash(k * 7.1 + 3.3) * 110);
      const t = ad / hw;
      hgt += mh * Math.pow(0.5 * (1 + Math.cos(Math.PI * t)), 1.25);
    }
    return Math.min(hgt, Math.max(16, hor - 20));
  }

  function terrainYAt(wx, hor) {
    return hor - 1 - terrainHeightAt(wx, hor);
  }

  function drawTree(c, x, baseY, kind, hh, pal) {
    c.save();
    c.strokeStyle = pal.mid;
    c.lineWidth = 1.7;
    if (kind === 0) {
      // 松树：只用弧线勾出三层树冠，不填色，后面线条透得出来
      c.beginPath();
      c.moveTo(x, baseY);
      c.quadraticCurveTo(x - hh * 0.03, baseY - hh * 0.12, x, baseY - hh * 0.26);
      c.stroke();
      for (let i = 0; i < 3; i++) {
        const yb = baseY - hh * (0.18 + i * 0.24);
        const yt = yb - hh * 0.34;
        const hw = hh * (0.3 - i * 0.065);
        c.beginPath();
        c.moveTo(x - hw, yb);
        c.quadraticCurveTo(x - hw * 0.35, yb - hh * 0.1, x, yt);
        c.quadraticCurveTo(x + hw * 0.35, yb - hh * 0.1, x + hw, yb);
        c.stroke();
      }
    } else if (kind === 1) {
      // 圆树：树干略带弧度，树冠一段顺滑的贝塞尔闭合轮廓
      const cy = baseY - hh * 0.66;
      const r = hh * 0.3;
      const trunkTop = cy + r * 0.86;
      c.beginPath();
      c.moveTo(x - hh * 0.055, baseY);
      c.quadraticCurveTo(x - hh * 0.03, baseY - hh * 0.2, x - hh * 0.022, trunkTop);
      c.moveTo(x + hh * 0.055, baseY);
      c.quadraticCurveTo(x + hh * 0.03, baseY - hh * 0.2, x + hh * 0.022, trunkTop);
      c.stroke();
      c.beginPath();
      c.moveTo(x - r * 0.98, cy + r * 0.28);
      c.bezierCurveTo(x - r * 1.16, cy - r * 0.3, x - r * 0.5, cy - r * 0.9, x + r * 0.02, cy - r * 0.86);
      c.bezierCurveTo(x + r * 0.46, cy - r * 0.98, x + r * 1.08, cy - r * 0.42, x + r * 0.98, cy + r * 0.18);
      c.bezierCurveTo(x + r * 0.92, cy + r * 0.8, x + r * 0.32, cy + r * 1.04, x - r * 0.08, cy + r * 0.98);
      c.bezierCurveTo(x - r * 0.62, cy + r * 1.02, x - r * 0.96, cy + r * 0.72, x - r * 0.98, cy + r * 0.28);
      c.closePath();
      c.stroke();
    } else {
      // 灌木：贴着地平线的两段顺滑弧线，底部自然落在基线上
      c.beginPath();
      c.moveTo(x - hh * 0.3, baseY);
      c.bezierCurveTo(x - hh * 0.32, baseY - hh * 0.2, x - hh * 0.1, baseY - hh * 0.28, x - hh * 0.02, baseY - hh * 0.16);
      c.bezierCurveTo(x + hh * 0.04, baseY - hh * 0.38, x + hh * 0.34, baseY - hh * 0.34, x + hh * 0.3, baseY);
      c.stroke();
    }
    c.restore();
  }

  function paintSky(c, pal) {
    const w = dino.skyW;
    const h = dino.skyH;
    const hor = dino.horizon;
    c.setTransform(dino.dpr, 0, 0, dino.dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    if (w < 2 || h < 2 || hor < 8) return;
    c.save();
    c.beginPath();
    c.rect(0, 0, w, hor);
    c.clip();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const cyc = cycleInfo();

    // 夜晚：零散分布的星星（随夜色淡入淡出）
    if (cyc.phase === 'night') {
      const fadeIn = Math.min(1, cyc.t / 1.0);
      const fadeOut = Math.min(1, (NIGHT_DURATION - cyc.t) / 1.2);
      drawStars(c, w, hor, pal, Math.max(0, Math.min(fadeIn, fadeOut)));
    }

    // 太阳 / 月亮：从左到右划过天空
    const body = skyBodyPos(w, hor, cyc.p);
    const bodyR = 22 + Math.min(hor * 0.012, 6);
    if (cyc.phase === 'day') drawSun(c, body.x, body.y, bodyR, pal);
    else drawMoon(c, body.x, body.y, bodyR, pal);

    // 云：少量分散，慢慢向右飘（只描线不填色，不遮住后面的山和星星）
    c.strokeStyle = pal.mid;
    c.lineWidth = 1.7;
    const span = w + 260;
    for (let i = 0; i < 4; i++) {
      const cs = 0.62 + hash(i + 11) * 0.5;
      const slot = span / 4;
      const drift = (i + hash(i + 3) * 0.5) * slot + dino.time * (3 + i * 0.8) + dino.dist * 0.015;
      const cx = (((drift % span) + span) % span) - 130;
      const cy = 30 + hash(i + 21) * Math.min(Math.max(24, hor - 190), hor * 0.34);
      if (cy > hor - 50) continue;
      drawCloud(c, cx, cy, cs);
    }

    // 远景：一条平滑连续的地形线（高出地平线的地方当作山，矮处是缓坡）
    const scroll = dino.dist * TERRAIN_SCROLL;
    const groundY = hor - 1;

    // 树：拉大间距，偶尔才有一棵，树根落在后面的地形线上（先画树，地形线压过树根）
    c.lineWidth = 1.7;
    const tTile = 620;
    const tFirst = Math.floor((scroll - 80) / tTile) - 1;
    const tLast = Math.ceil((scroll + w + 80) / tTile) + 1;
    for (let k = tFirst; k <= tLast; k++) {
      const seed = k * 9.7 + 3.3;
      if (hash(seed + 1) < 0.45) continue;
      const worldX = k * tTile + 70 + hash(seed + 4) * 360;
      const x = worldX - scroll;
      if (x < -50 || x > w + 50) continue;
      const hgt = terrainHeightAt(worldX, hor);
      if (hgt > 42) continue;
      const kind = Math.floor(hash(seed + 2) * 3);
      const th = 42 + hash(seed + 3) * 28;
      drawTree(c, x, groundY - hgt + 1.5, kind, th, pal);
    }

    // 地形曲线：只描一条线，斜率处处连续，不再有山水线交汇
    c.strokeStyle = pal.soft;
    c.lineWidth = 1.7;
    c.beginPath();
    let firstPt = true;
    for (let x = -4; x <= w + 4; x += 4) {
      const y = terrainYAt(x + scroll, hor);
      if (firstPt) {
        c.moveTo(x, y);
        firstPt = false;
      } else {
        c.lineTo(x, y);
      }
    }
    c.stroke();

    // 雪顶：只给高的山头画一道锯齿雪线
    c.strokeStyle = pal.mid;
    c.lineWidth = 1.4;
    const kFirst = Math.floor((scroll - 320) / TERRAIN_TILE);
    const kLast2 = Math.ceil((scroll + w + 320) / TERRAIN_TILE);
    for (let k = kFirst; k <= kLast2; k++) {
      if (hash(k * 5.7 + 1.9) < 0.22) continue;
      const cw = k * TERRAIN_TILE + 110 + hash(k * 2.3 + 4.1) * 460;
      const hw = 200 + hash(k * 3.9 + 7.7) * 80;
      const mh = Math.min(hor * 0.48, 66 + hash(k * 7.1 + 3.3) * 110);
      if (mh < 78) continue;
      const cx = cw - scroll;
      if (cx + hw < -30 || cx - hw > w + 30) continue;
      const targetY = terrainYAt(cw, hor) + 18;
      let xl = cx;
      for (let x = cx; x >= cx - hw * 0.45; x -= 3) {
        if (terrainYAt(x + scroll, hor) >= targetY) break;
        xl = x;
      }
      let xr = cx;
      for (let x = cx; x <= cx + hw * 0.45; x += 3) {
        if (terrainYAt(x + scroll, hor) >= targetY) break;
        xr = x;
      }
      if (xr - xl < 18) continue;
      const teeth = 5;
      c.beginPath();
      for (let i = 0; i <= teeth; i++) {
        const px = xl + ((xr - xl) * i) / teeth;
        let py;
        if (i === 0 || i === teeth) {
          py = terrainYAt(px + scroll, hor) + 1;
        } else {
          const jig = i % 2 === 1 ? -6 : 5;
          py = Math.max(terrainYAt(px + scroll, hor) + 2, targetY + jig);
        }
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.stroke();
    }

    c.restore();
  }

  function drawLeg(c, hipX, alive, air, sw, front) {
    const swing = sw * 12;
    c.beginPath();
    c.moveTo(hipX, -20);
    if (!alive) {
      c.lineTo(hipX + (front ? 12 : -8), -10);
      c.lineTo(hipX + (front ? 24 : -16), -1);
    } else if (air) {
      c.lineTo(hipX + (front ? 8 : -5), -11);
      c.lineTo(hipX + (front ? 17 : -13), -5);
    } else {
      const lift = Math.max(0, swing);
      c.lineTo(hipX + swing * 0.45 + 2, -9 - lift * 0.25);
      c.lineTo(hipX + swing, -1 - lift * 0.35);
    }
    c.stroke();
  }

  function paintDino(c, gy, s, pal) {
    const alive = dino.alive;
    const air = dino.dy > 0.5;
    const ph = Math.sin(dino.phase);
    c.save();
    c.translate(dino.dinoX, gy - dino.dy);
    c.scale(s, s);
    if (!alive) {
      // 以身体重心为轴往后仰倒
      c.translate(0, -32);
      c.rotate(-0.2);
      c.translate(0, 32);
    }
    c.strokeStyle = pal.ink;
    c.fillStyle = pal.paper;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = 2.4;

    // 腿部先铺一层纸色实心底，再叠墨线，整只恐龙是实心不透明剪影
    c.strokeStyle = pal.paper;
    c.lineWidth = 8.6;
    drawLeg(c, -16, alive, air, ph, false);
    drawLeg(c, 2, alive, air, -ph, true);
    c.strokeStyle = pal.ink;
    c.lineWidth = 2.4;

    // 尾巴
    c.beginPath();
    c.moveTo(-24, -42);
    c.quadraticCurveTo(-42, -48, -62, -36);
    c.quadraticCurveTo(-45, -34, -24, -27);
    c.closePath();
    c.fill();
    c.stroke();

    // 背刺
    for (const sp of [[-18, -51], [-6, -55], [6, -54]]) {
      c.beginPath();
      c.moveTo(sp[0] - 5.5, sp[1] + 6);
      c.lineTo(sp[0], sp[1] - 7);
      c.lineTo(sp[0] + 5.5, sp[1] + 5);
      c.closePath();
      c.fill();
      c.stroke();
    }

    // 身体
    c.beginPath();
    c.ellipse(-4, -36, 26, 17, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // 两条腿（后腿先画）
    c.lineWidth = 4.2;
    drawLeg(c, -16, alive, air, ph, false);
    drawLeg(c, 2, alive, air, -ph, true);
    c.lineWidth = 2.4;

    // 手臂
    c.beginPath();
    c.moveTo(12, -39);
    c.lineTo(22, -33 + (alive && !air ? ph * -1.6 : 1));
    c.stroke();

    // 头
    c.beginPath();
    c.moveTo(2, -46);
    c.quadraticCurveTo(4, -64, 14, -71);
    c.lineTo(30, -72);
    c.quadraticCurveTo(42, -72, 46, -63);
    c.lineTo(53, -57);
    c.quadraticCurveTo(55, -46, 43, -46);
    c.lineTo(22, -46);
    c.closePath();
    c.fill();
    c.stroke();

    if (alive) {
      c.fillStyle = pal.ink;
      c.beginPath();
      c.arc(34, -62, 2.6, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.arc(49, -58, 1.3, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(52, -52);
      c.lineTo(42, -52);
      c.stroke();
    } else {
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(31, -65);
      c.lineTo(37, -59);
      c.moveTo(37, -65);
      c.lineTo(31, -59);
      c.stroke();
      c.beginPath();
      c.moveTo(53, -56);
      c.lineTo(43, -51);
      c.stroke();
    }
    c.restore();
  }

  function paintObstacle(c, o, gy, pal) {
    const w = o.w;
    const h = o.h;
    c.save();
    c.translate(o.x, gy - h);
    c.strokeStyle = pal.ink;
    c.fillStyle = pal.paper;
    c.lineWidth = 2.3;
    if (o.type === 'rock') {
      c.beginPath();
      c.moveTo(0, h);
      c.lineTo(w * 0.06, h * 0.52);
      c.lineTo(w * 0.28, h * 0.08);
      c.lineTo(w * 0.58, 0);
      c.lineTo(w * 0.86, h * 0.3);
      c.lineTo(w, h * 0.72);
      c.lineTo(w * 0.94, h);
      c.closePath();
      c.fill();
      c.stroke();
      c.lineWidth = 1.5;
      c.strokeStyle = pal.mid;
      c.beginPath();
      c.moveTo(w * 0.4, h * 0.44);
      c.lineTo(w * 0.58, h * 0.52);
      c.lineTo(w * 0.52, h * 0.78);
      c.stroke();
      c.beginPath();
      c.moveTo(w * 0.58, 0);
      c.lineTo(w * 0.64, h * 0.26);
      c.lineTo(w * 0.86, h * 0.3);
      c.stroke();
    } else if (o.type === 'crate') {
      c.beginPath();
      c.rect(1.5, 1.5, w - 3, h - 3);
      c.fill();
      c.stroke();
      c.lineWidth = 1.6;
      c.strokeStyle = pal.mid;
      c.beginPath();
      c.moveTo(1.5, h * 0.26);
      c.lineTo(w - 1.5, h * 0.26);
      c.moveTo(1.5, h * 0.74);
      c.lineTo(w - 1.5, h * 0.74);
      c.moveTo(3, h * 0.28);
      c.lineTo(w - 3, h * 0.72);
      c.moveTo(w - 3, h * 0.28);
      c.lineTo(3, h * 0.72);
      c.stroke();
      c.fillStyle = pal.ink;
      for (const pt of [[5.5, 5.5], [w - 5.5, 5.5], [5.5, h - 5.5], [w - 5.5, h - 5.5]]) {
        c.beginPath();
        c.arc(pt[0], pt[1], 1.2, 0, Math.PI * 2);
        c.fill();
      }
    } else if (o.type === 'stump') {
      // 树桩：平切顶面 + 外扩树根 + 小枝杈
      c.beginPath();
      c.moveTo(w * 0.2, h * 0.13);
      c.lineTo(w * 0.08, h);
      c.lineTo(w * 0.3, h);
      c.lineTo(w * 0.36, h * 0.86);
      c.lineTo(w * 0.44, h);
      c.lineTo(w * 0.56, h);
      c.lineTo(w * 0.64, h * 0.86);
      c.lineTo(w * 0.7, h);
      c.lineTo(w * 0.92, h);
      c.lineTo(w * 0.8, h * 0.13);
      c.closePath();
      c.fill();
      c.stroke();
      // 切面
      c.beginPath();
      c.ellipse(w * 0.5, h * 0.13, w * 0.3, h * 0.08, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.lineWidth = 1.5;
      c.strokeStyle = pal.mid;
      c.beginPath();
      c.ellipse(w * 0.5, h * 0.13, w * 0.16, h * 0.04, 0, 0, Math.PI * 2);
      c.stroke();
      // 树皮纹
      c.beginPath();
      c.moveTo(w * 0.36, h * 0.32);
      c.quadraticCurveTo(w * 0.42, h * 0.52, w * 0.34, h * 0.72);
      c.moveTo(w * 0.64, h * 0.34);
      c.quadraticCurveTo(w * 0.7, h * 0.56, w * 0.62, h * 0.78);
      c.stroke();
      // 小枝杈
      c.beginPath();
      c.moveTo(w * 0.84, h * 0.48);
      c.lineTo(w * 1.1, h * 0.34);
      c.moveTo(w * 1.02, h * 0.39);
      c.lineTo(w * 1.06, h * 0.24);
      c.stroke();
    } else {
      // 高石柱：单段跳跳不过去，柱身画两道向上箭头提示需要二段跳
      c.beginPath();
      c.moveTo(w * 0.16, h);
      c.lineTo(w * 0.2, h * 0.14);
      c.quadraticCurveTo(w * 0.22, h * 0.05, w * 0.5, h * 0.04);
      c.quadraticCurveTo(w * 0.78, h * 0.05, w * 0.8, h * 0.14);
      c.lineTo(w * 0.84, h);
      c.closePath();
      c.fill();
      c.stroke();
      c.strokeStyle = pal.mid;
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(w * 0.21, h * 0.24);
      c.quadraticCurveTo(w * 0.5, h * 0.28, w * 0.79, h * 0.24);
      c.moveTo(w * 0.19, h * 0.74);
      c.quadraticCurveTo(w * 0.5, h * 0.78, w * 0.81, h * 0.74);
      c.stroke();
      c.strokeStyle = pal.ink;
      c.lineWidth = 2;
      for (const yy of [h * 0.46, h * 0.54]) {
        c.beginPath();
        c.moveTo(w * 0.32, yy + h * 0.045);
        c.lineTo(w * 0.5, yy);
        c.lineTo(w * 0.68, yy + h * 0.045);
        c.stroke();
      }
    }
    c.restore();
  }

  function paintGame(c, pal) {
    const w = dino.gameW;
    const h = dino.gameH;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    if (w < 4 || h < 4) return;
    // 游戏层画在整页最上层画布上：把原点平移到下方游戏条左上角，
    // 这样小恐龙能跳到地平线上方，且永远压在远景/内容之上不被裁切
    c.setTransform(dino.dpr, 0, 0, dino.dpr, 0, dino.horizon * dino.dpr);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const s = dino.scale || 1;
    const gy = dino.groundY;
    const ink = pal.ink;

    // 地面主线和往后滚的石子 / 小草
    c.strokeStyle = ink;
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(0, gy + 0.5);
    c.lineTo(w, gy + 0.5);
    c.stroke();

    c.strokeStyle = pal.mid;
    c.lineWidth = 1.5;
    const dashTile = 104;
    const off = dino.dist % dashTile;
    for (let x = -off - dashTile; x < w + dashTile; x += dashTile) {
      c.beginPath();
      c.moveTo(x + 12, gy + 10);
      c.lineTo(x + 38, gy + 10);
      c.stroke();
      c.beginPath();
      c.arc(x + 68, gy + 10, 2.2, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(x + 88, gy + 6);
      c.lineTo(x + 91, gy - 1);
      c.moveTo(x + 92, gy + 6);
      c.lineTo(x + 92, gy - 3);
      c.stroke();
    }
    c.strokeStyle = pal.faint;
    c.lineWidth = 1.2;
    for (let x = -((dino.dist * 0.6) % 160); x < w + 160; x += 160) {
      c.beginPath();
      c.moveTo(x + 20, gy + 20);
      c.lineTo(x + 46, gy + 20);
      c.stroke();
    }

    for (const o of dino.obstacles) {
      if (o.x > w + 40 || o.x + o.w < -60) continue;
      paintObstacle(c, o, gy, pal);
    }

    if (dino.alive || dino.dy <= 0) {
      const shrink = Math.max(0.45, 1 - dino.dy / (260 * s));
      c.strokeStyle = pal.soft;
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(dino.dinoX, gy + 3, 26 * s * shrink, 3.4 * s, 0, 0, Math.PI * 2);
      c.stroke();
    }

    paintDino(c, gy, s, pal);

    for (const p of dino.puffs) {
      const a = Math.max(0, p.life / p.max);
      c.globalAlpha = a * 0.65;
      c.strokeStyle = pal.mid;
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;

    for (const p of dino.pops) {
      const a = Math.max(0, p.life / p.max);
      c.globalAlpha = Math.min(1, a * 1.6);
      c.fillStyle = ink;
      c.font = '700 ' + Math.round(15 * s) + 'px "Segoe UI", "Microsoft YaHei", sans-serif';
      c.textAlign = 'center';
      c.fillText('+1', p.x, p.y);
    }
    c.globalAlpha = 1;
    c.textAlign = 'start';
  }

  function paint() {
    if (!dino.measured) return;
    const pal = palette();
    paintSky(sctx, pal);
    paintGame(gctx, pal);
  }

  /* ---------- 循环与事件 ---------- */

  function pageVisible() {
    return dino.active && !startPage.classList.contains('hidden') && !document.hidden;
  }

  function frame(ts) {
    rafId = 0;
    if (!dino.loop || !pageVisible()) return;
    if (!dino.measured) refreshLayout();
    if (!dino.measured) return;
    const last = dino.lastTs;
    let dt = last ? (ts - last) / 1000 : 1 / 60;
    dino.lastTs = ts;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;
    step(dt);
    const pal = palette();
    // 游戏层每帧重画保证跳跃跟手；远景慢慢滚，30fps 足够，省 CPU
    paintGame(gctx, pal);
    if (!dino.lastSkyTs || ts < dino.lastSkyTs || ts - dino.lastSkyTs >= 32) {
      dino.lastSkyTs = ts;
      paintSky(sctx, pal);
    }
    rafId = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (rafId) return;
    if (!dino.loop || !pageVisible()) return;
    refreshLayout();
    dino.lastTs = 0;
    paint();
    rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    dino.lastTs = 0;
  }

  function syncLoop() {
    if (!dino.loop || !pageVisible()) {
      stopLoop();
      return;
    }
    if (!rafId) startLoop();
  }

  const syncSoon = () => setTimeout(syncLoop, 0);
  new MutationObserver(syncSoon).observe(startPage, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', syncSoon);
  window.addEventListener('focus', syncSoon);
  window.addEventListener('resize', () => {
    if (!dino.active || startPage.classList.contains('hidden')) return;
    refreshLayout();
    if (!rafId) paint();
  });
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (!dino.active || startPage.classList.contains('hidden')) return;
      refreshLayout();
      if (!rafId) paint();
    });
    ro.observe(startPage);
    ro.observe(gameEl);
  }
  // 用 pointerdown 立即起跳（click 要等鼠标抬起才触发，延迟明显）；
  // 真实点击配对产生的 click 事件忽略掉，避免一次点击跳两下；合成 click（detail=0）照常响应。
  let lastPointerAt = 0;
  const pressFromDom = (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, button, a, form, .ql-item')) return;
    press();
  };
  startPage.addEventListener('pointerdown', (e) => {
    if (e.button != null && e.button !== 0) return;
    lastPointerAt = Date.now();
    pressFromDom(e);
  });
  startPage.addEventListener('click', (e) => {
    if (e.detail > 0 && Date.now() - lastPointerAt < 800) return;
    pressFromDom(e);
  });
  const bindBtn = (el, fn) => {
    if (!el) return;
    el.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    });
  };
  bindBtn(startBtnEl, () => {
    if (dino.mode === 'demo') startCountdown(true);
  });
  bindBtn(restartBtnEl, () => {
    if (dino.mode === 'dead') startCountdown(false);
  });
  bindBtn(quitBtnEl, () => {
    if (dino.mode === 'dead') quitToDemo();
  });

  /* ---------- 自测 / 排查钩子 ---------- */

  window.__dinoState = () => {
    const cyc = cycleInfo();
    return {
      active: dino.active,
      mode: dino.mode,
      demo: dino.mode === 'demo',
      alive: dino.alive,
      dead: !dino.alive,
      countdown: Math.round(dino.countdown * 10) / 10,
      score: dino.score,
      best: dino.best,
      dy: Math.round(dino.dy * 10) / 10,
      vy: Math.round(dino.vy),
      jumps: dino.jumps,
      speed: Math.round(dino.speed),
      dist: Math.round(dino.dist),
      obstacles: dino.obstacles.length,
      cycle: Math.round(dino.cycle * 100) / 100,
      cyclePhase: cyc.phase,
      cycleP: Math.round(cyc.p * 1000) / 1000,
      stars: cyc.phase === 'night' ? STAR_COUNT : 0,
      startVisible: !!(startBtnEl && !startBtnEl.classList.contains('hidden')),
      overVisible: !!(overBoxEl && !overBoxEl.classList.contains('hidden')),
      overText: overBoxEl ? overBoxEl.textContent : '',
      countVisible: !!(countEl && !countEl.classList.contains('hidden')),
      countText: countNumEl ? countNumEl.textContent : '',
      scoreText: nowEl ? nowEl.textContent : '',
      bestText: bestEl ? bestEl.textContent : '',
      loop: dino.loop,
      raf: rafId,
      auto: dino.auto,
      scale: Math.round(dino.scale * 100) / 100,
      dinoX: dino.dinoX,
      groundY: dino.groundY,
      horizon: dino.horizon,
      gameW: dino.gameW,
      gameH: dino.gameH,
      skyW: dino.skyW,
      skyH: dino.skyH
    };
  };

  window.__dinoReset = (mode) => {
    resetRun(mode || 'play');
    refreshLayout();
    paint();
    return window.__dinoState();
  };

  window.__dinoJump = () => {
    jump();
    return window.__dinoState();
  };

  window.__dinoPump = (ms) => {
    const total = Math.max(0, Math.min(60000, Number(ms) || 0));
    refreshLayout();
    const steps = Math.round(total / (1000 / 60));
    for (let i = 0; i < steps; i++) step(1 / 60);
    paint();
    return window.__dinoState();
  };

  window.__dinoSpawn = (type, offset) => {
    refreshLayout();
    addObstacleAt(type || 'rock', dino.dinoX + (offset == null ? 90 : Number(offset)));
    paint();
    return window.__dinoState();
  };

  window.__dinoAuto = (on) => {
    dino.auto = !!on;
    return window.__dinoState();
  };

  window.__dinoSetCycle = (sec) => {
    const v = Number(sec) || 0;
    dino.cycle = ((v % CYCLE_DURATION) + CYCLE_DURATION) % CYCLE_DURATION;
    if (dino.active) paint();
    return window.__dinoState();
  };

  window.__dinoSetLoop = (on) => {
    dino.loop = !!on;
    if (dino.loop) syncLoop();
    else stopLoop();
    return window.__dinoState();
  };

  window.__dinoReloadBest = () => {
    dino.best = 0;
    try {
      const n = parseInt(localStorage.getItem(BEST_KEY), 10);
      if (n > 0 && isFinite(n)) dino.best = n;
    } catch (err) {}
    updateScoreDom();
    return window.__dinoState();
  };

  window.__dinoSetBest = (n) => {
    dino.best = Math.max(0, Number(n) || 0);
    updateScoreDom();
    return window.__dinoState();
  };

  // 恐龙闯关是五种「粒子效果」之一：只有选中 dino 时才显示/运行，切走就停掉并清空
  function setActive(on) {
    const flag = !!on;
    if (dino.active === flag) {
      if (flag) syncLoop();
      return;
    }
    dino.active = flag;
    startPage.classList.toggle('fx-dino', flag);
    if (flag) {
      dino.cycle = 0;
      dino.lastSkyTs = 0;
      refreshLayout();
      resetRun('demo');
      paint();
      syncLoop();
    } else {
      stopLoop();
      resetRun('demo');
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      gctx.clearRect(0, 0, canvas.width, canvas.height);
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, skyCanvas.width, skyCanvas.height);
    }
  }

  function refresh() {
    if (!dino.active) return;
    refreshLayout();
    paint();
  }

  dinoGameControl = { setActive, refresh };
  setActive(startFxMode === 'dino');
}

/* ---------------------- Liquid Glass：真折射（SVG 位移贴图） ----------------------
   思路来自 github 上的 liquid-glass-react / liquid-glass（AppIe 那套液态玻璃）：
   1) 按卡片尺寸画一张位移贴图：中心 128 为中性，靠近圆角边缘的一圈"斜边带"
      按圆角矩形 SDF 的外法线方向编码位移，越靠边位移越大；
   2) SVG 滤镜用 feDisplacementMap 拿这张贴图去掰 backdrop（卡片背后的画布），
      边缘就真的把粒子/条纹"折射"进来了，不是单纯的糊；
   3) 三个通道用略有差异的 scale 各跑一遍再合起来，得到边缘那圈很淡的色散。
   Chromium 对 backdrop-filter: url(#…) 支持良好，其它内核自动退回普通模糊。 */

const GLASS = {
  w: 88, // 卡片宽（CSS 像素）
  h: 86, // 卡片高
  r: 16, // 圆角
  bevel: 15, // 发生折射的边缘带宽
  scale: 38, // 最大位移（px），越大折射越"厚"
  aberration: 0, // 三通道 scale 差（色散强度）。Chromium 87 上拆通道会在卡片里
  // 留一圈矩形彩边，所以这版先只做单通道位移（边缘照样真的弯折，只是没有彩虹）
  blur: 2.4, // 折射后再补一点霜（纯模糊靠它）
  ready: false,
  id: 'ggGlassCard'
};

// 圆角矩形的有向距离场：<0 在内部，绝对值就是离边缘的深度
function glassSdf(px, py, w, h, r) {
  const hx = w / 2 - r;
  const hy = h / 2 - r;
  const qx = Math.abs(px - w / 2) - hx;
  const qy = Math.abs(py - h / 2) - hy;
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

// 生成位移贴图：R 通道 = X 位移，G 通道 = Y 位移（128 为不动），B 给高光留白
function buildGlassMap(w, h, r, bevel) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const eps = 0.75;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const d = glassSdf(cx, cy, w, h, r);
      const depth = -d; // 距边缘有多深
      let nx = 0;
      let ny = 0;
      let mag = 0;
      if (depth > 0 && depth < bevel) {
        // SDF 梯度 = 外法线；数值差分算一次，够用
        const gx = glassSdf(cx + eps, cy, w, h, r) - glassSdf(cx - eps, cy, w, h, r);
        const gy = glassSdf(cx, cy + eps, w, h, r) - glassSdf(cx, cy - eps, w, h, r);
        const len = Math.hypot(gx, gy) || 1;
        nx = gx / len;
        ny = gy / len;
        // 越靠外越强，用 sin 缓入缓出，边缘不至于出现硬折线
        const t = 1 - depth / bevel;
        mag = Math.sin(t * Math.PI * 0.5);
        mag *= mag; // 中心几乎不动，只在边缘 2-3px 内明显
      }
      const i = (y * w + x) * 4;
      data[i] = Math.round(128 + nx * mag * 127);
      data[i + 1] = Math.round(128 + ny * mag * 127);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}

function glassFilterMarkup(mapUrl, w, h, scale, ab) {
  if (!ab) {
    // 单通道版：只做位移，不拆色散（排查/降级用）
    return (
      '<filter id="' + GLASS.id + '" x="0" y="0" width="100%" height="100%" ' +
      'filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" ' +
      'color-interpolation-filters="sRGB">' +
      '<feImage href="' + mapUrl + '" x="0" y="0" width="' + w + '" height="' + h + '" ' +
      'preserveAspectRatio="none" result="map"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + scale.toFixed(1) + '" ' +
      'xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter>'
    );
  }
  const s1 = (scale * (1 + ab)).toFixed(1);
  const s2 = scale.toFixed(1);
  const s3 = (scale * (1 - ab)).toFixed(1);
  const keepR = '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0';
  const keepG = '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0';
  const keepB = '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0';
  return (
    '<filter id="' + GLASS.id + '" x="0" y="0" width="100%" height="100%" ' +
    'filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" ' +
    'color-interpolation-filters="sRGB">' +
    '<feImage href="' + mapUrl + '" x="0" y="0" width="' + w + '" height="' + h + '" ' +
    'preserveAspectRatio="none" result="map"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + s1 + '" ' +
    'xChannelSelector="R" yChannelSelector="G" result="dR"/>' +
    '<feColorMatrix in="dR" type="matrix" values="' + keepR + '" result="rOnly"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + s2 + '" ' +
    'xChannelSelector="R" yChannelSelector="G" result="dG"/>' +
    '<feColorMatrix in="dG" type="matrix" values="' + keepG + '" result="gOnly"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + s3 + '" ' +
    'xChannelSelector="R" yChannelSelector="G" result="dB"/>' +
    '<feColorMatrix in="dB" type="matrix" values="' + keepB + '" result="bOnly"/>' +
    // 用 screen 而不是 arithmetic 相加：通道互不重叠时结果一样，
    // 但 alpha 不会叠到 3 倍（之前那圈青色细边就是 alpha 撑爆留下的）
    '<feBlend in="rOnly" in2="gOnly" mode="screen" result="rg"/>' +
    '<feBlend in="rg" in2="bOnly" mode="screen" result="rgb"/>' +
    '<feGaussianBlur in="rgb" stdDeviation="' + GLASS.blur + '"/>' +
    '</filter>'
  );
}

// 建一次就行：贴图和滤镜都跟卡片尺寸绑定，尺寸不变就一直复用
function ensureGlassFilter() {
  if (GLASS.ready) return true;
  let host = document.getElementById('ggGlassSvg');
  if (!host) {
    host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host.id = 'ggGlassSvg';
    host.setAttribute('width', '0');
    host.setAttribute('height', '0');
    host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    document.body.appendChild(host);
  }
  let mapUrl = '';
  try {
    mapUrl = buildGlassMap(GLASS.w, GLASS.h, GLASS.r, GLASS.bevel);
  } catch (err) {
    return false;
  }
  host.innerHTML = '<defs>' + glassFilterMarkup(mapUrl, GLASS.w, GLASS.h, GLASS.scale, GLASS.aberration) + '</defs>';
  // 真正把折射挂到卡片上：url(#…) 负责掰弯背景，后面的 saturate 是玻璃的"提色"。
  // 先写一条普通 blur 兜底——万一某个内核不认 backdrop-filter 里的 url()，
  // 它会把后一条整条丢掉，退回模糊玻璃，至少还是块玻璃。
  const fb = 'blur(20px) saturate(1.9)';
  const fx = 'url(#' + GLASS.id + ') saturate(1.35) brightness(1.03)';
  const fxHover = 'url(#' + GLASS.id + ') saturate(1.45) brightness(1.06)';
  const css =
    '#quickLinks .ql-item{-webkit-backdrop-filter:' + fb + ';backdrop-filter:' + fb + ';' +
    '-webkit-backdrop-filter:' + fx + ';backdrop-filter:' + fx + ';}' +
    '#quickLinks .ql-item:hover{-webkit-backdrop-filter:' + fb + ';backdrop-filter:' + fb + ';' +
    '-webkit-backdrop-filter:' + fxHover + ';backdrop-filter:' + fxHover + ';}';
  let styleEl = document.getElementById('ggGlassStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'ggGlassStyle';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = css;
  GLASS.ready = true;
  return true;
}

/* 快捷方式卡片的跟随高光 + 磁吸位移
   —— 只在 rAF 里统一写一次样式，rect 也只量一次缓存起来：
   以前每个 pointermove 都 getBoundingClientRect()（强制同步布局）+ 写 4 个自定义属性，
   144Hz 的鼠标下就是每帧一次样式重算 + 毛玻璃卡片重新光栅化，卡顿就是从这儿来的。 */
function initQuickLinksFx() {
  if (!quickLinksEl) return;

  let rectCache = new WeakMap();
  let pending = null;
  let raf = 0;

  function rectOf(item) {
    let r = rectCache.get(item);
    if (!r || !r.width || !r.height) {
      r = item.getBoundingClientRect();
      rectCache.set(item, r);
    }
    return r;
  }

  function flush() {
    raf = 0;
    const job = pending;
    pending = null;
    if (!job) return;
    const item = job.item;
    const r = rectOf(item);
    if (!r || !r.width || !r.height) return;
    const px = ((job.x - r.left) / r.width) * 100;
    const py = ((job.y - r.top) / r.height) * 100;
    item.style.setProperty('--mx', px.toFixed(1) + '%');
    item.style.setProperty('--my', py.toFixed(1) + '%');
    // 磁吸：最多朝光标偏 4px
    const ox = Math.max(-4, Math.min(4, ((job.x - (r.left + r.width / 2)) / (r.width / 2)) * 4));
    const oy = Math.max(-4, Math.min(4, ((job.y - (r.top + r.height / 2)) / (r.height / 2)) * 4));
    item.style.setProperty('--ox', ox.toFixed(1) + 'px');
    item.style.setProperty('--oy', oy.toFixed(1) + 'px');
  }

  quickLinksEl.addEventListener(
    'pointermove',
    (e) => {
      const item = e.target && e.target.closest ? e.target.closest('.ql-item') : null;
      if (!item) return;
      pending = { item, x: e.clientX, y: e.clientY };
      if (!raf) raf = window.requestAnimationFrame(flush);
    },
    { passive: true }
  );

  // 布局一变（改窗口大小、卡片重排）就把缓存整块换掉，下一次重新量
  const dropCache = () => {
    rectCache = new WeakMap();
  };
  window.addEventListener('resize', dropCache, { passive: true });

  quickLinksEl.addEventListener(
    'pointerleave',
    () => {
      Array.prototype.forEach.call(quickLinksEl.querySelectorAll('.ql-item'), (el) => {
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
        el.style.removeProperty('--ox');
        el.style.removeProperty('--oy');
      });
    },
    { passive: true }
  );
}

/* ------------------------------ 原子工作台 ------------------------------ */

// 两层结构：工作台（独立分区 = 独立登录状态）→ 页面。
// 只有当前页真的挂着 webview；切走的页面 webview 保留但 display:none，进程和声音都不停。

const WS_PAGE_ICON =
  '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h7l4 4V20.5h-11z"/><path d="M13.5 3.5v4h4"/></svg>';
const WS_CLOSE_ICON = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function wsNewId(prefix) {
  wsSeq += 1;
  return prefix + Date.now().toString(36) + wsSeq.toString(36) + Math.random().toString(36).slice(2, 5);
}

function wsFind(wsId) {
  if (!wsDoc || !wsId) return null;
  const list = wsDoc.workspaces || [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === wsId) return list[i];
  }
  return null;
}

function wsFindTab(wsId, pageId) {
  for (let i = 0; i < tabs.length; i += 1) {
    if (tabs[i].wsId === wsId && tabs[i].pageId === pageId) return tabs[i];
  }
  return null;
}

function wsPartition(wsId) {
  return 'persist:ws-' + wsId;
}

// 把标签页的实时地址/标题写回页面记录；纯函数，供持久化和改名共用
function wsApplyTabToPage(tab) {
  if (!tab || !tab.wsId || !wsDoc) return null;
  const ws = wsFind(tab.wsId);
  if (!ws) return null;
  let page = null;
  for (let i = 0; i < ws.pages.length; i += 1) {
    if (ws.pages[i].id === tab.pageId) {
      page = ws.pages[i];
      break;
    }
  }
  if (!page) return null;
  page.url = isBlankUrl(tab.url) ? '' : tab.url;
  if (tab.title) page.title = tab.title;
  if (tab.favicon) page.favicon = tab.favicon;
  return page;
}

function wsSyncDocFromTabs() {
  tabs.forEach((t) => wsApplyTabToPage(t));
}

function wsNoteTab(tab) {
  if (!wsMode || !tab || !tab.wsId) return;
  if (!wsApplyTabToPage(tab)) return;
  wsPersist();
  wsRenderSoon();
}

function wsSaveNow() {
  clearTimeout(wsSaveTimer);
  wsSaveTimer = 0;
  if (!wsDoc || !api.workspaces) return;
  try {
    api.workspaces.save(JSON.parse(JSON.stringify(wsDoc))).catch(() => {});
  } catch (err) {
    /* 存不下就等下一次 */
  }
}

// 500ms 合并写盘，和 history 一个思路，别每导航一次就整份重写
function wsPersist() {
  if (!wsDoc) return;
  wsSyncDocFromTabs();
  clearTimeout(wsSaveTimer);
  wsSaveTimer = setTimeout(wsSaveNow, 400);
}

function wsRenderSoon() {
  if (!wsMode || wsRename) return;
  clearTimeout(wsRenderTimer);
  wsRenderTimer = setTimeout(() => {
    wsRenderTimer = 0;
    wsRender();
  }, 120);
}

function wsCreateWorkspace() {
  let n = wsDoc.workspaces.length + 1;
  const names = new Set(wsDoc.workspaces.map((w) => w.name));
  let name = '工作台 ' + n;
  while (names.has(name)) {
    n += 1;
    name = '工作台 ' + n;
  }
  const ws = {
    id: wsNewId('w'),
    name,
    color: WS_COLORS[(n - 1) % WS_COLORS.length],
    mute: false,
    activePageId: null,
    pages: []
  };
  wsDoc.workspaces.push(ws);
  return ws;
}

// 工作台静音作用于它名下的所有活标签；之后新开的页面在 createTab 里继承
function wsApplyMute(ws) {
  if (!ws) return;
  tabs.forEach((tab) => {
    if (tab.wsId === ws.id) setTabMuted(tab, !!ws.mute);
  });
}

function wsToggleMute(ws) {
  if (!ws) return;
  ws.mute = !ws.mute;
  wsApplyMute(ws);
  wsPersist();
  wsRenderSoon();
  toast(ws.mute ? '已静音「' + (ws.name || '未命名工作台') + '」' : '已恢复「' + (ws.name || '未命名工作台') + '」的声音');
}

function wsAddPageRecord(ws, url) {
  const page = {
    id: wsNewId('p'),
    url: url || '',
    title: '新标签页',
    favicon: ''
  };
  ws.pages.push(page);
  return page;
}

// 当前页切到某个工作台的某个页面时，同步「当前在哪」
function wsFocus(wsId, pageId) {
  const ws = wsFind(wsId);
  if (!ws) return;
  wsDoc.activeId = ws.id;
  if (pageId) {
    const has = ws.pages.some((p) => p.id === pageId);
    if (has) ws.activePageId = pageId;
  }
  wsExpandedId = ws.id;
  wsPersist();
  wsRenderSoon();
}

// 打开页面：有活着的 webview 就直接激活，没有才按这个工作台的分区新建
function wsOpenPage(wsId, pageId) {
  const ws = wsFind(wsId);
  if (!ws) return;
  let page = null;
  for (let i = 0; i < ws.pages.length; i += 1) {
    if (ws.pages[i].id === pageId) {
      page = ws.pages[i];
      break;
    }
  }
  if (!page) {
    page = ws.pages.length ? ws.pages[0] : wsAddPageRecord(ws, '');
  }

  wsDoc.activeId = ws.id;
  ws.activePageId = page.id;
  wsExpandedId = ws.id;

  const live = wsFindTab(ws.id, page.id);
  if (live) {
    activate(live);
  } else {
    createTab(page.url || 'about:blank', {
      wsId: ws.id,
      pageId: page.id,
      partition: wsPartition(ws.id)
    });
    if (!isBlankUrl(page.url)) showStart(false);
  }
  wsPersist();
  wsRender();
  setTimeout(wsRefreshPreviews, 600);
}

function wsCurrentWorkspace() {
  return wsFind(wsDoc.activeId) || wsDoc.workspaces[0] || wsCreateWorkspace();
}

function wsNewPage() {
  if (!wsMode) return;
  if (wsFilter) wsSetFilter('');
  const ws = wsCurrentWorkspace();
  const page = wsAddPageRecord(ws, '');
  wsOpenPage(ws.id, page.id);
}

function wsNewWorkspace() {
  if (!wsMode) return;
  if (wsFilter) wsSetFilter('');
  const ws = wsCreateWorkspace();
  const page = wsAddPageRecord(ws, '');
  ws.activePageId = page.id;
  wsOpenPage(ws.id, page.id);
}

function wsOpenUrl(url) {
  const ws = wsCurrentWorkspace();
  const page = wsAddPageRecord(ws, url);
  wsOpenPage(ws.id, page.id);
}

function wsClosePage(wsId, pageId) {
  const ws = wsFind(wsId);
  if (!ws) return;
  let idx = -1;
  for (let i = 0; i < ws.pages.length; i += 1) {
    if (ws.pages[i].id === pageId) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return;

  const live = wsFindTab(wsId, pageId);
  if (live) destroyTab(live);
  ws.pages.splice(idx, 1);

  if (ws.activePageId === pageId) {
    const next = ws.pages[Math.min(idx, ws.pages.length - 1)] || null;
    ws.activePageId = next ? next.id : null;
  }

  if (wsDoc.activeId === wsId) {
    // 浏览器总得有个地方站：删光了就给一张空白页
    if (ws.pages.length) wsOpenPage(wsId, ws.activePageId);
    else wsOpenPage(wsId, wsAddPageRecord(ws, '').id);
  }
  wsPersist();
  wsRender();
}

function wsActivateWorkspace(wsId) {
  const ws = wsFind(wsId);
  if (!ws) return;
  wsDoc.activeId = ws.id;
  wsExpandedId = ws.id;
  let pageId = ws.activePageId;
  if (!pageId || !ws.pages.some((p) => p.id === pageId)) {
    pageId = ws.pages[0] ? ws.pages[0].id : null;
  }
  wsOpenPage(ws.id, pageId);
}

function wsAskDelete(wsId) {
  const ws = wsFind(wsId);
  if (!ws) return;
  const n = ws.pages.length;
  askConfirm({
    title: '删除工作台「' + (ws.name || '未命名') + '」？',
    desc:
      (n ? '里面 ' + n + ' 个页面会全部关闭，' : '') +
      '这个工作台独立保存的登录状态也会一并清除，无法撤销。',
    confirmText: '删除',
    onConfirm: () => wsDeleteWorkspace(wsId)
  });
}

function wsDeleteWorkspace(wsId) {
  const idx = wsDoc.workspaces.findIndex((w) => w.id === wsId);
  if (idx < 0) return;
  const ws = wsDoc.workspaces[idx];

  wsSyncDocFromTabs();
  tabs.slice().forEach((t) => {
    if (t.wsId === wsId) destroyTab(t);
  });
  wsDoc.workspaces.splice(idx, 1);
  if (wsExpandedId === wsId) wsExpandedId = null;
  if (api.workspaces) api.workspaces.clearPartition(wsId).catch(() => {});
  wsPreviews.delete(wsId);

  if (!wsDoc.workspaces.length) {
    const fresh = wsCreateWorkspace();
    fresh.activePageId = wsAddPageRecord(fresh, '').id;
    wsOpenPage(fresh.id, fresh.activePageId);
  } else if (wsDoc.activeId === wsId) {
    const next = wsDoc.workspaces[Math.min(idx, wsDoc.workspaces.length - 1)];
    wsActivateWorkspace(next.id);
  }
  wsPersist();
  wsRender();
}

// 双击工作台名改成自己的叫法（页面标题会被网站改写，所以只支持工作台改名）
function wsStartRename(wsId) {
  if (wsRename) return;
  const ws = wsFind(wsId);
  if (!ws || !wsListEl) return;
  const nameEl = wsListEl.querySelector('.ws-item[data-ws="' + wsId + '"] .ws-name');
  if (!nameEl) return;

  wsRename = true;
  const input = document.createElement('input');
  input.className = 'ws-page-rename';
  input.type = 'text';
  input.value = ws.name || '';
  input.spellcheck = false;
  nameEl.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = (commit) => {
    if (done) return;
    done = true;
    wsRename = false;
    const val = String(input.value || '').trim();
    if (commit && val) {
      ws.name = val.slice(0, 40);
      wsPersist();
    }
    wsRender();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
    e.stopPropagation();
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('mousedown', (e) => e.stopPropagation());
}

function wsSetFilter(value) {
  wsFilter = String(value == null ? '' : value).trim();
  if (wsSearchEl && wsSearchEl.value !== value) wsSearchEl.value = value || '';
  wsRender();
}

// 有声页面（mem:get 里带的 audible）→ 工作台行上的小橙点
function wsAudibleGids() {
  const out = [];
  const list = (memSnapshot && memSnapshot.tabs) || [];
  list.forEach((t) => {
    if (t.audible) out.push(t.id);
  });
  return out;
}

function wsIsAudible(ws, gids) {
  if (!gids.length) return false;
  for (let i = 0; i < ws.pages.length; i += 1) {
    const tab = wsFindTab(ws.id, ws.pages[i].id);
    if (!tab) continue;
    const gid = guestId(tab);
    if (gid && gids.indexOf(gid) >= 0) return true;
  }
  return false;
}

function wsLogoImg() {
  const img = new Image();
  img.className = 'ws-shot-logo';
  img.src = brandLogoSrc();
  img.alt = '';
  return img;
}

// 卡片里放这个工作台当前页的缩略图；还没截到图就先用配色 + logo 占位
function wsShotEl(ws) {
  const shot = document.createElement('div');
  shot.className = 'ws-shot';
  shot.dataset.ws = ws.id;
  const url = wsPreviews.get(ws.id);
  if (url) {
    const img = new Image();
    img.className = 'ws-shot-img';
    img.alt = '';
    img.src = url;
    shot.appendChild(img);
  } else {
    // 还没截到图（多为空白页/起始页）：画一个迷你起始页，白底 + logo + 搜索框，不渲染粒子
    shot.classList.add('ws-shot-start');
    const inner = document.createElement('div');
    inner.className = 'ws-mini-start';
    inner.appendChild(wsLogoImg());
    const bar = document.createElement('div');
    bar.className = 'ws-mini-search';
    inner.appendChild(bar);
    shot.appendChild(inner);
  }
  return shot;
}

function wsScreenEl(ws) {
  const screen = document.createElement('div');
  screen.className = 'ws-screen';

  const bar = document.createElement('div');
  bar.className = 'ws-screen-bar';

  const chip = document.createElement('i');
  chip.className = 'ws-chip';
  chip.style.background = ws.color || '#5b8def';

  const nameEl = document.createElement('span');
  nameEl.className = 'ws-name';
  nameEl.textContent = ws.name || '未命名工作台';

  const sub = document.createElement('span');
  sub.className = 'ws-sub';
  sub.textContent = ws.pages.length ? ws.pages.length + ' 页' : '空';

  // 内存合计由 renderMem 每轮刷新；这里先占位
  const mem = document.createElement('span');
  mem.className = 'ws-mem';

  const dot = document.createElement('span');
  dot.className = 'ws-dot';

  bar.appendChild(chip);
  bar.appendChild(nameEl);
  bar.appendChild(sub);
  bar.appendChild(mem);
  bar.appendChild(dot);
  screen.appendChild(bar);
  screen.appendChild(wsShotEl(ws));
  return screen;
}

/* 缩略图：直接问 webview 要一帧（隐藏页拿到的就是最后一次画出来的画面） */

// 缩略图很小，降到 140px 换更快的 0.5s 级刷新
const WS_PREVIEW_W = 140;

function wsActivePageTab(ws) {
  if (!ws) return null;
  let pageId = ws.activePageId;
  if (!pageId || !ws.pages.some((p) => p.id === pageId)) {
    pageId = ws.pages[0] ? ws.pages[0].id : null;
  }
  return pageId ? wsFindTab(ws.id, pageId) : null;
}

async function wsCaptureTab(tab) {
  if (!tab || !tab.el) return '';
  // 空白页截出来是黑的，留给占位图（配色 + logo）更好看
  if (isBlankUrl(tab.url)) return '';
  try {
    const img = await Promise.race([
      tab.el.capturePage(),
      new Promise((resolve) => setTimeout(() => resolve(null), 1500))
    ]);
    if (!img || img.isEmpty()) return '';
    const size = img.getSize();
    const small = size.width > WS_PREVIEW_W ? img.resize({ width: WS_PREVIEW_W }) : img;
    // 沙箱渲染进程里 toJPEG 返回的 Buffer 跨上下文不可用，toDataURL 不依赖 Buffer
    const url = small.toDataURL();
    return /^data:image\//.test(url || '') ? url : '';
  } catch (err) {
    return '';
  }
}

function wsApplyShot(wsId) {
  const url = wsPreviews.get(wsId);
  if (!url || !wsListEl) return;
  const shot = wsListEl.querySelector('.ws-shot[data-ws="' + wsId + '"]');
  if (!shot) return;
  let img = shot.querySelector('.ws-shot-img');
  if (!img) {
    shot.innerHTML = '';
    shot.removeAttribute('style');
    img = new Image();
    img.className = 'ws-shot-img';
    img.alt = '';
    shot.appendChild(img);
  }
  if (img.getAttribute('src') !== url) img.src = url;
}

// 逐个截，别一口气把 GPU 打满；窗口不可见时跳过
async function wsRefreshPreviews() {
  if (!wsMode || document.hidden || wsPreviewBusy) return;
  wsPreviewBusy = true;
  try {
    // 只截滚动到视野内的工作台：滚出去的保留最后一帧，省掉大部分 capturePage 开销
    const visible = wsVisibleIds();
    const list = visible.size
      ? wsDoc.workspaces.filter((w) => visible.has(w.id))
      : wsDoc.workspaces.slice();
    for (let i = 0; i < list.length; i += 1) {
      if (!wsMode) break;
      const ws = list[i];
      const url = await wsCaptureTab(wsActivePageTab(ws));
      if (url) {
        wsPreviews.set(ws.id, url);
        wsApplyShot(ws.id);
      }
    }
  } finally {
    wsPreviewBusy = false;
  }
}

// 当前滚进列表可视区的工作台 id 集合
function wsVisibleIds() {
  const ids = new Set();
  if (!wsListEl) return ids;
  const box = wsListEl.getBoundingClientRect();
  const items = wsListEl.querySelectorAll('.ws-item');
  for (let i = 0; i < items.length; i += 1) {
    const r = items[i].getBoundingClientRect();
    if (r.bottom > box.top && r.top < box.bottom) ids.add(items[i].dataset.ws);
  }
  return ids;
}

function wsPreviewMs() {
  const v = parseInt(settingsValues.wsPreviewInterval, 10);
  return Number.isFinite(v) && v >= 200 ? v : 500;
}

function wsStartPreview() {
  if (wsPreviewTimer) return;
  // 频率可在「设置 → 工作台」里调；靠小尺寸 + 低 JPEG 质量把开销压下来
  wsPreviewTimer = setInterval(wsRefreshPreviews, wsPreviewMs());
  wsRefreshPreviews();
}

function wsRestartPreview() {
  if (!wsPreviewTimer) return;
  clearInterval(wsPreviewTimer);
  wsPreviewTimer = setInterval(wsRefreshPreviews, wsPreviewMs());
}

function wsStopPreview() {
  clearInterval(wsPreviewTimer);
  wsPreviewTimer = 0;
  wsPreviewBusy = false;
}

function wsPageEl(ws, page, active) {
  const el = document.createElement('div');
  el.className = 'ws-page' + (active ? ' active' : '');
  el.dataset.ws = ws.id;
  el.dataset.page = page.id;

  const fav = document.createElement('span');
  fav.className = 'ws-p-fav';
  if (page.favicon) {
    const img = new Image();
    img.onerror = () => {
      fav.innerHTML = WS_PAGE_ICON;
    };
    img.src = page.favicon;
    fav.appendChild(img);
  } else {
    fav.innerHTML = WS_PAGE_ICON;
  }

  const title = document.createElement('span');
  title.className = 'ws-p-title';
  title.textContent = page.title || hostOf(page.url) || '新标签页';

  const close = document.createElement('button');
  close.className = 'ws-p-close';
  close.title = '关闭页面';
  close.innerHTML = WS_CLOSE_ICON;

  el.appendChild(fav);
  el.appendChild(title);
  el.appendChild(close);
  return el;
}

function wsRender() {
  if (wsRailPop) wsRailPop.classList.add('hidden');
  if (!wsMode || !wsListEl || wsRename) return;
  const q = wsFilter.toLowerCase();
  const activeWsId = wsDoc.activeId;
  const gids = wsAudibleGids();
  const frag = document.createDocumentFragment();
  let shown = 0;

  wsDoc.workspaces.forEach((ws) => {
    const nameHit = !q || String(ws.name || '').toLowerCase().indexOf(q) >= 0;
    const pageHit = (p) =>
      !q ||
      String(p.title || '').toLowerCase().indexOf(q) >= 0 ||
      String(p.url || '').toLowerCase().indexOf(q) >= 0;
    const visiblePages = ws.pages.filter((p) => nameHit || pageHit(p));
    if (!nameHit && !visiblePages.length) return;
    shown += 1;

    const item = document.createElement('div');
    item.className = 'ws-item';
    item.dataset.ws = ws.id;
    if (ws.id === activeWsId) item.classList.add('active');
    if (q || wsExpandedId === ws.id) item.classList.add('open');
    if (wsIsAudible(ws, gids)) item.classList.add('audible');
    if (ws.mute) item.classList.add('muted');

    item.appendChild(wsScreenEl(ws));

    // 悬停时左上角出现的删除按钮（整个工作台关掉）
    const del = document.createElement('button');
    del.className = 'ws-del';
    del.title = '关闭这个工作台';
    del.innerHTML = TRASH_SVG;
    item.appendChild(del);

    // 右侧喇叭：静音整个工作台（后台工作台的标签不会被销毁，会继续发声）
    const snd = document.createElement('button');
    snd.className = 'ws-sound';
    snd.title = ws.mute ? '取消静音这个工作台' : '静音这个工作台';
    snd.innerHTML = ws.mute ? SOUND_OFF_SVG : SOUND_ON_SVG;
    snd.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      wsToggleMute(ws);
    });
    item.appendChild(snd);

    // 页面标签只在悬浮面板里展示，侧栏卡片下方不再铺开页面行
    frag.appendChild(item);
  });

  if (!shown) {
    const empty = document.createElement('div');
    empty.className = 'ws-empty';
    empty.textContent = wsDoc.workspaces.length ? '没有找到匹配的工作台' : '还没有工作台';
    frag.appendChild(empty);
  }
  wsListEl.innerHTML = '';
  wsListEl.appendChild(frag);
  wsRenderRail();
}

/* 右侧短横条导航：一个横条对应一个当前可见的工作台 */
function wsRenderRail() {
  if (!wsRailEl) return;
  const items = wsListEl ? Array.prototype.slice.call(wsListEl.querySelectorAll('.ws-item')) : [];
  wsRailEl.innerHTML = '';
  items.forEach((item) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'ws-rail-dot';
    dot.dataset.ws = item.dataset.ws;
    if (wsDoc && item.dataset.ws === wsDoc.activeId) dot.classList.add('active');
    dot.setAttribute('aria-label', (wsFind(item.dataset.ws) || {}).name || '工作台');
    wsRailEl.appendChild(dot);
  });
  wsRailSync();
}

/* 悬浮横条弹出的快捷面板：工作台名 +（多于一个页面时）页面列表 */
function wsRailEnsurePop() {
  if (wsRailPop) return wsRailPop;
  wsRailPop = document.createElement('div');
  wsRailPop.className = 'ws-rail-pop hidden';
  document.body.appendChild(wsRailPop);
  wsRailPop.addEventListener('mouseenter', () => clearTimeout(wsRailHideTimer));
  wsRailPop.addEventListener('mouseleave', wsRailHidePop);
  wsRailPop.addEventListener('click', (e) => {
    // 行右侧的喇叭：工作台行静音整个工作台，页面行静音该标签页
    const snd = e.target.closest('.wrp-sound');
    if (snd) {
      e.preventDefault();
      e.stopPropagation();
      const wsId = snd.dataset.ws;
      const pageId = snd.dataset.page;
      if (pageId) {
        const tab = wsFindTab(wsId, pageId);
        if (tab) setTabMuted(tab, !tab.muted);
        const muted = !!(tab && tab.muted);
        snd.classList.toggle('muted', muted);
        snd.innerHTML = muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
        snd.title = muted ? '取消静音页面' : '静音页面';
      } else {
        const ws = wsFind(wsId);
        if (ws) wsToggleMute(ws);
        const muted = !!(ws && ws.mute);
        snd.classList.toggle('muted', muted);
        snd.innerHTML = muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
        snd.title = muted ? '取消静音工作台' : '静音工作台';
      }
      return;
    }
    // 行右侧的删除按钮：工作台行删整个工作台，页面行删该页面
    const del = e.target.closest('.wrp-del');
    if (del) {
      e.stopPropagation();
      const wsId = del.dataset.ws;
      const pageId = del.dataset.page;
      wsRailHidePop();
      if (pageId) wsClosePage(wsId, pageId);
      else wsAskDelete(wsId);
      return;
    }
    const row = e.target.closest('.wrp-row');
    if (!row) return;
    const wsId = row.dataset.ws;
    const pageId = row.dataset.page;
    wsRailHidePop();
    if (pageId) {
      wsOpenPage(wsId, pageId);
    } else {
      const ws = wsFind(wsId);
      wsOpenPage(wsId, ws && ws.activePageId);
    }
  });
  return wsRailPop;
}

function wsRailHidePop() {
  clearTimeout(wsRailHideTimer);
  if (!wsRailPop || wsRailPop.classList.contains('hidden')) return;
  // 播放淡出；用 class 守卫代替计数器，期间若重新悬浮则不会误收起
  const pop = wsRailPop;
  pop.classList.remove('showing');
  pop.classList.add('hiding');
  setTimeout(() => {
    if (pop.classList.contains('hiding')) {
      pop.classList.remove('hiding');
      pop.classList.add('hidden');
    }
  }, 190);
}

function wsRailScheduleHide() {
  clearTimeout(wsRailHideTimer);
  wsRailHideTimer = setTimeout(wsRailHidePop, 160);
}

/* 悬浮整条导航轨：一次列出所有工作台；多于一个页面的工作台再列出其页面 */
function wsRailShowPopAll() {
  if (!wsRailEl || !wsDoc || !wsMode) return;
  const pop = wsRailEnsurePop();
  clearTimeout(wsRailHideTimer);
  pop.innerHTML = '';
  let rowIndex = 0;
  const stagger = (el) => {
    el.style.animationDelay = Math.min(rowIndex, 24) * 16 + 'ms';
    rowIndex += 1;
  };

  // 每行右侧的删除按钮：悬浮该行才出现
  const mkDel = (wsId, pageId, label) => {
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'wrp-del';
    del.title = '删除' + label;
    del.innerHTML = TRASH_SVG;
    del.dataset.ws = wsId;
    if (pageId) del.dataset.page = pageId;
    return del;
  };

  const mkSound = (wsId, pageId, muted, label) => {
    const snd = document.createElement('button');
    snd.type = 'button';
    snd.className = 'wrp-sound' + (muted ? ' muted' : '');
    snd.title = (muted ? '取消静音' : '静音') + label;
    snd.innerHTML = muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
    snd.dataset.ws = wsId;
    if (pageId) snd.dataset.page = pageId;
    return snd;
  };

  wsDoc.workspaces.forEach((ws, i) => {
    const head = document.createElement('div');
    head.className = 'wrp-row wrp-head' + (ws.id === wsDoc.activeId ? ' on' : '');
    head.dataset.ws = ws.id;
    head.setAttribute('role', 'button');
    head.setAttribute('tabindex', '0');
    head.textContent = (ws.name || '工作台 ' + (i + 1)) + ' · ' + ws.pages.length + ' 页';
    head.appendChild(mkSound(ws.id, null, !!ws.mute, '工作台'));
    head.appendChild(mkDel(ws.id, null, '工作台'));
    stagger(head);
    pop.appendChild(head);

    // 每个工作台下面都列出它的标签页；只有「当前工作台的当前页面」点与线同时亮
    ws.pages.forEach((page) => {
      const row = document.createElement('div');
      row.className =
        'wrp-row wrp-page' +
        (ws.id === wsDoc.activeId && page.id === ws.activePageId ? ' on' : '');
      row.dataset.ws = ws.id;
      row.dataset.page = page.id;
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');
      row.textContent = page.title || hostOf(page.url) || '新页面';
      // 只有活着的页面才有声音可静音
      const live = wsFindTab(ws.id, page.id);
      if (live) row.appendChild(mkSound(ws.id, page.id, !!live.muted, '页面'));
      row.appendChild(mkDel(ws.id, page.id, '页面'));
      stagger(row);
      pop.appendChild(row);
    });
  });

  // 先让面板参与布局（仍透明）再测量，否则 display:none 下 offsetHeight=0 会让定位落到视口外
  pop.classList.remove('hidden', 'hiding', 'showing');
  const r = wsRailEl.getBoundingClientRect();
  const h = pop.offsetHeight;
  // 紧贴轨道右侧（挨着横条滚动条），垂直位置对齐标注区域（约视口 28% 处），不遮挡左侧工作台
  const left = r.right + 7;
  const top = Math.max(12, Math.min(Math.round(window.innerHeight * 0.283), window.innerHeight - h - 12));
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';

  // 强制 reflow 后播放入场动画
  void pop.offsetWidth;
  pop.classList.add('showing');
}

/* 列表滚到哪个工作台，哪个横条亮：取离列表可视区中心最近的那张卡 */
function wsRailSync() {
  if (!wsRailEl || !wsListEl) return;
  const items = Array.prototype.slice.call(wsListEl.querySelectorAll('.ws-item'));
  if (!items.length) return;
  const rect = wsListEl.getBoundingClientRect();
  const mid = rect.top + rect.height / 2;
  let best = null;
  let bestDist = Infinity;
  items.forEach((item) => {
    const r = item.getBoundingClientRect();
    const dist = Math.abs(r.top + r.height / 2 - mid);
    if (dist < bestDist) {
      bestDist = dist;
      best = item;
    }
  });
  Array.prototype.forEach.call(wsRailEl.children, (dot) => {
    // on = 蓝色，表示当前滚动位置；active = 绿色，表示当前停留的工作台
    dot.classList.toggle('on', !!best && dot.dataset.ws === best.dataset.ws);
    dot.classList.toggle('active', !!wsDoc && dot.dataset.ws === wsDoc.activeId);
  });
}

function wsRailJump(wsId) {
  if (!wsListEl) return;
  const item = wsListEl.querySelector('.ws-item[data-ws="' + wsId + '"]');
  if (!item) return;
  const rect = wsListEl.getBoundingClientRect();
  const r = item.getBoundingClientRect();
  const delta = r.top + r.height / 2 - (rect.top + rect.height / 2);
  wsListEl.scrollTo({ top: wsListEl.scrollTop + delta, behavior: 'auto' });
}

function wsAskEnter() {
  const n = wsDoc && wsDoc.workspaces.length;
  askConfirm({
    title: '开启原子工作台？',
    desc: n
      ? '左侧会展开工作台列表并恢复上次保存的页面；每个工作台使用独立的登录状态，互不串号。顶部标签栏会暂时收起。'
      : '左侧会展开工作台列表，把当前页面收进去；每个工作台使用独立的登录状态，互不串号。顶部标签栏会暂时收起。',
    confirmText: '开启',
    onConfirm: () => enterWorkspaceMode()
  });
}

function wsAskExit() {
  askConfirm({
    title: '退出原子工作台？',
    desc: '退出后所有工作台都会被清空，只保留当前停留的这个页面，无法恢复。',
    confirmText: '退出',
    onConfirm: () => exitWorkspaceMode()
  });
}

function enterWorkspaceMode(opts) {
  if (wsMode || !wsDoc) return;
  const restore = !!(opts && opts.restore);

  // 开机恢复时顺手建的空标签页直接扔掉，回到上次的页面
  if (restore) {
    tabs.filter((t) => !t.wsId && isBlankUrl(t.url)).forEach((t) => destroyTab(t));
  }

  if (!wsDoc.workspaces.length) wsDoc.activeId = wsCreateWorkspace().id;
  if (!wsFind(wsDoc.activeId)) wsDoc.activeId = wsDoc.workspaces[0].id;

  wsMode = true;

  // 经典模式里的标签页收进当前工作台（分区不变，登录状态不会掉）
  const host = wsFind(wsDoc.activeId);
  tabs.slice().forEach((t) => {
    if (t.wsId) return;
    const page = wsAddPageRecord(host, isBlankUrl(t.url) ? '' : t.url);
    t.wsId = host.id;
    t.pageId = page.id;
    wsApplyTabToPage(t);
    if (host.mute) setTabMuted(t, true);
  });

  const cur = activeTab();
  let targetWsId = cur && cur.wsId ? cur.wsId : wsDoc.activeId;
  const targetWs = wsFind(targetWsId) || wsDoc.workspaces[0];
  targetWsId = targetWs.id;
  let targetPageId = cur && cur.wsId === targetWsId && cur.pageId ? cur.pageId : '';
  if (!targetPageId) targetPageId = targetWs.activePageId || (targetWs.pages[0] && targetWs.pages[0].id);

  document.body.classList.add('ws-on');
  if (wsSidebarEl) wsSidebarEl.setAttribute('aria-hidden', 'false');
  if (btnWs) btnWs.classList.add('on');
  wsDoc.enabled = true;

  wsOpenPage(targetWsId, targetPageId);
  wsStartPreview();
  wsSaveNow();
  toast('原子工作台已开启');
}

function exitWorkspaceMode() {
  if (!wsMode) return;
  const keep = activeTab();

  // 先把活着页面的地址收回记录，再只留当前页，其余全部销毁
  wsSyncDocFromTabs();
  tabs.slice().forEach((t) => {
    if (t !== keep) destroyTab(t);
  });

  // 退出即清空所有工作台，只保留当前停留的页面（不碰分区，避免登录状态被连带清掉）
  if (wsDoc) {
    wsDoc.workspaces = [];
    wsDoc.activeId = '';
  }
  // 当前页面脱掉工作台归属，变成普通标签页
  if (keep) {
    keep.wsId = '';
    keep.pageId = '';
  }

  wsMode = false;
  wsStopPreview();
  wsPreviews.clear();
  wsDoc.enabled = false;
  wsExpandedId = null;
  if (wsSearchEl) wsSearchEl.value = '';
  wsFilter = '';
  document.body.classList.remove('ws-on');
  if (wsSidebarEl) wsSidebarEl.setAttribute('aria-hidden', 'true');
  if (btnWs) btnWs.classList.remove('on');
  if (wsListEl) wsListEl.innerHTML = '';

  if (!tabs.length) createTab();
  wsSaveNow();
  toast('已退出原子工作台，工作台已清空');
}

// 进入工作模式不再弹确认，直接开；退出保留确认（因为会清空工作台）
if (btnWs) btnWs.addEventListener('click', () => (wsMode ? wsAskExit() : enterWorkspaceMode()));

if (wsNewPageBtn) {
  wsNewPageBtn.addEventListener('click', () => {
    if (!wsMode) return;
    wsNewPage();
    startInput.value = '';
    startInput.focus();
  });
}
if (wsNewWsBtn) {
  wsNewWsBtn.addEventListener('click', () => {
    if (!wsMode) return;
    wsNewWorkspace();
    startInput.value = '';
    startInput.focus();
  });
}
if (wsSearchEl) {
  wsSearchEl.addEventListener('input', () => {
    wsFilter = String(wsSearchEl.value || '').trim();
    wsRender();
  });
}

if (wsListEl) {
  wsListEl.addEventListener('click', (e) => {
    const del = e.target.closest('.ws-del');
    if (del) {
      const item = del.closest('.ws-item');
      if (item) wsAskDelete(item.dataset.ws);
      return;
    }
    const close = e.target.closest('.ws-p-close');
    if (close) {
      const pageEl = close.closest('.ws-page');
      if (pageEl) wsClosePage(pageEl.dataset.ws, pageEl.dataset.page);
      return;
    }
    const pageEl = e.target.closest('.ws-page');
    if (pageEl) {
      wsOpenPage(pageEl.dataset.ws, pageEl.dataset.page);
      return;
    }
    const screen = e.target.closest('.ws-screen');
    if (screen) {
      const item = screen.closest('.ws-item');
      if (!item) return;
      const wsId = item.dataset.ws;
      if (wsId === wsDoc.activeId && wsExpandedId === wsId) {
        wsExpandedId = null; // 再点一次收起页面列表
        wsRender();
      } else {
        wsActivateWorkspace(wsId);
      }
    }
  });

  wsListEl.addEventListener('dblclick', (e) => {
    const name = e.target.closest('.ws-name');
    if (name) {
      const item = name.closest('.ws-item');
      if (item) wsStartRename(item.dataset.ws);
    }
  });
  wsListEl.addEventListener('scroll', wsRailSync);
}

if (wsRailEl) {
  wsRailEl.addEventListener('click', (e) => {
    const dot = e.target.closest('.ws-rail-dot');
    if (dot) wsRailJump(dot.dataset.ws);
  });
  wsRailEl.addEventListener('mouseenter', wsRailShowPopAll);
  wsRailEl.addEventListener('mouseleave', wsRailScheduleHide);
}

// 自测/排查用
window.__wsState = () => ({
  on: wsMode,
  enabled: !!(wsDoc && wsDoc.enabled),
  activeId: wsDoc ? wsDoc.activeId : null,
  expandedId: wsExpandedId,
  filter: wsFilter,
  bodyClass: document.body.className,
  btnOn: btnWs ? btnWs.classList.contains('on') : false,
  sidebarWidth: wsSidebarEl ? Math.round(wsSidebarEl.getBoundingClientRect().width) : 0,
  wsCount: wsDoc ? wsDoc.workspaces.length : 0,
  listItems: wsListEl ? wsListEl.querySelectorAll('.ws-item').length : 0,
  pageRows: wsListEl ? wsListEl.querySelectorAll('.ws-page').length : 0,
  screenCards: wsListEl ? wsListEl.querySelectorAll('.ws-screen').length : 0,
  shots: wsListEl ? wsListEl.querySelectorAll('.ws-shot').length : 0,
  previews: wsPreviews.size,
  workspaces: wsDoc
    ? wsDoc.workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        mute: !!w.mute,
        activePageId: w.activePageId,
        pages: w.pages.map((p) => ({ id: p.id, url: p.url, title: p.title }))
      }))
    : [],
  tabs: tabs.map((t) => ({
    id: t.id,
    gid: guestId(t),
    wsId: t.wsId || '',
    pageId: t.pageId || '',
    muted: !!t.muted,
    url: t.url || '',
    partition: (t.el && t.el.getAttribute('partition')) || ''
  }))
});

// 自测专用：把界面里的工作台状态清空（配合 ctl.getWorkspaces().reset()）
window.__wsDocReset = () => {
  wsDoc = { version: 1, enabled: false, activeId: null, workspaces: [] };
  wsExpandedId = null;
  wsFilter = '';
  wsAudibleSig = '';
  wsStopPreview();
  wsPreviews.clear();
  if (wsSearchEl) wsSearchEl.value = '';
  if (wsListEl) wsListEl.innerHTML = '';
  return window.__wsState();
};

/* ------------------------------ 启动 ------------------------------ */

// 设置要等 IPC 回来才知道，先用上次落地的结果把底色定住，避免深色主题开机闪白
try {
  if (localStorage.getItem('gg-theme') === 'dark') document.body.classList.add('theme-dark');
} catch (err) {
  /* localStorage 不可用就算了 */
}

(async function init() {
  try {
    flashInfo = await api.app.info();
    const res = await api.settings.get();
    syncSwitches(res.values);
    if (api.brand && typeof api.brand.get === 'function') await loadBrand();
    else applyBrandUi();
    settingsLoaded = true;
  } catch (err) {
    syncSwitches(settingsValues);
    applyBrandUi();
  }

  // 工作台列表 + 上次是否开着（关着就是默认的经典布局）
  try {
    const loaded = await api.workspaces.load();
    if (loaded && loaded.ok && loaded.doc) wsDoc = loaded.doc;
  } catch (err) {
    /* 读不到就用空文档，按经典布局跑 */
  }

  const demo = await api.app.demoPage();
  const demoEl = $('demoShortcut');
  if (demo && demoEl) {
    demoEl.dataset.url = demo;
    demoEl.classList.remove('hidden');
    demoEl.addEventListener('click', () => go(demo));
  }

  let restoredSession = null;
  try {
    if (api.kernel && typeof api.kernel.restore === 'function') restoredSession = await api.kernel.restore();
  } catch (err) {
    restoredSession = null;
  }
  if (!restoredSession || typeof restoredSession !== 'object') restoredSession = null;
  const sessionTabs = restoredSession && Array.isArray(restoredSession.tabs) ? restoredSession.tabs : [];

  const start = await api.app.startUrl();
  createTab();
  renderQuickLinks();
  initStartFx();
  initDinoGame();
  initQuickLinksFx();
  loadBackgroundState();

  let restoredFlat = false;
  // 自测固定从经典布局开跑，避免上次中断留下的工作台状态干扰前面的用例
  if (wsDoc.enabled && wsDoc.workspaces.length && !(flashInfo && flashInfo.selfTest)) {
    enterWorkspaceMode({ restore: true });
    if (restoredSession && restoredSession.triggerUrl) {
      const ws = wsFind(wsDoc.activeId) || wsDoc.workspaces[0];
      if (ws && Array.isArray(ws.pages)) {
        let page = null;
        for (let i = 0; i < ws.pages.length; i += 1) {
          if (ws.pages[i].id === ws.activePageId) {
            page = ws.pages[i];
            break;
          }
        }
        if (page && page.url !== restoredSession.triggerUrl) {
          page.url = restoredSession.triggerUrl;
          wsPersist();
          const cur = activeTab();
          if (cur) go(restoredSession.triggerUrl);
        }
      }
    }
  } else if (sessionTabs.length && !(flashInfo && flashInfo.selfTest)) {
    tabs.slice().forEach((t) => destroyTab(t));
    let activeRestored = null;
    sessionTabs.forEach((item, i) => {
      const info = item && typeof item === 'object' ? item : {};
      const tab = createTab(typeof info.url === 'string' ? info.url : 'about:blank', {
        activate: false,
        muted: !!info.muted,
        title: info.title || '新标签页'
      });
      if (!activeRestored && info.active) activeRestored = tab;
      if (i === sessionTabs.length - 1 && !activeRestored) activeRestored = tab;
    });
    if (!tabs.length) createTab();
    activate(activeRestored || tabs[0]);
    restoredFlat = true;
    const cur = activeTab();
    if (cur && !isBlankUrl(cur.url)) showStart(false);
  }

  if (restoredFlat) {
    const cur = activeTab();
    if (!cur || isBlankUrl(cur.url)) {
      showStart(true);
      startInput.focus();
    }
  } else if (start) {
    go(start);
  } else if (!wsMode) {
    showStart(true);
    startInput.focus();
  }
  refreshFlashHosts();
})();
