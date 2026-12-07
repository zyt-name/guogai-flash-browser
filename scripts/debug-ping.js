'use strict';

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');

const PORT = 45999;
const FLASH = path.join(__dirname, '..', 'resources', 'flash', 'pepflashplayer.dll');
app.commandLine.appendSwitch('ppapi-flash-path', FLASH);
app.commandLine.appendSwitch('ppapi-flash-version', '32.0.0.156');
app.commandLine.appendSwitch('enable-plugins');
app.commandLine.appendSwitch('allow-outdated-plugins');

let pinged = 0;

app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    if (req.url.indexOf('/flash-ok') === 0) {
      pinged += 1;
      console.log('[PING] flash executed, url=' + req.url);
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('flash ok');
      return;
    }
    if (req.url.indexOf('/ping.swf') === 0) {
      res.writeHead(200, { 'Content-Type': 'application/x-shockwave-flash' });
      res.end(fs.readFileSync(path.join(__dirname, '..', '.cache', 'ping.swf')));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><title>flash ping</title></head><body>' +
      '<object type="application/x-shockwave-flash" data="/ping.swf" width="400" height="300">' +
      '<param name="movie" value="/ping.swf"><param name="allowScriptAccess" value="always">' +
      '</object><embed src="/ping.swf" type="application/x-shockwave-flash" width="400" height="300"></body></html>');
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

  const win = new BrowserWindow({ width: 900, height: 700, show: true, webPreferences: { plugins: true } });
  win.webContents.on('plugin-crashed', (_e, n, v) => console.log('[plugin-crashed]', n, v));
  win.webContents.on('will-navigate', (_e, u) => console.log('[navigate]', u));

  await win.loadURL('http://127.0.0.1:' + PORT + '/index.html');
  await new Promise((r) => setTimeout(r, 6000));

  console.log('[RESULT] pinged=' + pinged + ' url=' + win.webContents.getURL());
  server.close();
  app.exit(pinged > 0 ? 0 : 2);
});
