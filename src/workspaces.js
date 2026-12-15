'use strict';

const fs = require('fs');
const path = require('path');

// 工作台结构：每个工作台 = 一组页面 + 一个当前页，页面本身只存 URL/标题，
// 真正的登录状态由独立分区（persist:ws-<id>）负责，删工作台时要连带清掉。
const MAX_WORKSPACES = 20;
const MAX_PAGES = 40;

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function text(value, max) {
  return String(value == null ? '' : value).slice(0, max);
}

function validId(value) {
  const id = String(value == null ? '' : value);
  return ID_RE.test(id) ? id : null;
}

function emptyDoc() {
  return { version: 1, enabled: false, activeId: null, workspaces: [] };
}

// 落盘文件可能被手改坏，读的时候统一洗一遍，宁可少几条也不能让界面崩
function sanitize(raw) {
  const out = emptyDoc();
  if (!raw || typeof raw !== 'object') return out;
  out.enabled = !!raw.enabled;

  const seen = new Set();
  const list = Array.isArray(raw.workspaces) ? raw.workspaces.slice(0, MAX_WORKSPACES) : [];
  list.forEach((w) => {
    if (!w || typeof w !== 'object') return;
    const id = validId(w.id);
    if (!id || seen.has(id)) return;
    seen.add(id);

    const ws = {
      id,
      name: text(w.name, 40) || '工作台',
      color: text(w.color, 20),
      mute: !!w.mute,
      activePageId: null,
      pages: []
    };
    const pageIds = new Set();
    const pages = Array.isArray(w.pages) ? w.pages.slice(0, MAX_PAGES) : [];
    pages.forEach((p) => {
      if (!p || typeof p !== 'object') return;
      const pid = validId(p.id);
      if (!pid || pageIds.has(pid)) return;
      pageIds.add(pid);
      ws.pages.push({
        id: pid,
        url: text(p.url, 4000),
        title: text(p.title, 200) || '新标签页',
        favicon: text(p.favicon, 4000)
      });
    });
    const activePage = validId(w.activePageId);
    ws.activePageId = activePage && pageIds.has(activePage)
      ? activePage
      : (ws.pages[0] ? ws.pages[0].id : null);
    out.workspaces.push(ws);
    if (id === raw.activeId) out.activeId = id;
  });

  if (!out.activeId && out.workspaces.length) out.activeId = out.workspaces[0].id;
  return out;
}

class WorkspaceStore {
  constructor(options) {
    const opts = options || {};
    this.file = opts.file;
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
    const dir = path.dirname(this.file);
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err) {
      /* 已存在 */
    }
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
    this.cache = clean;
    return clean;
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

module.exports = WorkspaceStore;
