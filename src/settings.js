'use strict';

const fs = require('fs');
const path = require('path');

/**
 * 浏览器设置 + 安全统计（JSON 文件，userData 目录下）。
 * 所有开关默认值都偏向“安全”：下载功能默认关闭。
 */
const DEFAULTS = {
  // 下载功能，默认关闭：任何文件都不能落盘
  downloadsEnabled: false,
  // 禁止网页通过链接跳转到本机文件（file://），只允许程序自带的页面
  blockLocalFile: true,
  // 信任证书有问题的站点：默认开启（大量页游站用过期/自签证书，关闭后登录都进不去）。
  // 开启不等于无条件放行——首次遇到某个站点仍会弹确认，用户点「继续前往」才放行。
  trustAllCerts: true,
  // 退出时自动清除缓存
  clearCacheOnExit: false,
  // 内核模式：legacy = 兼容版（默认，旧版 Electron 11.5.0 + 真 PPAPI Flash），
  // modern = 现代版（新版 Electron + 内置 Ruffle 兜底，不加载真 PPAPI Flash）
  kernelMode: 'legacy',
  // 起始页粒子效果：field = 力场胶囊（antigravity 那种），links = 点线网络，
  // cards = 鼠标滑动留影卡片，dino = 简笔画小恐龙闯关，none = 不显示（互斥，只能开一个）
  startFx: 'dino',
  // 起始页是否显示快捷方式；关闭后 logo / 标题 / 搜索栏在页面正中
  showQuicklinks: true,
  // 主题：light = 白色，dark = 黑色，system = 跟随系统
  theme: 'light',
  // 工作台卡片缩略图的刷新间隔（毫秒，字符串）：越小越接近实时，越大越省 CPU
  wsPreviewInterval: '500',
  // 界面显示的浏览器名称（起始页标题 / 窗口标题后缀 / 标签标题后缀）；空值回落默认名
  brandName: '锅盖浏览器',
  // 默认背景和粒子效果只能开一个；打开后允许叠加，代价是更吃 CPU/GPU、画面更乱
  bgAllowBoth: false,
  stats: {
    blockedDownloads: 0,
    blockedNavigations: 0,
    blockedPermissions: 0,
    blockedCertificates: 0
  }
};

const BOOL_KEYS = [
  'downloadsEnabled',
  'blockLocalFile',
  'trustAllCerts',
  'clearCacheOnExit',
  'showQuicklinks',
  'bgAllowBoth'
];

// 枚举型设置：只认白名单里的值，写别的当没写
const ENUM_KEYS = {
  kernelMode: ['legacy', 'modern'],
  startFx: ['field', 'links', 'cards', 'dino', 'none'],
  theme: ['light', 'dark', 'system'],
  wsPreviewInterval: ['500', '1000', '2000', '4000', '8000']
};

// 字符串型设置：去控制字符与首尾空白，限制长度，空值回落默认值
const STRING_KEYS = {
  brandName: { def: '锅盖浏览器', max: 24 }
};

function sanitizeString(raw, rule) {
  if (typeof raw !== 'string') return rule.def;
  let s = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  s = Array.from(s).slice(0, rule.max).join('');
  return s || rule.def;
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

class SettingsStore {
  constructor(file) {
    this.file = file;
    this.values = clone(DEFAULTS);
    this._load();
  }

  _load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!raw || typeof raw !== 'object') return;
      BOOL_KEYS.forEach((k) => {
        if (typeof raw[k] === 'boolean') this.values[k] = raw[k];
      });
      Object.keys(ENUM_KEYS).forEach((k) => {
        if (typeof raw[k] === 'string' && ENUM_KEYS[k].indexOf(raw[k]) >= 0) {
          this.values[k] = raw[k];
        }
      });
      Object.keys(STRING_KEYS).forEach((k) => {
        if (typeof raw[k] === 'string') this.values[k] = sanitizeString(raw[k], STRING_KEYS[k]);
      });
      if (raw.stats && typeof raw.stats === 'object') {
        Object.keys(DEFAULTS.stats).forEach((k) => {
          const v = Number(raw.stats[k]);
          if (Number.isFinite(v) && v >= 0) this.values.stats[k] = Math.floor(v);
        });
      }
    } catch (err) {
      /* 首次运行没有文件，使用默认值 */
    }
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.values, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('settings save failed:', err.message);
    }
  }

  get(key) {
    return this.values[key];
  }

  all() {
    return clone(this.values);
  }

  /** 只接受白名单里的布尔开关和枚举项，其余忽略 */
  set(patch) {
    if (!patch || typeof patch !== 'object') return this.all();
    let changed = false;
    BOOL_KEYS.forEach((k) => {
      if (typeof patch[k] === 'boolean' && this.values[k] !== patch[k]) {
        this.values[k] = patch[k];
        changed = true;
      }
    });
    Object.keys(ENUM_KEYS).forEach((k) => {
      if (ENUM_KEYS[k].indexOf(patch[k]) >= 0 && this.values[k] !== patch[k]) {
        this.values[k] = patch[k];
        changed = true;
      }
    });
    Object.keys(STRING_KEYS).forEach((k) => {
      if (typeof patch[k] !== 'string') return;
      const next = sanitizeString(patch[k], STRING_KEYS[k]);
      if (this.values[k] !== next) {
        this.values[k] = next;
        changed = true;
      }
    });
    if (changed) this._save();
    return this.all();
  }

  bump(statKey, n) {
    if (!(statKey in this.values.stats)) return this.all();
    this.values.stats[statKey] += typeof n === 'number' ? n : 1;
    this._save();
    return this.all();
  }
}

SettingsStore.DEFAULTS = DEFAULTS;
SettingsStore.STRING_KEYS = STRING_KEYS;
SettingsStore.sanitizeBrandName = (raw) => sanitizeString(raw, STRING_KEYS.brandName);

module.exports = SettingsStore;
