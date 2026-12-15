'use strict';

/**
 * 双运行时布局解析（纯函数，不依赖 Electron）。
 *
 * 正式包（外旧内新）：
 *   <root>/锅盖浏览器.exe                外层：Electron 11（Win7/8 也能跑）
 *   <root>/modern-runtime/gg-modern.exe  内层：Electron 45
 *   共享资源仍在 <root>/resources/
 *
 * 开发态：
 *   旧版 node_modules/electron/dist/electron.exe <root>
 *   新版 .cache/electron45/electron45/electron.exe <root>
 *
 * 只允许启动「根目录以内、真实存在、Windows 下必须是 .exe」的可执行文件，
 * 绝不读取环境变量或配置里的任意路径。
 */

const fs = require('fs');
const path = require('path');

const MODERN_DIR = 'modern-runtime';
const LEGACY_RUNTIME_DIR = 'legacy-runtime';
const MODERN_EXE = 'gg-modern.exe';
const LEGACY_EXE = '锅盖浏览器.exe';
const LEGACY_INNER_EXE = 'gg-legacy.exe';

function isInside(root, target, platform) {
  if (!root || !target) return false;
  let r = path.resolve(root);
  let t = path.resolve(target);
  if ((platform || process.platform) === 'win32') {
    r = r.toLowerCase();
    t = t.toLowerCase();
  }
  if (r === t) return false;
  return t.startsWith(r + path.sep);
}

function trustedExecutable(root, file, platform, exists, isFile) {
  if (!file) return false;
  if (!isInside(root, file, platform)) return false;
  if ((platform || process.platform) === 'win32' && !/\.exe$/i.test(file)) return false;
  try {
    if (!exists(file)) return false;
    if (!isFile(file)) return false;
  } catch (err) {
    return false;
  }
  return true;
}

function resolveRuntimeLayout(options) {
  const o = options || {};
  const packaged = !!o.packaged;
  const platform = o.platform || process.platform;
  const exists = typeof o.exists === 'function' ? o.exists : (p) => fs.existsSync(p);
  const isFile =
    typeof o.isFile === 'function'
      ? o.isFile
      : (p) => {
          try {
            return fs.statSync(p).isFile();
          } catch (err) {
            return false;
          }
        };
  const execPath = path.resolve(o.execPath || process.execPath);

  let root;
  if (packaged) {
    const exeDir = path.dirname(execPath);
    const base = path.basename(exeDir).toLowerCase();
    root = base === MODERN_DIR || base === LEGACY_RUNTIME_DIR ? path.dirname(exeDir) : exeDir;
  } else {
    root = path.resolve(o.devRoot || path.join(__dirname, '..'));
  }

  const argsPrefix = packaged ? [] : [root];
  const legacyCands = packaged
    ? [path.join(root, LEGACY_EXE), path.join(root, LEGACY_RUNTIME_DIR, LEGACY_INNER_EXE)]
    : [path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe')];
  const modernCands = packaged
    ? [path.join(root, MODERN_DIR, MODERN_EXE)]
    : [path.join(root, '.cache', 'electron45', 'electron45', 'electron.exe')];

  const pick = (cands, kernel) => {
    for (let i = 0; i < cands.length; i += 1) {
      const exe = cands[i];
      if (trustedExecutable(root, exe, platform, exists, isFile)) {
        return { kernel, exe: path.resolve(exe), argsPrefix: argsPrefix.slice() };
      }
    }
    return null;
  };

  return {
    root,
    packaged,
    legacy: pick(legacyCands, 'legacy'),
    modern: pick(modernCands, 'modern')
  };
}

module.exports = {
  MODERN_DIR,
  LEGACY_RUNTIME_DIR,
  MODERN_EXE,
  LEGACY_EXE,
  LEGACY_INNER_EXE,
  isInside,
  trustedExecutable,
  resolveRuntimeLayout
};
