'use strict';

const fs = require('fs');
const path = require('path');

/**
 * 极简 JSON 存储：同步读、去抖写。
 * 用于快捷方式、变速档位这类小配置，避免每改一次就写一次盘。
 */
class JsonStore {
  constructor(file, fallback) {
    this.file = file;
    this.fallback = fallback;
    this.value = fallback;
    this._timer = null;
    this._load();
  }

  _load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw !== null && raw !== undefined) this.value = raw;
    } catch (err) {
      this.value = this.fallback;
    }
  }

  get() {
    return this.value;
  }

  set(value) {
    this.value = value;
    this._saveSoon();
    return this.value;
  }

  _saveSoon() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, 300);
  }

  flush() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.value, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('json store save failed:', err.message);
    }
  }
}

module.exports = JsonStore;
