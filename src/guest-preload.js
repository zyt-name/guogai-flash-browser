/**
 * 网页侧预加载脚本（每个页面、每个 iframe 在自身脚本执行之前运行）
 *
 * 分两步，避免给所有页面白白加载 683KB 引擎：
 * 1) 立即注入一个轻量脚本：伪装“已安装 Flash 32” + 补齐老式 Flash 元素 API。
 *    4399 这类站点靠 element.checkflash() 探测，探测失败就盖一层“不支持 Flash”的遮罩，
 *    压根不插入 SWF，所以这一步必须最早执行。
 * 2) 只有页面里真的出现 Flash 元素（<embed>/<object> 指向 .swf）时，才按需把
 *    Ruffle 引擎注入当前 frame 并接管渲染。没有 Flash 的页面零额外开销。
 */

const { webFrame, ipcRenderer } = require('electron');

// 沙箱化 preload 不能 require fs/path：这里只记一个「本页面允许加载 Ruffle」的标记，
// 真正出现 Flash 元素时才向主进程同步取源码（没 Flash 的页面零传输）。
const ARG_PREFIX = '--flash-lite-ruffle=';
const ruffleArg = (process.argv || []).find((a) => typeof a === 'string' && a.indexOf(ARG_PREFIX) === 0);
const RUFFLE_ENABLED = !!ruffleArg;
// 探测模式：只伪装 + 监听 DOM，发现 Flash 元素就上报主进程弹提示条，绝不注入 Ruffle
const MODE_PREFIX = '--flash-lite-mode=';
const modeArg = (process.argv || []).find((a) => typeof a === 'string' && a.indexOf(MODE_PREFIX) === 0);
const PROBE_ONLY = !!modeArg && modeArg.slice(MODE_PREFIX.length) === 'probe-only';
const WATCH_ENABLED = RUFFLE_ENABLED || PROBE_ONLY;
const DEBUG = !!(typeof process !== 'undefined' && process.env && process.env.FLASH_LITE_FRAME_DEBUG);

/* ---------------------------- 轻量脚本内容 ---------------------------- */

// 伪装插件信息：让站点认为装了 Flash Player 32
function flashPluginSpoof() {
  var FAKE_VERSION = '32.0.0.465';

  var mime = {
    type: 'application/x-shockwave-flash',
    suffixes: 'swf',
    description: 'Shockwave Flash',
    enabledPlugin: null
  };

  var plugin = {
    name: 'Shockwave Flash',
    filename: 'pepflashplayer.dll',
    description: 'Shockwave Flash 32.0 r0',
    version: FAKE_VERSION,
    length: 1,
    0: mime,
    item: function (i) { return i === 0 ? mime : null; },
    namedItem: function (n) { return String(n).toLowerCase() === mime.type ? mime : null; },
    enumerate: function () { return [0]; }
  };
  mime.enabledPlugin = plugin;

  var plugins = {
    length: 1,
    0: plugin,
    item: function (i) { return i === 0 ? plugin : null; },
    namedItem: function (n) { return /shockwave/i.test(String(n)) ? plugin : null; },
    enumerate: function () { return [0]; },
    refresh: function () {}
  };
  plugins['Shockwave Flash'] = plugin;
  plugins['Shockwave Flash 2.0'] = plugin;

  var mimes = {
    length: 1,
    0: mime,
    item: function (i) { return i === 0 ? mime : null; },
    namedItem: function (n) { return String(n).toLowerCase() === mime.type ? mime : null; },
    enumerate: function () { return [0]; }
  };
  mimes['application/x-shockwave-flash'] = mime;

  function define(name, value) {
    try {
      Object.defineProperty(navigator, name, {
        value: value,
        configurable: true,
        enumerable: true,
        writable: false
      });
    } catch (err) {
      try { navigator[name] = value; } catch (e2) {}
    }
  }

  define('plugins', plugins);
  define('mimeTypes', mimes);
  define('javaEnabled', function () { return false; });

  window.__flashLiteSpoofed = FAKE_VERSION;
}

