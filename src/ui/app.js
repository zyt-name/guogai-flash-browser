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
const btnClear = $('btnClear');
const progress = $('progress');
const securityIcon = $('securityIcon');
const lockIcon = $('lockIcon');
const globeIcon = $('globeIcon');
const zoomChip = $('zoomChip');
const tabTitleMirror = $('tabTitle');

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
const setDownloads = $('setDownloads');
const setBlockLocalFile = $('setBlockLocalFile');
const setTrustCerts = $('setTrustCerts');
const setStartFx = $('setStartFx');
const setQuicklinks = $('setQuicklinks');
const setTheme = $('setTheme');
const setClearOnExit = $('setClearOnExit');
const cacheDesc = $('cacheDesc');
const btnClearCache = $('btnClearCache');
const btnClearSites = $('btnClearSites');
const btnClearHistory2 = $('btnClearHistory2');
const settingsHistoryDesc = $('settingsHistoryDesc');
const aboutEngine = $('aboutEngine');
const aboutCore = $('aboutCore');
const aboutBlocked = $('aboutBlocked');
const aboutData = $('aboutData');
const aboutDataPath = $('aboutDataPath');
const aboutDataMode = $('aboutDataMode');
const btnOpenData = $('btnOpenData');

/* ------------------------------ 状态 ------------------------------ */

let tabs = [];
let activeId = null;
let tabSeq = 0;

let currentState = { url: '', title: '', loading: false, canGoBack: false, canGoForward: false, secure: false };
let historyOpen = false;
let settingsOpen = false;
let toastTimer = null;
let flashInfo = null;
let settingsValues = {
  downloadsEnabled: false,
  blockLocalFile: true,
  clearCacheOnExit: false,
  startFx: 'field',
  showQuicklinks: true,
  theme: 'light',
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
    document.title = tab.title === '新标签页' ? '锅盖浏览器' : `${tab.title} - 锅盖浏览器`;
  }
}

function setTabFavicon(tab, url) {
  const box = tab.tabEl.querySelector('.tab-favicon');
  if (!box) return;
  if (!url) {
    box.innerHTML = '<img src="logo.png" alt="" />';
    return;
  }
  const img = new Image();
  img.onload = () => {
    box.innerHTML = '';
    box.appendChild(img);
  };
  img.onerror = () => {};
  img.src = url;
}

function setTabSpinner(tab, on) {
  const sp = tab.tabEl.querySelector('.tab-spinner');
  if (sp) sp.classList.toggle('on', !!on);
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
  // 允许 window.open / target=_blank 触发 new-window，主进程会把它转成新标签页
  el.setAttribute('allowpopups', '');
  el.setAttribute('src', url || 'about:blank');
  el.className = 'view';
  viewsHost.appendChild(el);

  const tabEl = document.createElement('div');
  tabEl.className = 'tab';
  tabEl.dataset.id = String(id);
  tabEl.innerHTML =
    '<span class="tab-favicon"><img src="logo.png" alt="" /></span>' +
    '<span class="tab-title">新标签页</span>' +
    '<span class="tab-spinner"></span>' +
    '<button class="tab-close" title="关闭标签页">' +
    '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  tabstrip.appendChild(tabEl);

  const tab = { id, el, tabEl, title: '新标签页', url: url || '', pendingUrl: null, loading: false };

  tabEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.tab-close')) return;
    activate(tab);
  });
  tabEl.addEventListener('click', (e) => {
    if (e.target.closest('.tab-close')) {
      e.preventDefault();
      closeTab(tab);
    }
  });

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
  syncActiveToMain(tab);
  setTabLabel(tab, tab.title);
  if (isBlankUrl(tab.url)) showStart(true);
}

function closeTab(tab) {
  const idx = tabs.indexOf(tab);
  if (idx < 0) return;
  const wasActive = tab.id === activeId;

  tabs.splice(idx, 1);
  try {
    tab.el.remove();
  } catch (err) {
    /* ignore */
  }
  tab.tabEl.remove();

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
btnClear.addEventListener('click', () => askClearHistory());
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
    refreshCacheInfo();
    refreshAbout();
    refreshPwdList();
  }
}

// 设置里的「显示快捷方式」：关掉后整排卡片不占位，logo/标题/搜索栏回到正中
function applyQuicklinks(show) {
  if (!startPage) return;
  startPage.classList.toggle('no-quicklinks', !show);
}

function syncSwitches(values) {
  settingsValues = values;
  setDownloads.checked = !!values.downloadsEnabled;
  setBlockLocalFile.checked = !!values.blockLocalFile && values.blockLocalFile !== false;
  setTrustCerts.checked = values.trustAllCerts !== false;
  setClearOnExit.checked = !!values.clearCacheOnExit;
  const showQuick = values.showQuicklinks !== false;
  if (setQuicklinks) setQuicklinks.checked = showQuick;
  applyQuicklinks(showQuick);
  applyTheme(values.theme || 'light');

  const mode = normStartFx(values.startFx);
  if (window.__startFxState && typeof applyStartFxMode === 'function') {
    applyStartFxMode(mode, true); // 设置面板里改了，首页立刻换
  }
  syncFxButtons(mode);
}

