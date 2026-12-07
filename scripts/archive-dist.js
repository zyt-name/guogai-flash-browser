/**
 * 打包后归档：把 dist 根目录下的产物按版本号收进 dist/<version>/。
 * 这样 dist 根目录只留 win-unpacked 与构建日志，历史版本一目了然。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const version = require(path.join(root, 'package.json')).version;

if (!fs.existsSync(dist)) process.exit(0);

const target = path.join(dist, majorMinor(version), version);
const moved = [];
const skipped = [];

// 归档层级按「大版本/小版本」：1.3.1 -> dist/1.3/1.3.1/
function majorMinor(v) {
  const parts = String(v).split('.');
  return parts.length >= 2 ? parts[0] + '.' + parts[1] : String(v);
}

for (const name of fs.readdirSync(dist)) {
  const full = path.join(dist, name);
  if (!fs.statSync(full).isFile()) continue;
  // 只收 锅盖浏览器-*.exe / *.blockmap 这一类产物
  if (!/^锅盖浏览器.*\.(exe|blockmap)$/i.test(name)) continue;
  if (name.indexOf('-' + version + '.') === -1) {
    skipped.push(name);
    continue;
  }
  if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });
  fs.renameSync(full, path.join(target, name));
  moved.push(name);
}

if (moved.length) {
  console.log('[archive] ' + version + ' -> dist/' + majorMinor(version) + '/' + version + '/');
  moved.forEach((n) => console.log('  + ' + n));
}
if (skipped.length) {
  console.log('[archive] 其它版本产物未移动（请确认版本号是否对得上）：');
  skipped.forEach((n) => console.log('  ? ' + n));
}
