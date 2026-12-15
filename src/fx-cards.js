'use strict';

const fs = require('fs');
const path = require('path');
const { nativeImage } = require('electron');

/**
 * 起始页「留影卡片」的图片库。
 *
 * 两来源：
 *  - 内置：resources/fx-cards 里随程序打包的图片，只读，不能删
 *  - 上传：用户自己选的图片，会被压到 720px 长边后复制到 userData/fx-cards，
 *          只有这些可以删
 *
 * 选中的图片（enabled）至少 1 张、最多 20 张；这份选择存在 userData/fx-cards.json。
 * 图片统一以 data URL 交给渲染进程：界面页是 file:// 且带 CSP，
 * 直接给路径会被挡掉，data: 是稳的。
 */

const MIN_ON = 1;
const MAX_ON = 20;

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'];

// 单张上传上限：再大就明显是相机原图，没必要为了一个起始页特效吃掉几十兆内存
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
// 上传后压到这个长边，一张卡片最大也就显示 168×126，720 已经足够清晰
const UPLOAD_MAX_SIDE = 720;
const UPLOAD_QUALITY = 82;

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
};

function isImage(file) {
  return IMAGE_EXTS.indexOf(path.extname(file).toLowerCase()) >= 0;
}

function readdirImages(dir) {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => isImage(f))
      .sort((a, b) => a.localeCompare(b, 'en'));
  } catch (err) {
    return [];
  }
}

