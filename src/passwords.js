'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * 保存的密码（AES-256-GCM 对称加密）。
 *
 * 说明白一点：密钥也放在本机 userData 目录里，所以这套加密能保证
 * 「密码不会以明文躺在磁盘上，翻文件、拷走文件都看不到明文」，
 * 但挡不住一个能读你整个用户目录的本机程序。浏览器只做这一层是常规做法，
 * 真想更安全就得走系统凭据管理器（DPAPI / Windows Hello）。
 */
const ALGO = 'aes-256-gcm';

class PasswordStore {
  constructor(file, keyFile) {
    this.file = file;
    this.keyFile = keyFile;
    this.entries = [];
    this._keyCache = null;
    this._load();
  }

  _key() {
    if (this._keyCache) return this._keyCache;
    try {
      const buf = fs.readFileSync(this.keyFile);
      if (buf.length === 32) {
        this._keyCache = buf;
        return buf;
      }
    } catch (err) {
      /* 首次运行没有密钥 */
    }
    const key = crypto.randomBytes(32);
    try {
      fs.mkdirSync(path.dirname(this.keyFile), { recursive: true });
      fs.writeFileSync(this.keyFile, key, { mode: 0o600 });
    } catch (err) {
      console.error('password key save failed:', err.message);
    }
    this._keyCache = key;
    return key;
  }

  _encrypt(text) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGO, this._key(), iv);
    const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
    return {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: data.toString('base64')
    };
  }

  _decrypt(rec) {
    try {
      const decipher = crypto.createDecipheriv(ALGO, this._key(), Buffer.from(rec.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(rec.tag, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(rec.data, 'base64')), decipher.final()]).toString('utf8');
    } catch (err) {
      return null;
    }
  }

  _load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const list = Array.isArray(raw) ? raw : raw && raw.entries;
      if (Array.isArray(list)) {
        this.entries = list.filter(
          (e) => e && e.id && e.origin && e.secret && e.secret.iv && e.secret.data
        );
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
      console.error('password save failed:', err.message);
    }
  }

  /** 给界面用的列表：不含密码 */
  list() {
    return this.entries
      .map((e) => ({
        id: e.id,
        origin: e.origin,
        username: e.username || '',
        host: hostOf(e.origin),
        updated: e.updated || 0
      }))
      .sort((a, b) => b.updated - a.updated);
  }

  reveal(id) {
    const hit = this.entries.find((e) => e.id === id);
    if (!hit) return null;
    return this._decrypt(hit.secret);
  }

  match(origin) {
    const hit = this.entries
      .filter((e) => e.origin === origin)
      .sort((a, b) => (b.updated || 0) - (a.updated || 0))[0];
    if (!hit) return null;
    return { id: hit.id, username: hit.username || '', password: this._decrypt(hit.secret) || '' };
  }

  save(payload) {
    const origin = payload && payload.origin;
    const password = payload && payload.password;
    if (!origin || !password) return { ok: false, error: 'empty' };
    const username = (payload.username || '').trim();
    const now = Date.now();
    const idx = this.entries.findIndex((e) => e.origin === origin && (e.username || '') === username);
    const rec = {
      id: idx >= 0 ? this.entries[idx].id : crypto.randomBytes(8).toString('hex'),
      origin,
      username,
      secret: this._encrypt(password),
      updated: now
    };
    if (idx >= 0) this.entries.splice(idx, 1);
    this.entries.unshift(rec);
    this._save();
    return { ok: true, id: rec.id };
  }

  remove(id) {
    const idx = this.entries.findIndex((e) => e.id === id);
    if (idx < 0) return { ok: false };
    this.entries.splice(idx, 1);
    this._save();
    return { ok: true };
  }

  removeOrigin(origin) {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.origin !== origin);
    if (this.entries.length !== before) this._save();
    return { ok: true, removed: before - this.entries.length };
  }
}

function hostOf(origin) {
  try {
    return new URL(origin).host;
  } catch (err) {
    return String(origin || '').replace(/^https?:\/\//, '').split('/')[0];
  }
}

module.exports = PasswordStore;
