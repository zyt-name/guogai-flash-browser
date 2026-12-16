'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app, nativeImage, shell } = require('electron');

/**
 * 自定义浏览器图标（Logo）。
 *
 * 图片本身由界面压缩成 512×512 PNG 后交给主进程，落盘在数据目录的 brand/ 下：
 *  - custom-logo.png  窗口图标 / 界面显示用
 *  - custom-logo.ico  写入快捷方式（.lnk）用
 * 不传文件路径给渲染进程，统一以 data URL 交给界面（CSP 只放行 img-src 'self' data:）。
 *
 * 注意：正在运行的 exe 文件图标无法在 Windows 上运行时改写（文件被占用，便携版还是
 * 自解压壳）；这里能改的是窗口/任务栏图标和指向本程序的 .lnk 快捷方式图标。
 */

const LOGO_MAX_SIDE = 512;
const MAX_BYTES = 8 * 1024 * 1024;

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
};

function imageFileToDataUrl(file) {
  const name = path.basename(String(file || ''));
  const mime = MIME[path.extname(name).toLowerCase()];
  if (!mime) return { ok: false, error: 'format' };
  let st;
  try {
    st = fs.statSync(file);
  } catch (err) {
    return { ok: false, error: 'missing' };
  }
  if (!st.isFile() || st.size <= 0) return { ok: false, error: 'empty' };
  if (st.size > MAX_BYTES) return { ok: false, error: 'toobig' };
  try {
    const b64 = fs.readFileSync(file).toString('base64');
    return { ok: true, dataUrl: 'data:' + mime + ';base64,' + b64, name };
  } catch (err) {
    return { ok: false, error: 'read' };
  }
}

function pngToIco(pngs) {
  const count = pngs.length;
  const dir = Buffer.alloc(6);
  dir.writeUInt16LE(0, 0);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(count, 4);
  const entries = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  pngs.forEach((item, i) => {
    const base = i * 16;
    entries[base] = item.size >= 256 ? 0 : item.size;
    entries[base + 1] = item.size >= 256 ? 0 : item.size;
    entries[base + 2] = 0;
    entries[base + 3] = 0;
    entries.writeUInt16LE(1, base + 4);
    entries.writeUInt16LE(32, base + 6);
    entries.writeUInt32LE(item.data.length, base + 8);
    entries.writeUInt32LE(offset, base + 12);
    offset += item.data.length;
  });
  return Buffer.concat([dir, entries, ...pngs.map((p) => p.data)]);
}

function writeIcoFromPng(pngBuffer, icoPath) {
  const base = nativeImage.createFromBuffer(pngBuffer);
  if (base.isEmpty()) return false;
  const sizes = [256, 128, 64, 48, 32, 16];
  const pngs = sizes.map((size) => {
    const img = base.resize({ width: size, height: size, quality: 'best' });
    return { size, data: img.toPNG() };
  });
  const tmp = icoPath + '.tmp';
  fs.mkdirSync(path.dirname(icoPath), { recursive: true });
  fs.writeFileSync(tmp, pngToIco(pngs));
  fs.renameSync(tmp, icoPath);
  return true;
}

function collectShortcutFiles(dirs, maxDepth) {
  const out = [];
  const seen = new Set();
  const depthLimit = typeof maxDepth === 'number' ? maxDepth : 4;
  const walk = (dir, depth) => {
    if (depth > depthLimit || out.length >= 2000) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return;
    }
    entries.forEach((ent) => {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile() && /\.lnk$/i.test(ent.name)) {
        const key = full.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(full);
        }
      }
    });
  };
  (dirs || []).forEach((d) => {
    if (d) walk(String(d), 0);
  });
  return out;
}

