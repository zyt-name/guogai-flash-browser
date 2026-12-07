'use strict';

const { app, BrowserWindow, ipcMain, Menu, session, protocol, shell, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const HistoryStore = require('./store');
const JsonStore = require('./jsonstore');
const PasswordStore = require('./passwords');
const datadir = require('./datadir');
const flashInject = require('./flash-inject');
const SettingsStore = require('./settings');

// Flash 引擎：优先用内置 PPAPI 真插件（能开 TCP，4399 联网页游才跑得动），
// 找不到插件才退回 Ruffle。选择在资源路径解析之后决定，见「内置 Flash 插件」段。

// 这台机器没有可用 GPU：Chromium 87 默认 WebGL 全关，Ruffle 退回 canvas 2D 渲染。
// 强行打开软件 WebGL 会让 Ruffle 的 wgpu 后端直接 panic（SwiftShader 顶点 uniform 上限不够），
// 所以默认不开，只在需要实验时用 FLASH_LITE_GL=swiftshader 打开。
if (process.env.FLASH_LITE_GL) {
  app.commandLine.appendSwitch('use-gl', process.env.FLASH_LITE_GL);
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('enable-webgl');
  app.commandLine.appendSwitch('enable-webgl-draft-extensions');
  app.commandLine.appendSwitch('disable-gpu-driver-bug-workarounds');
  // 关键：GPU 进程沙箱会挡住 SwiftShader 的库加载，导致 WebGL 整体被禁用
  app.commandLine.appendSwitch('disable-gpu-sandbox');
}
// 开发期实验：FLASH_LITE_FLAGS="a,b" 追加任意开关
if (process.env.FLASH_LITE_FLAGS) {
  process.env.FLASH_LITE_FLAGS.split(',').filter(Boolean).forEach((f) => {
    const i = f.indexOf('=');
    if (i > 0) app.commandLine.appendSwitch(f.slice(0, i), f.slice(i + 1));
    else app.commandLine.appendSwitch(f);
  });
}

// ruffle:// 用于给页面提供引擎文件。声明成「标准 + 安全 + 可 fetch + 允许跨域」，
// 否则新版本引擎用 fetch 取 WASM 时会被当成跨域请求直接拒掉（Failed to fetch）。
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'ruffle',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
]);

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/87.0.4280.141 Safari/537.36';

// 可执行 / 可被系统直接运行的扩展名：无论下载开关如何，一律拒绝
const DOWNLOAD_BLOCKED = [
  '.exe', '.msi', '.msix', '.msixbundle', '.appx', '.appxbundle', '.bat', '.cmd',
  '.ps1', '.psm1', '.psd1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.scr',
  '.com', '.pif', '.jar', '.reg', '.hta', '.lnk', '.url', '.scf', '.inf', '.dll',
  '.sys', '.cpl', '.msc', '.diagcab', '.gadget', '.iso', '.img', '.vhd', '.vhdx'
];
const ALLOWED_NAV = /^(https?|file|about|data):/i;
const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write']);
const DENIED_PERMISSIONS = [
  'media', 'geolocation', 'notifications', 'midi', 'midiSysex', 'openExternal',
  'clipboard-read', 'pointerLock', 'display-capture', 'serial', 'usb', 'hid',
  'bluetooth', 'idle-detection', 'background-sync', 'accessibility-events'
];

/* ------------------------------------------------------------------ */
/* 数据目录                                                            */
/* ------------------------------------------------------------------ */

// 便携版数据跟着 exe 走（详见 src/datadir.js 的说明）
const DATA_INFO = (function setupDataDir() {
  const plan = datadir.resolveDataDir({
    appData: app.getPath('appData'),
    portableDir: process.env.PORTABLE_EXECUTABLE_DIR || '',
    override: process.env.FLASH_LITE_DATA_DIR || ''
  });
  let dir = plan.dir;
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    // 便携版放在只读位置（比如光盘、只读 U 盘）时退回默认目录，保证还能启动
    dir = datadir.defaultDataDir(app.getPath('appData'));
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err2) {
      /* 连这里都不行就让 Electron 自己处理 */
    }
  }
  app.setPath('userData', dir);
  let migrated = [];
  if (plan.portable && dir === plan.dir) migrated = datadir.migrateData(plan.legacy, dir);
  return { dir, portable: plan.portable && dir === plan.dir, overridden: plan.overridden, migrated };
})();

app.userAgentFallback = CHROME_UA;

/* ------------------------------------------------------------------ */
/* 资源路径                                                            */
/* ------------------------------------------------------------------ */

function resolveResourceDir(name) {
  const list = [];
  if (process.env.FLASH_LITE_RUFFLE_DIR && name === 'ruffle') list.push(process.env.FLASH_LITE_RUFFLE_DIR);
  if (process.resourcesPath) list.push(path.join(process.resourcesPath, name));
  list.push(path.join(__dirname, '..', 'resources', name));
  return list.find((p) => p && fs.existsSync(p)) || path.join(__dirname, '..', 'resources', name);
}

const RUFFLE_DIR = resolveResourceDir('ruffle');

function ruffleVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(RUFFLE_DIR, 'version.json'), 'utf8')).version || '?';
  } catch (err) {
    return '?';
  }
}

function demoDir() {
  const packaged = path.join(process.resourcesPath || '', 'demo');
  if (fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, '..', 'demo');
}

/* ------------------------------------------------------------------ */
/* 内置 Flash 插件（PPAPI 真 Flash）                                    */
/*                                                                     */
/* 只有真插件才能让 4399 那类联网页游跑起来：它们登录后要开原始 TCP     */
/* Socket 连游戏服务器，浏览器沙箱里的模拟引擎（Ruffle）做不到。       */
/* ------------------------------------------------------------------ */

function cmpVersion(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 4; i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

function flashVersionFromName(file) {
  const m = /pepflashplayer(?:64|32)?[_-](\d+)_(\d+)_(\d+)_(\d+)\.dll$/i.exec(file);
  return m ? m[1] + '.' + m[2] + '.' + m[3] + '.' + m[4] : '';
}

// 按「内置 → 环境变量 → 系统已安装」的顺序找插件，取版本最高的那个
function findFlashPlugin() {
  const found = [];
  const scan = (dir) => {
    if (!dir) return;
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch (err) {
      return;
    }
    names.forEach((name) => {
      if (!/^pepflashplayer(?:64|32)?[_-][\d_]+\.dll$/i.test(name)) return;
      const version = flashVersionFromName(name);
      if (version) found.push({ file: path.join(dir, name), version, name });
    });
  };

  scan(resolveResourceDir('flash'));
  scan(process.env.FLASH_LITE_FLASH_DIR);
  scan(path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'Macromed', 'Flash'));
  scan(path.join(process.env.LOCALAPPDATA || '', 'Macromed', 'Flash'));

  if (process.env.FLASH_LITE_FLASH_PATH && fs.existsSync(process.env.FLASH_LITE_FLASH_PATH)) {
    const file = process.env.FLASH_LITE_FLASH_PATH;
    found.unshift({
      file,
      version: flashVersionFromName(file) || process.env.FLASH_LITE_FLASH_VERSION || '34.0.0.384',
      name: path.basename(file)
    });
  }

  // Electron 是 64 位，优先 64 位插件（32 位 DLL 加载不进去）
  const x64Only = found.filter((f) => !/32[_-]/i.test(f.name));
  const pool = process.arch === 'x64' && x64Only.length ? x64Only : found;
  return pool.sort((a, b) => cmpVersion(b.version, a.version))[0] || null;
}

const RUNTIME_FLASH =
  process.env.FLASH_LITE_ENGINE === 'ruffle' ? null : findFlashPlugin();
const USE_REAL_FLASH = !!RUNTIME_FLASH;

if (USE_REAL_FLASH) {
  // PPAPI 插件进程在 Electron 的渲染进程沙箱里起不来（页面会显示「无法加载插件」），
  // 实测只有关掉沙箱插件才能加载。这是「能玩联网页游」与「渲染进程隔离」的取舍。
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('ppapi-flash-path', RUNTIME_FLASH.file);
  app.commandLine.appendSwitch('ppapi-flash-version', RUNTIME_FLASH.version);
  app.commandLine.appendSwitch('allow-outdated-plugins');
} else {
  // 退回 Ruffle 时才需要：跨域 iframe（游戏容器）才能被调试协议按上下文注入引擎
  app.commandLine.appendSwitch('disable-site-isolation-trials');
}

/* ------------------------------------------------------------------ */
/* 性能与内存：命令行开关                                               */
/* ------------------------------------------------------------------ */

