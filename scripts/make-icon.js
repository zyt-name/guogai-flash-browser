'use strict';

/**
 * 读取 锅盖浏览器.png，裁掉空白边距、居中压成正方形，
 * 输出 build/icon.png、build/icon.ico 以及界面用的 src/ui/logo.png。
 * 运行：electron scripts/make-icon.js
 */
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, '锅盖浏览器.png');
const SIZE = 512;

function pngToIco(pngs) {
  const count = pngs.length;
  const dir = Buffer.alloc(6);
  dir.writeUInt16LE(0, 0);
  dir.writeUInt16LE(1, 2); // type = icon
  dir.writeUInt16LE(count, 4);

  const entries = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  pngs.forEach((item, i) => {
    const base = i * 16;
    entries[base] = item.size >= 256 ? 0 : item.size;
    entries[base + 1] = item.size >= 256 ? 0 : item.size;
    entries[base + 2] = 0;
    entries[base + 3] = 0;
    entries.writeUInt16LE(1, base + 4); // planes
    entries.writeUInt16LE(32, base + 6); // bpp
    entries.writeUInt32LE(item.data.length, base + 8);
    entries.writeUInt32LE(offset, base + 12);
    offset += item.data.length;
  });

  return Buffer.concat([dir, entries, ...pngs.map((p) => p.data)]);
}

const CROP_SCRIPT = `(function () {
  var img = document.getElementById('src');
  if (!img || !img.complete || !img.naturalWidth) return null;
  var w = img.naturalWidth, h = img.naturalHeight;
  var tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  var tctx = tmp.getContext('2d');
  tctx.drawImage(img, 0, 0);
  var data = tctx.getImageData(0, 0, w, h).data;
  var minX = w, minY = h, maxX = 0, maxY = 0;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null;

  var cw = maxX - minX + 1, ch = maxY - minY + 1;
  var side = Math.max(cw, ch) * 1.08;
  var cx = minX + cw / 2, cy = minY + ch / 2;
  var out = document.createElement('canvas');
  out.width = ${SIZE}; out.height = ${SIZE};
  var ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, cx - side / 2, cy - side / 2, side, side, 0, 0, ${SIZE}, ${SIZE});
  return out.toDataURL('image/png');
})()`;

app.whenReady().then(async () => {
  const base64 = fs.readFileSync(SOURCE).toString('base64');
  const html =
    '<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}</style></head>' +
    '<body><img id="src" src="data:image/png;base64,' +
    base64 +
    '" /></body></html>';

  const win = new BrowserWindow({
    width: 800,
    height: 800,
    show: false,
    webPreferences: { offscreen: false }
  });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

  let dataUrl = null;
  for (let i = 0; i < 40 && !dataUrl; i++) {
    await new Promise((r) => setTimeout(r, 150));
    dataUrl = await win.webContents.executeJavaScript(CROP_SCRIPT, true).catch(() => null);
  }
  if (!dataUrl) {
    console.error('无法读取或裁剪图标源文件：' + SOURCE);
    app.exit(1);
    return;
  }

  const png = nativeImage.createFromDataURL(dataUrl).toPNG();
  const buildDir = path.join(ROOT, 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  fs.writeFileSync(path.join(buildDir, 'icon.png'), png);

  // 多尺寸 ICO（PNG 压缩条目，Windows Vista 以上均支持）
  const pngs = [256, 128, 64, 48, 32, 16].map((size) => {
    const img = nativeImage.createFromBuffer(png).resize({ width: size, height: size, quality: 'best' });
    return { size, data: img.toPNG() };
  });
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), pngToIco(pngs));

  const uiLogo = nativeImage
    .createFromBuffer(png)
    .resize({ width: 256, height: 256, quality: 'best' })
    .toPNG();
  fs.writeFileSync(path.join(ROOT, 'src', 'ui', 'logo.png'), uiLogo);

  console.log(
    'icon.png ' +
      png.length +
      ' bytes / icon.ico ' +
      fs.statSync(path.join(buildDir, 'icon.ico')).size +
      ' bytes / logo.png ' +
      uiLogo.length +
      ' bytes'
  );
  app.exit(0);
});