/** 只更新 target 指向本程序的 .lnk 的图标，其它快捷方式不碰 */
function updateShortcutIcons(dirs, icoPath, targets) {
  const empty = { ok: false, found: 0, updated: [], failed: [] };
  if (process.platform !== 'win32' || typeof shell.readShortcutLink !== 'function') {
    return Object.assign({}, empty, { error: 'unsupported' });
  }
  if (!icoPath || !fs.existsSync(icoPath)) {
    return Object.assign({}, empty, { error: 'no-icon' });
  }
  const targetSet = new Set(
    (targets || [])
      .filter(Boolean)
      .map((t) => path.resolve(String(t)).toLowerCase())
  );
  if (!targetSet.size) return Object.assign({}, empty, { error: 'no-target' });

  const files = collectShortcutFiles(dirs, 4);
  const updated = [];
  const failed = [];
  files.forEach((file) => {
    try {
      const info = shell.readShortcutLink(file);
      if (!info || !info.target) return;
      const target = path.resolve(String(info.target)).toLowerCase();
      if (!targetSet.has(target)) return;
      const next = { target: info.target, icon: icoPath, iconIndex: 0 };
      if (info.args) next.args = info.args;
      if (info.cwd) next.cwd = info.cwd;
      if (info.description) next.description = info.description;
      if (info.appUserModelId) next.appUserModelId = info.appUserModelId;
      const ok = shell.writeShortcutLink(file, 'update', next);
      if (ok) updated.push({ file, target: info.target });
      else failed.push({ file, reason: 'write' });
    } catch (err) {
      failed.push({ file, reason: String((err && err.message) || err) });
    }
  });
  return { ok: true, found: files.length, updated, failed };
}

