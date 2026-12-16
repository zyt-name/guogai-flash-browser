'use strict';

const { app, BrowserWindow, ipcMain, Menu, session, protocol, shell, dialog, webContents, net, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const kernel = require('./kernel');
const HistoryStore = require('./store');
const JsonStore = require('./jsonstore');
const PasswordStore = require('./passwords');
const datadir = require('./datadir');
const flashInject = require('./flash-inject');
const FlashRules = require('./flash-rules');
const FlashHostStore = require('./flash-hosts');
const SettingsStore = require('./settings');
const FxCardStore = require('./fx-cards');
const BackgroundStore = require('./backgrounds');
const BrandStore = require('./brand');
const WorkspaceStore = require('./workspaces');
const Handoff = require('./handoff');
const RuntimeLayout = require('./runtime-layout');
const KernelRoute = require('./kernel-route');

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

// ruffle:// 用于给页面提供引擎文件，ggbg:// 用于起始页自定义背景。
// 声明成「标准 + 安全 + 可 fetch + 允许跨域」，否则新版本引擎用 fetch 取 WASM 时
// 会被当成跨域请求直接拒掉（Failed to fetch）。
// 新版 Electron 在 ready 前只允许调用一次 registerSchemesAsPrivileged，必须合并注册。
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'ruffle',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  },
  {
    // 起始页自定义背景（图片 / 视频）走这个协议，
    // 避免把几十兆的视频编成 data URL 塞进渲染进程
    scheme: 'ggbg',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
]);

// 旧内核里仍是 Chrome/87；新版内核自动带上真实 Chromium 版本
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/' + (process.versions.chrome || '87.0.4280.141') + ' Safari/537.36';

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

// 便携版数据跟着 exe 走（详见 src/datadir.js 的说明）。
// 业务数据放 commonDir；Chromium 自己的 Profile 按内核隔离到 profiles/legacy-c87 与
// profiles/modern-c<chromeMajor>，app.setPath('userData', profileDir) 只给 Electron 用。
// 单实例锁改在 commonDir 上申请（见文件末尾），申请成功后再切到 profileDir，
// 这样两套内核共用一把锁、Profile 仍然彼此隔离。
const DATA_INFO = (function setupDataDir() {
  const plan = datadir.resolveDataDir({
    appData: app.getPath('appData'),
    portableDir: process.env.PORTABLE_EXECUTABLE_DIR || '',
    override: process.env.FLASH_LITE_DATA_DIR || ''
  });
  let commonDir = plan.dir;
  try {
    fs.mkdirSync(commonDir, { recursive: true });
  } catch (err) {
    // 便携版放在只读位置（比如光盘、只读 U 盘）时退回默认目录，保证还能启动
    commonDir = datadir.defaultDataDir(app.getPath('appData'));
    try {
      fs.mkdirSync(commonDir, { recursive: true });
    } catch (err2) {
      /* 连这里都不行就让 Electron 自己处理 */
    }
  }
  let migrated = [];
  if (plan.portable && commonDir === plan.dir) migrated = datadir.migrateData(plan.legacy, commonDir);

  const kernelName = kernel.actualKernel();
  const profileDir = datadir.profileDirFor(commonDir, kernelName, kernel.chromeMajor);
  // 只有旧内核才接盘老版本直接放在 commonDir 根下的 Chromium Profile
  let profileMigrated = [];
  if (kernelName === 'legacy') profileMigrated = datadir.migrateLegacyProfile(commonDir, profileDir);
  try {
    fs.mkdirSync(profileDir, { recursive: true });
  } catch (err) {
    /* 让 Electron 自己处理 */
  }
  return {
    dir: commonDir,
    commonDir,
    profileDir,
    kernelName,
    portable: plan.portable && commonDir === plan.dir,
    overridden: plan.overridden,
    migrated,
    profileMigrated
  };
})();

app.userAgentFallback = CHROME_UA;

/* ------------------------------------------------------------------ */
/* 资源路径                                                            */
/* ------------------------------------------------------------------ */

function resourceCandidates(name) {
  const list = [];
  if (process.resourcesPath) list.push(path.join(process.resourcesPath, name));
  // 内层运行时（legacy-runtime/ 或 modern-runtime/ 里的 exe）：共享资源在外层 resources/
  try {
    list.push(path.join(path.dirname(process.execPath), '..', 'resources', name));
  } catch (err) {
    /* ignore */
  }
  list.push(path.join(__dirname, '..', 'resources', name));
  return list;
}

function resolveResourceDir(name) {
  const list = [];
  if (process.env.FLASH_LITE_RUFFLE_DIR && name === 'ruffle') list.push(process.env.FLASH_LITE_RUFFLE_DIR);
  const cands = resourceCandidates(name);
  return list.concat(cands).find((p) => p && fs.existsSync(p)) || path.join(__dirname, '..', 'resources', name);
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
  const cands = resourceCandidates('demo');
  return cands.find((p) => p && fs.existsSync(p)) || path.join(__dirname, '..', 'demo');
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

// 只有旧内核（Chromium 87）支持 PPAPI；新版内核强制走 Ruffle / 探测模式，
// 绝不追加 --no-sandbox / --ppapi-flash-path / --allow-outdated-plugins。
const RUNTIME_FLASH =
  kernel.supportsPPAPI && process.env.FLASH_LITE_ENGINE !== 'ruffle' ? findFlashPlugin() : null;
const USE_REAL_FLASH = !!RUNTIME_FLASH;

if (USE_REAL_FLASH) {
  // PPAPI 插件进程在 Electron 的渲染进程沙箱里起不来（页面会显示「无法加载插件」），
  // 实测只有关掉沙箱插件才能加载。这是「能玩联网页游」与「渲染进程隔离」的取舍。
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('ppapi-flash-path', RUNTIME_FLASH.file);
  app.commandLine.appendSwitch('ppapi-flash-version', RUNTIME_FLASH.version);
  app.commandLine.appendSwitch('allow-outdated-plugins');
} else if (kernel.isLegacyKernel) {
  // 旧内核退回 Ruffle 时才需要：跨域 iframe（游戏容器）才能被调试协议按上下文注入引擎
  app.commandLine.appendSwitch('disable-site-isolation-trials');
}

/* ------------------------------------------------------------------ */
/* 性能与内存：命令行开关                                               */
/* ------------------------------------------------------------------ */

// 注意：Chromium 只认最后一次出现的 --disable-features，
// 分多次 appendSwitch 会互相覆盖，所以全部攒在一个数组里一次性下传。
const DISABLED_FEATURES = [
  // 页游掉帧的头号原因：窗口被别的窗口盖住 / 远程桌面 / 最小化再恢复时，
  // Windows 原生遮挡检测会把整窗渲染降频。关掉它，被遮挡时也能跑满帧。
  // 注意这里只关「遮挡检测」，不是把后台标签页也全部解禁——
  // 那样隐藏的标签页会一直满速跑，内存和 CPU 反而更高。
  'CalculateNativeWinOcclusion',
  // 下面这些是纯省内存/省唤醒：本浏览器用不上，常年白占几十 MB
  // （新版 Chromium 已不认识的特性名会被忽略）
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
if (kernel.supportsPPAPI) DISABLED_FEATURES.unshift('FlashDeprecationWarning'); // 别弹「Flash 即将被移除」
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

let ruffleSource = null;

function getRuffleSource() {
  if (ruffleSource) return ruffleSource;
  const file = path.join(RUFFLE_DIR, 'ruffle.js');
  if (!fs.existsSync(file)) return null;
  ruffleSource = fs.readFileSync(file, 'utf8');
  return ruffleSource;
}

function protocolHandleSupported(ses) {
  return !!(ses && ses.protocol && typeof ses.protocol.handle === 'function');
}

// 每个会话都要单独注册：工作台用独立分区，页面里的 ruffle:// 请求走的是
// 该分区自己的 session，只注册默认会话会导致工作台里的 Flash 兜底引擎取不到 wasm。
// 旧内核走 registerBufferProtocol，新版 Electron（25+）走 protocol.handle。
function registerRuffleProtocol(ses) {
  const target = ses || session.defaultSession;
  const mime = {
    '.js': 'text/javascript',
    '.wasm': 'application/wasm',
    '.json': 'application/json',
    '.map': 'application/json'
  };
  const mimeOf = (file) => mime[path.extname(file).toLowerCase()] || 'application/octet-stream';

  if (protocolHandleSupported(target)) {
    target.protocol.handle('ruffle', async (request) => {
      let rel = '';
      try {
        const u = new URL(request.url);
        rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
        const root = path.resolve(RUFFLE_DIR);
        const file = path.resolve(root, rel);
        if (file !== root && !file.startsWith(root + path.sep)) {
          return new Response('forbidden', { status: 403 });
        }
        const data = await fs.promises.readFile(file);
        if (process.env.FLASH_LITE_FRAME_DEBUG) {
          console.log('RUFFLE-FILE OK ' + data.length + ' ' + rel);
        }
        return new Response(data, { headers: { 'content-type': mimeOf(file) } });
      } catch (err) {
        if (process.env.FLASH_LITE_FRAME_DEBUG) console.log('RUFFLE-FILE MISS ' + rel);
        return new Response('not found', { status: 404 });
      }
    });
    return;
  }

  target.protocol.registerBufferProtocol(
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
          callback({ mimeType: mimeOf(file), data });
        });
      } catch (err) {
        callback({ error: -2 });
      }
    },
    (err) => console.error('ruffle protocol error:', err)
  );
}

