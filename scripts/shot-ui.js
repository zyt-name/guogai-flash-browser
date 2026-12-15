'use strict';

/**
 * 开发用：单独打开界面并截取设置面板，方便肉眼检查布局。
 * 运行：electron scripts/shot-ui.js
 */
const { app, BrowserWindow, ipcMain, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.cache', process.env.SCROLL ? 'shot-settings-bottom.png' : 'shot-settings.png');

const VALUES = {
  downloadsEnabled: false,
  blockLocalFile: true,
  trustAllCerts: true,
  clearCacheOnExit: false,
  showQuicklinks: true,
  theme: 'light',
  startFx: 'dino',
  kernelMode: 'legacy',
  wsPreviewInterval: '500',
  bgAllowBoth: false,
  stats: { blockedDownloads: 3, blockedNavigations: 2, blockedPermissions: 1 }
};

ipcMain.handle('settings:get', () => ({ values: VALUES, downloadDir: 'C:\\Users\\Administrator\\Downloads' }));
ipcMain.handle('settings:set', (_e, patch) => Object.assign(VALUES, patch));
ipcMain.handle('cache:info', () => ({ size: 12_345_678, human: '11.8 MB' }));
ipcMain.handle('cache:clear', () => ({ freed: 12_345_678, human: '11.8 MB' }));
ipcMain.handle('sites:clear', () => ({ ok: true }));
ipcMain.handle('history:list', () => []);
ipcMain.handle('history:clear', () => ({ removed: 0 }));
ipcMain.handle('app:info', () => ({
  engine: 'Ruffle',
  engineVersion: '0.8.0',
  flashReady: true,
  chrome: '87.0.4280.141',
  electron: '11.5.0',
  userData: 'C:\\Users\\Administrator\\AppData\\Roaming\\锅盖浏览器',
  historyCount: 0
}));
ipcMain.handle('app:demo-page', () => null);
ipcMain.on('view:navigate', () => {});
ipcMain.on('view:action', () => {});
ipcMain.on('history:open', () => {});
ipcMain.on('win:minimize', () => {});
ipcMain.on('win:toggle-maximize', () => {});
ipcMain.on('win:close', () => {});

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    show: true,
    frame: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(ROOT, 'src', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true
    }
  });
  await win.loadFile(path.join(ROOT, 'src', 'ui', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  await win.webContents.executeJavaScript('document.getElementById("btnSettings").click(); true');
  await new Promise((r) => setTimeout(r, 700));
  if (process.env.PAGE) {
    await win.webContents.executeJavaScript(
      'document.getElementById("btnOpenFullSettings").click(); true'
    );
    await new Promise((r) => setTimeout(r, 500));
    if (process.env.SEARCH) {
      await win.webContents.executeJavaScript(
        'var s = document.getElementById("setSearch"); s.value = ' +
          JSON.stringify(process.env.SEARCH) +
          '; s.dispatchEvent(new Event("input", { bubbles: true })); true'
      );
      await new Promise((r) => setTimeout(r, 300));
    } else if (process.env.CAT) {
      await win.webContents.executeJavaScript(
        'window.__openSettingsPage({cat:' + JSON.stringify(process.env.CAT) + '}); true'
      );
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  if (process.env.SCROLL) {
    const sel = process.env.PAGE ? '.set-scroll' : '.sp-body';
    await win.webContents.executeJavaScript(
      'var b = document.querySelector(' + JSON.stringify(sel) + '); b.scrollTop = b.scrollHeight; true'
    );
    await new Promise((r) => setTimeout(r, 500));
  }
  const img = await win.webContents.capturePage();
  const png = img.toPNG();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, png);
  console.log('shot: ' + OUT + ' (' + png.length + ' bytes)');
  void nativeImage;
  app.exit(png.length > 1000 ? 0 : 1);
});
