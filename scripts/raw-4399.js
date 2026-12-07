const { app, BrowserWindow } = require('electron');
const fs = require('fs');
app.commandLine.appendSwitch('disable-gpu');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1100, height: 720, show: true });
  win.webContents.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.141 Safari/537.36');
  win.webContents.session.webRequest.onCompleted((d) => {
    if (/GreenGame|\.swf/i.test(d.url)) console.log('RAW-REQ', d.resourceType, d.statusCode, d.url.slice(0, 100));
  });
  win.loadURL('http://www.4399.com/flash/48399.htm');
  await new Promise((r) => setTimeout(r, 15000));
  const info = await win.webContents.executeJavaScript(`(function(){var f=document.getElementById('flash22');return f?{src:f.getAttribute('src'),w:Math.round(f.getBoundingClientRect().width)}:'none';})()`, false);
  console.log('RAW-FRAME', JSON.stringify(info));
  const img = await win.webContents.capturePage();
  fs.writeFileSync('.cache/raw4399.png', img.toPNG());
  app.exit(0);
});