// 老式 Flash 元素的 JS API（NPAPI 时代），让站点的探测调用有返回值
function legacyFlashApi() {
  if (window.__flashLiteLegacyApi) return;
  window.__flashLiteLegacyApi = true;

  var METHODS = {
    checkflash: function () { return 1; },
    PercentLoaded: function () { return 100; },
    IsPlaying: function () { return true; },
    TotalFrames: function () { return 1; },
    CurrentFrame: function () { return 1; },
    Play: function () {},
    StopPlay: function () {},
    Stop: function () {},
    Rewind: function () {},
    GotoFrame: function () {},
    GotoLabel: function () {},
    SetVariable: function () {},
    GetVariable: function () { return ''; },
    LoadMovie: function () {},
    Zoom: function () {},
    SetZoomRect: function () {},
    Pan: function () {},
    TCShow: function () {},
    TCHide: function () {},
    TCGoto: function () {},
    TCGotoFrame: function () {},
    TCPlay: function () {},
    TCStop: function () {},
    TCIsPlaying: function () { return true; },
    SetReturnValue: function () {},
    CallFrame: function () {},
    TriggerData: function () {}
  };

  function patch(proto) {
    if (!proto) return;
    Object.keys(METHODS).forEach(function (name) {
      try {
        if (typeof proto[name] !== 'function') {
          Object.defineProperty(proto, name, {
            value: METHODS[name],
            configurable: true,
            writable: true,
            enumerable: false
          });
        }
      } catch (err) {}
    });
  }

  patch(window.HTMLEmbedElement && window.HTMLEmbedElement.prototype);
  patch(window.HTMLObjectElement && window.HTMLObjectElement.prototype);

  // Ruffle 之后会用 <ruffle-embed> 等自定义元素替换原生元素，同样补上
  try {
    var origDefine = window.customElements.define;
    window.customElements.define = function (name, ctor, options) {
      try {
        if (/^ruffle-/.test(String(name)) && ctor && ctor.prototype) patch(ctor.prototype);
      } catch (err) {}
      return origDefine.call(window.customElements, name, ctor, options);
    };
  } catch (err) {}

  try {
    var observer = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (node && node.tagName && /^RUFFLE-/.test(node.tagName)) patch(Object.getPrototypeOf(node));
        }
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  } catch (err) {}
}

const BOOTSTRAP = '(' + flashPluginSpoof.toString() + ')();\n' + '(' + legacyFlashApi.toString() + ')();';

// Ruffle 配置：强制接管（favorFlash=false），否则它会因为“检测到真插件”而让位
function rufflePrelude() {
  window.RufflePlayer = window.RufflePlayer || {};
  var cfg = window.RufflePlayer.config || {};
  cfg.autoplay = 'on';
  cfg.unmuteOverlay = 'hidden';
  cfg.splashScreen = false;
  cfg.letterbox = 'on';
  cfg.scale = 'showAll';
  cfg.allowScriptAccess = true;
  // 游戏要自己发起网络请求（加载资源、连服务器），默认放开
  cfg.allowNetworking = 'all';
  // 默认只有 15 秒，大型游戏初始化脚本会被直接掐断 → 卡在加载界面
  cfg.maxExecutionDuration = 120;
  cfg.openUrlMode = 'allow';
  cfg.contextMenu = 'rightClickOnly';
  cfg.publicPath = 'ruffle://assets/';
  cfg.polyfills = true;
  cfg.favorFlash = false;
  // 新版内核的 wgpu-webgl 在 Ruffle 0.8 里会触发 tessellator panic，画布直接空白
  cfg.preferredRenderer = 'canvas';
  window.RufflePlayer.config = cfg;
}

/* ---------------------------- 引擎按需加载 ---------------------------- */

let engineCode = null;

function getEngineCode() {
  if (engineCode !== null) return engineCode;
  if (!RUFFLE_ENABLED) {
    engineCode = '';
    return engineCode;
  }
  try {
    const source = ipcRenderer.sendSync('ruffle:source');
    engineCode = source
      ? '(' + rufflePrelude.toString() + ')();\n' +
        source +
        '\nwindow.__flashLiteEngineLoaded = true;'
      : '';
  } catch (err) {
    engineCode = '';
  }
  return engineCode;
}

let injected = false;

function needsEngine() {
  return !injected && WATCH_ENABLED;
}

function injectEngine() {
  if (!needsEngine()) return;
  injected = true;
  if (PROBE_ONLY) {
    try {
      ipcRenderer.send('flash:detected', { url: location.href, kind: 'dom' });
    } catch (err) {
      /* ignore */
    }
    if (DEBUG) ipcRenderer.send('debug:frame', { url: location.href, main: window === window.top, engine: 'probe-dom' });
    return;
  }
  webFrame.executeJavaScript(getEngineCode(), false).catch(function () {});
  if (DEBUG) ipcRenderer.send('debug:frame', { url: location.href, main: window === window.top, engine: 'injected' });
}

