'use strict';

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

// 最小可用 PDF，用于验证 PPAPI 插件进程是否正常
const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 60>>stream
BT /F1 28 Tf 40 150 Td (PPAPI PDF OK) Tj ET
endstream
endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

app.whenReady().then(async () => {
  const file = path.join(__dirname, '..', '.cache', 'probe.pdf');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pdf);

  const win = new BrowserWindow({ width: 700, height: 600, show: true, webPreferences: { plugins: true } });
  win.webContents.on('plugin-crashed', (_e, n, v) => console.log('[plugin-crashed]', n, v));
  await win.loadURL('file://' + file.replace(/\\/g, '/'));
  await new Promise((r) => setTimeout(r, 4000));
  const img = await win.webContents.capturePage();
  const out = path.join(__dirname, '..', '.cache', 'debug-pdf.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('[shot]', out, img.toPNG().length);
  app.exit(0);
});