// 注意：Chromium 只认最后一次出现的 --disable-features，
// 分多次 appendSwitch 会互相覆盖，所以全部攒在一个数组里一次性下传。
const DISABLED_FEATURES = [
  'FlashDeprecationWarning', // 别弹「Flash 即将被移除」
  // 页游掉帧的头号原因：窗口被别的窗口盖住 / 远程桌面 / 最小化再恢复时，
  // Windows 原生遮挡检测会把整窗渲染降频。关掉它，被遮挡时也能跑满帧。
  // 注意这里只关「遮挡检测」，不是把后台标签页也全部解禁——
  // 那样隐藏的标签页会一直满速跑，内存和 CPU 反而更高。
  'CalculateNativeWinOcclusion',
  // 下面这些是纯省内存/省唤醒：本浏览器用不上，常年白占几十 MB
  'SpareRendererForSitePerProcess', // 常驻备用渲染进程
  'BackForwardCache', // 前进后退整页缓存
  'Translate',
  'TranslateUI',
  'InterestFeedContentSuggestions',
  'OptimizationHints',
  'AutofillServerCommunication',
  'MediaRouter',
  'DialMediaRouteProvider',
  'PreloadMediaEngagementData',
  'HardwareMediaKeyHandling'
];
app.commandLine.appendSwitch('disable-features', DISABLED_FEATURES.join(','));

// 后台杂活全关：组件更新、崩溃上报、域名可靠性上报、同步、超链接审计
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-breakpad');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('no-pings');

/* ------------------------------------------------------------------ */
/* 内置 Flash 引擎：Ruffle（WASM，无需安装插件）                        */
/* ------------------------------------------------------------------ */

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'ruffle',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
]);

let ruffleSource = null;

function getRuffleSource() {
  if (ruffleSource) return ruffleSource;
  const file = path.join(RUFFLE_DIR, 'ruffle.js');
  if (!fs.existsSync(file)) return null;
  ruffleSource = fs.readFileSync(file, 'utf8');
  return ruffleSource;
}

function registerRuffleProtocol() {
  const mime = {
    '.js': 'text/javascript',
    '.wasm': 'application/wasm',
    '.json': 'application/json',
    '.map': 'application/json'
  };
  protocol.registerBufferProtocol(
    'ruffle',
    (request, callback) => {
      try {
        const u = new URL(request.url);
        const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
        const file = path.join(RUFFLE_DIR, rel);
        if (!file.startsWith(RUFFLE_DIR)) {
          callback({ error: -10 });
          return;
        }
        fs.readFile(file, (err, data) => {
          if (process.env.FLASH_LITE_FRAME_DEBUG) {
            console.log('RUFFLE-FILE ' + (err ? 'MISS ' : 'OK ' + data.length + ' ') + rel);
          }
          if (err) {
            callback({ error: -6 });
            return;
          }
          callback({ mimeType: mime[path.extname(file).toLowerCase()] || 'application/octet-stream', data });
        });
      } catch (err) {
        callback({ error: -2 });
      }
    },
    (err) => console.error('ruffle protocol error:', err)
  );
}

const RUFFLE_PRELUDE = `(function(){
  window.RufflePlayer = window.RufflePlayer || {};
  var cfg = window.RufflePlayer.config || {};
  cfg.autoplay = 'on';
  cfg.unmuteOverlay = 'hidden';
  cfg.splashScreen = false;
  cfg.letterbox = 'on';
  cfg.scale = 'showAll';
  cfg.allowScriptAccess = true;
  cfg.contextMenu = 'rightClickOnly';
  cfg.publicPath = 'ruffle://assets/';
  window.RufflePlayer.config = cfg;
})();\n`;

// 通过 executeJavaScript 注入，可绕过站点自身的 CSP 限制
function injectRuffle(contents) {
  const source = getRuffleSource();
  if (!source) return;
  // 预加载脚本通常已经在 document-start 注入过引擎，这里只做兜底
  contents
    .executeJavaScript('!!window.__flashLiteEngineLoaded', false)
    .then((loaded) => {
      if (loaded) return null;
      return contents.executeJavaScript(RUFFLE_PRELUDE + source + '\n//# sourceURL=ruffle-injected.js', false);
    })
    .catch(() => {});
}

/**
 * iframe 的 Flash 支持
 *
 * Electron 11 的 preload 不会进入子 frame，而游戏站常把 SWF 放在跨域 iframe 里。
 * 这里用调试协议按“执行上下文”注入：每个 frame 都有自己的 executionContext，
 * 先注入轻量伪装脚本，等它发现 Flash 元素再回传，主进程只把 Ruffle 引擎
 * 送进真正需要的那一个 frame（没 Flash 的 iframe 不加载引擎）。
 */
function installFrameEngine(contents) {
  const dbg = contents.debugger;
  const log = (msg) => {
    if (process.env.FLASH_LITE_FRAME_DEBUG) console.log('DBG ' + msg);
  };

  try {
    dbg.attach('1.3');
  } catch (err) {
    return;
  }

  const bootstrap = flashInject.bootstrapSource() + '\n' + flashInject.watcherSource();
  const injected = new Set();
  contents.__contexts = injected;

  const evaluate = (expression, contextId) => {
    const params = { expression };
    if (contextId) params.contextId = contextId;
    return dbg.sendCommand('Runtime.evaluate', params, undefined).catch(() => null);
  };

  let msgCount = 0;
  dbg.on('message', (_event, method, params) => {
    if (process.env.FLASH_LITE_FRAME_DEBUG && /binding|Runtime\.(execution|console)/i.test(method) && msgCount < 40) {
      msgCount += 1;
      console.log('DBG-EVT ' + method + ' ' + JSON.stringify(params).slice(0, 160));
    }
    if (method === 'Runtime.executionContextCreated' && params && params.context) {
      const ctx = params.context;
      if (!ctx.auxData || !ctx.auxData.isDefault) return;
      injected.add(ctx.id);
      evaluate(bootstrap, ctx.id);
    } else if (method === 'Runtime.consoleAPICalled' && params && params.args && params.args[0] && params.args[0].value === '__FLASH_LITE_NEED_ENGINE__') {
      const code = flashInject.engineSource(RUFFLE_DIR);
      if (!code) return;
      const ctxId = params.executionContextId;
      log('engine request ctx=' + ctxId);
      evaluate(code, ctxId);
    } else if (method === 'Runtime.bindingCalled' && params && params.name === '__flashLiteNeedEngine') {
      const code = flashInject.engineSource(RUFFLE_DIR);
      if (!code) return;
      const ctxId = params.executionContextId;
      log('engine request ctx=' + ctxId);
      evaluate(code, ctxId);
    }
  });

  dbg
    .sendCommand('Runtime.addBinding', { name: '__flashLiteNeedEngine' })
    .then(() => dbg.sendCommand('Runtime.enable'))
    .then(() => log('runtime enabled'))
    .catch((err) => log('runtime enable fail ' + err));

  contents.once('destroyed', () => {
    try {
      if (dbg.isAttached()) dbg.detach();
    } catch (err) {
      /* ignore */
    }
  });
}

/* ------------------------------------------------------------------ */
/* 导航                                                                */
/* ------------------------------------------------------------------ */

function normalizeNavigation(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return null;
  if (/^(https?|file|ftp|about|data|view-source|javascript):/i.test(raw)) return { url: raw, autoScheme: false };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return { url: raw, autoScheme: false };
  const bare = raw.replace(/\s+/g, '');
  return { url: 'https://' + bare, autoScheme: true, bare };
}

/* ------------------------------------------------------------------ */
/* 本地文件访问范围                                                    */
/* ------------------------------------------------------------------ */

// 只允许网页打开程序自带的页面；网页不能借 file:// 去读 C:\Windows 之类
function localRoots() {
  return [demoDir(), RUFFLE_DIR, path.join(__dirname, 'ui')];
}

function isLocalFileAllowed(navUrl) {
  const raw = String(navUrl || '').trim();
  if (!/^file:/i.test(raw)) return true;
  // 网络共享路径（file:////server/share）一律不认
  if (/^file:\/{3,}/i.test(raw) || /^file:\\\\/i.test(raw)) return false;
  try {
    let p = decodeURIComponent(new URL(raw).pathname);
    if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1);
    const resolved = path.resolve(p).toLowerCase();
    return localRoots().some((root) => {
      const base = path.resolve(root).toLowerCase();
      return resolved === base || resolved.startsWith(base + path.sep);
    });
  } catch (err) {
    return false;
  }
}

function downloadDir() {
  if (process.env.FLASH_LITE_DOWNLOAD_DIR) return path.resolve(process.env.FLASH_LITE_DOWNLOAD_DIR);
  return app.getPath('downloads');
}

/* ------------------------------------------------------------------ */
/* 状态                                                                */
/* ------------------------------------------------------------------ */

let win = null;
let viewWC = null;
let store = null;
let settings = null;
let quickStore = null;
let prefs = null;
let passwords = null;
let speedFactor = 1;
let lastPwdOffer = null;
let fallback = null;
let lastRecorded = '';