class FxCardStore {
  constructor(opts) {
    this.builtinDir = opts.builtinDir;
    this.userDir = opts.userDir;
    this.file = opts.file;
    this.values = { enabled: null, uploads: [] };
    this._urls = new Map(); // 绝对路径 -> data URL（内置图不会变，进程序读一次就够）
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
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.enabled)) {
        this.values.enabled = raw.enabled.filter((id) => typeof id === 'string');
      }
      if (Array.isArray(raw.uploads)) {
        this.values.uploads = raw.uploads
          .filter((u) => u && typeof u.file === 'string')
          .map((u) => ({ id: 'u:' + u.file, name: String(u.name || u.file).slice(0, 80) }))
          .filter((u) => fs.existsSync(path.join(this.userDir, u.file)));
      }
    }
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      const uploads = this.values.uploads.map((u) => ({
        file: u.id.slice(2),
        name: u.name
      }));
      fs.writeFileSync(tmp, JSON.stringify({ enabled: this.values.enabled, uploads }, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('fx-cards save failed:', err.message);
    }
  }

  /* ------------------------------ 清单 ------------------------------ */

  _builtin() {
    return readdirImages(this.builtinDir).map((file, i) => {
      const full = path.join(this.builtinDir, file);
      const stem = path.basename(file, path.extname(file));
      const n = stem.replace(/\D+/g, '') || String(i + 1);
      return { id: 'b:' + stem, name: '锅盖 ' + n, file: full, url: this._urlOf(full) };
    });
  }

  _uploads() {
    return this.values.uploads
      .map((u) => {
        const full = path.join(this.userDir, u.id.slice(2));
        return { id: u.id, name: u.name, file: full, url: this._urlOf(full) };
      })
      .filter((u) => u.url);
  }

  _urlOf(file) {
    if (this._urls.has(file)) return this._urls.get(file);
    try {
      const mime = MIME[path.extname(file).toLowerCase()] || 'image/jpeg';
      const url = 'data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64');
      this._urls.set(file, url);
      return url;
    } catch (err) {
      return '';
    }
  }

  /** 启用列表清洗：去掉不存在的、去重、保证 1~20 张 */
  _sanitize(ids) {
    const all = this._builtin().concat(this._uploads());
    const known = new Set(all.map((a) => a.id));
    const seen = new Set();
    const out = [];
    (ids || []).forEach((id) => {
      if (typeof id !== 'string' || !known.has(id) || seen.has(id)) return;
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_ON) return;
    });
    if (!out.length && all.length) out.push(all[0].id);
    return out;
  }

  catalog() {
    const builtin = this._builtin();
    const uploads = this._uploads();
    if (this.values.enabled === null) {
      // 首次运行：内置图全开
      this.values.enabled = builtin.map((b) => b.id);
      this._save();
    }
    const enabled = this._sanitize(this.values.enabled);
    if (enabled.length !== this.values.enabled.length || enabled.some((id, i) => id !== this.values.enabled[i])) {
      this.values.enabled = enabled;
      this._save();
    }
    return {
      ok: true,
      builtin: builtin.map(({ id, name, url }) => ({ id, name, url, kind: 'builtin' })),
      uploads: uploads.map(({ id, name, url }) => ({ id, name, url, kind: 'upload' })),
      enabled,
      limits: { min: MIN_ON, max: MAX_ON }
    };
  }

  /** 渲染进程真正要用的东西：只给已启用的图，省得把 20 张没选的也塞过去 */
  active() {
    const cat = this.catalog();
    const map = new Map();
    cat.builtin.concat(cat.uploads).forEach((a) => map.set(a.id, a));
    const list = cat.enabled.map((id) => map.get(id)).filter(Boolean);
    return { ok: true, urls: list.map((a) => a.url), count: list.length };
  }

  setEnabled(ids) {
    if (!Array.isArray(ids)) return { ok: false, error: 'bad' };
    const clean = [];
    const seen = new Set();
    ids.forEach((id) => {
      if (typeof id === 'string' && !seen.has(id)) {
        seen.add(id);
        clean.push(id);
      }
    });
    if (clean.length < MIN_ON) return { ok: false, error: 'min', limits: { min: MIN_ON, max: MAX_ON } };
    if (clean.length > MAX_ON) return { ok: false, error: 'max', limits: { min: MIN_ON, max: MAX_ON } };

    const all = this._builtin().concat(this._uploads());
    const known = new Set(all.map((a) => a.id));
    if (clean.some((id) => !known.has(id))) return { ok: false, error: 'unknown' };

    this.values.enabled = clean;
    this._save();
    return this.catalog();
  }

  /**
   * 导入用户图片：压缩后落到 userData/fx-cards。
   * 返回 { ok, added, skipped:[{name,reason}] }，Import 失败不该把整件事搞崩。
   */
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
        if (st.size > MAX_UPLOAD_BYTES) {
          skipped.push({ name, reason: 'toobig' });
          return;
        }
        const img = nativeImage.createFromPath(src);
        if (!img || img.isEmpty()) {
          skipped.push({ name, reason: 'decode' });
          return;
        }
        let out = img;
        const size = img.getSize();
        if (Math.max(size.width, size.height) > UPLOAD_MAX_SIDE) {
          const scale = UPLOAD_MAX_SIDE / Math.max(size.width, size.height);
          out = img.resize({
            width: Math.max(1, Math.round(size.width * scale)),
            height: Math.max(1, Math.round(size.height * scale)),
            quality: 'good'
          });
        }
        const file = 'u-' + Date.now() + '-' + i + '.jpg';
        fs.writeFileSync(path.join(this.userDir, file), out.toJPEG(UPLOAD_QUALITY));
        added.push({ file, name });
      } catch (err) {
        skipped.push({ name, reason: 'error' });
      }
    });

    if (added.length) {
      added.forEach((a) => {
        this.values.uploads.push({ id: 'u:' + a.file, name: a.name });
      });
      // 新图只要没超 20 张就顺手勾上，用户上传完直接能看见效果
      const cur = this._sanitize(this.values.enabled || []);
      added.forEach((a) => {
        const id = 'u:' + a.file;
        if (cur.length < MAX_ON && cur.indexOf(id) < 0) cur.push(id);
      });
      this.values.enabled = cur;
      this._save();
    }
    return { ok: true, added: added.length, skipped };
  }

  removeUpload(id) {
    const file = String(id || '').slice(2);
    if (!String(id || '').startsWith('u:')) return { ok: false, error: 'builtin' };
    const idx = this.values.uploads.findIndex((u) => u.id === id);
    if (idx < 0) return { ok: false, error: 'missing' };
    this.values.uploads.splice(idx, 1);
    try {
      fs.unlinkSync(path.join(this.userDir, file));
    } catch (err) {
      /* 文件已经不在了也算删掉 */
    }
    this._urls.delete(path.join(this.userDir, file));
    this.values.enabled = (this.values.enabled || []).filter((x) => x !== id);
    if (!this.values.enabled.length) {
      const first = this._builtin()[0];
      if (first) this.values.enabled = [first.id];
    }
    this._save();
    return this.catalog();
  }

  reset() {
    this.values.uploads.forEach((u) => {
      const p = path.join(this.userDir, u.id.slice(2));
      try {
        fs.unlinkSync(p);
      } catch (err) {
        /* ignore */
      }
      this._urls.delete(p);
    });
    this.values.uploads = [];
    this.values.enabled = this._builtin().map((b) => b.id);
    this._save();
    return this.catalog();
  }
}

FxCardStore.MIN_ON = MIN_ON;
FxCardStore.MAX_ON = MAX_ON;
FxCardStore.IMAGE_EXTS = IMAGE_EXTS;

module.exports = FxCardStore;
