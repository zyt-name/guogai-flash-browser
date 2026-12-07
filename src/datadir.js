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

function defaultDataDir(appData) {
  return path.join(appData, APP_DIR_NAME);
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

module.exports = { APP_DIR_NAME, PORTABLE_SUBDIR, MIGRATE_FILES, defaultDataDir, resolveDataDir, migrateData };