/* ------------------------------------------------------------------ */
/* 窗口                                                                */
/* ------------------------------------------------------------------ */

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 880,
    minHeight: 560,
    frame: false,
    show: false,
    backgroundColor: '#ffffff',
    title: '锅盖浏览器',
    icon: path.join(__dirname, 'ui', 'logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      // 注：Chromium 87 下 webviewTag 与 sandbox 同时开启会让渲染进程崩溃，
      // 这里依赖 nodeIntegration=false + contextIsolation，网页无法触达 Node 与系统
      webviewTag: true,
      plugins: USE_REAL_FLASH,
      spellcheck: false,
      enableRemoteModule: false,
      allowRunningInsecureContent: false,
      webSecurity: true
    }
  });

  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => win.show());

  const sendWinState = () => {
    if (win && !win.isDestroyed()) win.webContents.send('win:state', { maximized: win.isMaximized() });
  };
  win.on('maximize', sendWinState);
  win.on('unmaximize', sendWinState);

  // 加固 webview：页面不能自己改配置
  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    // 只允许我们用自带的预加载脚本（在页面脚本之前注入 Flash 伪装 + 引擎）
    webPreferences.preload = path.join(__dirname, 'guest-preload.js');
    // 让预加载脚本也进入 iframe：很多游戏站把 SWF 放进 iframe，
    // Ctrl+滚轮缩放的监听也必须装到子帧里，否则焦点在 iframe 内时滚轮收不到。
    // 只开 preload 注入，nodeIntegration 仍为 false，子帧拿不到 Node。
    webPreferences.nodeIntegrationInSubFrames = true;
    webPreferences.additionalArguments = USE_REAL_FLASH ? [] : ['--flash-lite-ruffle=' + RUFFLE_DIR];
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.plugins = USE_REAL_FLASH;
    // window.open 必须走原生路径：Electron 默认的旧实现返回 BrowserWindowProxy，
    // 既不建立 window.opener，弹窗里的 postMessage 也回不到原页面——
    // QQ/微信扫码登录「扫完码主页面没反应」就是这么来的。
    webPreferences.nativeWindowOpen = true;
    webPreferences.experimentalFeatures = false;
    webPreferences.enableRemoteModule = false;
    webPreferences.spellcheck = false;
    if (params.src && !ALLOWED_NAV.test(params.src)) event.preventDefault();
    if (params.src && !isLocalFileAllowed(params.src)) event.preventDefault();
  });

  win.webContents.on('did-attach-webview', (_event, contents) => {
    if (!viewWC || viewWC.isDestroyed()) viewWC = contents;
    setupView(contents);
  });

  win.webContents.on('before-input-event', (event, input) => handleShortcut(event, input, win.webContents));
  win.on('closed', () => {
    win = null;
    viewWC = null;
  });
}

function handleShortcut(event, input, hostContents) {
  if (input.type !== 'keyDown') return;
  const ctrl = input.control || input.meta;
  const key = String(input.key || '').toLowerCase();

  if (ctrl && key === 'l') {
    event.preventDefault();
    hostContents.send('ui:focus-address');
  } else if (ctrl && key === 't') {
    event.preventDefault();
    hostContents.send('ui:new-tab');
  } else if (ctrl && key === 'w') {
    event.preventDefault();
    hostContents.send('ui:close-tab');
  } else if (ctrl && key === 'tab') {
    event.preventDefault();
    hostContents.send(input.shift ? 'ui:prev-tab' : 'ui:next-tab');
  } else if (ctrl && /^[1-8]$/.test(key)) {
    event.preventDefault();
    hostContents.send('ui:select-tab', Number(key) - 1);
  } else if (ctrl && key === 'h') {
    event.preventDefault();
    hostContents.send('ui:toggle-history');
  } else if (ctrl && key === ',') {
    event.preventDefault();
    hostContents.send('ui:toggle-settings');
  } else if (key === 'f5' || (ctrl && key === 'r')) {
    event.preventDefault();
    if (viewWC && !viewWC.isDestroyed()) {
      if (input.shift) viewWC.reloadIgnoringCache();
      else viewWC.reload();
    }
  } else if (!input.isAutoRepeat && (key === 'f12' || (ctrl && input.shift && (key === 'i' || key === 'j')))) {
    // 调试入口对正式包同样开放：DevTools 跑在页面的渲染进程里，
    // 而页面本身 nodeIntegration=false + contextIsolation=true，够不着 Node。
    event.preventDefault();
    toggleViewDevTools();
  } else if (ctrl && (key === '=' || key === '+' || key === 'add')) {
    event.preventDefault();
    stepViewZoom(1);
  } else if (ctrl && (key === '-' || key === '_' || key === 'subtract')) {
    event.preventDefault();
    stepViewZoom(-1);
  } else if (ctrl && key === '0') {
    // 注意顺序：上面 Ctrl+1..8 是切标签，Ctrl+0 留给「缩放复位」（和 Edge 一致）
    event.preventDefault();
    setViewZoom(0);
  } else if (key === 'escape') {
    hostContents.send('ui:escape');
  }
}

/* ------------------------------------------------------------------ */
/* 页面缩放 / 开发者工具                                                */
/* ------------------------------------------------------------------ */

// 档位直接抄 Edge/Chrome：Ctrl+滚轮一格跳到下一档，不会出现 109%、143% 这种数字。
// 用 setZoomFactor 而不是 setZoomLevel，因为 level 是 1.2^n 的对数刻度，
// 和真实浏览器那套 110/125/150 的离散档位对不齐。
const ZOOM_STOPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const ZOOM_DEFAULT_INDEX = ZOOM_STOPS.indexOf(1);

function nearestZoomIndex(factor) {
  const f = Number(factor);
  if (!Number.isFinite(f) || f <= 0) return ZOOM_DEFAULT_INDEX;
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < ZOOM_STOPS.length; i += 1) {
    const diff = Math.abs(ZOOM_STOPS[i] - f);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

function zoomPercentOf(factor) {
  return Math.round(factor * 100);
}

function pushZoom(factor) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('zoom:changed', { factor, percent: zoomPercentOf(factor) });
}

function applyZoomIndex(wc, index) {
  if (!wc || wc.isDestroyed()) return null;
  const i = Math.max(0, Math.min(ZOOM_STOPS.length - 1, index));
  const factor = ZOOM_STOPS[i];
  try {
    wc.setZoomFactor(factor);
  } catch (err) {
    return null;
  }
  // 只同步当前标签页的指示器，后台标签页自己留着自己的档位
  if (wc === viewWC) pushZoom(factor);
  if (process.env.FLASH_LITE_ZOOM_LOG) console.log('[zoom] ' + factor);
  return factor;
}

// percent：100 = 原始大小，<=0 也按 100 处理（界面的复位按钮就送 0）
function setViewZoom(percent) {
  const pct = Number(percent);
  const factor = pct > 0 ? pct / 100 : 1;
  return applyZoomIndex(viewWC, nearestZoomIndex(factor));
}

function stepViewZoom(dir) {
  return stepZoomFor(viewWC, dir);
}

function stepZoomFor(wc, dir) {
  if (!wc || wc.isDestroyed()) return null;
  let cur = 1;
  try {
    cur = wc.getZoomFactor();
  } catch (err) {
    cur = 1;
  }
  return applyZoomIndex(wc, nearestZoomIndex(cur) + dir);
}

// Ctrl+滚轮由 zoom-changed 接管，这里只做档位换算，不再需要节流。

