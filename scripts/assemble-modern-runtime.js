'use strict';

/**
 * 打包前组装内层新版运行时：
 *   .cache/electron45/electron45/  ->  build/modern-runtime/
 *   - electron.exe 改名为 gg-modern.exe
 *   - resources/default_app.asar 换成 resources/app/{package.json,main.js} 引导脚本
 *   - 引导脚本 require 外层 resources/app.asar/src/main.js，业务代码双内核共用
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const SRC = path.join(root, '.cache', 'electron45', 'electron45');
const OUT = path.join(root, 'build', 'modern-runtime');
const MODERN_EXE = 'gg-modern.exe';
const EXPECTED_MAJOR = '45';

const BOOTSTRAP = `'use strict';

// 内层新版运行时入口：业务代码统一在外层 resources/app.asar，双内核共用同一份 src。
const fs = require('fs');
const path = require('path');

function fail(message) {
  try {
    const electron = require('electron');
    const app = electron.app;
    const dialog = electron.dialog;
    const show = () => dialog.showErrorBox('锅盖浏览器', message);
    if (app.isReady()) show();
    else app.whenReady().then(show);
    setTimeout(() => app.exit(1), 300);
  } catch (err) {
    console.error(message);
    process.exit(1);
  }
}

const root = path.resolve(path.dirname(process.execPath), '..');
const candidates = [
  path.join(root, 'resources', 'app.asar', 'src', 'main.js'),
  path.join(root, 'resources', 'app', 'src', 'main.js')
];
const entry = candidates.find((p) => fs.existsSync(p));
if (!entry) {
  fail('找不到共享业务代码：resources/app.asar/src/main.js');
} else {
  require(entry);
}
`;

function main() {
  if (!fs.existsSync(path.join(SRC, 'electron.exe'))) {
    console.error('[assemble] 找不到 Electron 45 运行时：' + SRC);
    console.error('[assemble] 请先把 Electron 45.7.0 解压到该目录（包含 electron.exe / resources / version）');
    process.exit(1);
  }
  const versionFile = path.join(SRC, 'version');
  const version = fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : '';
  if (!version.startsWith(EXPECTED_MAJOR + '.')) {
    console.error('[assemble] 运行时版本不是 Electron 45.x：' + (version || '未知'));
    process.exit(1);
  }

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.cpSync(SRC, OUT, { recursive: true });

  const exeSrc = path.join(OUT, 'electron.exe');
  const exeDst = path.join(OUT, MODERN_EXE);
  fs.renameSync(exeSrc, exeDst);

  const resDir = path.join(OUT, 'resources');
  fs.rmSync(path.join(resDir, 'default_app.asar'), { force: true });
  const appDir = path.join(resDir, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(
    path.join(appDir, 'package.json'),
    JSON.stringify(
      {
        name: 'gg-modern-bootstrap',
        productName: '锅盖浏览器',
        version: require(path.join(root, 'package.json')).version,
        private: true,
        main: 'main.js'
      },
      null,
      2
    ) + '\n',
    'utf8'
  );
  fs.writeFileSync(path.join(appDir, 'main.js'), BOOTSTRAP, 'utf8');
  fs.writeFileSync(
    path.join(OUT, 'runtime.json'),
    JSON.stringify({ kernel: 'modern', electron: version, executable: MODERN_EXE }, null, 2) + '\n',
    'utf8'
  );

  console.log('[assemble] build/modern-runtime <- Electron ' + version);
  console.log('[assemble]   + ' + MODERN_EXE);
  console.log('[assemble]   + resources/app/main.js (bootstrap -> ../../resources/app.asar/src/main.js)');
}

main();
