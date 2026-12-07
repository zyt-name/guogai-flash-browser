'use strict';

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');

const FLASH = path.join(__dirname, '..', 'resources', 'flash', 'pepflashplayer.dll');
app.commandLine.appendSwitch('ppapi-flash-path', FLASH);
app.commandLine.appendSwitch('ppapi-flash-version', '32.0.0.156');
app.commandLine.appendSwitch('enable-plugins');
app.commandLine.appendSwitch('allow-outdated-plugins');

const demoDir = path.join(__dirname, '..', 'demo');
const page = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>t</title></head><body style="margin:0">
<embed id="e" src="hello.swf" type="application/x-shockwave-flash" width="550" height="400" wmode="window">
<object id="o" type="application/x-shockwave-flash" data="hello.swf" width="300" height="200"><param name="movie" value="hello.swf"></object>
</body></html>`;

app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/hello.swf')) {
      res.writeHead(200, { 'Content-Type': 'application/x-shockwave-flash' });
      res.end(fs.readFileSync(path.join(demoDir, 'hello.swf')));
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(page);
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const url = 'http://127.0.0.1:' + port + '/index.html';

  const win = new BrowserWindow({ width: 1000, height: 800, show: true, webPreferences: { plugins: true, nodeIntegration: false } });
  win.webContents.on('console-message', (_e, level, msg) => console.log('[console]', msg));
  win.webContents.on('plugin-crashed', (_e, name, ver) => console.log('[plugin-crashed]', name, ver));
  win.webContents.on('did-fail-load', (_e, code, desc, u) => console.log('[fail-load]', code, desc, u));

  await win.loadURL(url);
  await new Promise((r) => setTimeout(r, 4000));

  const diag = await win.webContents.executeJavaScript(
    '(function(){var out=[];for(var i=0;i<navigator.plugins.length;i++){out.push(navigator.plugins[i].name+"|"+navigator.plugins[i].filename);}return out;})()'
  );
  console.log('[plugins]', JSON.stringify(diag));

  const img = await win.webContents.capturePage();
  const outFile = path.join(__dirname, '..', '.cache', 'debug-flash.png');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, img.toPNG());
  console.log('[shot]', outFile, img.toPNG().length);
  server.close();
  app.exit(0);
});