function toggleViewDevTools() {
  const wc = viewWC;
  if (!wc || wc.isDestroyed()) return false;
  try {
    if (wc.isDevToolsOpened()) {
      wc.closeDevTools();
      return false;
    }
    // 独立窗口：本窗口是无边框自绘布局，内嵌 DevTools 会把工具栏挤变形
    wc.openDevTools({ mode: 'detach' });
    return true;
  } catch (err) {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* 页面事件                                                            */
/* ------------------------------------------------------------------ */

function sendState() {
  if (!win || win.isDestroyed() || !viewWC || viewWC.isDestroyed()) return;
  let url = '';
  let title = '';
  let loading = false;
  let canGoBack = false;
  let canGoForward = false;
  let zoom = 100;
  try {
    url = viewWC.getURL();
    title = viewWC.getTitle();
    loading = viewWC.isLoading();
    canGoBack = viewWC.canGoBack();
    canGoForward = viewWC.canGoForward();
    zoom = zoomPercentOf(viewWC.getZoomFactor());
  } catch (err) {
    /* destroyed */
  }
  win.webContents.send('view:state', {
    url,
    title,
    loading,
    canGoBack,
    canGoForward,
    zoom,
    secure: /^https:/i.test(url),
    blank: !url || url === 'about:blank'
  });
}

// 标题会在加载过程中反复变化，写盘和通知界面都做去抖，
// 否则每改一次标题就整块重写 history.json、并把历史面板整个重绘一遍。
let pendingTitle = null;
let titleTimer = null;

function notifyHistory() {
  if (win && !win.isDestroyed()) win.webContents.send('history:changed');
}

function flushPendingTitle() {
  titleTimer = null;
  const job = pendingTitle;
  pendingTitle = null;
  if (!job || !store) return;
  store.updateTitle(job.url, job.title);
  notifyHistory();
}

function recordHistory(url, title) {
  if (!store || !url) return;
  if (/^(about:blank|devtools:)/i.test(url)) return;
  if (url === lastRecorded) {
    if (!title) return;
    pendingTitle = { url, title };
    if (!titleTimer) titleTimer = setTimeout(flushPendingTitle, 700);
    return;
  }
  if (titleTimer) {
    clearTimeout(titleTimer);
    flushPendingTitle();
  }
  store.add(url, title);
  lastRecorded = url;
  notifyHistory();
}

function setupView(contents) {
  contents.setUserAgent(CHROME_UA);

  // 只有“当前标签页”才向界面推送状态，避免后台标签页抢占地址栏
  const push = () => {
    if (contents === viewWC) sendState();
  };

  contents.once('destroyed', () => {
    if (viewWC === contents) viewWC = null;
  });

  contents.on('before-input-event', (event, input) => {
    if (win && !win.isDestroyed()) handleShortcut(event, input, win.webContents);
  });

  // Ctrl+滚轮缩放。
  // 页面里收不到带 ctrlKey 的 wheel 事件：Chromium 在输入管线的浏览器层
  // 就把 ctrl+wheel 判成 zoom 请求（DOM 里只会冒出 ctrlKey=false 的残影），
  // 所以必须在主进程用 zoom-changed 接。好处是 Flash 插件画面上同样有效，
  // 插件把 DOM 的 wheel 全吃掉了，DOM 方案在游戏里本来就不可能生效。
  contents.on('zoom-changed', (_e, direction) => {
    stepZoomFor(contents, direction === 'in' ? 1 : -1);
  });

  // 关掉 pinch 的视觉缩放，只留自己的 factor 缩放，避免一次手势被缩两遍
  try {
    contents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  } catch (err) {
    /* ignore */
  }

  if (!USE_REAL_FLASH) {
    // 兜底模式：注入 Ruffle 接管所有 Flash 内容
    installFrameEngine(contents);
  }

  contents.on('dom-ready', () => {
    if (!USE_REAL_FLASH) injectRuffle(contents);
    applySpeed(contents);
    push();
  });

  contents.on('did-start-loading', push);
  contents.on('did-stop-loading', push);

  contents.on('did-navigate', (_e, navUrl) => {
    lastRecorded = '';
    recordHistory(navUrl, contents.getTitle());
    push();
  });

  contents.on('did-navigate-in-page', (_e, navUrl, isMainFrame) => {
    if (isMainFrame) {
      recordHistory(navUrl, contents.getTitle());
      push();
    }
  });

  contents.on('page-title-updated', (_e, title) => {
    recordHistory(contents.getURL(), title);
    push();
  });

  contents.on('did-fail-load', (_e, errorCode, errorDesc, validatedURL, isMainFrame) => {
    push();
    if (!isMainFrame || errorCode === -3) return;
    if (fallback && !fallback.tried && validatedURL && validatedURL === fallback.url) {
      fallback.tried = true;
      contents.loadURL('http://' + fallback.bare);
    }
  });

  // 协议白名单：拦截 ms-msdt:、search-ms:、smb: 等危险跳转
  contents.on('will-navigate', (event, navUrl) => {
    guardNavigation(event, navUrl, '页面跳转');
  });

  contents.on('will-redirect', (event, navUrl) => {
    guardNavigation(event, navUrl, '重定向');
  });

  // 开发期调试通道：FLASH_LITE_DEV_EVAL=<js 文件> 指定一段脚本，
  // 页面加载完成后在页面上下文里执行，5 秒后再打印一次最终 URL 与正文。
  // 用于定位「站点里的某个操作在我们浏览器里表现不同」这类问题，
  // 打包版不启用（app.isPackaged 判断里有短路）。
  attachDevEval(contents);

  // 页面不能把用户困在“确定离开此页”的对话框里
  contents.on('will-prevent-unload', (event) => event.preventDefault());

  attachWindowOpenPolicy(contents);
}

/* ---------------- 开发期：页面内脚本注入（仅非打包版） ---------------- */

function attachDevEval(contents) {
  if (app.isPackaged) return;
  const file = process.env.FLASH_LITE_DEV_EVAL;
  if (!file) return;

  let done = false;
  // 首个 did-finish-load 往往还是内置起始页，等目标站真正加载完再执行
  let wantHost = '';
  try {
    wantHost = new URL(process.env.FLASH_LITE_START_URL || '').hostname || '';
  } catch (err) {
    wantHost = '';
  }

  contents.on('did-finish-load', async () => {
    if (done) return;
    const cur = contents.getURL() || '';
    if (/^(about:|data:)/i.test(cur)) return;
    if (wantHost && cur.indexOf(wantHost) === -1) return;
    done = true;
    let code = '';
    try {
      code = fs.readFileSync(file, 'utf8');
    } catch (err) {
      console.log('DEV-EVAL-READ-ERR ' + (err && err.message));
      return;
    }
    try {
      const ret = await contents.executeJavaScript(code, true);
      console.log('DEV-EVAL-BEFORE ' + JSON.stringify({ url: contents.getURL(), ret }));
    } catch (err) {
      console.log('DEV-EVAL-ERR ' + (err && err.message));
    }

    // 给提交/跳转留出时间，再读一次落地页
    setTimeout(async () => {
      try {
        const after = await contents.executeJavaScript(
          '(function(){return {url:location.href,probe:(window.__devProbe||null),text:(document.body?document.body.innerText:"").replace(/\\s+/g," ").slice(0,300)};})()',
          true
        );
        console.log('DEV-EVAL-AFTER ' + JSON.stringify(after));
      } catch (err) {
        console.log('DEV-EVAL-AFTER-ERR ' + (err && err.message) + ' url=' + contents.getURL());
      }
    }, 5000);
  });
}

/* ---------------- 弹窗策略：新标签页 or 原生子窗口 ---------------- */

// target=_blank / window.open 分两类处理：
//
// 1) 普通链接（4399 的妖怪图册那种）→ 开新标签页。
//    以前这里是 contents.loadURL()，会把当前页顶掉，正在玩的游戏连同登录态一起丢。
//
// 2) 带尺寸的弹窗（QQ/微信扫码登录那种）→ 开真正的子窗口。
//    扫码链路是：主页面 window.open(width=…,height=…) → 弹窗里扫码 → 手机确认
//    → 弹窗用 window.opener.postMessage 把 code 回传给主页面。
//    改成新标签页会把 opener 断掉（window.opener === null），于是「扫码确认了，
//    主页面还在等你登录」。
//
// 子窗口一律不 preventDefault：只有让 Chromium 走原生建窗流程，opener 才会被接上。
// 实测自己 new BrowserWindow + event.newGuest 那条路 opener 是空的。
// 我们只改 options（尺寸/父窗口/加固后的 webPreferences），其余交给 Chromium。
function attachWindowOpenPolicy(contents) {
  if (!contents || contents.__winPolicy) return;
  contents.__winPolicy = true;

  contents.on('new-window', (event, navUrl, frameName, disposition, options) => {
    if (!navUrl) {
      event.preventDefault();
      return;
    }
    if (!ALLOWED_NAV.test(navUrl) || (settings.get('blockLocalFile') && !isLocalFileAllowed(navUrl))) {
      event.preventDefault();
      settings.bump('blockedNavigations');
      notifySafety('已拦截弹窗：' + String(navUrl).slice(0, 70));
      return;
    }
    // about:blank / data: 这类占位弹窗直接丢掉，别开一个空白标签
    if (/^(about:blank|about:srcdoc|data:|blob:)/i.test(navUrl)) {
      event.preventDefault();
      return;
    }

    if (wantsPopupWindow(navUrl, disposition, options)) {
      applyChildOptions(options);
      return; // 不 preventDefault，交给 Chromium 建窗（opener 才保得住）
    }

    event.preventDefault();
    if (win && !win.isDestroyed()) win.webContents.send('ui:open-tab', navUrl);
  });
}

// 判断依据优先看「带尺寸」：window.open(url, name, 'width=520,height=420') 才是弹窗，
// target=_blank 的普通链接不会带 features。登录域名表只作为兜底。
const LOGIN_POPUP_HOST = /^(ptlogin2\.qq\.com|graph\.qq\.com|xui\.ptlogin2\.qq\.com|open\.weixin\.qq\.com|connect\.qq\.com|passport\.baidu\.com|login\.taobao\.com|account\.alipay\.com)$/i;

function popupHostOf(url) {
  try {
    return new URL(url).hostname || '';
  } catch (err) {
    return '';
  }
}

function wantsPopupWindow(navUrl, disposition, options) {
  if (disposition !== 'new-window') return false;
  if (options && (options.width || options.height)) return true;
  return LOGIN_POPUP_HOST.test(popupHostOf(navUrl));
}

function childWebPreferences() {
  return {
    preload: path.join(__dirname, 'guest-preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    webviewTag: false,
    plugins: USE_REAL_FLASH,
    nativeWindowOpen: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    enableRemoteModule: false,
    spellcheck: false,
    devTools: true
  };
}

// 弹窗自己传进来的偏好一概不认，尺寸夹到合理范围，挂成主窗口的子窗口
function applyChildOptions(options) {
  const opts = options || {};
  if (win && !win.isDestroyed()) opts.parent = win;
  opts.autoHideMenuBar = true;
  opts.backgroundColor = '#ffffff';
  opts.width = Math.max(320, Math.min(1280, Math.round(opts.width || 520)));
  opts.height = Math.max(240, Math.min(960, Math.round(opts.height || 640)));
  opts.webPreferences = childWebPreferences();
  return opts;
}

/* ------------------------------------------------------------------ */
/* 安全策略                                                            */
/* ------------------------------------------------------------------ */

/* ---------------- 证书错误：询问后放行 ---------------- */

const certConfirmedHosts = new Set();
let certPending = [];
let certAsking = null;

const CERT_ERROR_TEXT = {
  'net::ERR_CERT_AUTHORITY_INVALID': '不是由受信任的机构签发的',
  'net::ERR_CERT_COMMON_NAME_INVALID': '和当前域名不匹配',
  'net::ERR_CERT_DATE_INVALID': '已过期或尚未生效',
  'net::ERR_CERT_REVOKED': '已被吊销',
  'net::ERR_CERT_WEAK_SIGNATURE_ALGORITHM': '使用了不安全的签名算法',
  'net::ERR_CERT_SELF_SIGNED': '是自签名的',
  'net::ERR_CERT_INVALID': '无效',
  'net::ERR_CERT_WEAK_KEY': '使用了强度不足的密钥'
};

function certReason(code) {
  return CERT_ERROR_TEXT[String(code || '')] || '不被系统信任';
}

function hostOfUrl(url) {
  try {
    return new URL(url).host || '';
  } catch (err) {
    return '';
  }
}

// 一个页面里的图片、脚本、iframe 往往来自不同子域，证书错误会逐个冒出来。
// 按注册域聚合：用户对 4399.com 点过「继续」，同域下的 sda.4399.com 就不再问。
function siteOfHost(host) {
  const name = String(host || '').split(':')[0].toLowerCase();
  if (!name) return '';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) return name; // IP 整段比较
  const parts = name.split('.');
  if (parts.length <= 2) return name;
  return parts.slice(-2).join('.');
}

function askNextCertificate() {
  if (certAsking) return;
  const job = certPending[0];
  if (!job) return;

  // 没有界面可问（窗口已关）就全部拒绝，避免回调悬空
  if (!win || win.isDestroyed()) {
    certPending.forEach((it) => {
      try {
        it.callback(false);
      } catch (err) {
        /* ignore */
      }
    });
    certPending = [];
    return;
  }

  certAsking = job.site;
  win.webContents.send('cert:ask', {
    host: job.host,
    url: job.url,
    reason: certReason(job.error),
    count: certPending.length
  });
}

function settleCertificate(site, allow) {
  const rest = [];
  certPending.forEach((item) => {
    if (item.site === site) {
      if (item.timer) clearTimeout(item.timer);
      try {
        item.callback(!!allow);
      } catch (err) {
        /* ignore */
      }
    } else {
      rest.push(item);
    }
  });
  certPending = rest;
  if (allow && site) certConfirmedHosts.add(site);
  askNextCertificate();
}

function notifySafety(text) {
  if (win && !win.isDestroyed()) win.webContents.send('ui:toast', text);
}

function guardNavigation(event, navUrl, kind) {
  const url = String(navUrl || '').trim();
  if (!url) return false;

  // 只允许 http / https / file / about / data
  if (!ALLOWED_NAV.test(url)) {
    event.preventDefault();
    settings.bump('blockedNavigations');
    notifySafety('已拦截不安全的' + kind + '：' + url.slice(0, 60));
    return false;
  }

  // 网页不能借 file:// 打开本机任意文件
  if (settings.get('blockLocalFile') && /^file:/i.test(url) && !isLocalFileAllowed(url)) {
    event.preventDefault();
    settings.bump('blockedNavigations');
    notifySafety('已阻止网页打开本机文件或网络共享');
    return false;
  }

  return true;
}

function applySecurity() {
  const ses = session.defaultSession;
  const countedPermissions = new Set();

  // 权限：除全屏和「干净粘贴」外一律拒绝，摄像头/麦克风/定位/通知/外部程序全部禁止
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    const ok = ALLOWED_PERMISSIONS.has(permission);
    if (!ok && DENIED_PERMISSIONS.indexOf(permission) >= 0 && !countedPermissions.has(permission)) {
      countedPermissions.add(permission);
      settings.bump('blockedPermissions');
    }
    callback(ok);
  });
  ses.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission));

  // Ruffle 用 fetch 取 SWF 字节；游戏站的 SWF 通常挂在别的域名且不带 CORS 头，
  // 浏览器会直接拒绝读取。这里只给 .swf 响应补上允许跨域，其它请求一律不动。
  ses.webRequest.onHeadersReceived((details, callback) => {
    if (process.env.FLASH_LITE_FRAME_DEBUG && /GreenGame|\.swf/i.test(details.url || '')) {
      console.log('REQ ' + details.resourceType + ' ' + details.statusCode + ' ' + String(details.url).slice(0, 120));
    }
    const headers = details.responseHeaders || {};
    if (/\.swf(\?|#|$)/i.test(details.url || '')) {
      const hasAcao = Object.keys(headers).some((k) => k.toLowerCase() === 'access-control-allow-origin');
      if (!hasAcao) headers['Access-Control-Allow-Origin'] = ['*'];
    }
    callback({ responseHeaders: headers });
  });

  // 开发期：记录加载失败的请求，便于判断游戏资源是不是被拦掉了
  ses.webRequest.onErrorOccurred((details) => {
    if (!process.env.FLASH_LITE_FRAME_DEBUG) return;
    if (/\.swf|\.xml|\.dat|\.zip|enter\.|wanwan|4399\.com\/(flash|jss)/i.test(details.url || '')) {
      console.log('REQ-ERR ' + details.error + ' ' + String(details.url).slice(0, 140));
    }
  });

  // 下载：默认全部拦截；即使在设置里开启，可执行文件依然拦截
  ses.on('will-download', (event, item) => {
    const name = item.getFilename() || 'download';
    const ext = path.extname(name).toLowerCase();

    if (!settings.get('downloadsEnabled')) {
      event.preventDefault();
      settings.bump('blockedDownloads');
      notifySafety('已拦截下载「' + name + '」：下载功能已关闭，可在设置中开启');
      return;
    }

    if (DOWNLOAD_BLOCKED.indexOf(ext) >= 0) {
      event.preventDefault();
      settings.bump('blockedDownloads');
      notifySafety('已拦截可执行文件「' + name + '」：这类文件可能携带病毒');
      return;
    }

    const dir = downloadDir();
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err) {
      /* 目录可能已存在 */
    }
    let target = path.join(dir, name);
    const base = path.basename(name, ext);
    let i = 1;
    while (fs.existsSync(target)) {
      target = path.join(dir, base + '(' + i + ')' + ext);
      i += 1;
    }
    item.setSavePath(target);
    item.once('done', (_e, state) => {
      notifySafety(state === 'completed' ? '已下载：' + path.basename(target) : '下载失败：' + name);
    });
  });

  // 证书错误：默认「信任但询问」。
  // 页游站大量用过期/自签证书，直接拒绝会导致登录、充值页全打不开；
  // 无条件放行又等于关掉中间人防护，所以做成 Edge 那种「提示 → 用户确认 → 继续」。
  // 同一个 host 本次运行里确认过一次就不再问，否则一个页面几十个子资源会连弹。
  app.on('certificate-error', (event, _wc, url, error, _cert, callback) => {
    event.preventDefault();
    const host = hostOfUrl(url);
    const site = siteOfHost(host);

    if (!settings.get('trustAllCerts')) {
      callback(false);
      settings.bump('blockedCertificates');
      notifySafety('已拒绝证书不受信任的加密连接');
      return;
    }

    if (site && certConfirmedHosts.has(site)) {
      callback(true);
      return;
    }

    const job = { host, site, url, error, callback, timer: null };
    // 界面长时间没人点（切走了、在看别的页面）就按拒绝处理，别把请求永远挂住
    job.timer = setTimeout(() => {
      const idx = certPending.indexOf(job);
      if (idx === -1) return;
      certPending.splice(idx, 1);
      if (certAsking === site) certAsking = null;
      try {
        job.callback(false);
      } catch (err) {
        /* ignore */
      }
      askNextCertificate();
    }, 90000);
    certPending.push(job);
    askNextCertificate();
  });

  // 所有新建 webContents 统一限制导航协议（webview 由 setupView 单独处理）。
  // 弹窗子窗口也走这里：补 UA、挂弹窗策略，保证弹窗里再 window.open 同样受控。
  app.on('web-contents-created', (_e, contents) => {
    if (contents.getType && contents.getType() === 'webview') return;
    try {
      contents.setUserAgent(CHROME_UA);
    } catch (err) {
      /* ignore */
    }
    contents.on('will-navigate', (event, navUrl) => guardNavigation(event, navUrl, '跳转'));
    attachWindowOpenPolicy(contents);
  });
}

