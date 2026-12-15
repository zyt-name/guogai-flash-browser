'use strict';

const fs = require('fs');
const path = require('path');

/**
 * 起始页自定义背景库（图片 / 动态图 / 视频）。
 *
 * 所有文件都复制到 userData/backgrounds，只有用户主动删除才会移除，
 * 不随设置重置、缓存清理或退出而消失。同一时间最多启用 1 个。
 *
 * 渲染进程通过 ggbg://media/<文件名> 取文件（见 main.js 的 registerBackgroundProtocol），
 * 不用 data URL：视频动辄几十兆，base64 会把字符串放大 1/3 且整段常驻内存。
 */

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'];
const VIDEO_EXTS = ['.mp4', '.webm', '.ogv', '.ogg', '.m4v'];

// 背景视频要解码整屏，超过 300MB 的基本是电影原盘，没必要为难浏览器
const MAX_UPLOAD_BYTES = 300 * 1024 * 1024;

function kindOf(file) {
  const ext = path.extname(file).toLowerCase();
  if (IMAGE_EXTS.indexOf(ext) >= 0) return 'image';
  if (VIDEO_EXTS.indexOf(ext) >= 0) return 'video';
  return null;
}

function urlOf(file) {
  return 'ggbg://media/' + encodeURIComponent(file);
}

class BackgroundStore {
  constructor(opts) {
    this.userDir = opts.userDir;
    this.file = opts.file;
    this.values = { uploads: [], enabled: null };
    this._load();
  }

  /* ------------------------------ 持久化 ------------------------------ */

  _load() {
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (err) {
      raw = null;
    }
    if (raw && typeof raw === 'object' && Array.isArray(raw.uploads)) {
      raw.uploads.forEach((u) => {
        if (!u || typeof u.file !== 'string') return;
        const kind = u.kind === 'video' ? 'video' : kindOf(u.file) === 'video' ? 'video' : 'image';
        const full = path.join(this.userDir, u.file);
        if (!fs.existsSync(full)) return;
        this.values.uploads.push({
          id: 'u:' + u.file,
          file: u.file,
          name: String(u.name || u.file).slice(0, 80),
          kind
        });
      });
      const enabled = typeof raw.enabled === 'string' ? raw.enabled : null;
      this.values.enabled = this.values.uploads.some((u) => u.id === enabled) ? enabled : null;
    }
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      const uploads = this.values.uploads.map((u) => ({
        file: u.file,
        name: u.name,
        kind: u.kind
      }));
      fs.writeFileSync(
        tmp,
        JSON.stringify({ enabled: this.values.enabled, uploads }, null, 2),
        'utf8'
      );
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('backgrounds save failed:', err.message);
    }
  }

  /* ------------------------------ 清单 ------------------------------ */

  catalog() {
    return {
      ok: true,
      uploads: this.values.uploads.map((u) => ({
        id: u.id,
        name: u.name,
        kind: u.kind,
        url: urlOf(u.file)
      })),
      enabled: this.values.enabled,
      max: 1
    };
  }

  active() {
    const item = this.values.uploads.find((u) => u.id === this.values.enabled);
    return {
      ok: true,
      item: item
        ? { id: item.id, name: item.name, kind: item.kind, url: urlOf(item.file) }
        : null
    };
  }

  setEnabled(id) {
    if (id !== null && id !== undefined && typeof id !== 'string') {
      return { ok: false, error: 'bad' };
    }
    if (id === null || id === undefined || id === '') {
      this.values.enabled = null;
      this._save();
      return this.catalog();
    }
    if (!this.values.uploads.some((u) => u.id === id)) {
      return { ok: false, error: 'unknown' };
    }
    this.values.enabled = id;
    this._save();
    return this.catalog();
  }

  importFiles(paths) {
    const added = [];
    const skipped = [];
    try {
      fs.mkdirSync(this.userDir, { recursive: true });
    } catch (err) {
      return { ok: false, error: 'dir' };
    }

    (paths || []).forEach((src, i) => {
      const name = path.basename(String(src || ''));
      try {
        const st = fs.statSync(src);
        if (!st.isFile()) {
          skipped.push({ name, reason: 'notfile' });
          return;
        }
        const kind = kindOf(name);
        if (!kind) {
          skipped.push({ name, reason: 'format' });
          return;
        }
        if (st.size <= 0) {
          skipped.push({ name, reason: 'empty' });
          return;
        }
        if (st.size > MAX_UPLOAD_BYTES) {
          skipped.push({ name, reason: 'toobig' });
          return;
        }
        const ext = path.extname(name).toLowerCase();
        const file = 'bg-' + Date.now() + '-' + i + ext;
        fs.copyFileSync(src, path.join(this.userDir, file));
        added.push({ id: 'u:' + file, file, name: name.slice(0, 80), kind });
      } catch (err) {
        skipped.push({ name, reason: 'error' });
      }
    });

    if (added.length) {
      added.forEach((a) => this.values.uploads.push(a));
      // 原来没启用任何背景时，把新加的第一张顺手勾上，用户上传完立刻能看到效果；
      // 已经有背景就不抢用户当前的选择。
      if (!this.values.enabled) this.values.enabled = added[0].id;
      this._save();
    }
    return Object.assign({ ok: true, added: added.length, skipped }, this.catalog());
  }

  remove(id) {
    if (typeof id !== 'string' || id.indexOf('u:') !== 0) {
      return { ok: false, error: 'unknown' };
    }
    const idx = this.values.uploads.findIndex((u) => u.id === id);
    if (idx < 0) return { ok: false, error: 'missing' };
    const [item] = this.values.uploads.splice(idx, 1);
    try {
      fs.unlinkSync(path.join(this.userDir, item.file));
    } catch (err) {
      /* 文件已经不在了也算删掉 */
    }
    if (this.values.enabled === id) this.values.enabled = null;
    this._save();
    return this.catalog();
  }

  reset() {
    this.values.uploads.forEach((u) => {
      try {
        fs.unlinkSync(path.join(this.userDir, u.file));
      } catch (err) {
        /* ignore */
      }
    });
    this.values.uploads = [];
    this.values.enabled = null;
    this._save();
    return this.catalog();
  }
}

BackgroundStore.IMAGE_EXTS = IMAGE_EXTS;
BackgroundStore.VIDEO_EXTS = VIDEO_EXTS;
BackgroundStore.MAX_UPLOAD_BYTES = MAX_UPLOAD_BYTES;

module.exports = BackgroundStore;
