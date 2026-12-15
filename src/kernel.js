'use strict';

/**
 * 内核能力探测：同一份源码同时跑在旧版 Electron 11.5.0（Chromium 87，支持真 PPAPI Flash）
 * 和新版 Electron 45.x（Chromium 156，无插件支持）时，集中在这里判断。
 */

const os = require('os');

const electronVersion = String(process.versions.electron || '0');
const chromeVersion = String(process.versions.chrome || '0');
const nodeVersion = String(process.versions.node || '0');

const electronMajor = parseInt(electronVersion, 10) || 0;
const chromeMajor = parseInt(chromeVersion, 10) || 0;

// Electron 11 / Chromium 87 是项目里唯一还能挂 PPAPI Flash 的内核
const isLegacyKernel = electronMajor > 0 && electronMajor < 20;
const supportsPPAPI = chromeMajor > 0 && chromeMajor < 88;

// 新版 Electron（23+）只支持 Windows 10 及以上；Win7 / 8 / 8.1 一律锁旧内核。
// os.release()：Win7 = 6.1.x，Win8 = 6.2.x，Win8.1 = 6.3.x，Win10/11 = 10.0.x
function isWindowsLegacyOnly() {
  if (process.platform !== 'win32') return false;
  const parts = String(os.release() || '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  return parts[0] < 10;
}

function actualKernel() {
  return isLegacyKernel ? 'legacy' : 'modern';
}

module.exports = {
  electronVersion,
  chromeVersion,
  nodeVersion,
  electronMajor,
  chromeMajor,
  isLegacyKernel,
  supportsPPAPI,
  isWindowsLegacyOnly,
  actualKernel
};
