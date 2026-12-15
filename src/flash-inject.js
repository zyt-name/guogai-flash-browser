'use strict';

/**
 * 跨域 iframe 的 Flash 支持脚本。
 *
 * Chromium 的跨域 iframe 是独立渲染进程（OOPIF），Electron 11 的 webPreferences.preload
 * 不会进入其中，站点的 preload 也无法注入。这里由主进程通过调试协议
 * （Target.setAutoAttach + Runtime.addBinding）对每个 iframe 会话注入：
 *
 *  1. 立刻执行轻量脚本：伪装 Flash 插件 + 补齐老式元素 API
 *  2. 脚本发现页面里真的出现 Flash 元素时，回调绑定函数；主进程再把 Ruffle 引擎
 *     注入到那个 frame（因此没有 Flash 的 iframe 完全不加载 683KB 引擎）
 */

const fs = require('fs');
const path = require('path');

/* ---------------------------- 伪装与老式 API ---------------------------- */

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

/* ---------------------------- 按需请求引擎 ---------------------------- */

function engineWatcher(probeOnly) {
  function isFlashElement(el) {
    if (!el || !el.nodeName) return false;
    var tag = el.nodeName;
    if (tag !== 'EMBED' && tag !== 'OBJECT') return false;
    var type = (el.getAttribute && el.getAttribute('type')) || '';
    if (/shockwave-flash/i.test(type)) return true;
    var src = (el.getAttribute && (el.getAttribute('src') || el.getAttribute('data'))) || '';
    if (/\.swf(\?|#|$)/i.test(src)) return true;
    if (tag === 'OBJECT' && el.querySelector) {
      var movie = el.querySelector('param[name="movie" i], param[name="src" i]');
      var val = movie && movie.getAttribute('value');
      if (val && /\.swf(\?|#|$)/i.test(val)) return true;
    }
    return false;
  }

  function scan(root) {
    if (!root || !root.querySelectorAll) return false;
    var nodes = root.querySelectorAll('embed, object');
    for (var i = 0; i < nodes.length; i++) {
      if (isFlashElement(nodes[i])) return true;
    }
    return false;
  }

  function requestEngine() {
    if (window.__flashLiteEngineRequested || window.__flashLiteEngineLoaded) return;
    window.__flashLiteEngineRequested = true;
    // 通过 console 标记通知主进程把引擎送进这个 frame
    try {
      console.log('__FLASH_LITE_NEED_ENGINE__');
    } catch (err) {}
    // 探测模式：只上报，不往页面里拉 Ruffle
    if (probeOnly) return;
    // 兜底：走自带协议直接加载
    try {
      var s = document.createElement('script');
      s.src = 'ruffle://assets/ruffle.js';
      (document.head || document.documentElement).appendChild(s);
    } catch (err) {}
  }

  try {
    if (scan(document)) {
      requestEngine();
      return;
    }
    var observer = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (!node || node.nodeType !== 1) continue;
          if (isFlashElement(node) || (node.querySelector && scan(node))) {
            observer.disconnect();
            requestEngine();
            return;
          }
        }
      }
    });
    observer.observe(document, { childList: true, subtree: true });

    document.addEventListener('DOMContentLoaded', function () {
      if (!window.__flashLiteEngineRequested && scan(document)) requestEngine();
    });
  } catch (err) {}
}

/* ---------------------------- Ruffle 配置 ---------------------------- */

function rufflePrelude(extra) {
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
  cfg.preferredRenderer = 'canvas';
  // 调试用：FLASH_LITE_RUFFLE_CONFIG='{"logLevel":"info"}' 打开引擎自身日志
  if (extra) {
    for (var k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) cfg[k] = extra[k];
    }
  }
  window.RufflePlayer.config = cfg;
}

/* ---------------------------- 导出 ---------------------------- */

function bootstrapSource() {
  return '(' + flashPluginSpoof.toString() + ')();\n(' + legacyFlashApi.toString() + ')();';
}

function watcherSource(probeOnly) {
  return '(' + engineWatcher.toString() + ')(' + (probeOnly ? 'true' : 'false') + ');';
}

let engineCache = null;
let engineExtra = null;

function ruffleExtraConfig() {
  if (engineExtra !== null) return engineExtra;
  engineExtra = null;
  const raw = process.env.FLASH_LITE_RUFFLE_CONFIG;
  if (raw) {
    try {
      engineExtra = JSON.parse(raw);
    } catch (err) {
      engineExtra = null;
    }
  }
  return engineExtra;
}

function engineSource(ruffleDir) {
  if (engineCache) return engineCache;
  try {
    const file = path.join(ruffleDir, 'ruffle.js');
    engineCache =
      '(' + rufflePrelude.toString() + ')(' + JSON.stringify(ruffleExtraConfig()) + ');\n' +
      fs.readFileSync(file, 'utf8') +
      '\nwindow.__flashLiteEngineLoaded = true;';
  } catch (err) {
    engineCache = '';
  }
  return engineCache;
}

module.exports = { bootstrapSource, watcherSource, engineSource, rufflePrelude };
