'use strict';

const { app, BrowserWindow, protocol } = require('electron');
const fs = require('fs');
const path = require('path');

const RUFFLE_DIR = path.join(__dirname, '..', 'resources', 'ruffle');
const DEMO = 'file://' + path.join(__dirname, '..', 'demo', 'flash-demo.html').replace(/\\/g, '/');

protocol.registerSchemesAsPrivileged([
  { scheme: 'ruffle', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

app.whenReady().then(async () => {
  const http = require('http');
  const demoRoot = path.join(__dirname, '..', 'demo');
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'flash-demo.html';
    const file = path.join(demoRoot, rel);
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('nf');
        return;
      }
      const type = file.endsWith('.swf') ? 'application/x-shockwave-flash' : 'text/html; charset=utf-8';
      res.writeHead(200, { 'Content-Type': type });
      res.end(data);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const DEMO_HTTP = 'http://127.0.0.1:' + srv.address().port + '/flash-demo.html';

  const mime = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' };
  protocol.registerBufferProtocol(
    'ruffle',
    (request, cb) => {
      const u = new URL(request.url);
      const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
      const file = path.join(RUFFLE_DIR, rel);
      console.log('[proto]', request.url, '->', file);
      fs.readFile(file, (err, data) => {
        if (err) {
          console.log('[proto] ERR', err.message);
          cb({ error: -6 });
          return;
        }
        cb({ mimeType: mime[path.extname(file).toLowerCase()] || 'application/octet-stream', data });
      });
    },
    (err) => console.log('[proto] registered, err=' + err)
  );

  const win = new BrowserWindow({ width: 1000, height: 820, show: true });
  win.webContents.on('console-message', (_e, level, msg) => console.log('[console]', msg.slice(0, 300)));
  win.webContents.on('preload-error', (_e, p, err) => console.log('[preload-error]', err.message));

  win.webContents.on('dom-ready', async () => {
    const src = fs.readFileSync(path.join(RUFFLE_DIR, 'ruffle.js'), 'utf8');
    const prelude =
      'window.RufflePlayer = window.RufflePlayer || {};' +
      'window.RufflePlayer.config = {autoplay:"on", unmuteOverlay:"hidden", splashScreen:false, ' +
      'letterbox:"on", scale:"showAll", allowScriptAccess:true, renderer:"canvas", publicPath:"ruffle://assets/"};';
    try {
      await win.webContents.executeJavaScript(prelude + src, false);
      console.log('[inject] ok');
    } catch (err) {
      console.log('[inject] fail', err.message);
    }
  });

  await win.loadURL(DEMO_HTTP);
  await new Promise((r) => setTimeout(r, 6000));

  const diag = await win.webContents.executeJavaScript(`(function(){
    var p = document.querySelector('ruffle-object, ruffle-player, ruffle-embed');
    var sr = p && p.shadowRoot;
    var c = sr && sr.querySelector('canvas');
    return {
      player: p ? p.tagName.toLowerCase() : null,
      shadow: !!sr,
      canvas: c ? { width: c.width, height: c.height } : null,
      text: sr ? (sr.textContent || '').slice(0, 300) : null
    };
  })()`);
  console.log('[diag]', JSON.stringify(diag));

  const dataUrl = await win.webContents.executeJavaScript(`(function(){
    var p = document.querySelector('ruffle-object, ruffle-player, ruffle-embed');
    var c = p && p.shadowRoot && p.shadowRoot.querySelector('canvas');
    return c ? c.toDataURL('image/png') : null;
  })()`);

  if (dataUrl) {
    const { nativeImage } = require('electron');
    const im = nativeImage.createFromDataURL(dataUrl);
    const bmp = im.toBitmap();
    let red = 0;
    for (let i = 0; i < bmp.length; i += 4) {
      if (bmp[i + 2] > 180 && bmp[i + 1] < 90 && bmp[i] < 90) red += 1;
    }
    const file = path.join(__dirname, '..', '.cache', 'debug-ruffle-canvas.png');
    fs.writeFileSync(file, im.toPNG());
    console.log('[canvas] ' + im.getSize().width + 'x' + im.getSize().height + ' redPixels=' + red + ' saved=' + file);
  } else {
    console.log('[canvas] none');
  }

  const img = await win.webContents.capturePage();
  const out = path.join(__dirname, '..', '.cache', 'debug-ruffle.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('[shot]', out, img.toPNG().length);
  app.exit(0);
});