// 设置里的「粒子效果」分段按钮：高亮当前项
function syncFxButtons(mode) {
  if (!setStartFx) return;
  const cur = mode || startFxMode;
  Array.prototype.forEach.call(setStartFx.querySelectorAll('.sp-seg-btn'), (btn) => {
    btn.classList.toggle('active', btn.dataset.fx === cur);
  });
}

const FX_NAMES = { field: '力场胶囊', links: '点线网络', none: '无' };

async function chooseStartFx(mode) {
  const next = normStartFx(mode);
  syncFxButtons(next); // 先给反馈，别等 IPC
  applyStartFxMode(next, true);
  try {
    const values = await api.settings.set({ startFx: next });
    syncSwitches(values);
    toast('起始页粒子效果：' + FX_NAMES[next]);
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
  if (!flashInfo) flashInfo = await api.app.info();
  aboutEngine.textContent = flashInfo.engine
    ? `${flashInfo.engine} ${flashInfo.engineVersion}（内置）`
    : `Ruffle ${flashInfo.engineVersion}（内置）`;
  aboutCore.textContent = `Chromium ${flashInfo.chrome} · Electron ${flashInfo.electron}`;
  aboutDataPath.textContent = flashInfo.userData || '—';
  aboutDataMode.classList.toggle('hidden', !flashInfo.dataPortable);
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
  theme: '主题'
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

setBlockLocalFile.addEventListener('change', () => updateSetting('blockLocalFile', setBlockLocalFile.checked));
setTrustCerts.addEventListener('change', () => updateSetting('trustAllCerts', setTrustCerts.checked));
setClearOnExit.addEventListener('change', () => updateSetting('clearCacheOnExit', setClearOnExit.checked));
if (setQuicklinks) {
  setQuicklinks.addEventListener('change', () => updateSetting('showQuicklinks', setQuicklinks.checked));
}

if (setTheme) {
  setTheme.addEventListener('click', (e) => {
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
    if (qkMask && !qkMask.classList.contains('hidden')) {
      closeQuickDialog();
      return;
    }
    if (!modalMask.classList.contains('hidden')) {
      cancelConfirm();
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
    createTab();
    startInput.value = '';
    startInput.focus();
  });
}
// 页面里 target=_blank / window.open 的链接：开新标签，别顶掉当前页
if (api.onOpenTab) {
  api.onOpenTab((url) => {
    if (url) createTab(url, { activate: true });
  });
}
if (api.onCloseTab) {
  api.onCloseTab(() => {
    const tab = activeTab();
    if (tab) closeTab(tab);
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

/* -------------------- 两种效果的切换 + 统一初始化 -------------------- */

let startFxMode = 'field'; // field = 力场胶囊；links = 点线网络；none = 不显示

// 只认这三种，写别的（含 undefined）一律回落力场
function normStartFx(m) {
  return m === 'links' || m === 'none' ? m : 'field';
}

function startFxState() {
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
  if (next !== startFxMode && fx.running) fxStop();
  if (next !== startFxMode && lk.running) lkStop();
  startFxMode = next;

  if (next === 'none') {
    fxStop();
    lkStop();
    fxClearCanvas();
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
  if (fxReduced && startFxMode !== 'none') {
    if (startFxMode === 'links' && lk.ctx && fx.w > 2) lkFrame(true);
    else if (fx.ctx && fx.w > 2) fxFrame(true);
  }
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
  if (!setTheme) return;
  Array.prototype.forEach.call(setTheme.querySelectorAll('.sp-seg-btn'), (btn) => {
    btn.classList.toggle('active', btn.dataset.theme === pref);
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
    (e) => move(e.clientX, e.clientY),
    { passive: true }
  );
  startPage.addEventListener(
    'pointerleave',
    () => {
      if (!fx.auto.enabled) fx.mouse.active = false;
    },
    { passive: true }
  );

  window.addEventListener('resize', () => {
    if (startPage.classList.contains('hidden')) return;
    if (startFxMode === 'none') return;
    if (startFxMode === 'links') lkResize();
    else fxResize();
  });

  const sync = () => {
    const hidden = startPage.classList.contains('hidden') || document.hidden;
    if (hidden) {
      fxStop();
      lkStop();
      return;
    }
    if (startFxMode === 'none') return;
    if (startFxMode === 'links') lkStart();
    else fxStart();
  };
  // 放到下一拍：class 刚变的时候布局还没刷新，这时候量尺寸会是 0
  const syncSoon = () => setTimeout(sync, 0);
  new MutationObserver(syncSoon).observe(startPage, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', syncSoon);
  window.addEventListener('focus', syncSoon);

  if (fxReduced && startFxMode !== 'none') {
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
  } catch (err) {
    syncSwitches(settingsValues);
  }

  const demo = await api.app.demoPage();
  const demoEl = $('demoShortcut');
  if (demo && demoEl) {
    demoEl.dataset.url = demo;
    demoEl.classList.remove('hidden');
    demoEl.addEventListener('click', () => go(demo));
  }

  const start = await api.app.startUrl();
  createTab();
  renderQuickLinks();
  initStartFx();
  initQuickLinksFx();
  if (start) {
    go(start);
  } else {
    showStart(true);
    startInput.focus();
  }
})();
