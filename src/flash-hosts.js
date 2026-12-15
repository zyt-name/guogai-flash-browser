'use strict';

const fs = require('fs');
const path = require('path');
const rules = require('./flash-rules');

// 进站记忆：哪个站点已经决定走旧版（legacy）或不再提示（ignore）。
// 结构照搬 workspaces.js 的白名单清洗 + 原子写，文件放在公共数据目录。
const MAX_HOSTS = 200;
const MODES = ['legacy', 'ignore'];
const SOURCES = ['auto', 'user'];

function emptyDoc() {
  return { version: 1, hosts: {} };
}

function sanitizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (MODES.indexOf(raw.mode) < 0) return null;
  const source = SOURCES.indexOf(raw.source) >= 0 ? raw.source : 'user';
  const t = Number(raw.updatedAt);
  return {
    mode: raw.mode,
    source,
    updatedAt: Number.isFinite(t) && t > 0 ? Math.floor(t) : Date.now()
  };
}

function sanitize(raw) {
  const out = emptyDoc();
  if (!raw || typeof raw !== 'object') return out;
  const hosts = raw.hosts;
  if (!hosts || typeof hosts !== 'object' || Array.isArray(hosts)) return out;
  const keys = Object.keys(hosts).slice(0, MAX_HOSTS);
  for (const key of keys) {
    const host = rules.normalizeHost(key);
    if (!host || out.hosts[host]) continue;
    const entry = sanitizeEntry(hosts[key]);
    if (!entry) continue;
    out.hosts[host] = entry;
  }
  return out;
}

function toList(doc) {
  return Object.keys(doc.hosts)
    .map((host) => ({
      host,
      mode: doc.hosts[host].mode,
      source: doc.hosts[host].source,
      updatedAt: doc.hosts[host].updatedAt
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

class FlashHostStore {
  constructor(options) {
    const file = typeof options === 'string' ? options : options && options.file;
    this.file = file;
    this.cache = null;
  }

  read() {
    if (this.cache) return this.cache;
    let doc = null;
    try {
      doc = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (err) {
      doc = null;
    }
    this.cache = sanitize(doc);
    return this.cache;
  }

  save(doc) {
    const clean = sanitize(doc);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
    } catch (err) {
      /* 已存在 */
    }
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
    this.cache = clean;
    return clean;
  }

  list() {
    return toList(this.read());
  }

  get(host) {
    const key = rules.normalizeHost(host);
    if (!key) return null;
    const doc = this.read();
    if (!doc.hosts[key]) return null;
    return Object.assign({ host: key }, doc.hosts[key]);
  }

  set(host, mode, source) {
    const key = rules.normalizeHost(host);
    if (!key || MODES.indexOf(mode) < 0) return null;
    const doc = this.read();
    if (!doc.hosts[key] && Object.keys(doc.hosts).length >= MAX_HOSTS) return null;
    const entry = {
      mode,
      source: SOURCES.indexOf(source) >= 0 ? source : 'user',
      updatedAt: Date.now()
    };
    const next = {
      version: 1,
      hosts: Object.assign({}, doc.hosts, { [key]: entry })
    };
    this.save(next);
    return Object.assign({ host: key }, entry);
  }

  remove(host) {
    const key = rules.normalizeHost(host);
    if (!key) return this.read();
    const doc = this.read();
    if (!doc.hosts[key]) return doc;
    const hosts = Object.assign({}, doc.hosts);
    delete hosts[key];
    return this.save({ version: 1, hosts });
  }

  clear() {
    return this.save(emptyDoc());
  }

  reset() {
    this.cache = emptyDoc();
    try {
      fs.unlinkSync(this.file);
    } catch (err) {
      /* 文件本来就不存在 */
    }
    return this.cache;
  }
}

FlashHostStore.sanitize = sanitize;

module.exports = FlashHostStore;