/* ------------------------------------------------------------------ */
/* 缓存与站点数据                                                      */
/* ------------------------------------------------------------------ */

function bytesToHuman(n) {
  const num = Number(n) || 0;
  if (num < 1024) return num + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = num / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return (v >= 10 ? Math.round(v) : v.toFixed(1)) + ' ' + units[i];
}

async function cacheSize() {
  try {
    return await session.defaultSession.getCacheSize();
  } catch (err) {
    return 0;
  }
}

async function clearBrowserCache() {
  const ses = session.defaultSession;
  const before = await cacheSize();
  try {
    await ses.clearCache();
  } catch (err) {
    /* ignore */
  }
  try {
    await ses.clearStorageData({
      storages: ['shadercache', 'serviceworkers', 'cachestorage', 'appcache']
    });
  } catch (err) {
    /* 某些存储类型可能不存在 */
  }
  try {
    await ses.clearHostResolverCache();
  } catch (err) {
    /* ignore */
  }
  const after = await cacheSize();
  return { before, after, freed: Math.max(before - after, 0) };
}

async function clearSiteData() {
  const ses = session.defaultSession;
  try {
    await ses.clearStorageData();
  } catch (err) {
    /* ignore */
  }
  try {
    await ses.clearAuthCache();
  } catch (err) {
    /* ignore */
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* 变速（网页计时器缩放）                                              */
/*                                                                     */
/* 只作用于页面里的 JS 计时器。真 Flash 插件在独立进程里跑主循环，    */
/* 页面脚本改不到它，所以插件类页游加速无效——这点必须对用户说清楚。   */
/* ------------------------------------------------------------------ */

function scaleTimers(f) {
  if (window.__ggSpeed) return window.__ggSpeed;
  window.__ggSpeed = f || 2;
  var rawST = window.setTimeout;
  var rawSI = window.setInterval;
  var rawNow = Date.now;
  var rawPerf = performance.now.bind(performance);
  var t0 = rawNow();
  var p0 = rawPerf();
  function scale(ms) {
    return typeof ms === 'number' && isFinite(ms) ? Math.max(0, ms / f) : ms;
  }
  window.setTimeout = function (fn, ms) {
    var extra = Array.prototype.slice.call(arguments, 2);
    return rawST.apply(window, [fn, scale(ms)].concat(extra));
  };
  window.setInterval = function (fn, ms) {
    var extra = Array.prototype.slice.call(arguments, 2);
    return rawSI.apply(window, [fn, scale(ms)].concat(extra));
  };
  Date.now = function () {
    return t0 + (rawNow() - t0) * f;
  };
  try {
    performance.now = function () {
      return p0 + (rawPerf() - p0) * f;
    };
  } catch (err) {
    /* ignore */
  }
  return f;
}

function applySpeed(contents) {
  if (!contents || contents.isDestroyed()) return;
  if (!(speedFactor > 0) || Math.abs(speedFactor - 1) < 0.001) return;
  contents
    .executeJavaScript('(' + scaleTimers.toString() + ')(' + speedFactor + ')', false)
    .catch(() => null);
}

function originOfUrl(url) {
  try {
    return new URL(url).origin;
  } catch (err) {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

function registerIpc() {
  // 各 frame 的 Flash 诊断（仅调试时会有消息）
  ipcMain.on('debug:frame', (_e, info) => {
    console.log('FRAME-INFO ' + JSON.stringify(info));
  });

  // 找到目标视图：优先用界面指定的 webContents，退回到当前激活的标签页
  const resolveView = (id) => {
    if (id) {
      try {
        const found = webContents.fromId(Number(id));
        if (found && !found.isDestroyed()) return found;
      } catch (err) {
        /* ignore */
      }
    }
    return viewWC && !viewWC.isDestroyed() ? viewWC : null;
  };

  // 界面切换标签页时告知主进程，之后地址栏/后退/刷新都作用于它
  ipcMain.on('view:activate', (_e, id) => {
    const target = resolveView(id);
    if (!target || target === viewWC) {
      sendState();
      return;
    }
    viewWC = target;
    sendState();
  });

  /* ---------- 页面缩放 ---------- */

  ipcMain.on('zoom:set', (_e, level) => {
    setViewZoom(Number(level) || 0);
  });

  /* ---------- 证书确认 ---------- */

  // 只有界面（宿主渲染进程）能替用户做这个决定
  ipcMain.on('cert:answer', (e, allow) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return;
    const site = certAsking;
    certAsking = null;
    if (!site) return;
    settleCertificate(site, !!allow);
  });

  /* ---------- 首页快捷方式 ---------- */

  ipcMain.handle('quick:list', () => quickStore.get() || []);

  ipcMain.handle('quick:add', (_e, item) => {
    const name = String((item && item.name) || '').trim().slice(0, 16);
    let url = String((item && item.url) || '').trim();
    if (!name || !url) return { ok: false, error: 'empty' };
    const norm = normalizeNavigation(url);
    if (!norm || !ALLOWED_NAV.test(norm.url) || /^(file|data|about):/i.test(norm.url)) {
      return { ok: false, error: 'url' };
    }
    url = norm.url;
    const list = (quickStore.get() || []).slice();
    if (list.length >= 12) return { ok: false, error: 'full' };
    if (list.some((q) => q.url === url)) return { ok: false, error: 'dup' };
    list.push({ id: String(Date.now()) + Math.random().toString(36).slice(2, 6), name, url });
    quickStore.set(list);
    return { ok: true, list };
  });

  ipcMain.handle('quick:remove', (_e, id) => {
    const list = (quickStore.get() || []).filter((q) => q.id !== id);
    quickStore.set(list);
    return { ok: true, list };
  });

  /* ---------- 保存的密码 ---------- */

  ipcMain.handle('pwd:list', () => passwords.list());
  ipcMain.handle('pwd:reveal', (_e, id) => passwords.reveal(id));
  ipcMain.handle('pwd:remove', (_e, id) => passwords.remove(id));
  ipcMain.handle('pwd:save', (_e, payload) => {
    const req = payload || {};
    const secret = req.password || (lastPwdOffer && lastPwdOffer.origin === req.origin ? lastPwdOffer.password : '');
    return passwords.save({ origin: req.origin, username: req.username, password: secret });
  });

  // 自动填充：只允许取与「发起请求的页面」同源的密码
  ipcMain.handle('pwd:match', (e, origin) => {
    const senderOrigin = originOfUrl(e.sender && e.sender.getURL ? e.sender.getURL() : '');
    if (!senderOrigin || senderOrigin !== origin) return null;
    return passwords.match(origin);
  });

  // 页面里提交了登录表单：把候选密码交给界面，由用户决定存不存
  ipcMain.on('pwd:offer', (e, payload) => {
    if (!payload || !payload.password) return;
    const senderOrigin = originOfUrl(e.sender && e.sender.getURL ? e.sender.getURL() : '');
    if (!senderOrigin) return;
    const existing = passwords.match(senderOrigin);
    if (existing && existing.password === payload.password && existing.username === payload.username) return;
    // 密码只留在主进程内存里，界面拿到的只有站点和账号
    lastPwdOffer = { origin: senderOrigin, username: String(payload.username || ''), password: String(payload.password) };
    if (win && !win.isDestroyed()) {
      win.webContents.send('pwd:offer', {
        origin: senderOrigin,
        username: lastPwdOffer.username.slice(0, 80)
      });
    }
  });

  /* ---------- 变速 ---------- */

  ipcMain.handle('speed:get', () => ({
    speed: speedFactor,
    warned: !!(prefs.get() && prefs.get().speedWarned)
  }));

  ipcMain.handle('speed:set', (_e, payload) => {
    const next = Number(payload && payload.speed);
    if (!Number.isFinite(next) || next < 0.25 || next > 10) return { ok: false, speed: speedFactor };
    speedFactor = next;
    const cur = prefs.get() || {};
    prefs.set(Object.assign({}, cur, { speed: next, speedWarned: true }));
    // 立即作用到所有已打开的标签页（页面里已经排好的定时器要刷新才完全生效）
    webContents.getAllWebContents().forEach((wc) => {
      const url = wc.getURL ? wc.getURL() : '';
      if (/^https?:|^file:/i.test(url)) applySpeed(wc);
    });
    return { ok: true, speed: speedFactor };
  });

  ipcMain.on('view:navigate', (_e, input, id) => {
    const norm = normalizeNavigation(input);
    if (!norm) return;
    if (!ALLOWED_NAV.test(norm.url)) {
      notifySafety('这个地址不受支持：' + norm.url.slice(0, 60));
      return;
    }
    const target = resolveView(id);
    if (!target) return;
    fallback = norm.autoScheme ? { url: norm.url, bare: norm.bare, tried: false } : null;
    lastRecorded = '';
    target.loadURL(norm.url);
  });

  ipcMain.on('view:action', (_e, action, id) => {
    const target = resolveView(id);
    if (!target) return;
    switch (action) {
      case 'back':
        if (target.canGoBack()) target.goBack();
        break;
      case 'forward':
        if (target.canGoForward()) target.goForward();
        break;
      case 'reload':
        target.reload();
        break;
      case 'stop':
        target.stop();
        break;
      case 'home':
        target.loadURL('about:blank');
        break;
      default:
        break;
    }
    if (target === viewWC) sendState();
  });

  ipcMain.on('history:open', (_e, navUrl) => {
    if (!navUrl || !ALLOWED_NAV.test(navUrl)) return;
    fallback = null;
    lastRecorded = '';
    if (viewWC && !viewWC.isDestroyed()) viewWC.loadURL(navUrl);
  });

  ipcMain.handle('history:list', (_e, keyword) => (keyword ? store.search(keyword) : store.list()));

  /* ---------------------------- 设置 ---------------------------- */

  ipcMain.handle('settings:get', () => ({
    values: settings.all(),
    downloadDir: downloadDir(),
    settingsFile: settings.file
  }));

  ipcMain.handle('settings:set', (_e, patch) => {
    const values = settings.set(patch);
    if (win && !win.isDestroyed()) win.webContents.send('settings:changed', values);
    return values;
  });

  ipcMain.handle('cache:info', async () => {
    const size = await cacheSize();
    return { size, human: bytesToHuman(size) };
  });

  ipcMain.handle('cache:clear', async () => {
    const res = await clearBrowserCache();
    return { ...res, human: bytesToHuman(res.freed) };
  });

  ipcMain.handle('sites:clear', async () => ({ ok: await clearSiteData() }));

  ipcMain.handle('history:clear', () => {
    const removed = store.clear();
    if (win && !win.isDestroyed()) win.webContents.send('history:changed');
    return { removed };
  });

  ipcMain.handle('history:remove', (_e, navUrl) => {
    const ok = store.remove(navUrl);
    if (win && !win.isDestroyed()) win.webContents.send('history:changed');
    return { ok };
  });

  ipcMain.handle('app:info', () => ({
    engine: USE_REAL_FLASH ? 'Flash（PPAPI 真插件）' : 'Ruffle',
    engineVersion: USE_REAL_FLASH ? RUNTIME_FLASH.version : ruffleVersion(),
    engineFile: USE_REAL_FLASH ? RUNTIME_FLASH.file : null,
    flashReady: USE_REAL_FLASH ? true : !!getRuffleSource(),
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    userData: app.getPath('userData'),
    dataPortable: DATA_INFO.portable,
    dataMigrated: DATA_INFO.migrated,
    historyFile: store ? store.file : null,
    historyCount: store ? store.entries.length : 0,
    settingsFile: settings ? settings.file : null,
    downloadDir: downloadDir()
  }));

  ipcMain.handle('app:open-data-dir', async () => {
    const dir = app.getPath('userData');
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err) {
      /* ignore */
    }
    const msg = await shell.openPath(dir);
    return { dir, error: msg || null };
  });

  ipcMain.handle('app:demo-page', () => {
    const file = path.join(demoDir(), 'flash-demo.html');
    return fs.existsSync(file) ? 'file://' + file.replace(/\\/g, '/') : null;
  });

  // 双击 exe 带网址启动（命令行 / 快捷方式 / 环境变量），没有则返回 null
  ipcMain.handle('app:start-url', () => startupUrl());

  ipcMain.on('win:minimize', () => win && win.minimize());
  ipcMain.on('win:toggle-maximize', () => {
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.on('win:close', () => win && win.close());
}

/* ------------------------------------------------------------------ */
/* 启动                                                                */
/* ------------------------------------------------------------------ */

// 启动时直接打开的网址：环境变量优先，其次是命令行参数
function startupUrl() {
  const fromEnv = process.env.FLASH_LITE_START_URL;
  if (fromEnv) return fromEnv;
  const hit = process.argv.slice(1).find((a) => /^(https?|file):\/\//i.test(String(a)));
  return hit || null;
}

// 开发期调试：打开指定网址 → 等页面稳定 → 截图 + 打印页面诊断（打包版不启用）
async function runDevCapture(targetUrl) {
  const readArg = (prefix, dflt) => {
    const hit = process.argv.find((a) => a.indexOf(prefix) === 0);
    return hit ? hit.slice(prefix.length) : dflt;
  };
  const out = readArg('--shot-out=', path.join(__dirname, '..', '.cache', 'dev-shot.png'));
  const delay = parseInt(readArg('--shot-ms=', '12000'), 10) || 12000;

  const t0 = Date.now();
  while ((!viewWC || viewWC.isDestroyed()) && Date.now() - t0 < 15000) {
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!viewWC) {
    console.error('dev-shot: webview 未就绪');
    app.exit(1);
    return;
  }

  const logs = [];
  viewWC.on('console-message', (_e, level, message) => {
    const m = String(message);
    if (/_flash|Ruffle|ruffle|renderer|proxy|ocket|not implemented|ERROR|Error/.test(m) && logs.length < 200) {
      logs.push('[' + level + '] ' + m.slice(0, 200));
    }
  });

  viewWC.loadURL(targetUrl);
  await new Promise((r) => setTimeout(r, delay));

  // 开发期：--shot-tabs=N 先开 N 个标签页，检查标签栏布局
  const tabCount = parseInt(readArg('--shot-tabs=', '1'), 10) || 1;
  if (tabCount > 1) {
    await win.webContents
      .executeJavaScript('for (var i = 0; i < ' + (tabCount - 1) + '; i += 1) document.getElementById("btnNewTab").click(); true', false)
      .catch(() => null);
    await new Promise((r) => setTimeout(r, 900));
  }

  const diag = await viewWC
    .executeJavaScript(
      `(function(){
        var out = {
          url: location.href,
          spoof: window.__flashLiteSpoofed || null,
          engine: !!window.__flashLiteEngineLoaded,
          ruffleApi: !!(window.RufflePlayer && window.RufflePlayer.newest),
          players: document.querySelectorAll('ruffle-player,ruffle-object,ruffle-embed').length,
          embeds: document.querySelectorAll('embed,object').length,
          frame22: (function () {
            var f = document.getElementById('flash22');
            if (!f) return 'none';
            var r = f.getBoundingClientRect();
            return { src: f.getAttribute('src'), w: Math.round(r.width), h: Math.round(r.height) };
          })(),
          testplayer: (function () {
            var e = document.getElementById('testplayer1');
            return e ? e.tagName + ':' + typeof e.checkflash : 'null';
          })(),
          ruffleTags: Array.prototype.map.call(
            document.querySelectorAll('ruffle-player,ruffle-object,ruffle-embed'),
            function (e) { return (e.id || '') + '<' + e.tagName.toLowerCase() + '>'; }
          ),
          canvases: Array.prototype.map.call(document.querySelectorAll('canvas'), function(c){ return c.width + 'x' + c.height; }),
          text: (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').slice(0, 260)
        };
        return out;
      })()`,
      false
    )
    .catch((err) => ({ error: String(err) }));
  const hostInfo = await win.webContents
    .executeJavaScript(
      `({ tabs: document.querySelectorAll('.tab').length,
           activeTitle: document.getElementById('tabTitle').textContent,
           startHidden: document.getElementById('startPage').classList.contains('hidden'),
           startPlaceholder: document.getElementById('startInput').placeholder,
           webgl2: (function () { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return 'err'; } })(),
           webgl1: (function () { try { return !!document.createElement('canvas').getContext('webgl'); } catch (e) { return 'err'; } })(),
           widths: Array.prototype.map.call(document.querySelectorAll('.tab'), function (t) { return Math.round(t.getBoundingClientRect().width); }),
           plusLeft: Math.round(document.getElementById('btnNewTab').getBoundingClientRect().left),
           lastTabRight: (function () {
             var all = document.querySelectorAll('.tab');
             return all.length ? Math.round(all[all.length - 1].getBoundingClientRect().right) : 0;
           })() })`,
      false
    )
    .catch(() => null);
  console.log('DEV-HOST ' + JSON.stringify(hostInfo));
  try {
    console.log('GPU-STATUS ' + JSON.stringify(app.getGPUFeatureStatus()));
  } catch (err) {
    /* ignore */
  }

  try {
    const dbg = viewWC.debugger;
    const ctxs = viewWC.__contexts ? Array.from(viewWC.__contexts) : [];
    console.log('DEV-CONTEXTS ' + ctxs.length);
    for (const id of ctxs) {
      const r = await dbg
        .sendCommand(
          'Runtime.evaluate',
          {
            contextId: id,
            returnByValue: true,
            expression:
              '({url:location.href,main:window===window.top,embeds:document.querySelectorAll("embed,object").length,players:document.querySelectorAll("ruffle-player,ruffle-object,ruffle-embed").length,canvases:document.querySelectorAll("canvas").length,spoof:!!window.__flashLiteSpoofed,engine:!!window.__flashLiteEngineLoaded,binding:typeof window.__flashLiteNeedEngine,requested:!!window.__flashLiteEngineRequested,playerInfo:Array.prototype.map.call(document.querySelectorAll("ruffle-player,ruffle-object,ruffle-embed"),function(p){var m=p.querySelector("canvas");return{tag:p.tagName,src:(p.attributes.src&&p.attributes.src.value)||"",w:m?m.width:0,h:m?m.height:0,loaded:!p.hasAttribute("data-loading")}}),text:(document.body?document.body.innerText:"").replace(/\\s+/g," ").slice(0,160)})'
          },
          undefined
        )
        .catch((err) => ({ error: String(err) }));
      console.log('IFRAME-DIAG ' + JSON.stringify(r && r.result ? r.result.value : r));
    }
  } catch (err) {
    console.log('DEV-CONTEXTS-ERR ' + err);
  }
  console.log('DEV-DIAG ' + JSON.stringify(diag));

  // 在指定 frame 上下文里执行（只在 URL 命中 matchUrl 时）
  const evaluateInContext = async (matchUrl, expression, contextId) => {
    const dbg = viewWC.debugger;
    const info = await dbg
      .sendCommand('Runtime.evaluate', { contextId, returnByValue: true, expression: 'location.href' }, undefined)
      .catch(() => null);
    const u = (info && info.result && info.result.value) || '';
    if (String(u).indexOf(matchUrl) < 0) return { skipped: true, url: u };
    return dbg.sendCommand('Runtime.evaluate', { contextId, returnByValue: true, expression }, undefined).catch((err) => ({ error: String(err) }));
  };

  // 开发期：--dump-dom 打印可点击的登录/开始入口与 iframe 列表（不触发任何登录）
  if (process.argv.includes('--dump-dom')) {
    const dump = await viewWC
      .executeJavaScript(
        `(function(){
          var hit = [];
          var all = document.querySelectorAll('a,button,div,span,li');
          for (var i = 0; i < all.length; i += 1) {
            var el = all[i];
            var t = (el.innerText || '').replace(/\\s+/g, '');
            if (t && t.length <= 6 && /登录|登陆|开始|立即|进入|注册/.test(t)) {
              hit.push({ tag: el.tagName, id: el.id, cls: String(el.className || '').slice(0, 40), txt: t });
            }
            if (hit.length > 40) break;
          }
          return {
            hits: hit,
            frames: Array.prototype.map.call(document.querySelectorAll('iframe'), function (f) {
              return { id: f.id, cls: String(f.className || '').slice(0, 30), src: (f.src || '').slice(0, 120) };
            })
          };
        })()`,
        false
      )
      .catch((err) => ({ error: String(err) }));
    console.log('DEV-DOM ' + JSON.stringify(dump));
  }

  // 开发期：--login-test 只做一次登录尝试（账号密码来自环境变量），不要反复跑
  if (process.argv.includes('--login-test')) {
    const user = process.env.FLASH_LITE_LOGIN_USER || '';
    const pass = process.env.FLASH_LITE_LOGIN_PASS || '';
    const dbg = viewWC.debugger;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // 可选：先在页面上点一下（用于点 SWF 里的「开始」按钮打开登录框）
    const clickArg = process.argv.find((a) => a.indexOf('--click-point=') === 0);
    if (clickArg) {
      const [cx, cy] = clickArg.slice('--click-point='.length).split(',').map((n) => Number(n));
      if (Number.isFinite(cx) && Number.isFinite(cy)) {
        if (process.argv.includes('--click-native')) {
          viewWC.sendInputEvent({ type: 'mouseMove', x: cx, y: cy });
          await sleep(200);
          viewWC.sendInputEvent({ type: 'mouseDown', x: cx, y: cy, button: 'left', clickCount: 1 });
          await sleep(120);
          viewWC.sendInputEvent({ type: 'mouseUp', x: cx, y: cy, button: 'left', clickCount: 1 });
        } else {
          for (const type of ['mousePressed', 'mouseReleased']) {
            await dbg.sendCommand('Input.dispatchMouseEvent', { type, x: cx, y: cy, button: 'left', clickCount: 1 }, undefined).catch(() => null);
          }
        }
        console.log('CLICK-AT ' + cx + ',' + cy);
        await sleep(6000);
      }
    }

    if (user && pass) {
      let attempted = false;
      for (let round = 0; round < 5 && !attempted; round += 1) {
        const ids = viewWC.__contexts ? Array.from(viewWC.__contexts) : [];
        for (const id of ids) {
          const res = await evaluateInContext(
            'ptlogin',
            '(function(u,p){' +
              'function set(el,v){if(!el)return false;el.focus();el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));return true;}' +
              'var ui=document.querySelector("#username")||document.querySelector("input[name=username]")||document.querySelector("input[type=text]");' +
              'var pi=document.querySelector("#password")||document.querySelector("input[name=password]")||document.querySelector("input[type=password]");' +
              'var okU=set(ui,u),okP=set(pi,p);' +
              'if(!okU||!okP)return {state:"no-input"};' +
              'var btn=document.querySelector("#loginBtn")||document.querySelector("#login_btn")||document.querySelector("input[type=submit]")||document.querySelector(".login_btn")||document.querySelector("button");' +
              'if(!btn)return {state:"no-button"};' +
              'btn.click();' +
              'return {state:"clicked",btn:(btn.id||btn.className||btn.tagName),okU:okU,okP:okP};' +
              '})(' + JSON.stringify(user) + ',' + JSON.stringify(pass) + ')',
            id
          );
          const did = res && res.result ? res.result.value : res;
          console.log('LOGIN-STEP ctx=' + id + ' ' + JSON.stringify(did));
          if (did && did.state === 'clicked') {
            attempted = true;
            break;
          }
        }
        if (!attempted && round < 4) await sleep(4000);
      }
      console.log('LOGIN-CLICKED ' + attempted);
      if (attempted) await sleep(25000);
    }
  }

  const withTimeout = (p, ms) => Promise.race([p.catch(() => null), new Promise((r) => setTimeout(() => r(null), ms))]);
  // 优先用调试协议截图：软件渲染下 capturePage 会漏掉 WebGL 层
  let img = null;
  if (!process.argv.includes('--shot-host')) {
    try {
      const shot = await viewWC.debugger
        .sendCommand('Page.captureScreenshot', { format: 'png' }, undefined)
        .catch(() => null);
      if (shot && shot.data) img = Buffer.from(shot.data, 'base64');
    } catch (err) {
      /* ignore */
    }
  }
  if (!img) {
    const shot = await withTimeout(process.argv.includes('--shot-host') ? win.capturePage() : viewWC.capturePage(), 8000);
    if (shot) img = shot.toPNG();
  }
  if (img) fs.writeFileSync(out, img);
  console.log('DEV-SHOT ' + out + ' ' + (img ? img.length + 'B' : 'EMPTY'));
  if (logs.length) console.log('DEV-LOGS ' + JSON.stringify(logs.slice(0, 40)));
  setTimeout(() => app.exit(0), 300);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setUserAgent(CHROME_UA);
    settings = new SettingsStore(path.join(app.getPath('userData'), 'settings.json'));
    registerRuffleProtocol();
    applySecurity();
    store = new HistoryStore(path.join(app.getPath('userData'), 'history.json'));
    quickStore = new JsonStore(path.join(app.getPath('userData'), 'quicklinks.json'), []);
    prefs = new JsonStore(path.join(app.getPath('userData'), 'prefs.json'), { speed: 1, speedWarned: false });
    passwords = new PasswordStore(
      path.join(app.getPath('userData'), 'passwords.json'),
      path.join(app.getPath('userData'), 'passwords.key')
    );
    speedFactor = Number(prefs.get().speed) || 1;
    registerIpc();
    createWindow();

    // 开发期调试用：--shot-url=<网址> 打开页面并截图，用于验证真实站点的 Flash 表现
    const shotArg = process.argv.find((a) => a.indexOf('--shot-url=') === 0);
    if (shotArg && (!app.isPackaged || process.env.FLASH_LITE_DEV_TOOLS)) {
      runDevCapture(shotArg.slice('--shot-url='.length)).catch(() => app.exit(1));
    }

    if (process.argv.includes('--self-test')) {
      try {
        require('./selftest')
          .run({
            getWindow: () => win,
            getView: () => viewWC,
            getStore: () => store,
            getSettings: () => settings,
            downloadDir,
            toggleDevTools: () => toggleViewDevTools(),
            stepZoom: (dir) => stepViewZoom(dir),
            setZoom: (percent) => setViewZoom(percent),
            getZoom: () => (viewWC && !viewWC.isDestroyed() ? viewWC.getZoomFactor() : 1),
            navigate: (input) => {
              const norm = normalizeNavigation(input);
              fallback = norm && norm.autoScheme ? { url: norm.url, bare: norm.bare, tried: false } : null;
              lastRecorded = '';
              if (viewWC) viewWC.loadURL(norm.url);
            },
            ruffleVersion: ruffleVersion(),
            flashInfo: () => ({
              kind: USE_REAL_FLASH ? 'flash' : 'ruffle',
              version: USE_REAL_FLASH ? RUNTIME_FLASH.version : ruffleVersion(),
              file: USE_REAL_FLASH ? RUNTIME_FLASH.file : path.join(RUFFLE_DIR, 'ruffle.js')
            }),
            demoDir
          })
          .catch((err) => {
            console.error('selftest failed:', err && err.stack ? err.stack : err);
            setTimeout(() => app.exit(1), 300);
          });
      } catch (err) {
        console.error('selftest error:', err);
        setTimeout(() => app.exit(1), 500);
      }
    }
  });

  // 退出时按设置清除缓存
  app.on('before-quit', () => {
    // 历史是延迟写盘的，退出前必须落一下，否则最后几秒的记录会丢
    if (store && typeof store.flush === 'function') store.flush();
    if (!settings || !settings.get('clearCacheOnExit')) return;
    try {
      session.defaultSession.clearCache();
    } catch (err) {
      /* ignore */
    }
  });

  app.on('window-all-closed', () => app.quit());
}
