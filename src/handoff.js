'use strict';

/**
 * 热切换接力文件 handoff.json（纯函数 + 原子读写，不依赖 Electron）。
 *
 * 旧内核 ↔ 新内核切换时，旧进程把「要打开的标签页 / 当前页 / 窗口位置」
 * 写到公共数据目录的 handoff.json，新进程带着一次性 token 启动并立刻消费。
 * 文件内容一律视为不可信输入：URL 走白名单，标签页数量/长度封顶。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION = 1;
const TTL_MS = 30000;
const TOKEN_RE = /^[0-9a-f]{32}$/;
const MAX_TABS = 40;
const MAX_URL_LEN = 4096;
const MAX_TITLE_LEN = 200;
const KERNELS = ['legacy', 'modern'];
const CTRL_RE = /[\u0000-\u001f\u007f]/;

function newToken() {
  return crypto.randomBytes(16).toString('hex');
}

function cleanText(value, maxLen) {
  if (value == null) return '';
  const s = String(value).replace(CTRL_RE, ' ').trim();
  return s.slice(0, maxLen);
}

/**
 * 只接受 http(s) / about:blank / 通过 allowLocalFile 校验的 file:；
 * data:、javascript: 之类一律拒绝。失败返回 null。
 */
function sanitizeUrl(raw, opts) {
  const o = opts || {};
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > MAX_URL_LEN) return null;
  if (CTRL_RE.test(s)) return null;
  if (/^about:/i.test(s)) return /^about:blank$/i.test(s) ? 'about:blank' : null;
  if (/^(data|javascript|vbscript|blob):/i.test(s)) return null;
  if (/^file:/i.test(s)) {
    if (/^file:\/{4,}/i.test(s) || /^file:\\\\/i.test(s)) return null;
    const allow =
      typeof o.allowLocalFile === 'function'
        ? o.allowLocalFile(s)
        : o.allowLocalFile === true;
    return allow ? s : null;
  }
  if (/^https?:/i.test(s)) {
    try {
      const u = new URL(s);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (u.username || u.password) return null;
      return u.href;
    } catch (err) {
      return null;
    }
  }
  return null;
}

function clampInt(value, lo, hi, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function sanitizeWindow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw.bounds && typeof raw.bounds === 'object' ? raw.bounds : {};
  return {
    maximized: !!raw.maximized,
    bounds: {
      x: clampInt(b.x, -100000, 100000, 0),
      y: clampInt(b.y, -100000, 100000, 0),
      width: clampInt(b.width, 320, 10000, 1280),
      height: clampInt(b.height, 240, 10000, 840)
    }
  };
}

function sanitizeId(value) {
  if (typeof value !== 'string') return '';
  const s = value.trim();
  if (!s || s.length > 80 || CTRL_RE.test(s)) return '';
  return s;
}

function sanitizeWs(raw, wsMode) {
  if (!wsMode || !raw || typeof raw !== 'object') return null;
  return {
    activeId: sanitizeId(raw.activeId),
    activePageId: sanitizeId(raw.activePageId)
  };
}

function sanitizeTabs(raw, opts) {
  if (!Array.isArray(raw)) return [];
  const list = raw.slice(0, MAX_TABS);
  let activeIdx = -1;
  const tabs = list.map((item, i) => {
    const t = item && typeof item === 'object' ? item : {};
    if (activeIdx < 0 && t.active) activeIdx = i;
    return {
      url: sanitizeUrl(t.url, opts) || 'about:blank',
      title: cleanText(t.title, MAX_TITLE_LEN),
      muted: !!t.muted,
      active: false
    };
  });
  if (tabs.length) {
    if (activeIdx < 0) activeIdx = 0;
    tabs[activeIdx].active = true;
  }
  return tabs;
}

function normalizeDoc(raw, opts) {
  const o = opts || {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.version !== VERSION) return null;
  const token = typeof raw.token === 'string' && TOKEN_RE.test(raw.token) ? raw.token : '';
  if (!token) return null;
  const targetKernel = KERNELS.indexOf(raw.targetKernel) >= 0 ? raw.targetKernel : '';
  if (!targetKernel) return null;
  const createdAt = Number(raw.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0) return null;
  const wsMode = !!raw.wsMode;
  return {
    version: VERSION,
    token,
    targetKernel,
    reason: cleanText(raw.reason, 40) || 'user',
    triggerUrl: sanitizeUrl(raw.triggerUrl, opts) || 'about:blank',
    createdAt: Math.floor(createdAt),
    window: sanitizeWindow(raw.window),
    wsMode,
    ws: sanitizeWs(raw.ws, wsMode),
    tabs: sanitizeTabs(raw.tabs, opts)
  };
}

/**
 * @param {object} input
 * @param {{token?: string, now?: number, allowLocalFile?: boolean|Function}} opts
 */
function buildDoc(input, opts) {
  const o = opts || {};
  const src = input && typeof input === 'object' ? input : {};
  const token = typeof o.token === 'string' && TOKEN_RE.test(o.token) ? o.token : newToken();
  const now = Number.isFinite(Number(o.now)) ? Number(o.now) : Date.now();
  const wsMode = !!src.wsMode;
  return normalizeDoc(
    {
      version: VERSION,
      token,
      targetKernel: src.targetKernel,
      reason: src.reason || 'user',
      triggerUrl: src.triggerUrl,
      createdAt: now,
      window: src.window,
      wsMode,
      ws: src.ws,
      tabs: src.tabs
    },
    o
  );
}

function write(file, doc) {
  if (!file || !doc) return false;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  } catch (err) {
    /* 目录已存在 */
  }
  const tmp = file + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 2), 'utf8');
    fs.renameSync(tmp, file);
    return true;
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch (err2) {
      /* ignore */
    }
    return false;
  }
}

function removeFile(file) {
  try {
    fs.unlinkSync(file);
  } catch (err) {
    /* 本来就不存在 */
  }
}

/**
 * 一次性消费：读完即删（token 不匹配时保留，避免被其他进程误删）。
 * @returns {{ok: true, doc: object} | {ok: false, error: string}}
 */
function consume(file, opts) {
  const o = opts || {};
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { ok: false, error: err && err.code === 'ENOENT' ? 'missing' : 'read-failed' };
  }
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    removeFile(file);
    return { ok: false, error: 'bad-json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    removeFile(file);
    return { ok: false, error: 'bad-doc' };
  }
  const token = typeof o.token === 'string' ? o.token : '';
  if (!TOKEN_RE.test(token) || parsed.token !== token) {
    return { ok: false, error: 'bad-token' };
  }
  removeFile(file);
  const doc = normalizeDoc(parsed, o);
  if (!doc) return { ok: false, error: 'bad-doc' };
  if (o.expectedKernel && doc.targetKernel !== o.expectedKernel) {
    return { ok: false, error: 'kernel-mismatch' };
  }
  const now = Number.isFinite(Number(o.now)) ? Number(o.now) : Date.now();
  if (now - doc.createdAt > TTL_MS) return { ok: false, error: 'expired' };
  return { ok: true, doc };
}

module.exports = {
  VERSION,
  TTL_MS,
  TOKEN_RE,
  MAX_TABS,
  newToken,
  cleanText,
  sanitizeUrl,
  normalizeDoc,
  buildDoc,
  write,
  consume
};
