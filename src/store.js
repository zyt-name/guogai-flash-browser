'use strict';

const fs = require('fs');
const path = require('path');

const MAX_ENTRIES = 2000;
const SKIP = /^(about:blank|about:srcdoc|devtools:|chrome:|chrome-extension:)/i;

/**
 * 简单的历史记录存储（JSON 文件，userData 目录下）。
 */
class HistoryStore {
  constructor(file) {
    this.file = file;
    this.entries = [];
    this._saveTimer = null;
    this._load();
  }

  _load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const data = JSON.parse(raw);
      const list = Array.isArray(data) ? data : data.entries;
      if (Array.isArray(list)) {
        this.entries = list
          .filter((e) => e && typeof e.url === 'string' && !SKIP.test(e.url))
          .slice(0, MAX_ENTRIES);
      }
    } catch (err) {
      this.entries = [];
    }
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, entries: this.entries }, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('history save failed:', err.message);
    }
  }

  // 浏览过程中每次导航、每次标题变化都整份重写 2000 条 JSON 是笔硬开销：
  // 主进程同步写盘 + 序列化会把事件循环堵住，页面正好在 load 时最容易卡一下。
  // 改成攒 500ms 写一次，退出前用 flush() 兜底。
  _scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._save();
    }, 500);
    if (this._saveTimer.unref) this._saveTimer.unref();
  }

  flush() {
    if (!this._saveTimer) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    this._save();
  }

  add(url, title) {
    if (!url || SKIP.test(url)) return null;
    const now = Date.now();
    const idx = this.entries.findIndex((e) => e.url === url);
    const prevVisits = idx >= 0 ? this.entries[idx].visits || 1 : 0;
    if (idx >= 0) this.entries.splice(idx, 1);
    const entry = {
      id: String(now) + '-' + Math.random().toString(36).slice(2, 8),
      url,
      title: (title || url).trim() || url,
      time: now,
      visits: prevVisits + 1
    };
    this.entries.unshift(entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.length = MAX_ENTRIES;
    this._scheduleSave();
    return entry;
  }

  updateTitle(url, title) {
    if (!url || !title) return false;
    const entry = this.entries.find((e) => e.url === url);
    if (!entry || entry.title === title) return false;
    entry.title = title.trim() || entry.title;
    this._scheduleSave();
    return true;
  }

  remove(url) {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.url !== url);
    if (this.entries.length !== before) {
      this._save();
      return true;
    }
    return false;
  }

  clear() {
    const had = this.entries.length;
    this.entries = [];
    this._save();
    return had;
  }

  list(limit) {
    return typeof limit === 'number' ? this.entries.slice(0, limit) : this.entries.slice();
  }

  search(keyword) {
    const k = String(keyword || '').trim().toLowerCase();
    if (!k) return this.list();
    return this.entries.filter((e) => e.url.toLowerCase().includes(k) || e.title.toLowerCase().includes(k));
  }
}

module.exports = HistoryStore;
