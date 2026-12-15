'use strict';

/**
 * 打包后校验：确认 win-unpacked 里双运行时与共享资源齐全，
 * 并按运行时的布局规则实际解析一遍路径，最后确认安装版/便携版产物已生成。
 * 由 npm run dist 在 electron-builder 之后、归档脚本之前调用。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const unpacked = path.join(root, 'dist', 'win-unpacked');
const outerExe = path.join(unpacked, '锅盖浏览器.exe');
const modernDir = path.join(unpacked, 'modern-runtime');
const modernExe = path.join(modernDir, 'gg-modern.exe');

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: detail || '' });
  if (ok) console.log('[verify] ok   ' + name);
  else console.error('[verify] FAIL ' + name + (detail ? ' :: ' + detail : ''));
}
function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch (err) {
    return false;
  }
}
function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch (err) {
    return false;
  }
}

function main() {
  check('win-unpacked 已生成', isDir(unpacked), unpacked);
  check('外层旧内核 exe 存在（锅盖浏览器.exe）', isFile(outerExe), outerExe);
  check('内层新版运行时 exe 存在（modern-runtime/gg-modern.exe）', isFile(modernExe), modernExe);
  check(
    '内层引导脚本与 package.json 存在',
    isFile(path.join(modernDir, 'resources', 'app', 'main.js')) &&
      isFile(path.join(modernDir, 'resources', 'app', 'package.json'))
  );
  check(
    '内层残留 default_app.asar 已移除',
    !fs.existsSync(path.join(modernDir, 'resources', 'default_app.asar'))
  );
  const bootMain = isFile(path.join(modernDir, 'resources', 'app', 'main.js'))
    ? fs.readFileSync(path.join(modernDir, 'resources', 'app', 'main.js'), 'utf8')
    : '';
  check(
    '内层引导脚本指向外层 resources/app.asar/src/main.js',
    bootMain.indexOf("'resources', 'app.asar', 'src', 'main.js'") >= 0
  );
  let modernVersion = '';
  try {
    modernVersion = fs.readFileSync(path.join(modernDir, 'version'), 'utf8').trim();
  } catch (err) {
    modernVersion = '';
  }
  check('内层运行时版本为 Electron 45.x', modernVersion.startsWith('45.'), modernVersion || 'missing');

  const shared = path.join(unpacked, 'resources');
  check('共享 app.asar 存在', isFile(path.join(shared, 'app.asar')));
  ['flash', 'ruffle', 'fx-cards', 'demo'].forEach((name) => {
    check('共享资源 resources/' + name + ' 存在', fs.existsSync(path.join(shared, name)));
  });

  const RuntimeLayout = require('../src/runtime-layout');
  const layout = RuntimeLayout.resolveRuntimeLayout({
    packaged: true,
    platform: process.platform,
    execPath: outerExe
  });
  check(
    '运行时布局可解析出旧版与新版两个 exe',
    !!layout.legacy &&
      !!layout.modern &&
      path.resolve(layout.legacy.exe).toLowerCase() === path.resolve(outerExe).toLowerCase() &&
      path.resolve(layout.modern.exe).toLowerCase() === path.resolve(modernExe).toLowerCase(),
    JSON.stringify({
      legacy: layout.legacy && layout.legacy.exe,
      modern: layout.modern && layout.modern.exe
    })
  );

  const distDir = path.join(root, 'dist');
  check(
    'NSIS 安装版产物已生成',
    isFile(path.join(distDir, '锅盖浏览器-安装版-' + pkg.version + '.exe'))
  );
  check(
    '便携版产物已生成',
    isFile(path.join(distDir, '锅盖浏览器-便携版-' + pkg.version + '.exe'))
  );

  const failed = checks.filter((c) => !c.ok);
  console.log('\n[verify] ' + (checks.length - failed.length) + '/' + checks.length + ' passed');
  if (failed.length) process.exit(1);
}

main();