function isFlashElement(el) {
  if (!el || !el.nodeName) return false;
  const tag = el.nodeName;
  if (tag !== 'EMBED' && tag !== 'OBJECT') return false;
  const type = (el.getAttribute && el.getAttribute('type')) || '';
  if (/shockwave-flash/i.test(type)) return true;
  const src = (el.getAttribute && (el.getAttribute('src') || el.getAttribute('data'))) || '';
  if (/\.swf(\?|#|$)/i.test(src)) return true;
  if (tag === 'OBJECT' && el.querySelector) {
    const movie = el.querySelector('param[name="movie" i], param[name="src" i]');
    const val = movie && movie.getAttribute('value');
    if (val && /\.swf(\?|#|$)/i.test(val)) return true;
  }
  return false;
}

function scanForFlash(root) {
  if (!root || !root.querySelectorAll) return false;
  const nodes = root.querySelectorAll ? root.querySelectorAll('embed, object') : [];
  for (let i = 0; i < nodes.length; i += 1) {
    if (isFlashElement(nodes[i])) return true;
  }
  return false;
}

/* ---------------------------- 执行 ---------------------------- */

webFrame.executeJavaScript(BOOTSTRAP, false).catch(function () {});

function startWatching() {
  try {
    if (scanForFlash(document)) {
      injectEngine();
      return;
    }
    const observer = new MutationObserver(function (records) {
      for (let i = 0; i < records.length; i += 1) {
        const added = records[i].addedNodes || [];
        for (let j = 0; j < added.length; j += 1) {
          const node = added[j];
          if (!node || node.nodeType !== 1) continue;
          if (isFlashElement(node) || (node.querySelector && scanForFlash(node))) {
            observer.disconnect();
            injectEngine();
            return;
          }
        }
      }
    });
    observer.observe(document, { childList: true, subtree: true });

    // 兜底：DOM 解析完后若没监听到，再扫一遍；仍无 Flash 就永不加引擎
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        if (!injected && scanForFlash(document)) {
          observer.disconnect();
          injectEngine();
        }
      });
    }
  } catch (err) {
    /* ignore */
  }
}

/* ------------------------- 密码保存 / 自动填充 ------------------------- */

function findPasswordField() {
  return document.querySelector('input[type="password"]');
}

// 密码框前面最近的一个文本类输入框，一般就是账号
function nearestUsername(pw) {
  var scope = pw.form || document;
  var inputs = Array.prototype.slice.call(scope.querySelectorAll('input'));
  var idx = inputs.indexOf(pw);
  for (var i = idx - 1; i >= 0; i -= 1) {
    var t = String(inputs[i].type || 'text').toLowerCase();
    if (t === 'text' || t === 'email' || t === 'tel' || t === 'number') return inputs[i];
  }
  return null;
}

function fillInput(el, value) {
  if (!el || value === null || value === undefined || value === '') return false;
  try {
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
    return true;
  } catch (err) {
    return false;
  }
}

function offerCredentials() {
  try {
    var pw = findPasswordField();
    if (!pw || !pw.value) return;
    var user = nearestUsername(pw);
    ipcRenderer.send('pwd:offer', {
      username: user ? user.value : '',
      password: pw.value
    });
  } catch (err) {
    /* ignore */
  }
}

function startPasswordHelper() {
  try {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;

    // 同源有保存过的账号：进页面就填好（用户自己已经输了就不动）
    ipcRenderer
      .invoke('pwd:match', location.origin)
      .then(function (hit) {
        if (!hit || !hit.password) return;
        var tries = 0;
        (function fillLoop() {
          var pw = findPasswordField();
          if (!pw) {
            if (tries < 20) {
              tries += 1;
              setTimeout(fillLoop, 500);
            }
            return;
          }
          if (pw.value) return;
          fillInput(pw, hit.password);
          var u = nearestUsername(pw);
          if (u && !u.value) fillInput(u, hit.username);
        })();
      })
      .catch(function () {});

    // 提交登录表单时把账号密码交给主进程，由界面询问是否保存
    document.addEventListener('submit', function () { offerCredentials(); }, true);
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var btn = t.closest('button, input[type=submit], a');
      if (!btn) return;
      var txt = String(btn.innerText || btn.value || '').replace(/\s+/g, '');
      if (/登录|登陆|登入|signin|login/i.test(txt)) offerCredentials();
    }, true);
  } catch (err) {
    /* ignore */
  }
}

/* ------------------------- Ctrl+滚轮缩放 ------------------------- */

// 这里不再监听 wheel：Chromium 在浏览器层就把 ctrl+wheel 判成 zoom 请求，
// 页面拿到的事件 ctrlKey 已经被抹掉，靠它判断只会漏掉真实滚轮。
// 缩放统一由主进程的 zoom-changed 处理（见 main.js）。

/* -------------------- 4399 顶部搜索兜底 -------------------- */