// ggbg://media/<文件名> → userData/backgrounds/<文件名>
// 只认 basename，天然挡掉 ../ 穿越；文件不存在就 404。
function registerBackgroundProtocol(ses) {
  const target = ses || session.defaultSession;

  if (protocolHandleSupported(target)) {
    target.protocol.handle('ggbg', async (request) => {
      try {
        const u = new URL(request.url);
        if (u.hostname !== 'media') return new Response('forbidden', { status: 403 });
        const name = path.basename(decodeURIComponent(u.pathname));
        const root = bgStore ? bgStore.userDir : path.join(DATA_INFO.dir, 'backgrounds');
        const full = path.join(root, name);
        if (!full.startsWith(root + path.sep) || !fs.existsSync(full)) {
          return new Response('not found', { status: 404 });
        }
        // net.fetch(file://) 天然支持 Range，视频可以拖动进度条
        return net.fetch(pathToFileURL(full).toString());
      } catch (err) {
        return new Response('bad request', { status: 400 });
      }
    });
    return;
  }

  target.protocol.registerFileProtocol(
    'ggbg',
    (request, callback) => {
      try {
        const u = new URL(request.url);
        if (u.hostname !== 'media') {
          callback({ error: -10 });
          return;
        }
        const name = path.basename(decodeURIComponent(u.pathname));
        const root = bgStore ? bgStore.userDir : path.join(DATA_INFO.dir, 'backgrounds');
        const full = path.join(root, name);
        if (!full.startsWith(root + path.sep) || !fs.existsSync(full)) {
          callback({ error: -6 });
          return;
        }
        callback({ path: full });
      } catch (err) {
        callback({ error: -2 });
      }
    },
    (err) => console.error('ggbg protocol error:', err)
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
  cfg.preferredRenderer = 'canvas';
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
function installFrameEngine(contents, probeOnly) {
  const dbg = contents.debugger;
  const log = (msg) => {
    if (process.env.FLASH_LITE_FRAME_DEBUG) console.log('DBG ' + msg);
  };

  try {
    dbg.attach('1.3');
  } catch (err) {
    return;
  }

  const bootstrap =
    flashInject.bootstrapSource() + '\n' + flashInject.watcherSource(!!probeOnly);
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
      const ctxId = params.executionContextId;
      if (probeOnly) {
        log('probe detect(ctx) ctx=' + ctxId);
        flashDetected(contents, { kind: 'dom', reason: 'dom' });
        return;
      }
      const code = flashInject.engineSource(RUFFLE_DIR);
      if (!code) return;
      log('engine request ctx=' + ctxId);
      evaluate(code, ctxId);
    } else if (method === 'Runtime.bindingCalled' && params && params.name === '__flashLiteNeedEngine') {
      const ctxId = params.executionContextId;
      if (probeOnly) {
        log('probe detect(binding) ctx=' + ctxId);
        flashDetected(contents, { kind: 'dom', reason: 'dom' });
        return;
      }
      const code = flashInject.engineSource(RUFFLE_DIR);
      if (!code) return;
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
  // 网络共享路径（file:////server/share 或反斜杠形式）一律不认
  if (/^file:\/{4,}/i.test(raw) || /^file:\\\\/i.test(raw)) return false;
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
let fxCards = null;
let bgStore = null;
let brandStore = null;
let wsStore = null;
let flashHosts = null;
let speedFactor = 1;
let HANDOFF_SESSION = null;
let kernelSwitching = false;
// 便携版由外层 NSIS 自解压壳启动，壳会等「它拉起的 exe」退出后清掉临时目录。
// 热切换时外层退得太早会把 modern-runtime 一起删掉，所以便携版里外层进程
// 先隐藏驻留，等新内核退出再跟着退出，让解压壳最后才清理。
let switchingGuardian = false;

// 页面 Flash 运行模式：
//   ppapi  = 兼容版（旧版内核）+ 真 PPAPI 插件
//   ruffle = 现代版 / 旧版无插件时的内置 Ruffle 兜底
//   probe  = 仅自测钩子使用的探测模式：只伪装 + 抓 DOM/网络信号，绝不注入 Ruffle
let flashProbeOverride = false;
let flashDetectedCount = 0;
const flashTabs = new Map();
let currentFlashPrompt = null;

function pageFlashMode() {
  if (USE_REAL_FLASH) return 'ppapi';
  if (kernel.isLegacyKernel) return 'ruffle';
  if (flashProbeOverride) return 'probe';
  return 'ruffle';
}

function flashProbeActive() {
  return pageFlashMode() === 'probe';
}

function flashResetTab(contents, navUrl) {
  if (!contents || contents.isDestroyed()) return;
  const id = contents.id;
  const tab = { sites: new Set(), navUrl: String(navUrl || '') };
  flashTabs.set(id, tab);
  if (currentFlashPrompt && currentFlashPrompt.tabId === id) currentFlashPrompt = null;
  if (win && !win.isDestroyed()) win.webContents.send('flash:hidden', { tabId: id });
  if (!flashProbeActive()) return;
  const url = String(navUrl || '');
  if (!/^https?:\/\//i.test(url)) return;
  const pred = FlashRules.predictUrl(url, { includeDemo: false });
  if (!pred || !pred.site) return;
  const remembered = flashHosts ? flashHosts.get(pred.site) : null;
  if (remembered && remembered.mode === 'ignore') return;
  const sensitive = !!pred.sensitive;
  if (tab.sites.has(pred.site)) return;
  tab.sites.add(pred.site);
  flashDetectedCount += 1;
  currentFlashPrompt = {
    tabId: id,
    host: pred.host,
    site: pred.site,
    url: pred.url,
    sensitive
  };
  if (win && !win.isDestroyed()) {
    win.webContents.send('flash:detected', {
      tabId: id,
      host: pred.host,
      site: pred.site,
      url: pred.url,
      reason: pred.reason,
      predicted: true,
      sensitive,
      remembered: remembered ? remembered.mode : null,
      canRemember: !sensitive && /^https?:\/\//i.test(url)
    });
  }
}

function flashDetected(contents, info) {
  if (!contents || contents.isDestroyed()) return;
  if (!flashProbeActive()) return;
  if (!win || win.isDestroyed()) return;
  const raw = info || {};
  let pageUrl = '';
  try {
    pageUrl = contents.getURL ? contents.getURL() : '';
  } catch (err) {
    pageUrl = '';
  }
  if (!/^https?:\/\//i.test(pageUrl)) pageUrl = String(raw.url || '');
  if (!/^https?:\/\//i.test(pageUrl)) return;
  let host = '';
  try {
    host = new URL(pageUrl).hostname.toLowerCase();
  } catch (err) {
    return;
  }
  const site = FlashRules.siteOfHost(host);
  if (!site) return;
  const remembered = flashHosts ? flashHosts.get(site) : null;
  if (remembered && remembered.mode === 'ignore') return;
  let tab = flashTabs.get(contents.id);
  if (!tab) {
    tab = { sites: new Set(), navUrl: pageUrl };
    flashTabs.set(contents.id, tab);
  }
  if (tab.sites.has(site)) return;
  tab.sites.add(site);
  flashDetectedCount += 1;
  const sensitive = FlashRules.isHighSensitivityHost(host);
  let reason = String(raw.reason || raw.kind || 'runtime');
  if (raw.kind === 'dom') reason = 'dom';
  currentFlashPrompt = { tabId: contents.id, host, site, url: pageUrl, sensitive };
  win.webContents.send('flash:detected', {
    tabId: contents.id,
    host,
    site,
    url: pageUrl,
    reason,
    predicted: false,
    sensitive,
    remembered: remembered ? remembered.mode : null,
    canRemember: !sensitive && /^https?:\/\//i.test(pageUrl)
  });
}

function noteNetworkFlash(details, kind) {
  if (!flashProbeActive() || !details) return;
  const url = String(details.url || '');
  if (!/^https?:\/\//i.test(url)) return;
  let wc = null;
  try {
    if (details.webContentsId) wc = webContents.fromId(details.webContentsId);
  } catch (err) {
    wc = null;
  }
  if (!wc || wc.isDestroyed()) return;
  if (typeof wc.getType === 'function' && wc.getType() !== 'webview') return;
  flashDetected(wc, { url: wc.getURL ? wc.getURL() : url, kind, reason: kind });
}
// 内存告警线（MB）：常驻 5 个进程约 400MB，开几个标签页 600-900MB，
// 真 Flash 页游跑久了会往 1GB 以上走 —— 到 900MB 就开始把图标染成橙色提醒。
const MEM_WARN_MB = 900;

// 进程按类型归组，告诉用户内存到底被谁占了（单个标签页也高时，大多是 Flash/GPU 的固定开销）
const MEM_GROUPS = [
  { key: 'tab', label: '页面' },
  { key: 'plugin', label: 'Flash 插件' },
  { key: 'gpu', label: 'GPU' },
  { key: 'browser', label: '主进程' },
  { key: 'ui', label: '界面' },
  { key: 'utility', label: '服务进程' },
  { key: 'base', label: '基础进程' }
];
function memGroupKey(type) {
  switch (type) {
    case 'Tab': return 'tab';
    case 'Pepper Plugin':
    case 'Pepper Plugin Broker': return 'plugin';
    case 'GPU': return 'gpu';
    case 'Browser': return 'browser';
    case 'Utility': return 'utility';
    default: return 'base';
  }
}
let lastPwdOffer = null;
let fallback = null;
let lastRecorded = '';

/* ------------------------------------------------------------------ */
/* 窗口                                                                */
/* ------------------------------------------------------------------ */

function restoredWindowBounds() {
  const out = { width: 1280, height: 840, x: 0, y: 0, positioned: false };
  const info = HANDOFF_SESSION && HANDOFF_SESSION.window;
  if (!info || !info.bounds) return out;
  try {
    const raw = info.bounds;
    const w0 = Math.round(Number(raw.width) || 1280);
    const h0 = Math.round(Number(raw.height) || 840);
    const display = screen.getDisplayMatching({ x: Number(raw.x) || 0, y: Number(raw.y) || 0, width: w0, height: h0 });
    const area = display.workArea;
    const width = Math.max(880, Math.min(w0, area.width));
    const height = Math.max(560, Math.min(h0, area.height));
    let x = Number.isFinite(Number(raw.x)) ? Math.round(Number(raw.x)) : area.x + Math.round((area.width - width) / 2);
    let y = Number.isFinite(Number(raw.y)) ? Math.round(Number(raw.y)) : area.y + Math.round((area.height - height) / 2);
    x = Math.max(area.x, Math.min(x, area.x + area.width - width));
    y = Math.max(area.y, Math.min(y, area.y + area.height - height));
    return { width, height, x, y, positioned: true };
  } catch (err) {
    return out;
  }
}

function createWindow() {
  const appTitle = (settings && settings.get('brandName')) || '锅盖浏览器';
  const appIcon =
    brandStore && brandStore.hasCustom()
      ? brandStore.iconPath()
      : path.join(__dirname, 'ui', 'logo.png');
  const mainPrefs = {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    // 注：Chromium 87 下 webviewTag 与 sandbox 同时开启会让渲染进程崩溃，
    // 这里依赖 nodeIntegration=false + contextIsolation，网页无法触达 Node 与系统。
    // 新版内核则开启渲染进程沙箱（preload.js 只用到 electron 模块，天然兼容）。
    webviewTag: true,
    plugins: USE_REAL_FLASH,
    spellcheck: false,
    allowRunningInsecureContent: false,
    webSecurity: true
  };
  if (kernel.isLegacyKernel) {
    mainPrefs.enableRemoteModule = false;
  } else {
    mainPrefs.sandbox = true;
  }
  const restored = restoredWindowBounds();
  win = new BrowserWindow({
    width: restored.width,
    height: restored.height,
    ...(restored.positioned ? { x: restored.x, y: restored.y } : {}),
    minWidth: 880,
    minHeight: 560,
    frame: false,
    show: false,
    backgroundColor: '#ffffff',
    title: appTitle,
    icon: appIcon,
    webPreferences: mainPrefs
  });

  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => {
    if (HANDOFF_SESSION && HANDOFF_SESSION.window && HANDOFF_SESSION.window.maximized) {
      try {
        win.maximize();
      } catch (err) {
        /* ignore */
      }
    }
    win.show();
  });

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
    const pfMode = pageFlashMode();
    webPreferences.additionalArguments =
      pfMode === 'probe'
        ? ['--flash-lite-mode=probe-only']
        : pfMode === 'ruffle'
          ? ['--flash-lite-ruffle=' + RUFFLE_DIR]
          : [];
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.plugins = USE_REAL_FLASH;
    webPreferences.experimentalFeatures = false;
    webPreferences.spellcheck = false;
    if (kernel.isLegacyKernel) {
      // window.open 必须走原生路径：Electron 默认的旧实现返回 BrowserWindowProxy，
      // 既不建立 window.opener，弹窗里的 postMessage 也回不到原页面——
      // QQ/微信扫码登录「扫完码主页面没反应」就是这么来的。
      webPreferences.nativeWindowOpen = true;
      webPreferences.enableRemoteModule = false;
      webPreferences.sandbox = false;
    } else {
      // 新版内核强制沙箱 + Site Isolation；guest-preload.js 已去掉 fs/path 依赖
      webPreferences.sandbox = true;
    }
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
  const tabWcId = contents.id;

  // 只有“当前标签页”才向界面推送状态，避免后台标签页抢占地址栏
  const push = () => {
    if (contents === viewWC) sendState();
  };

  contents.once('destroyed', () => {
    flashTabs.delete(tabWcId);
    if (currentFlashPrompt && currentFlashPrompt.tabId === tabWcId) currentFlashPrompt = null;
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

  const initialFlashMode = pageFlashMode();
  if (initialFlashMode !== 'ppapi') {
    // 兜底模式：注入 Ruffle 接管 Flash；探测模式只挂探针，发现 Flash 只上报不拉引擎
    installFrameEngine(contents, initialFlashMode === 'probe');
  }

  contents.on('dom-ready', () => {
    if (pageFlashMode() === 'ruffle') injectRuffle(contents);
    applySpeed(contents);
    push();
  });

  // 主帧开始新导航：清掉本标签页的 Flash 去重状态、收起旧提示条，并做第一/二层预测
  contents.on('did-start-navigation', (_e, navUrl, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace) return;
    flashResetTab(contents, navUrl);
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

  const checkUrl = (navUrl) => {
    if (!navUrl) return false;
    if (!ALLOWED_NAV.test(navUrl) || (settings.get('blockLocalFile') && !isLocalFileAllowed(navUrl))) {
      settings.bump('blockedNavigations');
      notifySafety('已拦截弹窗：' + String(navUrl).slice(0, 70));
      return false;
    }
    // about:blank / data: 这类占位弹窗直接丢掉，别开一个空白标签
    if (/^(about:blank|about:srcdoc|data:|blob:)/i.test(navUrl)) return false;
    return true;
  };

  if (typeof contents.setWindowOpenHandler === 'function') {
    // 新版 Electron（22+）移除了 new-window 事件，改走 setWindowOpenHandler
    contents.setWindowOpenHandler((details) => {
      const navUrl = details && details.url;
      const options = parseWindowFeatures(details && details.features);
      const disposition = (details && details.disposition) || 'default';
      if (!checkUrl(navUrl)) return { action: 'deny' };
      // features 已经解析成 width/height；按与旧内核一致的口径判断是否弹窗
      if (wantsPopupWindow(navUrl, 'new-window', options)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: buildChildOptions(options)
        };
      }
      if (win && !win.isDestroyed()) win.webContents.send('ui:open-tab', navUrl);
      return { action: 'deny' };
    });
    contents.on('did-create-window', (child) => {
      try {
        if (child && !child.isDestroyed()) child.webContents.setUserAgent(CHROME_UA);
      } catch (err) {
        /* ignore */
      }
    });
    return;
  }

  // Electron 11：原生建窗流程（不 preventDefault）才能保住 window.opener
  contents.on('new-window', (event, navUrl, frameName, disposition, options) => {
    if (!checkUrl(navUrl)) {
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

// setWindowOpenHandler 的 details.features 是 "width=520,height=420" 这样的字符串
function parseWindowFeatures(features) {
  const out = {};
  String(features || '')
    .split(',')
    .forEach((part) => {
      const m = /^\s*([a-zA-Z]+)\s*=\s*(.+?)\s*$/.exec(part);
      if (!m) return;
      const k = m[1].toLowerCase();
      if (k !== 'width' && k !== 'height') return;
      const n = parseInt(m[2], 10);
      if (Number.isFinite(n)) out[k] = n;
    });
  return out;
}

function childWebPreferences() {
  const prefs = {
    preload: path.join(__dirname, 'guest-preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    webviewTag: false,
    plugins: USE_REAL_FLASH,
    webSecurity: true,
    allowRunningInsecureContent: false,
    spellcheck: false,
    devTools: true
  };
  if (kernel.isLegacyKernel) {
    prefs.nativeWindowOpen = true;
    prefs.enableRemoteModule = false;
    prefs.sandbox = false;
  } else {
    prefs.sandbox = true;
  }
  return prefs;
}

// 弹窗自己传进来的偏好一概不认，尺寸夹到合理范围，挂成主窗口的子窗口
function buildChildOptions(options) {
  const opts = Object.assign({}, options || {});
  if (win && !win.isDestroyed()) opts.parent = win;
  opts.autoHideMenuBar = true;
  opts.backgroundColor = '#ffffff';
  opts.width = Math.max(320, Math.min(1280, Math.round(opts.width || 520)));
  opts.height = Math.max(240, Math.min(960, Math.round(opts.height || 640)));
  opts.webPreferences = childWebPreferences();
  return opts;
}

function applyChildOptions(options) {
  const opts = buildChildOptions(options);
  Object.keys(opts).forEach((k) => {
    options[k] = opts[k];
  });
  return options;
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

// 所有会话（默认 + 每个工作台的独立分区）都要挂同一套安全策略。
// 只挂默认会话的话，工作台里的页面会绕过下载拦截和权限白名单。
const securedSessions = new Set();
const countedPermissions = new Set();

function secureSession(ses) {
  if (!ses || securedSessions.has(ses)) return;
  securedSessions.add(ses);

  try {
    ses.setUserAgent(CHROME_UA);
  } catch (err) {
    /* 老版本可能不支持 */
  }
  try {
    registerRuffleProtocol(ses);
    registerBackgroundProtocol(ses);
  } catch (err) {
    /* 协议已注册过就算了 */
  }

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
  // 探测模式还在这里做第三层网络信号捕获：.swf 请求或 SWF Content-Type。
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (
      flashProbeActive() &&
      details &&
      /^https?:/i.test(details.url || '') &&
      /\.swf(?:[?#]|$)/i.test(details.url || '')
    ) {
      noteNetworkFlash(details, 'net-swf');
    }
    callback({});
  });

  ses.webRequest.onHeadersReceived((details, callback) => {
    if (process.env.FLASH_LITE_FRAME_DEBUG && /GreenGame|\.swf/i.test(details.url || '')) {
      console.log('REQ ' + details.resourceType + ' ' + details.statusCode + ' ' + String(details.url).slice(0, 120));
    }
    const headers = details.responseHeaders || {};
    if (/\.swf(\?|#|$)/i.test(details.url || '')) {
      const hasAcao = Object.keys(headers).some((k) => k.toLowerCase() === 'access-control-allow-origin');
      if (!hasAcao) headers['Access-Control-Allow-Origin'] = ['*'];
    }
    if (flashProbeActive()) {
      let ct = '';
      const key = Object.keys(headers).find((k) => k.toLowerCase() === 'content-type');
      if (key) {
        const v = headers[key];
        ct = Array.isArray(v) ? v[0] : v;
      }
      if (FlashRules.isSwfContentType(ct)) noteNetworkFlash(details, 'net-mime');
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
}

function applySecurity() {
  secureSession(session.defaultSession);
  // 工作台的独立分区是按需创建的，统一在会话建好时补上同一套策略
  app.on('session-created', (ses) => secureSession(ses));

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
  let total = 0;
  await Promise.all(
    Array.from(securedSessions).map(async (ses) => {
      try {
        total += await ses.getCacheSize();
      } catch (err) {
        /* 会话刚建好还没缓存 */
      }
    })
  );
  return total;
}

async function clearBrowserCache() {
  const before = await cacheSize();
  await Promise.all(
    Array.from(securedSessions).map(async (ses) => {
      try {
        await ses.clearCache();
      } catch (err) {
        /* ignore */
      }
      try {
        // 新版 Chromium 已移除 appcache 存储类型，传了会整个调用被拒
        const storages = ['shadercache', 'serviceworkers', 'cachestorage'];
        if (kernel.isLegacyKernel) storages.push('appcache');
        await ses.clearStorageData({ storages });
      } catch (err) {
        /* 某些存储类型可能不存在 */
      }
      try {
        await ses.clearHostResolverCache();
      } catch (err) {
        /* ignore */
      }
    })
  );
  const after = await cacheSize();
  return { before, after, freed: Math.max(before - after, 0) };
}

async function clearSiteData() {
  await Promise.all(
    Array.from(securedSessions).map(async (ses) => {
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
    })
  );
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

  // 页面 preload（沙箱内不能读文件系统）按需取 Ruffle 源码
  ipcMain.on('ruffle:source', (e) => {
    try {
      const wc = e.sender;
      const type = wc && typeof wc.getType === 'function' ? wc.getType() : '';
      e.returnValue = type === 'webview' || type === 'window' ? getRuffleSource() || '' : '';
    } catch (err) {
      e.returnValue = '';
    }
  });

  // 只给界面（宿主窗口）用：所有敏感 IPC 统一只认它
  const fromUi = (e) => win && !win.isDestroyed() && e.sender === win.webContents;

  function applyBrandWindow() {
    if (!win || win.isDestroyed() || !brandStore) return;
    try {
      const img = brandStore.iconImage();
      if (img && !img.isEmpty()) win.setIcon(img);
    } catch (err) {
      /* 老版本 / 非 Windows 平台忽略 */
    }
  }

  function sendBrandChanged() {
    if (!win || win.isDestroyed() || !brandStore) return;
    win.webContents.send('brand:changed', brandStore.info());
  }

  // 页面预加载探针发现的 Flash 元素；只接受 webview 页面进程，界面/弹窗不能伪造
  ipcMain.on('flash:detected', (e, payload) => {
    const sender = e.sender;
    if (!sender) return;
    let type = '';
    try {
      type = typeof sender.getType === 'function' ? sender.getType() : '';
    } catch (err) {
      type = '';
    }
    if (type !== 'webview') return;
    if (!flashProbeActive()) return;
    flashDetected(sender, Object.assign({}, payload || {}, { kind: 'dom' }));
  });

  /* ---------- Flash 兼容站点记忆 ---------- */

  ipcMain.handle('flashHosts:list', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return { ok: true, hosts: flashHosts ? flashHosts.list() : [] };
  });

  ipcMain.handle('flashHosts:set', (e, payload) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    if (!flashHosts) return { ok: false, error: 'unavailable' };
    const req = payload || {};
    const host = FlashRules.normalizeHost(req.host);
    const mode = req.mode === 'legacy' || req.mode === 'ignore' ? req.mode : '';
    if (!host || !mode) return { ok: false, error: 'bad-arg' };
    // 高敏站点禁止写入 legacy 记忆（防降级）；ignore 无害，可以记
    if (mode === 'legacy' && FlashRules.isHighSensitivityHost(host)) {
      return { ok: false, error: 'sensitive' };
    }
    const entry = flashHosts.set(host, mode, 'user');
    if (!entry) return { ok: false, error: 'rejected' };
    return { ok: true, host: entry.host, hosts: flashHosts.list() };
  });

  ipcMain.handle('flashHosts:remove', (e, host) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    if (!flashHosts) return { ok: false, error: 'unavailable' };
    flashHosts.remove(host);
    return { ok: true, hosts: flashHosts.list() };
  });

  ipcMain.handle('flashHosts:clear', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    if (!flashHosts) return { ok: false, error: 'unavailable' };
    flashHosts.clear();
    return { ok: true, hosts: [] };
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

  /* ---------- 留影卡片图片库 ---------- */

  ipcMain.handle('fxcards:get', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return fxCards.catalog();
  });

  ipcMain.handle('fxcards:active', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return fxCards.active();
  });

  ipcMain.handle('fxcards:set-enabled', (e, ids) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return fxCards.setEnabled(ids);
  });

  ipcMain.handle('fxcards:reset', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return fxCards.reset();
  });

  ipcMain.handle('fxcards:remove', (e, id) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return fxCards.removeUpload(id);
  });

  // 选图 + 压缩 + 复制到 userData。走系统文件对话框，网页那边碰不到这个入口。
  ipcMain.handle('fxcards:import', async (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    const picked = await dialog.showOpenDialog(win, {
      title: '选择留影卡片图片',
      buttonLabel: '添加',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }]
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, error: 'canceled' };
    const res = fxCards.importFiles(picked.filePaths);
    if (!res.ok) return res;
    return Object.assign({}, fxCards.catalog(), { added: res.added, skipped: res.skipped });
  });

  /* ---------- 起始页自定义背景（图片 / 动态图 / 视频） ---------- */

  ipcMain.handle('backgrounds:get', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return bgStore.catalog();
  });

  ipcMain.handle('backgrounds:active', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return bgStore.active();
  });

  ipcMain.handle('backgrounds:set-enabled', (e, id) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return bgStore.setEnabled(id);
  });

  ipcMain.handle('backgrounds:remove', (e, id) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return bgStore.remove(id);
  });

  ipcMain.handle('backgrounds:reset', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return bgStore.reset();
  });

  ipcMain.handle('backgrounds:import', async (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    const picked = await dialog.showOpenDialog(win, {
      title: '选择起始页背景',
      buttonLabel: '添加',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '图片与视频', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'mp4', 'webm', 'ogv', 'ogg', 'm4v'] },
        { name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] },
        { name: '视频', extensions: ['mp4', 'webm', 'ogv', 'ogg', 'm4v'] }
      ]
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, error: 'canceled' };
    return bgStore.importFiles(picked.filePaths);
  });

  /* ---------- 原子工作台 ---------- */

  // 工作台结构由界面持有，主进程只负责落盘；读写都只认宿主界面。
  ipcMain.handle('ws:load', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return { ok: true, doc: wsStore.read() };
  });

  ipcMain.handle('ws:save', (e, doc) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    try {
      return { ok: true, doc: wsStore.save(doc) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  // 删工作台时把它的分区数据（cookie / 缓存 / 登录态）一起清掉
  ipcMain.handle('ws:clear-partition', async (e, wsId) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    const id = String(wsId == null ? '' : wsId);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return { ok: false, error: 'bad-id' };
    try {
      const ses = session.fromPartition('persist:ws-' + id);
      await ses.clearStorageData();
      await ses.clearCache();
      try {
        await ses.clearAuthCache();
      } catch (err) {
        /* 老版本可能没有 */
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  /* ---------- 内存占用 ---------- */

  // 整包内存：主进程 + GPU + 各渲染进程的 workingSet 之和（和任务管理器里的数字对得上）。
  // 同时把每个 webview 标签页对应进程的内存单独挑出来，给「标签悬停」用（学 Edge）。
  ipcMain.handle('mem:get', () => {
    const os = require('os');
    let metrics = [];
    try {
      metrics = app.getAppMetrics();
    } catch (err) {
      metrics = [];
    }

    const byPid = new Map();
    let totalKb = 0;
    const groupKb = {};
    const groupCount = {};
    // 界面窗口本身也是 Tab 类型渲染进程，要单列出来，不然「页面」会比明细总和多出一大截
    let uiPid = 0;
    try {
      if (win && !win.isDestroyed()) uiPid = win.webContents.getOSProcessId();
    } catch (err) {
      uiPid = 0;
    }
    metrics.forEach((m) => {
      const kb = (m.memory && m.memory.workingSetSize) || 0;
      totalKb += kb;
      let key = memGroupKey(m.type);
      if (key === 'tab' && m.pid && m.pid === uiPid) key = 'ui';
      groupKb[key] = (groupKb[key] || 0) + kb;
      groupCount[key] = (groupCount[key] || 0) + 1;
      if (!m.pid) return;
      if (!byPid.has(m.pid)) byPid.set(m.pid, Math.round(kb / 1024));
    });
    // 大的排前面，用户一眼看出谁在吃内存
    const groups = MEM_GROUPS.map((g) => ({
      key: g.key,
      label: g.label,
      mb: Math.round((groupKb[g.key] || 0) / 1024),
      count: groupCount[g.key] || 0
    }))
      .filter((g) => g.count > 0)
      .sort((a, b) => b.mb - a.mb);

    const tabs = [];
    webContents.getAllWebContents().forEach((wc) => {
      if (wc.isDestroyed() || wc.getType() !== 'webview') return;
      let pid = 0;
      try {
        pid = wc.getOSProcessId();
      } catch (err) {
        pid = 0;
      }
      tabs.push({
        id: wc.id,
        pid,
        mb: byPid.get(pid) || 0,
        title: String(wc.getTitle() || '').slice(0, 90),
        url: String(wc.getURL() || '').slice(0, 200),
        audible: typeof wc.isCurrentlyAudible === 'function' ? !!wc.isCurrentlyAudible() : false,
        muted: typeof wc.isAudioMuted === 'function' ? !!wc.isAudioMuted() : false
      });
    });
    tabs.sort((a, b) => b.mb - a.mb);

    const totalMB = Math.round(totalKb / 1024);
    const systemTotalMB = Math.round(os.totalmem() / (1024 * 1024));
    const systemFreeMB = Math.round(os.freemem() / (1024 * 1024));

    return {
      ok: true,
      totalMB,
      processCount: metrics.length,
      warnMB: MEM_WARN_MB,
      high: totalMB >= MEM_WARN_MB,
      groups,
      tabMB: Math.round((groupKb.tab || 0) / 1024),
      tabs,
      systemTotalMB,
      systemFreeMB,
      // 占整机内存的比例，用来在提示里说清楚"这点占用量其实还好"
      systemPercent: systemTotalMB ? Math.round((totalMB / systemTotalMB) * 1000) / 10 : 0
    };
  });

  // 内存压力自动清理：总占用超过警告线（900MB）时，把隐藏 webview 的 HTTP 缓存释放掉。
  // 只清缓存，不动页面状态，安全；可见标签页一律不碰。每 60s 查一次。
  setInterval(() => {
    let totalKb = 0;
    try {
      app.getAppMetrics().forEach((m) => {
        totalKb += (m.memory && m.memory.workingSetSize) || 0;
      });
    } catch (err) {
      return;
    }
    if (totalKb / 1024 < MEM_WARN_MB) return;
    webContents.getAllWebContents().forEach((wc) => {
      if (wc.isDestroyed() || wc.getType() !== 'webview') return;
      let visible = true;
      try {
        visible = wc.isVisible();
      } catch (err) {
        visible = true;
      }
      if (visible) return;
      try {
        wc.session.clearCache().catch(() => {});
      } catch (err) {
        /* 忽略 */
      }
    });
  }, 60000);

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

  ipcMain.handle('settings:get', (e) => {
    if (!fromUi(e)) return null;
    const values = settings.all();
    if (kernel.isWindowsLegacyOnly()) values.kernelMode = 'legacy';
    return {
      values,
      downloadDir: downloadDir(),
      settingsFile: settings.file
    };
  });

  ipcMain.handle('settings:set', (e, patch) => {
    if (!fromUi(e)) return settings.all();
    let safePatch = patch;
    // Win7 / 8 / 8.1 锁定旧版内核：拒绝通过设置改内核模式
    if (patch && kernel.isWindowsLegacyOnly()) {
      safePatch = Object.assign({}, patch);
      delete safePatch.kernelMode;
    }
    const values = settings.set(safePatch);
    if (win && !win.isDestroyed()) win.webContents.send('settings:changed', values);
    return values;
  });

  /* ---------- 自定义浏览器名称 / 图标 ---------- */

  ipcMain.handle('brand:get', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    return brandStore ? brandStore.info() : { ok: false, custom: false, dataUrl: '' };
  });

  // 选图：只把图片读成 data URL 交给界面，界面压成 512 PNG 后再调 brand:save-logo 落盘
  ipcMain.handle('brand:choose-logo', async (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    const picked = await dialog.showOpenDialog(win, {
      title: '选择浏览器图标',
      buttonLabel: '选择',
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, error: 'canceled' };
    return BrandStore.imageFileToDataUrl(picked.filePaths[0]);
  });

  ipcMain.handle('brand:save-logo', (e, dataUrl) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    if (!brandStore) return { ok: false, error: 'unavailable' };
    const res = brandStore.saveLogoDataUrl(dataUrl);
    if (res && res.ok) {
      applyBrandWindow();
      sendBrandChanged();
    }
    return res;
  });

  ipcMain.handle('brand:reset-logo', async (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    if (!brandStore) return { ok: false, error: 'unavailable' };
    const wasCustom = brandStore.hasCustom();
    const res = brandStore.reset();
    applyBrandWindow();
    if (wasCustom && !process.argv.includes('--self-test')) {
      try {
        brandStore.syncShortcuts();
      } catch (err) {
        /* 快捷方式恢复失败不影响图标重置 */
      }
    }
    sendBrandChanged();
    return res;
  });

  ipcMain.handle('brand:sync-shortcuts', (e) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    if (!brandStore) return { ok: false, error: 'unavailable' };
    // 自测绝不改写用户桌面/开始菜单里真实存在的快捷方式
    if (process.argv.includes('--self-test')) return { ok: false, error: 'selftest' };
    try {
      return brandStore.syncShortcuts();
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  /* ---------- 双内核热切换 ---------- */

  ipcMain.handle('kernel:restore', (e) => {
    if (!fromUi(e)) return null;
    return HANDOFF_SESSION || null;
  });

  ipcMain.handle('kernel:restart', (e, payload) => {
    if (!fromUi(e)) return { ok: false, error: 'denied' };
    const req = payload && typeof payload === 'object' ? payload : {};
    const target = KernelRoute.normalizeKernel(req.target);
    if (!target) return { ok: false, error: 'bad-target' };
    if (kernel.isWindowsLegacyOnly() && target !== 'legacy') return { ok: false, error: 'os-locked' };
    if (kernel.actualKernel() === target) return { ok: true, noop: true };
    if (process.argv.includes('--self-test')) return { ok: false, error: 'selftest' };
    if (kernelSwitching) return { ok: true, switching: true };
    return performKernelSwitch(target, req, { reason: 'user' });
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

  ipcMain.handle('app:info', () => {
    const pfMode = pageFlashMode();
    const osLegacyOnly = kernel.isWindowsLegacyOnly();
    const kernelMode = osLegacyOnly ? 'legacy' : settings ? settings.get('kernelMode') || 'legacy' : 'legacy';
    const layout = runtimeLayout();
    return {
      engine:
        pfMode === 'ppapi'
          ? 'Flash（PPAPI 真插件）'
          : pfMode === 'probe'
            ? 'Flash 检测模式'
            : 'Ruffle',
      engineVersion: pfMode === 'ppapi' ? RUNTIME_FLASH.version : ruffleVersion(),
      engineFile: pfMode === 'ppapi' ? RUNTIME_FLASH.file : null,
      flashReady: pfMode === 'ppapi' ? true : !!getRuffleSource(),
      chrome: process.versions.chrome,
      electron: process.versions.electron,
      node: process.versions.node,
      kernelMode,
      actualKernel: kernel.actualKernel(),
      isLegacyKernel: kernel.isLegacyKernel,
      supportsPPAPI: kernel.supportsPPAPI,
      osLegacyOnly,
      pageFlashMode: pfMode,
      flashDetectedCount,
      hasLegacyRuntime: !!layout.legacy,
      hasModernRuntime: !!layout.modern,
      handoffRestored: !!HANDOFF_SESSION,
      userData: DATA_INFO.dir,
      commonDir: DATA_INFO.commonDir,
      profileDir: DATA_INFO.profileDir,
      dataPortable: DATA_INFO.portable,
      dataMigrated: DATA_INFO.migrated,
      profileMigrated: DATA_INFO.profileMigrated,
      historyFile: store ? store.file : null,
      historyCount: store ? store.entries.length : 0,
      settingsFile: settings ? settings.file : null,
      brandName: (settings && settings.get('brandName')) || '锅盖浏览器',
      customLogo: !!(brandStore && brandStore.hasCustom()),
      downloadDir: downloadDir(),
      selfTest: process.argv.includes('--self-test')
    };
  });

  ipcMain.handle('app:open-data-dir', async () => {
    const dir = DATA_INFO.dir;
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
function rawStartupUrl() {
  const fromEnv = process.env.FLASH_LITE_START_URL;
  if (fromEnv) return fromEnv;
  const hit = process.argv.slice(1).find((a) => /^(https?|file):\/\//i.test(String(a)));
  return hit || null;
}

// 热切换接力已经带着标签页过来了，就不再按启动参数重复打开网址
function startupUrl() {
  if (HANDOFF_SESSION) return null;
  return rawStartupUrl();
}

function handoffArgFrom(argv) {
  const list = argv || process.argv;
  for (let i = 0; i < list.length; i += 1) {
    const a = String(list[i] || '');
    if (a.indexOf('--handoff=') === 0) return a.slice('--handoff='.length);
  }
  return '';
}

function forceKernelArgFrom(argv) {
  const list = argv || process.argv;
  for (let i = 0; i < list.length; i += 1) {
    const a = String(list[i] || '');
    if (a.indexOf('--force-kernel=') === 0) return KernelRoute.normalizeKernel(a.slice('--force-kernel='.length));
  }
  return '';
}

function handoffFilePath() {
  return path.join(DATA_INFO.commonDir, 'handoff.json');
}

function runtimeLayout() {
  return RuntimeLayout.resolveRuntimeLayout({
    packaged: app.isPackaged,
    platform: process.platform,
    execPath: process.execPath,
    devRoot: path.resolve(__dirname, '..')
  });
}

function cleanKernelEnv() {
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  delete env.FLASH_LITE_START_URL;
  return env;
}

function spawnKernelRuntime(layout, targetKernel, token, options) {
  const opts = options || {};
  const rt = layout && layout[targetKernel];
  if (!rt || !rt.exe) return { ok: false, error: 'runtime-missing' };
  if (path.resolve(rt.exe).toLowerCase() === path.resolve(process.execPath).toLowerCase()) {
    return { ok: false, error: 'same-runtime' };
  }
  const args = (rt.argsPrefix || []).concat(['--handoff=' + token]);
  let child;
  try {
    child = spawn(rt.exe, args, {
      detached: true,
      stdio: 'ignore',
      shell: false,
      env: cleanKernelEnv(),
      cwd: layout.root
    });
  } catch (err) {
    return { ok: false, error: 'spawn-failed' };
  }
  if (!child) return { ok: false, error: 'spawn-failed' };
  // 事件必须有人接，否则 spawn 失败会变成未捕获异常
  child.on('error', () => {});
  if (!opts.keepHandle) {
    try {
      child.unref();
    } catch (err) {
      /* ignore */
    }
  }
  return { ok: true, child };
}

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch (err) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      /* 没有 SharedArrayBuffer 时只能忙等 */
    }
  }
}

/**
 * 写 handoff.json → 拉起目标运行时 → 释放锁并退出当前进程。
 * @returns {{ ok: boolean, switching?: boolean, noop?: boolean, target?: string, error?: string }}
 */
function performKernelSwitch(targetKernel, payload, opts) {
  const target = KernelRoute.normalizeKernel(targetKernel);
  if (!target) return { ok: false, error: 'bad-target' };
  if (kernel.isWindowsLegacyOnly() && target !== 'legacy') return { ok: false, error: 'os-locked' };
  const actual = kernel.actualKernel();
  if (!KernelRoute.shouldSwitchRuntime(actual, target)) return { ok: true, noop: true };
  if (kernelSwitching) return { ok: true, switching: true };

  const layout = runtimeLayout();
  if (!layout[target]) return { ok: false, error: 'runtime-missing' };

  const req = payload && typeof payload === 'object' ? payload : {};
  const token = Handoff.newToken();
  const windowInfo =
    win && !win.isDestroyed()
      ? { maximized: win.isMaximized(), bounds: win.getBounds() }
      : null;
  const doc = Handoff.buildDoc(
    {
      targetKernel: target,
      reason: (opts && opts.reason) || 'user',
      triggerUrl: req.triggerUrl || '',
      window: windowInfo,
      wsMode: !!req.wsMode,
      ws: req.ws || null,
      tabs: Array.isArray(req.tabs) ? req.tabs : []
    },
    { token, allowLocalFile: isLocalFileAllowed }
  );
  if (!doc) return { ok: false, error: 'bad-payload' };

  if (store && typeof store.flush === 'function') store.flush();
  const file = handoffFilePath();
  if (!Handoff.write(file, doc)) return { ok: false, error: 'write-failed' };

  const portableShell = !!(app.isPackaged && process.env.PORTABLE_EXECUTABLE_DIR);
  const spawned = spawnKernelRuntime(layout, target, token, { keepHandle: portableShell });
  if (!spawned.ok) {
    try {
      fs.unlinkSync(file);
    } catch (err) {
      /* ignore */
    }
    return { ok: false, error: spawned.error || 'spawn-failed' };
  }

  kernelSwitching = true;
  if (portableShell) {
    switchingGuardian = true;
    const child = spawned.child;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      setTimeout(() => app.exit(0), 50);
    };
    if (child && typeof child.once === 'function') {
      child.once('exit', finish);
      child.once('error', finish);
    }
    try {
      app.releaseSingleInstanceLock();
    } catch (err) {
      /* ignore */
    }
    if (win && !win.isDestroyed()) {
      try {
        win.close();
      } catch (err) {
        /* ignore */
      }
    }
    return { ok: true, switching: true, target };
  }

  setTimeout(() => {
    try {
      app.releaseSingleInstanceLock();
    } catch (err) {
      /* ignore */
    }
    app.exit(0);
  }, 80);
  return { ok: true, switching: true, target };
}

/**
 * 启动路由：Win7/8 强制兼容版；其余按设置决定（legacy 兼容版默认 / modern 现代版）。
 * 已有 handoff 接力或自测时不参与路由，避免测试进程把自己切走。
 */
function maybeRouteStartupKernel() {
  if (process.argv.includes('--self-test') || HANDOFF_SESSION) return false;
  const actual = kernel.actualKernel();
  const osLegacyOnly = kernel.isWindowsLegacyOnly();
  const mode = settings ? settings.get('kernelMode') || 'legacy' : 'legacy';
  const su = rawStartupUrl();
  const target = KernelRoute.decideStartupKernel({
    osLegacyOnly,
    forceKernel: forceKernelArgFrom(process.argv),
    mode
  });
  if (!KernelRoute.shouldSwitchRuntime(actual, target)) return false;
  const layout = runtimeLayout();
  if (!layout[target]) return false;
  const tabs = su ? [{ url: su, title: '', muted: false, active: true }] : [];
  const res = performKernelSwitch(
    target,
    { triggerUrl: su || '', tabs, wsMode: false, ws: null },
    { reason: 'startup' }
  );
  return !!(res && res.ok);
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

// 单实例锁建在公共数据目录上，两套内核共用一把锁；拿到锁后再把 Chromium userData 切回各自 Profile
app.setPath('userData', DATA_INFO.commonDir);
const handoffToken = handoffArgFrom(process.argv);

function acquireInstanceLock() {
  if (app.requestSingleInstanceLock()) return true;
  if (!handoffToken || !Handoff.TOKEN_RE.test(handoffToken)) return false;
  for (let i = 0; i < 6; i += 1) {
    sleepSync(150);
    if (app.requestSingleInstanceLock()) return true;
  }
  return false;
}

const gotLock = acquireInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setPath('userData', DATA_INFO.profileDir);
  app.on('second-instance', (_event, argv) => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const list = Array.isArray(argv) ? argv : process.argv;
    const navUrl = list.find((a) => {
      const s = String(a || '');
      return /^(https?:\/\/|file:\/\/)/i.test(s) && isLocalFileAllowed(s);
    });
    if (navUrl && win.webContents) win.webContents.send('ui:open-tab', String(navUrl));
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    if (handoffToken && Handoff.TOKEN_RE.test(handoffToken)) {
      const consumed = Handoff.consume(handoffFilePath(), {
        token: handoffToken,
        expectedKernel: kernel.actualKernel(),
        allowLocalFile: isLocalFileAllowed
      });
      if (consumed.ok) HANDOFF_SESSION = consumed.doc;
    }
    // 业务数据全部放公共目录；Chromium Profile 单独在 DATA_INFO.profileDir
    const commonDir = DATA_INFO.dir;
    settings = new SettingsStore(path.join(commonDir, 'settings.json'));
    // Win7 / 8 / 8.1 自动锁定兼容版：把历史遗留的 modern / hybrid 落盘值改成 legacy
    if (kernel.isWindowsLegacyOnly() && settings.get('kernelMode') !== 'legacy') {
      try {
        settings.set({ kernelMode: 'legacy' });
      } catch (err) {
        /* 只读目录下保持内存强制即可 */
      }
    }
    // 安全策略和 ruffle://、ggbg:// 协议都在 secureSession 里按会话挂载
    applySecurity();
    store = new HistoryStore(path.join(commonDir, 'history.json'));
    quickStore = new JsonStore(path.join(commonDir, 'quicklinks.json'), []);
    prefs = new JsonStore(path.join(commonDir, 'prefs.json'), { speed: 1, speedWarned: false });
    fxCards = new FxCardStore({
      builtinDir: resolveResourceDir('fx-cards'),
      userDir: path.join(commonDir, 'fx-cards'),
      file: path.join(commonDir, 'fx-cards.json')
    });
    // 自测会反复导入/删除背景文件，单独放一个目录，绝不碰用户自己的背景收藏
    const selftestBg = process.argv.includes('--self-test');
    bgStore = new BackgroundStore({
      userDir: path.join(commonDir, selftestBg ? 'selftest-backgrounds' : 'backgrounds'),
      file: path.join(commonDir, selftestBg ? 'selftest-backgrounds.json' : 'backgrounds.json')
    });
    // 工作台结构同理：自测用独立文件，不覆盖用户自己的工作台
    wsStore = new WorkspaceStore({
      file: path.join(commonDir, selftestBg ? 'selftest-workspaces.json' : 'workspaces.json')
    });
    brandStore = new BrandStore({
      dir: path.join(commonDir, selftestBg ? 'selftest-brand' : 'brand'),
      defaultLogo: path.join(__dirname, 'ui', 'logo.png'),
      // 现代版/兼容版热切换时 execPath 可能是内层运行时，快捷方式仍指向外层 exe
      extraTargets: () => {
        const layout = runtimeLayout();
        return [layout.legacy && layout.legacy.exe, layout.modern && layout.modern.exe].filter(Boolean);
      }
    });
    flashHosts = new FlashHostStore({
      file: path.join(commonDir, selftestBg ? 'selftest-flash-hosts.json' : 'flash-hosts.json')
    });
    passwords = new PasswordStore(
      path.join(commonDir, 'passwords.json'),
      path.join(commonDir, 'passwords.key')
    );
    speedFactor = Number(prefs.get().speed) || 1;
    if (maybeRouteStartupKernel()) return;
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
            getFxCards: () => fxCards,
            getBackgrounds: () => bgStore,
            getBrand: () => brandStore,
            getWorkspaces: () => wsStore,
            isSessionSecured: (partition) => {
              try {
                return securedSessions.has(session.fromPartition(String(partition || '')));
              } catch (err) {
                return false;
              }
            },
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
            demoDir,
            getCommonDir: () => DATA_INFO.commonDir,
            getProfileDir: () => DATA_INFO.profileDir,
            getFlashHosts: () => flashHosts,
            flashRules: FlashRules,
            setFlashProbeMode: (on) => {
              if (kernel.isLegacyKernel) return pageFlashMode();
              flashProbeOverride = !!on;
              return pageFlashMode();
            },
            getPageFlashMode: () => pageFlashMode(),
            resetFlashDetection: () => {
              flashDetectedCount = 0;
              flashTabs.clear();
              currentFlashPrompt = null;
            },
            getFlashDetectedCount: () => flashDetectedCount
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

  // 退出前把延迟写盘的历史落一下，否则最后几秒的记录会丢
  app.on('before-quit', () => {
    if (store && typeof store.flush === 'function') store.flush();
    if (!settings || !settings.get('clearCacheOnExit')) return;
    Array.from(securedSessions).forEach((ses) => {
      try {
        ses.clearCache();
      } catch (err) {
        /* ignore */
      }
    });
  });

  app.on('window-all-closed', () => {
    if (switchingGuardian) return;
    app.quit();
  });
}
