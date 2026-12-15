'use strict';

/**
 * 启动时选哪个运行时（纯函数）。Win7/8 由系统强制兼容版（旧版）且不可切换。
 *
 * 只有两种内核模式：
 *   legacy（兼容版，默认）→ 旧版 Electron 11.5.0（真 PPAPI Flash）
 *   modern（现代版）→ 新版 Electron（Chromium 现代版本 + Ruffle 兜底）
 */

function normalizeKernel(value) {
  return value === 'legacy' || value === 'modern' ? value : '';
}

function decideStartupKernel(options) {
  const o = options || {};
  if (o.osLegacyOnly) return 'legacy';
  const force = normalizeKernel(o.forceKernel);
  if (force) return force;
  return o.mode === 'modern' ? 'modern' : 'legacy';
}

function shouldSwitchRuntime(actual, target) {
  return (
    (actual === 'legacy' || actual === 'modern') &&
    (target === 'legacy' || target === 'modern') &&
    actual !== target
  );
}

module.exports = {
  normalizeKernel,
  decideStartupKernel,
  shouldSwitchRuntime
};