// 4399 首页那个搜索框（input#smart_input + 表单 action 指向 search.php）有一套
// 自己的提交逻辑：onsubmit="return checksearch(this)"，值从 #smart_input 里读。
// 站点脚本在某些路径下会把 k 送成空值，search.php 收到空 k 就直接回一句
// 「请输入要搜索的关键词，至少两个字符」——用户看到的就是这个页面。
// 这里在捕获阶段接管这一个表单：提交时拿输入框里当前可见的文字自己拼 URL
// （服务端 UTF-8 / GBK 两种编码都认，已实测结果一致）。
// 判定范围很窄：只认「action 含 search.php + input[name=k]」，且值非空才介入；
// 拼不出合法地址就原样放行，不会把站点搜索彻底锁死。
const SEARCH_FIX_HOST = /(^|\.)4399\.com$/i;
const SEARCH_FIX_FALLBACK = 'https://so2.4399.com/search/search.php';

function searchFixInputOf(form) {
  if (!form || form.tagName !== 'FORM') return null;
  const action = String(form.getAttribute('action') || '');
  if (!/search\.php/i.test(action)) return null;
  const input = form.querySelector('input[name="k"]');
  if (!input) return null;
  // 4399 用的是 id=smart_input；域名判断只是兜底，方便镜像站
  if (input.id !== 'smart_input' && !SEARCH_FIX_HOST.test(location.hostname)) return null;
  return input;
}

function searchFixUrlOf(form, word) {
  let base = '';
  try {
    base = new URL(String((form && form.getAttribute('action')) || ''), location.href).href;
  } catch (err) {
    base = '';
  }
  if (!/^https?:/i.test(base) || !/search\.php/i.test(base)) base = SEARCH_FIX_FALLBACK;
  return base.split('#')[0].split('?')[0] + '?k=' + encodeURIComponent(word);
}

function searchWordOf(input) {
  const word = String((input && input.value) || '').replace(/^\s+|\s+$/g, '');
  if (!word || word === '搜索小游戏') return '';
  return word;
}

// 站点自己的 checksearch 有「关键字不能少于两个字节」这一关（中文按 2 字节算）。
// 这里照抄，短词仍然交回站点去提示，保持原行为。
function searchFixTooShort(word) {
  let len = 0;
  for (let i = 0; i < word.length; i++) len += word.charCodeAt(i) > 255 ? 2 : 1;
  return len < 2;
}

function startSearchFix() {
  if (window !== window.top) return;
  try {
    document.addEventListener(
      'submit',
      function (e) {
        try {
          const input = searchFixInputOf(e.target);
          if (!input) return;
          const word = searchWordOf(input);
          if (!word) return; // 空的交给站点自己提示，别抢
          if (searchFixTooShort(word)) return; // 短词也交回站点，保持原来的提示
          const url = searchFixUrlOf(e.target, word);
          e.preventDefault();
          e.stopPropagation(); // 抢在站点 onsubmit 之前，别让它再弹 alert
          if (DEBUG) console.log('SEARCH-FIX ' + url);
          location.assign(url);
        } catch (err) {
          /* 出错就放行，保持站点原行为 */
        }
      },
      true
    );

    // 联想面板里那条链接是站点拼出来的 href="search.php?k=关键词"，
    // k 为空时同样落到「请输入」页面。这里只改写 href，保留它 target=_blank 的行为。
    document.addEventListener(
      'click',
      function (e) {
        try {
          const t = e.target;
          if (!t || !t.closest) return;
          const a = t.closest('a[href*="search.php"]');
          if (!a) return;
          const href = String(a.getAttribute('href') || '');
          if (!/[?&]k=(&|#|$)/.test(href)) return;
          const word = searchWordOf(document.querySelector('input[name="k"]'));
          if (!word) return;
          const url = searchFixUrlOf(document.querySelector('input[name="k"]').form, word);
          a.setAttribute('href', url);
          if (DEBUG) console.log('SEARCH-FIX-HREF ' + url);
        } catch (err) {
          /* 改不动就算了 */
        }
      },
      true
    );
  } catch (err) {
    /* ignore */
  }
}

startSearchFix();

startPasswordHelper();

// 真 PPAPI Flash 模式下根本用不到这套 Ruffle 探针：没有引擎代码可注入，
// 却要在每个 frame 里挂一个 document 全量 MutationObserver——页游站子帧多、
// DOM 又一直在变（聊天框、排行榜、广告位），白白吃掉一批回调。
// 所以先问一句「有没有引擎」，没有就不看了。
if (WATCH_ENABLED) startWatching();

if (DEBUG) {
  setTimeout(function () {
    try {
      ipcRenderer.send('debug:frame', {
        url: location.href,
        main: window === window.top,
        engine: WATCH_ENABLED && injected,
        probeOnly: PROBE_ONLY,
        embeds: document.querySelectorAll('embed, object').length,
        players: document.querySelectorAll('ruffle-player, ruffle-object, ruffle-embed').length,
        canvases: document.querySelectorAll('canvas').length,
        text: (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').slice(0, 160)
      });
    } catch (err) {
      /* ignore */
    }
  }, 7000);
}