function refreshShellIcons() {
  try {
    const child = spawn('ie4uinit.exe', ['-show'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.on('error', () => {});
    child.unref();
  } catch (err) {
    /* 刷新失败不影响已经写好的 .lnk */
  }
}

function defaultShortcutDirs() {
  const list = [];
  try {
    list.push(app.getPath('desktop'));
  } catch (err) {
    /* ignore */
  }
  try {
    const appData = app.getPath('appData');
    list.push(path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
    list.push(path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'));
  } catch (err) {
    /* ignore */
  }
  return list;
}

function defaultShortcutTargets() {
  const list = [process.execPath];
  if (process.env.PORTABLE_EXECUTABLE_FILE) list.push(process.env.PORTABLE_EXECUTABLE_FILE);
  return list.filter(Boolean);
}

class BrandStore {
  constructor(opts) {
    this.dir = opts.dir;
    this.defaultLogo = opts.defaultLogo;
    this.extraTargets = typeof opts.extraTargets === 'function' ? opts.extraTargets : () => [];
    this.customFile = path.join(this.dir, 'custom-logo.png');
    this.customIco = path.join(this.dir, 'custom-logo.ico');
    this.defaultIco = path.join(this.dir, 'default-logo.ico');
    this._png = null;
    this._dataUrl = '';
    this._refresh();
  }

  _refresh() {
    this._png = null;
    this._dataUrl = '';
    try {
      if (fs.existsSync(this.customFile)) {
        const buf = fs.readFileSync(this.customFile);
        const img = nativeImage.createFromBuffer(buf);
        if (!img.isEmpty()) {
          this._png = buf;
          this._dataUrl = 'data:image/png;base64,' + buf.toString('base64');
        }
      }
    } catch (err) {
      this._png = null;
      this._dataUrl = '';
    }
  }

  hasCustom() {
    return !!this._png;
  }

  info() {
    return { ok: true, custom: !!this._png, dataUrl: this._dataUrl };
  }

  saveLogoDataUrl(dataUrl) {
    if (typeof dataUrl !== 'string') return { ok: false, error: 'bad' };
    const prefix = 'data:image/png;base64,';
    if (dataUrl.indexOf(prefix) !== 0) return { ok: false, error: 'format' };
    const b64 = dataUrl.slice(prefix.length);
    if (!b64 || b64.length > 6 * 1024 * 1024) return { ok: false, error: 'toobig' };
    let img;
    try {
      img = nativeImage.createFromDataURL(dataUrl);
    } catch (err) {
      img = null;
    }
    if (!img || img.isEmpty()) return { ok: false, error: 'decode' };
    try {
      const size = img.getSize();
      const w = size.width || 0;
      const h = size.height || 0;
      if (!w || !h) return { ok: false, error: 'decode' };
      if (w !== h) {
        const side = Math.min(w, h);
        img = img.crop({
          x: Math.floor((w - side) / 2),
          y: Math.floor((h - side) / 2),
          width: side,
          height: side
        });
      }
      const cur = img.getSize();
      const sideNow = Math.min(cur.width || 0, cur.height || 0);
      if (sideNow > LOGO_MAX_SIDE) {
        img = img.resize({ width: LOGO_MAX_SIDE, height: LOGO_MAX_SIDE, quality: 'best' });
      }
      const png = img.toPNG();
      if (!png || png.length > 4 * 1024 * 1024) return { ok: false, error: 'toobig' };
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = this.customFile + '.tmp';
      fs.writeFileSync(tmp, png);
      fs.renameSync(tmp, this.customFile);
      try {
        writeIcoFromPng(png, this.customIco);
      } catch (err) {
        /* ICO 生成失败不影响 PNG 图标本身，同步快捷方式时会再试 */
      }
      this._refresh();
      if (!this._png) return { ok: false, error: 'save' };
      return this.info();
    } catch (err) {
      return { ok: false, error: 'save' };
    }
  }

  reset() {
    [this.customFile, this.customIco, this.customFile + '.tmp', this.customIco + '.tmp'].forEach((f) => {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (err) {
        /* ignore */
      }
    });
    this._refresh();
    return this.info();
  }

  iconImage() {
    if (this._png) {
      try {
        const img = nativeImage.createFromBuffer(this._png);
        if (!img.isEmpty()) return img;
      } catch (err) {
        /* 退回默认图标 */
      }
    }
    try {
      return nativeImage.createFromPath(this.defaultLogo);
    } catch (err) {
      return nativeImage.createEmpty();
    }
  }

  iconPath() {
    if (this._png && fs.existsSync(this.customFile)) return this.customFile;
    return this.defaultLogo;
  }

  ensureDefaultIco() {
    try {
      if (!fs.existsSync(this.defaultIco)) {
        const png = fs.readFileSync(this.defaultLogo);
        writeIcoFromPng(png, this.defaultIco);
      }
    } catch (err) {
      /* ignore */
    }
    return fs.existsSync(this.defaultIco) ? this.defaultIco : this.defaultLogo;
  }

  currentIconPath() {
    if (this._png) {
      try {
        if (!fs.existsSync(this.customIco)) writeIcoFromPng(this._png, this.customIco);
      } catch (err) {
        /* ignore */
      }
      if (fs.existsSync(this.customIco)) return this.customIco;
      return this.customFile;
    }
    return this.ensureDefaultIco();
  }

  syncShortcuts(dirs, targets) {
    const ico = this.currentIconPath();
    let extra = [];
    try {
      extra = this.extraTargets() || [];
    } catch (err) {
      extra = [];
    }
    const allTargets = targets ? targets : defaultShortcutTargets().concat(extra);
    const res = updateShortcutIcons(dirs || defaultShortcutDirs(), ico, allTargets);
    if (res.ok && res.updated.length) refreshShellIcons();
    return {
      ok: !!res.ok,
      error: res.error || null,
      mode: this._png ? 'custom' : 'default',
      icon: ico,
      found: res.found || 0,
      updated: (res.updated || []).map((u) => path.basename(u.file)),
      failed: (res.failed || []).length
    };
  }
}

BrandStore.imageFileToDataUrl = imageFileToDataUrl;
BrandStore.collectShortcutFiles = collectShortcutFiles;
BrandStore.updateShortcutIcons = updateShortcutIcons;
BrandStore.writeIcoFromPng = writeIcoFromPng;

module.exports = BrandStore;
