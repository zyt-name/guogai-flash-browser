/**
 * 数据目录决策 + 从旧位置迁移。
 *
 * 三种情形，优先级从高到低：
 *   1. FLASH_LITE_DATA_DIR 环境变量（自测 / 调试用，指定啥用啥）
 *   2. 便携版：electron-builder 的 portable target 注入 PORTABLE_EXECUTABLE_DIR，
 *      指向「用户双击的那个 exe」所在目录（不是运行时解压的临时目录）。
 *      → 数据放 exe 旁边，整包可以拷走。
 *   3. 其他（安装版 / 开发版）：Electron 默认的 %APPDATA%\锅盖浏览器。
 *
 * 迁移只搬自己的小文件（设置、历史、快捷方式、密码库），不搬 Chromium 的
 * Cache/Code Cache —— 那几百 MB 缓存搬过去没意义，还会让首次启动变慢。
 */
const fs = require('fs');
const path = require('path');

const APP_DIR_NAME = '锅盖浏览器';
const PORTABLE_SUBDIR = '锅盖浏览器数据';
const MIGRATE_FILES = [
  'settings.json',
  'history.json',
  'quicklinks.json',
  'prefs.json',
  'passwords.json',
  'passwords.key'
];

// Chromium 自己的 Profile 文件：两套内核（Chromium 87 / 156）不能共用同一份，
// 否则新版会升级 Cookies / Local Storage 的底层格式，旧版再读就坏了。
const PROFILE_ENTRIES = [
  'Cookies',
  'Cookies-journal',
  'Local Storage',
  'Session Storage',
  'IndexedDB',
  'Cache',
  'Code Cache',
  'GPUCache',
  'Partitions',
  'Network',
  'Preferences',
  'Secure Preferences',
  'TransportSecurity',
  'Origin Bound Certs',
  'QuotaManager',
  'databases',
  'File System',
  'Service Worker',
  'blob_storage',
  'DIPS',
  'SharedStorage',
  'Trust Tokens',
  'Local State'
];

function defaultDataDir(appData) {
  return path.join(appData, APP_DIR_NAME);
}

function profileDirFor(commonDir, kernelName, chromeMajor) {
  const leaf =
    kernelName === 'legacy' ? 'legacy-c87' : 'modern-c' + (parseInt(chromeMajor, 10) || 0);
  return path.join(commonDir, 'profiles', leaf);
}

function profileIsEmpty(dir) {
  try {
    return !fs.existsSync(dir) || fs.readdirSync(dir).length === 0;
  } catch (err) {
    return false;
  }
}

function copyRecursive(src, dst) {
  const st = fs.lstatSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    fs.readdirSync(src).forEach((name) => copyRecursive(path.join(src, name), path.join(dst, name)));
  } else if (st.isFile()) {
    fs.copyFileSync(src, dst);
  }
}

function removeRecursive(p) {
  const st = fs.lstatSync(p);
  if (st.isDirectory()) {
    fs.readdirSync(p).forEach((name) => removeRecursive(path.join(p, name)));
    fs.rmdirSync(p);
  } else {
    fs.unlinkSync(p);
  }
}

/**
 * 老版本把 Chromium Profile 直接放在 commonDir 根下。首次按新结构启动旧内核时，
 * 若目标 profileDir 为空目录，把旧 Profile 条目搬进去（只迁一次，幂等）。
 * 新版内核目录永远不从 commonDir 旧 Profile 迁移，避免把旧数据库升坏。
 */
function migrateLegacyProfile(commonDir, profileDir, entries = PROFILE_ENTRIES) {
  const done = [];
  if (!commonDir || !profileDir) return done;
  if (path.resolve(commonDir) === path.resolve(profileDir)) return done;
  if (!profileIsEmpty(profileDir)) return done;
  if (!fs.existsSync(commonDir)) return done;
  try {
    fs.mkdirSync(profileDir, { recursive: true });
  } catch (err) {
    return done;
  }
  for (const name of entries) {
    const src = path.join(commonDir, name);
    const dst = path.join(profileDir, name);
    if (!fs.existsSync(src) || fs.existsSync(dst)) continue;
    try {
      fs.renameSync(src, dst);
      done.push(name);
    } catch (err) {
      try {
        copyRecursive(src, dst);
        removeRecursive(src);
        done.push(name);
      } catch (err2) {
        /* 单个条目失败不影响其它条目 */
      }
    }
  }
  return done;
}

/**
 * @param {{ appData: string, portableDir?: string, override?: string }} opts
 * @returns {{ dir: string, portable: boolean, overridden: boolean, legacy: string|null }}
 */
function resolveDataDir(opts) {
  const appData = opts.appData;
  const legacy = defaultDataDir(appData);

  if (opts.override) {
    return { dir: path.resolve(opts.override), portable: false, overridden: true, legacy: null };
  }
  if (opts.portableDir) {
    return {
      dir: path.join(path.resolve(opts.portableDir), PORTABLE_SUBDIR),
      portable: true,
      overridden: false,
      legacy
    };
  }
  return { dir: legacy, portable: false, overridden: false, legacy: null };
}

/**
 * 把旧目录里存在、而新目录里没有的小文件拷过去。幂等：反复调用不会覆盖已有数据。
 * @returns {string[]} 实际迁移的文件名
 */
function migrateData(fromDir, toDir, files = MIGRATE_FILES) {
  const done = [];
  if (!fromDir || !toDir) return done;
  if (path.resolve(fromDir) === path.resolve(toDir)) return done;
  if (!fs.existsSync(fromDir)) return done;
  fs.mkdirSync(toDir, { recursive: true });

  for (const name of files) {
    const src = path.join(fromDir, name);
    const dst = path.join(toDir, name);
    if (!fs.existsSync(src) || fs.existsSync(dst)) continue;
    try {
      fs.copyFileSync(src, dst);
      done.push(name);
    } catch (err) {
      /* 单个文件失败不影响其它文件 */
    }
  }
  return done;
}

module.exports = {
  APP_DIR_NAME,
  PORTABLE_SUBDIR,
  MIGRATE_FILES,
  PROFILE_ENTRIES,
  defaultDataDir,
  resolveDataDir,
  migrateData,
  profileDirFor,
  migrateLegacyProfile
};
