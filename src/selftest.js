'use strict';

const { app, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');

const OUT_DIR = app.isPackaged
  ? path.join(app.getPath('userData'), 'selftest')
  : path.join(__dirname, '..', '.cache', 'test');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// openssl 只在证书用例里用。打包后从 explorer/干净 PATH 启动时，
// PATH 里通常没有 Git 自带的 openssl，硬编码 'openssl' 会 ENOENT，
// 被记成一条假失败。这里按常见路径逐个探测，全找不到就让用例跳过。
function findOpenssl() {
  const cands = [
    'openssl',
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
    'C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files (x86)\\Git\\mingw64\\bin\\openssl.exe'
  ];
  for (const bin of cands) {
    try {
      require('child_process').execFileSync(bin, ['version'], { stdio: 'ignore', timeout: 8000 });
      return bin;
    } catch (err) {
      /* 试下一个 */
    }
  }
  return null;
}

async function waitFor(desc, fn, timeout = 20000, interval = 150) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeout) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (err) {
      lastErr = err;
    }
    await sleep(interval);
  }
  throw new Error('timeout waiting for ' + desc + (lastErr ? ' [' + lastErr.message + ']' : ''));
}

function startServer() {
  const pages = {
    '/a.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>测试页 A</title></head>' +
      '<body style="font-family:sans-serif;padding:40px"><h1 style="color:#1a73e8">页面 A</h1>' +
      '<p>用于验证历史记录与前进后退。</p><a href="/b.html">前往页面 B</a></body></html>',
    '/b.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>测试页 B</title></head>' +
      '<body style="font-family:sans-serif;padding:40px"><h1 style="color:#188038">页面 B</h1>' +
      '<p>第二个测试页面。</p><a href="/a.html">返回页面 A</a></body></html>',
    '/frame.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>iframe 测试</title></head>' +
      '<body style="margin:0"><iframe id="f" src="/a.html" style="width:640px;height:420px;border:0"></iframe></body></html>',
    '/opener.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>登录父页</title></head>' +
      '<body style="font-family:sans-serif;padding:40px"><h1>父页</h1>' +
      '<button id="open" style="padding:8px 16px">打开登录弹窗</button><script>' +
      'window.addEventListener("message",function(e){document.title="GOT:"+e.data;});' +
      'document.getElementById("open").onclick=function(){window.open("/popup.html","qqlogin","width=520,height=420");};' +
      '</script></body></html>',
    '/popup.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>登录弹窗</title></head>' +
      '<body style="font-family:sans-serif;padding:24px"><h1>弹窗</h1><script>' +
      'setTimeout(function(){try{if(window.opener){window.opener.postMessage("code=abc","*");document.title="POSTED";}else{document.title="NOOPENER";}}catch(e){document.title="ERR:"+e.message;}' +
      'setTimeout(function(){window.close();},800);},700);</script></body></html>',
    // 4399 首页顶部搜索的等价结构：同样的 input#smart_input + action 指向 search.php，
    // 站点自己的 onsubmit 返回 false（现实中某些路径就是这么把关键词弄丢的）。
    '/search-4399.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>4399 搜索测试</title></head>' +
      '<body style="font-family:sans-serif;padding:40px;margin:0">' +
      '<form method="get" action="/search.php" onsubmit="return checksearch(this)">' +
      '<input autocomplete="off" name="k" value="搜索小游戏" id="smart_input" style="padding:6px">' +
      '<input type="submit" value="搜索" class="s_btn" style="padding:6px 12px">' +
      '</form><script>' +
      'function checksearch(obj){' +
      'if(obj.k.value==""||obj.k.value=="搜索小游戏"){document.title="BLOCKED-EMPTY";obj.k.focus();return false;}' +
      'if(obj.k.value.length<2){document.title="BLOCKED-SHORT";obj.k.focus();return false;}' +
      'document.title="SITE-SUBMIT";return false;}' +
      '</script></body></html>',
    '/search.php':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>搜索结果</title></head>' +
      '<body style="font-family:sans-serif;padding:40px"><h1 id="q">search result</h1></body></html>',
    '/login.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>登录测试</title></head>' +
      '<body style="font-family:sans-serif;padding:40px"><h1>登录</h1>' +
      '<form method="get" action="/a.html">' +
      '<input name="u" type="text" placeholder="账号" style="display:block;margin:8px 0;padding:6px">' +
      '<input name="p" type="password" placeholder="密码" style="display:block;margin:8px 0;padding:6px">' +
      '<button type="submit">登录</button></form></body></html>',
    // 混合模式探测：DOM 里出现 shockwave-flash 的 embed，但没有 .swf URL / 响应
    '/probe-dom.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Flash DOM 探针</title></head>' +
      '<body style="font-family:sans-serif;padding:40px"><h1>DOM 探针</h1>' +
      '<embed type="application/x-shockwave-flash" src="/noop.txt" width="16" height="16"></body></html>',
    // 混合模式探测：页面脚本请求 .swf 资源，走网络层信号
    '/probe-net.html':
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Flash 网络探针</title></head>' +
      '<body style="font-family:sans-serif;padding:40px"><h1>网络探针</h1><script>' +
      'fetch("/probe.swf").catch(function(){});</script></body></html>'
  };
  const attachments = {
    '/dl.txt': { name: 'blocked-test.txt', type: 'text/plain', body: 'download test' },
    '/dl.exe': { name: 'blocked-test.exe', type: 'application/octet-stream', body: 'MZ fake exe' },
    '/probe.swf': {
      name: 'probe.swf',
      type: 'application/x-shockwave-flash',
      body: 'FWS fake swf payload',
      inline: true
    }
  };
  const server = http.createServer((req, res) => {
    const key = req.url.split('?')[0];
    if (attachments[key]) {
      const f = attachments[key];
      const headers = {
        'Content-Type': f.type,
        'Content-Length': Buffer.byteLength(f.body)
      };
      if (!f.inline) headers['Content-Disposition'] = 'attachment; filename="' + f.name + '"';
      res.writeHead(200, headers);
      res.end(f.body);
      return;
    }
    const body = pages[key];
    if (body) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(body);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function run(ctl) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : ''));
    // 增量落盘：某些环境（便携版、无控制台）stdout 抓不到，卡住时
    // report.json 也不会生成。progress.json 每次都写，能定位到最后一项。
    try {
      fs.writeFileSync(
        path.join(OUT_DIR, 'progress.json'),
        JSON.stringify(
          { time: new Date().toISOString(), count: results.length, last: name, ok, detail: detail || '', results },
          null,
          2
        ),
        'utf8'
      );
    } catch (err) {
      /* 落盘失败不影响测试 */
    }
  };

  const win = await waitFor('main window', () => {
    const w = ctl.getWindow();
    return w && !w.isDestroyed() ? w : null;
  });
  await waitFor('webview attached', () => ctl.getView() && !ctl.getView().isDestroyed());
  await waitFor('host ui ready', () =>
    win.webContents.executeJavaScript('document.readyState === "complete" && !!document.getElementById("addressInput")')
  );

  const view = ctl.getView();
  // 自测要断言「粒子在跑」，窗口一旦被遮挡 / 息屏，rAF 会被系统降频甚至停掉，
  // 断言就变成看运气。这里只对本进程的宿主窗口关掉后台节流，不影响正常使用。
  try {
    win.webContents.setBackgroundThrottling(false);
    win.show();
    win.focus();
  } catch (err) {
    /* 老版本没有这个接口就算了 */
  }
  const js = (code) => win.webContents.executeJavaScript(code);
  const vjs = (code) => view.executeJavaScript(code, false);

  const shot = async (name) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT_DIR, name + '.png'), img.toPNG());
  };
  const shotView = async (name) => {
    try {
      const img = await view.capturePage();
      fs.writeFileSync(path.join(OUT_DIR, name + '.png'), img.toPNG());
      return img;
    } catch (err) {
      console.log('view capture failed: ' + err.message);
      return null;
    }
  };

  const countRedPixels = (img) => {
    if (!img) return { red: 0, size: null };
    const size = img.getSize();
    const bmp = img.toBitmap();
    let red = 0;
    for (let i = 0; i < bmp.length; i += 4) {
      const b = bmp[i];
      const g = bmp[i + 1];
      const r = bmp[i + 2];
      if (r > 180 && g < 90 && b < 90) red += 1;
    }
    return { red, size };
  };

  await sleep(900);
  await shot('01-startpage');
  record('起始页渲染', true, '01-startpage.png');

  const engine = ctl.flashInfo ? ctl.flashInfo() : { kind: 'ruffle', version: ctl.ruffleVersion, file: null };
  if (engine.kind === 'flash') {
    const exists = !!(engine.file && fs.existsSync(engine.file));
    record('内置 Flash 插件文件', exists, 'Flash ' + engine.version + ' / ' + engine.file);
  } else {
    const ruffleDir = app.isPackaged
      ? path.join(process.resourcesPath, 'ruffle')
      : path.join(__dirname, '..', 'resources', 'ruffle');
    const ruffleFiles = fs.readdirSync(ruffleDir).filter((f) => f.endsWith('.wasm'));
    record('内置 Ruffle 引擎文件', ruffleFiles.length > 0, 'ruffle ' + engine.version + ' / ' + ruffleFiles.join(', '));
  }

  const { server, port } = await startServer();
  record('本地测试服务器', true, 'http://127.0.0.1:' + port);

  try {
    /* ---------- 1. 地址栏输入网址 ---------- */
    const urlA = 'http://127.0.0.1:' + port + '/a.html';
    await js(
      '(function(){var i=document.getElementById("addressInput");i.focus();i.value=' +
        JSON.stringify(urlA) +
        ';i.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));return true;})()'
    );
    await waitFor('page A loaded', () => /\/a\.html$/.test(view.getURL()), 20000);
    await waitFor('page A settled', () => !view.isLoading());
    record('地址栏输入网址访问', true, view.getURL());

    await waitFor('history entry A', () => ctl.getStore().list().some((e) => e.url.indexOf('/a.html') >= 0));
    record('历史记录自动保存', true, ctl.getStore().file);

    const tabTitle = await js('document.getElementById("tabTitle").textContent');
    record('标签标题同步', /测试页 A/.test(tabTitle), tabTitle);

    const addrValue = await js('document.getElementById("addressInput").value');
    record('地址栏回显当前网址', addrValue === urlA, addrValue);

    /* ---------- 2. 第二个页面 + 前进后退 ---------- */
    const urlB = 'http://127.0.0.1:' + port + '/b.html';
    await js(
      '(function(){var i=document.getElementById("addressInput");i.value=' +
        JSON.stringify(urlB) +
        ';i.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));return true;})()'
    );
    await waitFor('page B loaded', () => /\/b\.html$/.test(view.getURL()), 20000);
    await waitFor('page B settled', () => !view.isLoading());

    await sleep(300);
    const backEnabled = await js('!document.getElementById("btnBack").disabled');
    record('后退按钮可用', backEnabled === true, String(backEnabled));

    await js('document.getElementById("btnBack").click(); true');
    await waitFor('back to A', () => /\/a\.html$/.test(view.getURL()), 15000);
    record('后退功能', true, view.getURL());

    await js('document.getElementById("btnForward").click(); true');
    await waitFor('forward to B', () => /\/b\.html$/.test(view.getURL()), 15000);
    record('前进功能', true, view.getURL());

    /* ---------- 3. 历史面板 ---------- */
    await js('document.getElementById("btnHistory").click(); true');
    await waitFor('history panel open', () => js('!document.getElementById("historyPanel").classList.contains("hidden")'));
    await sleep(500);
    const rows = await js('document.querySelectorAll("#hpList .hp-item").length');
    record('历史面板列出记录', rows >= 2, rows + ' 条');
    await shot('02-history-panel');

    await js('document.querySelector("#hpList .hp-del").click(); true');
    await sleep(500);
    const rowsAfterDelete = await js('document.querySelectorAll("#hpList .hp-item").length');
    record('删除单条历史', rowsAfterDelete === rows - 1, rows + ' -> ' + rowsAfterDelete);

    /* ---------- 4. 安全：window.open 不弹系统窗口，改为新标签页 ---------- */
    await js('document.getElementById("hpClose").click(); true');
    const keepUrl = view.getURL();
    const tabsBefore = await js('document.querySelectorAll("#tabstrip .tab").length');
    await vjs('window.open("/a.html","_blank"); true').catch(() => {});
    await sleep(1600);
    const tabsAfter = await js('document.querySelectorAll("#tabstrip .tab").length');
    const popupUrl = ctl.getView() ? ctl.getView().getURL() : '';
    record(
      '弹窗改为新标签页打开',
      tabsAfter === tabsBefore + 1 && /\/a\.html$/.test(popupUrl),
      tabsBefore + ' -> ' + tabsAfter + ' / ' + popupUrl
    );

    // 切回第一个标签，并关掉刚开出来的那个
    await js(
      'document.querySelectorAll("#tabstrip .tab")[0].dispatchEvent(new MouseEvent("mousedown",{bubbles:true,button:0})); true'
    );
    await sleep(900);
    record('原标签页没有被顶掉', view.getURL() === keepUrl, view.getURL());

    const popupId = await js('document.querySelectorAll("#tabstrip .tab")[1].dataset.id');

    // 拖动换位：把第二个标签拖到最前面
    const dragOrder = await js(`(function(){
      var tabs = Array.prototype.slice.call(document.querySelectorAll('#tabstrip .tab'));
      if (tabs.length < 2) return null;
      var dt = new DataTransfer();
      var before = tabs.map(function(t){return t.dataset.id;});
      var moving = tabs[1];
      moving.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      var first = tabs[0].getBoundingClientRect();
      document.getElementById('tabstrip').dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt, clientX: first.left + 2 }));
      moving.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      var after = Array.prototype.map.call(document.querySelectorAll('#tabstrip .tab'), function(t){return t.dataset.id;});
      return { before: before, after: after };
    })()`);
    record(
      '标签可拖动换位',
      !!dragOrder && dragOrder.before[0] !== dragOrder.after[0] && dragOrder.after[0] === dragOrder.before[1],
      JSON.stringify(dragOrder)
    );

    await js(
      `(function(){ var el = document.querySelector('#tabstrip .tab[data-id="${popupId}"] .tab-close'); if (el) el.click(); return true; })()`
    );
    await sleep(700);

    /* ---------- 5. 安全：危险协议被拒绝 ---------- */
    const beforeUrl = view.getURL();
    await js('window.browserAPI.navigate("ms-msdt:/id"); true');
    await sleep(800);
    record('拦截危险协议', view.getURL() === beforeUrl, 'url 未变化');

    /* ---------- 6. 内置 Flash 引擎真正渲染 SWF ---------- */
    const demo = path.join(ctl.demoDir(), 'flash-demo.html').replace(/\\/g, '/');
    ctl.navigate('file://' + demo);
    await waitFor('demo loaded', () => /flash-demo\.html$/.test(view.getURL()), 20000);
    await waitFor('demo settled', () => !view.isLoading());

    const diag = await waitFor(
      'flash engine ready',
      () => vjs('window.__flashDiag && window.__flashDiag.engine !== "none" ? window.__flashDiag : null'),
      25000
    ).catch(() => null);
    record('Flash 引擎接管页面', !!(diag && diag.engine), diag ? JSON.stringify(diag) : 'timeout');

    await sleep(1500);
    const guest = await shotView('04-flash-guest');

    if (engine.kind === 'flash') {
      // 真插件自己绘制，取不到 canvas，改用整屏像素：SWF 是纯红底，红色像素够多即视为已绘制
      const reds = countRedPixels(guest);
      record(
        'SWF 内容已绘制（插件进程）',
        reds.red > 8000,
        '红色像素 ' + reds.red + ' / 画面 ' + JSON.stringify(reds.size)
      );
      record(
        '站点可探测到 Flash 插件',
        !!(diag && diag.plugin && /shockwave/i.test(diag.plugin.name || '')),
        diag && diag.plugin ? diag.plugin.description : '未探测到'
      );
    } else {
      // 从 Ruffle 的 canvas 里取像素，确认 SWF 真的被绘制出来了
      const pixel = await vjs(`(function(){
        var p = document.querySelector('ruffle-object, ruffle-player, ruffle-embed');
        var c = p && p.shadowRoot && p.shadowRoot.querySelector('canvas');
        if (!c) return null;
        try {
          var ctx = c.getContext('2d');
          var d = ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
          return { r: d[0], g: d[1], b: d[2], w: c.width, h: c.height };
        } catch (e) { return { error: e.message }; }
      })()`).catch(() => null);

      const painted =
        pixel && !pixel.error && Math.abs(pixel.r - 0xd9) < 24 && Math.abs(pixel.g - 0x30) < 24 && Math.abs(pixel.b - 0x25) < 24;
      record('SWF 内容已绘制到画布', !!painted, pixel ? JSON.stringify(pixel) : 'no canvas');
    }
    void guest;

    await shot('03-flash-demo');

    /* ---------- 7. 清除历史 ---------- */
    const countBefore = ctl.getStore().list().length;
    await js('document.getElementById("btnSettings").click(); true');
    await sleep(250);
    await js('document.getElementById("btnOpenFullSettings").click(); true');
    await waitFor('settings page open for history', () =>
      js('!document.getElementById("settingsPage").classList.contains("hidden")')
    );
    await js('document.getElementById("btnClearHistory2").click(); true');
    await waitFor('confirm dialog', () => js('!document.getElementById("modalMask").classList.contains("hidden")'));
    await shot('05-clear-confirm');
    await js('document.getElementById("modalConfirm").click(); true');
    await waitFor('history cleared', () => ctl.getStore().list().length === 0, 10000);
    record('清除全部历史记录', countBefore > 0, '清除前 ' + countBefore + ' 条，清除后 0 条');
    await sleep(300);
    await js('document.getElementById("setPageClose").click(); true');

    await sleep(400);
    await js('document.getElementById("btnHistory").click(); true');
    await sleep(700);
    const emptyText = await js(
      'document.querySelector("#hpList .hp-empty") ? document.querySelector("#hpList .hp-empty").textContent.trim() : ""'
    );
    record('清除后面板为空', /还没有历史记录|没有匹配/.test(emptyText), emptyText.replace(/\s+/g, ' '));
    await shot('06-history-empty');

    const raw = fs.readFileSync(ctl.getStore().file, 'utf8');
    const parsed = JSON.parse(raw);
    record('历史文件已落盘', Array.isArray(parsed.entries) && parsed.entries.length === 0, ctl.getStore().file);

    /* ---------- 8. 窗口控制 ---------- */
    await js('document.getElementById("hpClose").click(); true');
    win.maximize();
    await sleep(900);
    record('窗口最大化', win.isMaximized() === true, String(win.isMaximized()));
    await shot('07-maximized');
    win.unmaximize();
    await sleep(600);
    record('窗口还原', !win.isMaximized(), String(win.isMaximized()));

    /* ---------- 9. 回到起始页 ---------- */
    await js('document.getElementById("btnHome").click(); true');
    await waitFor('back to start page', () => js('!document.getElementById("startPage").classList.contains("hidden")'));
    await sleep(400);
    await shot('08-startpage-again');
    record('主页/起始页', true, 'ok');

    /* ---------- 10. 历史持久化 ---------- */
    // 写入是攒 500ms 合并落盘的（避免每次导航同步重写 JSON），所以先等一拍；
    // 再显式 flush 一次，等价于「退出前把没写的补上」那条路径。
    ctl.getStore().add('http://127.0.0.1:' + port + '/a.html', '测试页 A');
    await sleep(700);
    ctl.getStore().flush();
    const reloaded = new (require('../src/store'))(ctl.getStore().file);
    record('历史持久化到磁盘', reloaded.list().length === 1, '重新读取到 ' + reloaded.list().length + ' 条');
    ctl.getStore().clear();

    /* ---------- 11. 设置面板：快速设置 + 类 Edge 整页设置 / 搜索 ---------- */
    await js('document.getElementById("btnSettings").click(); true');
    await waitFor('settings panel open', () =>
      js('!document.getElementById("settingsPanel").classList.contains("hidden")')
    );
    await sleep(600);
    const dlChecked = await js('document.getElementById("setDownloads").checked');
    const panelState = await js(`(function(){
      var fxMode = window.__startFxState ? window.__startFxState().mode : '';
      var cardsRow = document.getElementById('fxCardsRow');
      var qCards = document.getElementById('qsCardsRow');
      var rate = document.querySelector('#setWsRate .sp-seg-btn.active');
      var ui = window.__settingsUi();
      return {
        restored: !!document.getElementById('setBlockLocalFile') &&
          !!document.getElementById('setClearOnExit') &&
          !!document.getElementById('setWsRate') &&
          !!document.getElementById('setBgBoth') &&
          !!document.getElementById('aboutKernel'),
        blockChecked: document.getElementById('setBlockLocalFile').checked,
        clearChecked: document.getElementById('setClearOnExit').checked,
        bgBothChecked: document.getElementById('setBgBoth').checked,
        rateActive: rate ? rate.dataset.rate : '',
        rateBtns: document.querySelectorAll('#setWsRate .sp-seg-btn').length,
        kept: !!document.getElementById('setDownloads') &&
          !!document.getElementById('setTrustCerts') &&
          !!document.getElementById('setQuicklinks') &&
          !!document.getElementById('setKernelMode'),
        cardsHidden: !!cardsRow && cardsRow.classList.contains('hidden'),
        qCardsHidden: !!qCards && qCards.classList.contains('hidden'),
        fxMode: fxMode,
        quick: ui.quick,
        quickOpen: ui.quickOpen,
        qSearch: !!document.getElementById('qsSearchBtn'),
        qFull: !!document.getElementById('btnOpenFullSettings') && !!document.getElementById('qsOpenFull2'),
        qBg: !!document.getElementById('qsBgOpen'),
        qCards: !!document.getElementById('qsFxCardsOpen'),
        kernelSame: ui.quick.kernel === (window.__kernelState().active || '')
      };
    })()`);
    record('设置面板可打开', true, '快速设置浮层已渲染');
    record('下载功能默认关闭', dlChecked === false, 'checked=' + dlChecked);
    record(
      '原先去掉的选项全部恢复，默认值正确（禁止本机文件/退出清缓存/刷新频率/同时显示/内核模式）',
      !!panelState &&
        panelState.restored === true &&
        panelState.blockChecked === true &&
        panelState.clearChecked === false &&
        panelState.bgBothChecked === false &&
        panelState.rateActive === '500' &&
        panelState.rateBtns === 4 &&
        panelState.kept === true,
      JSON.stringify(panelState)
    );
    record(
      '快速设置只放常用项：主题/粒子/留影卡片入口/背景/快捷方式/内核模式/搜索与全部设置入口',
      !!panelState &&
        panelState.quickOpen === true &&
        panelState.qSearch === true &&
        panelState.qFull === true &&
        panelState.qBg === true &&
        panelState.qCards === true &&
        !!panelState.quick.theme &&
        panelState.quick.fx === (panelState.fxMode || '') &&
        panelState.quick.quicklinks === true &&
        !!panelState.quick.kernel &&
        panelState.kernelSame === true &&
        panelState.quick.cardsRowHidden === (panelState.fxMode !== 'cards') &&
        panelState.cardsHidden === (panelState.fxMode !== 'cards') &&
        panelState.qCardsHidden === (panelState.fxMode !== 'cards'),
      JSON.stringify({
        quick: panelState && panelState.quick,
        fxMode: panelState && panelState.fxMode,
        kernelSame: panelState && panelState.kernelSame
      })
    );
    await shot('09-settings');

    // 打开整页设置
    await js('document.getElementById("btnOpenFullSettings").click(); true');
    await waitFor('settings page open', () =>
      js('!document.getElementById("settingsPage").classList.contains("hidden")')
    );
    await sleep(500);
    const pageOpen = await js('window.__settingsUi()');
    record(
      '点击「全部设置」打开类 Edge 整页设置：左侧 9 个分类，默认只显示外观，快速设置同时收起',
      !!pageOpen &&
        pageOpen.pageOpen === true &&
        pageOpen.quickOpen === false &&
        pageOpen.navCount === 9 &&
        pageOpen.totalCats === 9 &&
        pageOpen.cat === 'appearance' &&
        pageOpen.activeNav === 'appearance' &&
        pageOpen.visibleCats.length === 1 &&
        pageOpen.visibleCats[0] === 'appearance',
      JSON.stringify({
        nav: pageOpen && pageOpen.navCount,
        cat: pageOpen && pageOpen.cat,
        cats: pageOpen && pageOpen.visibleCats,
        quick: pageOpen && pageOpen.quickOpen
      })
    );
    await shot('09b-settings-page');

    // 左侧切换分类 + 分类之间有独立标题/卡片和间距隔开
    const navSwitch = await js(`(function(){
      document.querySelector('.set-nav-item[data-cat="kernel"]').click();
      var k = window.__settingsUi();
      var card = document.querySelector('.set-cat[data-cat="kernel"] .set-card');
      var cardStyle = getComputedStyle(card);
      var headingGap = getComputedStyle(document.querySelector('.set-cat[data-cat="kernel"]')).marginBottom;
      document.querySelector('.set-nav-item[data-cat="security"]').click();
      var s = window.__settingsUi();
      return {k:k, s:s, cardBg:cardStyle.backgroundColor, cardRadius:cardStyle.borderRadius, catGap:parseFloat(headingGap)};
    })()`);
    record(
      '左侧分类可切换，不同功能大类用标题 + 卡片和间距隔开',
      !!navSwitch &&
        navSwitch.k.visibleCats.length === 1 &&
        navSwitch.k.visibleCats[0] === 'kernel' &&
        navSwitch.k.activeNav === 'kernel' &&
        navSwitch.s.visibleCats.length === 1 &&
        navSwitch.s.visibleCats[0] === 'security' &&
        navSwitch.s.activeNav === 'security' &&
        navSwitch.cardBg !== 'rgba(0, 0, 0, 0)' &&
        parseFloat(navSwitch.cardRadius) > 0 &&
        navSwitch.catGap >= 20,
      JSON.stringify(navSwitch)
    );

    // 全局搜索：跨分类匹配 + 空结果 + 清除恢复
    const searchRes = await js(`(function(){
      var input = document.getElementById('setSearch');
      input.value = '缓存';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      var hit = window.__settingsUi();
      input.value = '不存在的设置xyz';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      var none = window.__settingsUi();
      document.getElementById('setSearchClear').click();
      var restored = window.__settingsUi();
      return {hit:hit, none:none, restored:restored};
    })()`);
    record(
      '设置搜索可跨分类过滤（例如「缓存」同时命中安全与数据），显示命中统计',
      !!searchRes &&
        searchRes.hit.visibleCats.indexOf('security') >= 0 &&
        searchRes.hit.visibleCats.indexOf('data') >= 0 &&
        searchRes.hit.visibleCats.length >= 2 &&
        searchRes.hit.visibleRows >= 2 &&
        /找到/.test(searchRes.hit.info || '') &&
        searchRes.hit.activeNav === '',
      JSON.stringify({ cats: searchRes.hit.visibleCats, rows: searchRes.hit.visibleRows, info: searchRes.hit.info })
    );
    record(
      '搜索无结果时显示空状态，清除搜索后恢复当前分类',
      !!searchRes &&
        searchRes.none.empty === true &&
        searchRes.none.visibleCats.length === 0 &&
        /没有找到/.test(searchRes.none.info || '') &&
        searchRes.restored.query === '' &&
        searchRes.restored.empty === false &&
        searchRes.restored.visibleCats.length === 1 &&
        searchRes.restored.visibleCats[0] === 'security' &&
        searchRes.restored.activeNav === 'security',
      JSON.stringify({ none: searchRes.none.info, empty: searchRes.none.empty, restored: searchRes.restored.visibleCats })
    );
    await shot('09c-settings-search');

    // 从快速设置点「搜索设置」直接打开整页并聚焦搜索框
    await js('document.getElementById("setPageClose").click(); true');
    await sleep(200);
    await js('document.getElementById("btnSettings").click(); true');
    await sleep(200);
    await js('document.getElementById("qsSearchBtn").click(); true');
    await sleep(350);
    const qsSearchOpen = await js(`(function(){
      var ui = window.__settingsUi();
      return {
        pageOpen: ui.pageOpen,
        quickOpen: ui.quickOpen,
        focused: document.activeElement && document.activeElement.id
      };
    })()`);
    record(
      '快速设置里的「搜索设置」打开整页设置并聚焦搜索框',
      !!qsSearchOpen &&
        qsSearchOpen.pageOpen === true &&
        qsSearchOpen.quickOpen === false &&
        qsSearchOpen.focused === 'setSearch',
      JSON.stringify(qsSearchOpen)
    );

    // 恢复的选项可在 UI 中修改并落盘，再还原
    await js('document.getElementById("setClearOnExit").click(); true');
    await waitFor('clearCacheOnExit saved', () => ctl.getSettings().get('clearCacheOnExit') === true, 5000);
    const clearOn = ctl.getSettings().get('clearCacheOnExit');
    await js('document.getElementById("setClearOnExit").click(); true');
    await waitFor('clearCacheOnExit restored', () => ctl.getSettings().get('clearCacheOnExit') === false, 5000);
    await js('document.getElementById("setBlockLocalFile").click(); true');
    await waitFor('blockLocalFile saved', () => ctl.getSettings().get('blockLocalFile') === false, 5000);
    const blockOff = ctl.getSettings().get('blockLocalFile');
    await js('document.getElementById("setBlockLocalFile").click(); true');
    await waitFor('blockLocalFile restored', () => ctl.getSettings().get('blockLocalFile') === true, 5000);
    await js('document.querySelector(\'#setWsRate .sp-seg-btn[data-rate="1000"]\').click(); true');
    await waitFor('wsPreviewInterval saved', () => ctl.getSettings().get('wsPreviewInterval') === '1000', 5000);
    const rateSaved = ctl.getSettings().get('wsPreviewInterval');
    await js('document.querySelector(\'#setWsRate .sp-seg-btn[data-rate="500"]\').click(); true');
    await waitFor('wsPreviewInterval restored', () => ctl.getSettings().get('wsPreviewInterval') === '500', 5000);
    record(
      '恢复的选项（退出清缓存/禁止本机文件/缩略图刷新频率）可在 UI 修改并持久化',
      clearOn === true &&
        blockOff === false &&
        rateSaved === '1000' &&
        ctl.getSettings().get('clearCacheOnExit') === false &&
        ctl.getSettings().get('blockLocalFile') === true &&
        ctl.getSettings().get('wsPreviewInterval') === '500',
      JSON.stringify({ clearOn, blockOff, rateSaved })
    );

    // 快捷方式开关在快速设置与整页设置同步
    const quickSync = await js(`(async function(){
      var api = window.browserAPI;
      await api.settings.set({showQuicklinks: false});
      await new Promise(function(r){setTimeout(r, 250);});
      var off = {
        q: document.getElementById('qsQuicklinks').checked,
        f: document.getElementById('setQuicklinks').checked,
        hidden: document.getElementById('startPage').classList.contains('no-quicklinks')
      };
      await api.settings.set({showQuicklinks: true});
      await new Promise(function(r){setTimeout(r, 250);});
      var on = {
        q: document.getElementById('qsQuicklinks').checked,
        f: document.getElementById('setQuicklinks').checked,
        hidden: document.getElementById('startPage').classList.contains('no-quicklinks')
      };
      return {off:off, on:on};
    })()`);
    record(
      '快速设置与整页设置的开关保持同步（显示快捷方式）',
      !!quickSync &&
        quickSync.off.q === false &&
        quickSync.off.f === false &&
        quickSync.off.hidden === true &&
        quickSync.on.q === true &&
        quickSync.on.f === true &&
        quickSync.on.hidden === false,
      JSON.stringify(quickSync)
    );
    await js('document.getElementById("setPageClose").click(); true');
    await sleep(200);

    /* ---------- 11.5 快捷方式 / 密码 / 变速 ---------- */
    const quickRes = await js(`(async () => {
      await window.browserAPI.quick.add({ name: '自测站', url: 'www.example.com' });
      const list = await window.browserAPI.quick.list();
      const first = list[0] || {};
      const del = await window.browserAPI.quick.remove(first.id);
      return { url: first.url || '', name: first.name || '', left: del.list ? del.list.length : -1 };
    })()`);
    record(
      '首页快捷方式可增删',
      !!quickRes && /example\.com/.test(quickRes.url || '') && quickRes.left === 0,
      JSON.stringify(quickRes)
    );

    const pwdSaved = await js(`window.browserAPI.pwd.save({ origin: 'https://example.com', username: 'selftest', password: 'p@ss-自测' })`);
    const pwdFile = path.join(ctl.getCommonDir(), 'passwords.json');
    const pwdRaw = fs.existsSync(pwdFile) ? fs.readFileSync(pwdFile, 'utf8') : '';
    record('密码以密文落盘', pwdRaw.length > 50 && pwdRaw.indexOf('p@ss-自测') < 0, pwdRaw.length + ' bytes');

    const pwdRes = await js(`(async () => {
      const list = await window.browserAPI.pwd.list();
      const id = list[0] && list[0].id;
      const secret = id ? await window.browserAPI.pwd.reveal(id) : null;
      if (id) await window.browserAPI.pwd.remove(id);
      return { count: list.length, secret, host: list[0] && list[0].host, after: (await window.browserAPI.pwd.list()).length };
    })()`);
    record(
      '保存的密码可解密查看',
      !!pwdRes && pwdRes.secret === 'p@ss-自测' && pwdRes.after === 0,
      JSON.stringify(pwdRes) + ' saved=' + JSON.stringify(pwdSaved)
    );

    /* 真实登录表单提交 → 界面弹保存提示 → 确认后落库 */
    ctl.navigate('http://127.0.0.1:' + port + '/login.html');
    await waitFor('login page', () => /login\.html$/.test(view.getURL()), 20000);
    await waitFor('login settled', () => !view.isLoading());
    await sleep(700);
    await vjs(`(function(){
      var u = document.querySelector('input[name=u]');
      var p = document.querySelector('input[name=p]');
      if (!u || !p) return false;
      u.value = 'selftest2';
      p.value = 'pass2';
      var f = document.querySelector('form');
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      return true;
    })()`).catch(() => null);

    const barShown = await waitFor(
      'password save bar',
      () => js('!document.getElementById("pwdBar").classList.contains("hidden")'),
      8000
    )
      .then(() => true)
      .catch(() => false);
    record('登录提交后提示保存密码', barShown, 'pwdBar ' + (barShown ? '可见' : '未出现'));

    if (barShown) {
      await js('document.getElementById("pwdBarSave").click(); true');
      await sleep(500);
      const savedList = await js('window.browserAPI.pwd.list()');
      const hit = (savedList || []).find((x) => x.username === 'selftest2');
      record('确认后密码已存入', !!hit, JSON.stringify(savedList));
      if (hit) await js('window.browserAPI.pwd.remove(' + JSON.stringify(hit.id) + ')');
    }

    /* ---------- 11.6 变速 ---------- */
    const spd = await js(`(async () => {
      const a = await window.browserAPI.speed.get();
      const b = await window.browserAPI.speed.set({ speed: 2 });
      const c = await window.browserAPI.speed.get();
      await window.browserAPI.speed.set({ speed: 1 });
      return { before: a.speed, set: b.speed, after: c.speed };
    })()`);
    record('变速档位可切换', !!spd && spd.after === 2, JSON.stringify(spd));

    /* ---------- 12. 下载关闭时，文件不能落盘 ---------- */
    const dlDir = ctl.downloadDir();
    const dlTxt = path.join(dlDir, 'blocked-test.txt');
    const dlExe = path.join(dlDir, 'blocked-test.exe');
    const rmFile = (f) => {
      try {
        fs.unlinkSync(f);
      } catch (err) {
        /* 不存在即可 */
      }
    };
    rmFile(dlTxt);
    rmFile(dlExe);

    const statsBefore = ctl.getSettings().get('stats').blockedDownloads;
    await js('document.getElementById("spClose").click(); true');
    ctl.navigate('http://127.0.0.1:' + port + '/a.html');
    await waitFor('page A reloaded', () => /\/a\.html$/.test(view.getURL()), 20000);
    await waitFor('page A settled again', () => !view.isLoading());
    await vjs('location.href = "/dl.txt?t=' + Date.now() + '"; true').catch(() => {});
    await sleep(1500);
    const statsAfterBlocked = ctl.getSettings().get('stats').blockedDownloads;
    record(
      '关闭下载后拦截文件下载',
      statsAfterBlocked > statsBefore && !fs.existsSync(dlTxt),
      '拦截 ' + statsBefore + ' -> ' + statsAfterBlocked + '，文件存在=' + fs.existsSync(dlTxt)
    );

    /* ---------- 13. 开启下载需要二次确认 ---------- */
    await js('document.getElementById("btnSettings").click(); true');
    await waitFor('settings open for download', () =>
      js('!document.getElementById("settingsPanel").classList.contains("hidden")')
    );
    await js('document.getElementById("btnOpenFullSettings").click(); true');
    await waitFor('settings page open for download', () =>
      js('!document.getElementById("settingsPage").classList.contains("hidden")')
    );
    await js('document.getElementById("setDownloads").click(); true');
    await waitFor('download confirm dialog', () => js('!document.getElementById("modalMask").classList.contains("hidden")'));
    const confirmTitle = await js('document.getElementById("modalTitle").textContent');
    await shot('10-download-confirm');
    await js('document.getElementById("modalConfirm").click(); true');
    await waitFor('downloads enabled', () => ctl.getSettings().get('downloadsEnabled') === true, 10000);
    record('开启下载需二次确认', /开启下载/.test(confirmTitle), confirmTitle);
    record('设置可开启下载功能', ctl.getSettings().get('downloadsEnabled') === true, 'downloadsEnabled=true');

    /* ---------- 14. 开启后普通文件可以下载 ---------- */
    await js('document.getElementById("setPageClose").click(); true');
    await vjs('location.href = "/dl.txt?t=' + Date.now() + '"; true').catch(() => {});
    await waitFor('file downloaded', () => fs.existsSync(dlTxt), 20000);
    record('开启下载后文件保存到下载目录', true, path.basename(dlTxt));
    rmFile(dlTxt);

    /* ---------- 15. 可执行文件始终拦截 ---------- */
    const beforeExe = ctl.getSettings().get('stats').blockedDownloads;
    await vjs('location.href = "/dl.exe?t=' + Date.now() + '"; true').catch(() => {});
    await sleep(1800);
    const afterExe = ctl.getSettings().get('stats').blockedDownloads;
    record(
      '可执行文件始终被拦截',
      afterExe > beforeExe && !fs.existsSync(dlExe),
      '拦截 ' + beforeExe + ' -> ' + afterExe + '，文件存在=' + fs.existsSync(dlExe)
    );

    /* ---------- 16. 缓存占用与清除缓存 ---------- */
    await js('document.getElementById("btnSettings").click(); true');
    await waitFor('settings open for cache', () =>
      js('!document.getElementById("settingsPanel").classList.contains("hidden")')
    );
    await js('document.getElementById("btnOpenFullSettings").click(); true');
    await waitFor('settings page open for cache', () =>
      js('!document.getElementById("settingsPage").classList.contains("hidden")')
    );
    const cacheInfo = await js('window.browserAPI.cache.info()');
    record('读取缓存占用', !!cacheInfo && typeof cacheInfo.size === 'number', cacheInfo ? cacheInfo.human : 'n/a');

    await js('document.getElementById("btnClearCache").click(); true');
    await waitFor('cache clear finished', () => js('!document.getElementById("btnClearCache").disabled'), 15000);
    const cacheDesc = await js('document.getElementById("cacheDesc").textContent');
    record('清除缓存', /没有缓存|当前占用/.test(cacheDesc), cacheDesc);
    await shot('11-settings-cache');

    /* ---------- 17. 设置持久化到磁盘 ---------- */
    const SettingsStore = require('./settings');
    const persisted = new SettingsStore(ctl.getSettings().file);
    record('设置持久化到磁盘', persisted.get('downloadsEnabled') === true, ctl.getSettings().file);
    ctl.getSettings().set({ downloadsEnabled: false });

    /* ---------- 18. 网页不能打开本机文件 ---------- */
    await js('document.getElementById("setPageClose").click(); true');
    await vjs(
      '(function(){var a=document.createElement("a");a.href="file:///C:/Windows/win.ini";' +
        'a.textContent="x";document.body.appendChild(a);a.click();return true;})()'
    ).catch(() => {});
    await sleep(1200);
    record('网页不能打开本机文件', /\/a\.html$/.test(view.getURL()), 'url=' + view.getURL());

    /* ---------- 20. 数据目录：便携版跟随 exe / 安装版在 AppData ---------- */
    const datadir = require('./datadir');
    const tmpRoot = path.join(app.getPath('userData'), 'selftest', 'datadir-case');
    // Electron 11 的 Node 12 没有 fs.rmSync，用 rmdirSync 递归兜底
    if (fs.existsSync(tmpRoot)) {
      if (typeof fs.rmSync === 'function') fs.rmSync(tmpRoot, { recursive: true, force: true });
      else fs.rmdirSync(tmpRoot, { recursive: true });
    }
    const fakeAppData = path.join(tmpRoot, 'AppData');
    const fakePortable = path.join(tmpRoot, 'U盘', '锅盖');
    fs.mkdirSync(fakeAppData, { recursive: true });
    fs.mkdirSync(fakePortable, { recursive: true });

    const portablePlan = datadir.resolveDataDir({ appData: fakeAppData, portableDir: fakePortable });
    record(
      '便携版数据目录跟随 exe',
      portablePlan.portable === true &&
        path.resolve(portablePlan.dir) === path.resolve(path.join(fakePortable, '锅盖浏览器数据')) &&
        /锅盖浏览器数据$/.test(portablePlan.dir),
      portablePlan.dir
    );

    const installedPlan = datadir.resolveDataDir({ appData: fakeAppData });
    record(
      '安装版数据目录在 AppData',
      installedPlan.portable === false &&
        path.resolve(installedPlan.dir) === path.resolve(path.join(fakeAppData, '锅盖浏览器')),
      installedPlan.dir
    );

    const overridePlan = datadir.resolveDataDir({ appData: fakeAppData, portableDir: fakePortable, override: tmpRoot });
    record(
      '调试数据目录可被环境变量覆盖',
      overridePlan.overridden === true && path.resolve(overridePlan.dir) === path.resolve(tmpRoot),
      overridePlan.dir
    );

    // 首次切便携模式：只搬小文件，且不覆盖已存在的新文件
    fs.mkdirSync(path.join(fakeAppData, '锅盖浏览器'), { recursive: true });
    fs.mkdirSync(path.join(fakePortable, '锅盖浏览器数据'), { recursive: true });
    fs.writeFileSync(path.join(fakeAppData, '锅盖浏览器', 'history.json'), '{"entries":[1]}');
    fs.writeFileSync(path.join(fakeAppData, '锅盖浏览器', 'settings.json'), '{"old":true}');
    fs.writeFileSync(path.join(fakePortable, '锅盖浏览器数据', 'settings.json'), '{"new":true}');
    const moved = datadir.migrateData(path.join(fakeAppData, '锅盖浏览器'), path.join(fakePortable, '锅盖浏览器数据'));
    const portableHistory = fs.readFileSync(path.join(fakePortable, '锅盖浏览器数据', 'history.json'), 'utf8');
    const portableSettings = fs.readFileSync(path.join(fakePortable, '锅盖浏览器数据', 'settings.json'), 'utf8');
    record(
      '便携模式首次启动迁移旧数据',
      moved.indexOf('history.json') !== -1 && moved.indexOf('settings.json') === -1 && /\[\s*1\s*\]/.test(portableHistory),
      '迁移=' + moved.join(',') + ' | 新设置仍为 ' + portableSettings
    );

    const secondRun = datadir.migrateData(path.join(fakeAppData, '锅盖浏览器'), path.join(fakePortable, '锅盖浏览器数据'));
    record('迁移是幂等的（不会重复覆盖）', secondRun.length === 0, '第二次迁移=' + (secondRun.join(',') || '无'));

    const infoNow = await js('window.browserAPI.app.info()');
    record(
      '关于面板显示的数据目录与主进程一致',
      !!infoNow && infoNow.userData === ctl.getCommonDir(),
      (infoNow && infoNow.userData) || 'null'
    );

    /* ---------- 19. javascript: 地址被拒绝 ---------- */
    const jsUrl = view.getURL();
    await js('window.browserAPI.navigate("javascript:document.title=\\"HACKED\\"")');
    await sleep(900);
    const titleNow = view.getTitle();
    record('拒绝 javascript: 地址', view.getURL() === jsUrl && titleNow !== 'HACKED', '标题=' + titleNow);

    /* ---------- 21. 页面缩放：档位与芯片 ---------- */
    // 注：Ctrl+滚轮本身无法在这里自动化——sendInputEvent / CDP 注入的 wheel
    // 停在渲染层，走不到 Chromium 判定 ctrl+wheel 的浏览器层，只有真实鼠标
    // 才会触发 zoom-changed。滚轮链路已用 OS 级输入实测（HTML 页 + Flash 插件
    // 画面各 1.1 → 1.25 → 1.5），这里退而验证档位换算和指示器。
    ctl.setZoom(100);
    await sleep(250);
    const z0 = ctl.getZoom();
    record('默认缩放为 100%', Math.abs(z0 - 1) < 0.001, 'factor=' + z0);

    ctl.stepZoom(1);
    await sleep(250);
    const zIn = ctl.getZoom();
    const chipText = await js('document.getElementById("zoomChip").textContent');
    const chipShown = await js('!document.getElementById("zoomChip").classList.contains("hidden")');
    record(
      '放大一档到 110%',
      Math.abs(zIn - 1.1) < 0.001 && chipShown && chipText === '110%',
      'factor=' + zIn + ' chip=' + chipText
    );

    ctl.stepZoom(-1);
    await sleep(250);
    const chipHidden = await js('document.getElementById("zoomChip").classList.contains("hidden")');
    record('缩回 100% 时指示器隐藏', Math.abs(ctl.getZoom() - 1) < 0.001 && chipHidden, 'factor=' + ctl.getZoom());

    ctl.stepZoom(-1);
    await sleep(250);
    const zOut = ctl.getZoom();
    record('最小一档为 90%', Math.abs(zOut - 0.9) < 0.001, 'factor=' + zOut);

    ctl.setZoom(100);
    await sleep(250);
    record('复位到 100%', Math.abs(ctl.getZoom() - 1) < 0.001, 'factor=' + ctl.getZoom());

    /* ---------- 22. 键盘快捷键缩放（焦点在页面/iframe 里也生效） ---------- */
    ctl.setZoom(100);
    await sleep(200);
    view.sendInputEvent({ type: 'keyDown', keyCode: '=', modifiers: ['control'] });
    await sleep(450);
    const zKeyIn = ctl.getZoom();
    view.sendInputEvent({ type: 'keyDown', keyCode: '0', modifiers: ['control'] });
    await sleep(450);
    const zKeyReset = ctl.getZoom();
    record(
      'Ctrl+= 放大 / Ctrl+0 复位',
      Math.abs(zKeyIn - 1.1) < 0.001 && Math.abs(zKeyReset - 1) < 0.001,
      'in=' + zKeyIn + ' reset=' + zKeyReset
    );

    /* ---------- 23. F12 调试面板（正式包同样可用） ---------- */
    let devtoolsOk = false;
    let devtoolsDetail = '';
    try {
      view.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
      devtoolsOk = await waitFor('devtools opened', () => view.isDevToolsOpened(), 8000, 150);
      view.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
      await waitFor('devtools closed', () => !view.isDevToolsOpened(), 8000, 150);
      devtoolsDetail = 'F12 开 → 关';
    } catch (err) {
      devtoolsOk = false;
      devtoolsDetail = err.message;
      try {
        if (view.isDevToolsOpened()) view.closeDevTools();
      } catch (e2) {
        /* ignore */
      }
    }
    record('F12 打开/关闭调试面板', devtoolsOk === true, devtoolsDetail);

    /* ---------- 24. 证书不受信任：提示后继续 ---------- */
    let httpsServer = null;
    try {
      const opensslBin = findOpenssl();
      const certDir = path.join(OUT_DIR, 'cert');
      fs.mkdirSync(certDir, { recursive: true });
      const keyFile = path.join(certDir, 'k.pem');
      const certFile = path.join(certDir, 'c.pem');
      if (!opensslBin) {
        record('证书测试环境（本机无 openssl，跳过）', true, 'skipped');
        throw { skipCert: true };
      }
      require('child_process').execFileSync(
        opensslBin,
        ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyFile, '-out', certFile, '-days', '2', '-subj', '/CN=127.0.0.1'],
        { stdio: 'ignore' }
      );

      httpsServer = require('https').createServer(
        { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) },
        (req, res) => {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<!DOCTYPE html><html><head><meta charset="utf-8"><title>证书测试页</title></head>' +
              '<body><h1>cert ok</h1></body></html>'
          );
        }
      );
      const httpsPort = await new Promise((resolve) => {
        httpsServer.listen(0, '127.0.0.1', () => resolve(httpsServer.address().port));
      });
      const httpsUrl = 'https://127.0.0.1:' + httpsPort + '/a.html';

      view.loadURL(httpsUrl);
      let asked = false;
      try {
        asked = await waitFor(
          'cert modal',
          () =>
            js(
              '!document.getElementById("modalMask").classList.contains("hidden") && /证书/.test(document.getElementById("modalTitle").textContent)'
            ),
          15000,
          150
        );
      } catch (err) {
        asked = false;
      }
      record('证书有问题时先提示再放行', asked === true, 'asked=' + asked);

      if (asked) {
        await js('document.getElementById("modalConfirm").click(); true');
        await waitFor('cert page loaded', () => /证书测试页/.test(view.getTitle()), 20000);
        const certBody = await vjs('document.body.innerText');
        record('点「继续前往」后页面正常加载', /cert ok/.test(certBody || ''), (certBody || '').trim().slice(0, 40));

        view.loadURL(httpsUrl);
        await sleep(1800);
        const modalAgain = await js('!document.getElementById("modalMask").classList.contains("hidden")');
        record(
          '同一站点确认过后不再重复提示',
          modalAgain === false && /证书测试页/.test(view.getTitle()),
          'modal=' + modalAgain
        );
      }
    } catch (err) {
      // 缺 openssl 已经在上面记成跳过，这里不再记一条失败
      if (!err || !err.skipCert) {
        record('证书测试环境', false, err && err.message ? err.message : String(err));
      }
    } finally {
      try {
        view.stop();
      } catch (err) {
        /* ignore */
      }
      if (httpsServer) {
        try {
          httpsServer.close();
        } catch (err) {
          /* ignore */
        }
      }
    }

    /* ---------- 25. 证书信任开关：默认开启、可关闭并落盘 ---------- */
    const trustDefault = ctl.getSettings().get('trustAllCerts');
    ctl.getSettings().set({ trustAllCerts: false });
    const trustOff = ctl.getSettings().get('trustAllCerts');
    const trustOffOnDisk = new SettingsStore(ctl.getSettings().file).get('trustAllCerts');
    ctl.getSettings().set({ trustAllCerts: true });
    record(
      '证书信任默认开启、可关闭并落盘',
      trustDefault === true &&
        trustOff === false &&
        trustOffOnDisk === false &&
        ctl.getSettings().get('trustAllCerts') === true,
      'default=' + trustDefault + ' / off=' + trustOff + ' / disk=' + trustOffOnDisk
    );

    /* ---------- 26. 缩放后 Flash 仍然正常渲染 ---------- */
    ctl.setZoom(100);
    const demoFile = path.join(ctl.demoDir(), 'flash-demo.html');
    view.loadURL('file:///' + demoFile.replace(/\\/g, '/'));
    await waitFor('demo for zoom', () => /flash-demo\.html$/.test(view.getURL()), 20000);
    await sleep(2500);

    ctl.setZoom(150);
    await sleep(2200);
    const zoomedShot = await shotView('12-flash-zoomed');
    const zoomedRed = countRedPixels(zoomedShot);
    record(
      '缩放到 150% 后 Flash 仍正常渲染',
      zoomedRed.red > 200000,
      '红色像素 ' + zoomedRed.red + ' / factor=' + ctl.getZoom()
    );
    ctl.setZoom(100);
    await sleep(1200);

    /* ---------- 27. 扫码登录：弹窗保留 window.opener ---------- */
    ctl.navigate('http://127.0.0.1:' + port + '/opener.html');
    await waitFor('opener page loaded', () => /\/opener\.html$/.test(view.getURL()), 20000);
    // 别只等 isLoading：导航刚开始那一瞬它还是 false，DOM 却还没解析出来
    await waitFor('opener page ready', () => /登录父页/.test(view.getTitle()), 20000);
    await waitFor('opener button ready', () => vjs('!!document.getElementById("open")'), 10000);

    const { BrowserWindow } = require('electron');
    await vjs('document.getElementById("open").click(); true');

    let childWin = null;
    try {
      childWin = await waitFor(
        'child window',
        () => BrowserWindow.getAllWindows().find((w) => w !== win && !w.isDestroyed()) || null,
        15000,
        200
      );
    } catch (err) {
      childWin = null;
    }
    record('登录弹窗以独立子窗口打开', !!childWin, childWin ? childWin.getTitle() : '未出现子窗口');

    let gotCode = false;
    try {
      gotCode = await waitFor('opener got code', () => /^GOT:code=abc$/.test(view.getTitle()), 15000, 200);
    } catch (err) {
      gotCode = false;
    }
    record(
      '扫码结果能回传给原页面（opener.postMessage）',
      gotCode === true,
      '父页标题=' + view.getTitle()
    );

    await sleep(1600);
    record(
      '弹窗 window.close() 正常关闭',
      !childWin || childWin.isDestroyed(),
      childWin ? 'destroyed=' + childWin.isDestroyed() : '未创建'
    );

    /* ---------- 28. 4399 顶部搜索兜底：关键词不再丢成空 k ---------- */
    const searchPage = 'http://127.0.0.1:' + port + '/search-4399.html';
    ctl.navigate(searchPage);
    await waitFor('search fixture loaded', () => /\/search-4399\.html$/.test(view.getURL()), 20000);
    await waitFor('search fixture ready', () => vjs('!!document.getElementById("smart_input")'), 10000);

    // 模拟用户输入「奥奇传说」并点搜索按钮；站点 onsubmit 返回 false，本来会把提交吃掉
    await vjs(
      '(function(){var i=document.getElementById("smart_input");i.value="奥奇传说";' +
        'i.dispatchEvent(new Event("input",{bubbles:true}));' +
        'document.querySelector(".s_btn").click();return true;})()'
    );
    let searchUrl = '';
    try {
      searchUrl = await waitFor(
        'search fallback navigate',
        () => (/search\.php\?k=/.test(view.getURL()) ? view.getURL() : null),
        15000
      );
    } catch (err) {
      searchUrl = 'timeout:' + view.getURL();
    }
    record(
      '4399 搜索能带上关键词（不再落到空 k）',
      /search\.php\?k=%E5%A5%A5%E5%A5%87%E4%BC%A0%E8%AF%B4$/.test(searchUrl),
      'url=' + searchUrl
    );

    // 反向用例：关键词为空时不许接管，得保留站点自己的提示行为
    ctl.navigate(searchPage);
    await waitFor('search fixture reloaded', () => /\/search-4399\.html$/.test(view.getURL()), 20000);
    await waitFor('search fixture ready 2', () => vjs('!!document.getElementById("smart_input")'), 10000);
    await vjs(
      '(function(){var i=document.getElementById("smart_input");i.value="";' +
        'document.querySelector(".s_btn").click();return true;})()'
    );
    await sleep(1200);
    const emptyTitle = await vjs('document.title');
    record(
      '空关键词时不接管（保留站点自己的提示）',
      /\/search-4399\.html$/.test(view.getURL()) && emptyTitle === 'BLOCKED-EMPTY',
      'url=' + view.getURL() + ' / title=' + emptyTitle
    );
    /* ---------- 29. 起始页动效（力场胶囊 / 点线网络 / 卡片跟随高光） ---------- */
    await waitFor('start fx ready', () => js('!!window.__startFxState'), 10000);
    await js('document.getElementById("startPage").classList.remove("hidden"); true');
    await sleep(600);
    await js("window.__setStartFxMode('field', true); true"); // 先固定到力场，别受上次测试留下的设置影响
    await sleep(700);
    const fx1 = await js('window.__startFxState()');
    await js(
      "(function(){var sp=document.getElementById('startPage');" +
        'sp.dispatchEvent(new PointerEvent("pointermove",{clientX:640,clientY:300,bubbles:true}));return true;})()'
    );
    await sleep(500);
    const fx2 = await js('window.__startFxState()');
    // 窗口被遮挡 / 息屏时 rAF 会被系统整个停掉，ticks 一动不动。
    // 这时用手动推帧验证同一套物理，别让用例变成「看运气」。
    const fx2b =
      fx1 && fx2 && fx2.ticks <= fx1.ticks ? await js('window.__fxPump(40)') : fx2;
    record(
      '起始页粒子力场在跑且光标处有粒子',
      !!fx1 &&
        !!fx2b &&
        fx2b.running === true &&
        fx2b.mode === 'field' &&
        fx2b.ticks > fx1.ticks &&
        fx2b.hasPointer === true &&
        fx2b.dots > 100 &&
        fx2b.near > 0,
      'ticks ' + (fx1 && fx1.ticks) + ' -> ' + (fx2b && fx2b.ticks) +
        ' / 粒子=' + (fx2b && fx2b.dots) + ' / 场内=' + (fx2b && fx2b.near) +
        ' / 画布=' + (fx2b && fx2b.size) +
        (fx2b !== fx2 ? ' / (手动推帧)' : '')
    );

    /* ---------- 29b. 切换到点线网络效果 ---------- */
    await js("window.__setStartFxMode('links', true); true");
    await sleep(500);
    const lk1 = await js('window.__startFxState()');
    await js(
      "(function(){var sp=document.getElementById('startPage');" +
        'sp.dispatchEvent(new PointerEvent("pointermove",{clientX:520,clientY:320,bubbles:true}));return true;})()'
    );
    await sleep(700);
    const lk2 = await js('window.__startFxState()');
    const lk2b =
      lk1 && lk2 && lk2.ticks <= lk1.ticks ? await js('window.__fxPump(40)') : lk2;
    record(
      '切到点线网络后有点有线在动',
      !!lk1 &&
        !!lk2b &&
        lk1.mode === 'links' &&
        lk2b.running === true &&
        lk2b.ticks > lk1.ticks &&
        lk2b.dots > 20 &&
        lk2b.links > 0,
      'ticks ' + (lk1 && lk1.ticks) + ' -> ' + (lk2b && lk2b.ticks) +
        ' / 点=' + (lk2b && lk2b.dots) + ' / 线=' + (lk2b && lk2b.links)
    );

    // 再切回力场，后面的卡片高光用例仍在起始页上跑
    await js("window.__setStartFxMode('field', true); true");
    await sleep(400);

    await js(
      "(function(){var q=document.querySelector('.ql-item');if(!q)return false;" +
        'var r=q.getBoundingClientRect();' +
        'q.dispatchEvent(new PointerEvent("pointermove",{clientX:r.left+r.width*0.3,clientY:r.top+r.height*0.4,bubbles:true}));' +
        'return true;})()'
    );
    await sleep(250);
    const readQlFx = () =>
      js(
        '(function(){var q=document.querySelector(".ql-item");if(!q)return null;return {' +
          'mx:q.style.getPropertyValue("--mx"),my:q.style.getPropertyValue("--my"),' +
          'ox:q.style.getPropertyValue("--ox"),oy:q.style.getPropertyValue("--oy")};})()'
      );
    let qlFx = await readQlFx();
    for (let attempt = 0; attempt < 3 && (!qlFx || !qlFx.mx); attempt += 1) {
      await js('window.__fxPump(4)');
      await js(
        "(function(){var q=document.querySelector('.ql-item');if(!q)return false;" +
          'var r=q.getBoundingClientRect();' +
          'q.dispatchEvent(new PointerEvent("pointermove",{clientX:r.left+r.width*0.3,clientY:r.top+r.height*0.4,bubbles:true}));' +
          'return true;})()'
      );
      await sleep(500);
      qlFx = await readQlFx();
    }
    record(
      '快捷方式卡片有跟随高光',
      !!qlFx && !!qlFx.mx && !!qlFx.my && !!qlFx.ox && !!qlFx.oy,
      JSON.stringify(qlFx)
    );

    /* ---------- 30. 快捷方式：只有自定义 +「添加」、可删除、可整排隐藏 ---------- */
    const quickShape = await js(
      '(function(){var items=document.querySelectorAll("#quickLinks .ql-item");' +
        'var add=document.querySelector("#quickLinks .ql-add");' +
        'var customs=document.querySelectorAll("#quickLinks .ql-item.custom");' +
        'var allHaveDel=true;' +
        'Array.prototype.forEach.call(customs,function(c){if(!c.querySelector(".ql-del"))allHaveDel=false;});' +
        'return {n:items.length,custom:customs.length,add:!!add,' +
        'delInAdd:add?!!add.querySelector(".ql-del"):true,allHaveDel:allHaveDel};})()'
    );
    const quickBefore = (await js('api.quick.list()')) || [];
    record(
      '快捷方式只放自定义卡片 +「添加」，且「添加」不可删',
      !!quickShape &&
        quickShape.add === true &&
        quickShape.custom === quickBefore.length &&
        quickShape.n === quickBefore.length + 1 &&
        quickShape.delInAdd === false &&
        quickShape.allHaveDel === true,
      JSON.stringify(quickShape) + ' / 已存 ' + quickBefore.length
    );

    // 加一张临时卡片：卡片上有删除按钮（默认透明，悬停才浮出）；点它 → 卡片和磁盘记录一起消失
    await js("api.quick.add({name:'自测临时',url:'https://selftest.local/x'})");
    await js('renderQuickLinks(); true');
    await sleep(400);
    const tmpDel = await js(
      '(function(){var c=document.querySelectorAll("#quickLinks .ql-item.custom");' +
        'var last=c[c.length-1];if(!last)return null;var d=last.querySelector(".ql-del");' +
        'return d?{text:last.querySelector(".ql-label").textContent,opacity:getComputedStyle(d).opacity,' +
        'pointer:getComputedStyle(d).pointerEvents}:null;})()'
    );
    record(
      '自定义卡片右上角有删除按钮（默认隐藏）',
      !!tmpDel && tmpDel.text === '自测临时' && tmpDel.opacity === '0' && tmpDel.pointer === 'none',
      JSON.stringify(tmpDel)
    );

    await js(
      '(function(){var c=document.querySelectorAll("#quickLinks .ql-item.custom");' +
        'var last=c[c.length-1];var d=last&&last.querySelector(".ql-del");' +
        'if(d)d.dispatchEvent(new MouseEvent("click",{bubbles:true}));return true;})()'
    );
    await sleep(600);
    const quickAfter = (await js('api.quick.list()')) || [];
    const cardsAfter = await js('document.querySelectorAll("#quickLinks .ql-item").length');
    record(
      '点删除按钮后卡片与记录一起消失',
      quickAfter.length === quickBefore.length && cardsAfter === quickBefore.length + 1,
      '列表 ' + quickAfter.length + ' / 卡片 ' + cardsAfter
    );

    // 设置里关掉「显示快捷方式」：整排不占位，logo/标题/搜索栏回到垂直正中
    await js('api.settings.set({showQuicklinks:false})');
    await sleep(500);
    const hiddenCase = await js(
      '(function(){var ql=document.getElementById("quickLinks");' +
        'var b=document.querySelector(".brand").getBoundingClientRect();' +
        'var f=document.getElementById("startForm").getBoundingClientRect();' +
        'var p=document.getElementById("startSky").getBoundingClientRect();' +
        'var top=Math.min(b.top,f.top),bot=Math.max(b.bottom,f.bottom);' +
        'return {display:getComputedStyle(ql).display,' +
        'delta:+(((top+bot)/2)-(p.top+p.height/2)).toFixed(1)};})()'
    );
    record(
      '关掉快捷方式后整排隐藏、内容居中',
      !!hiddenCase && hiddenCase.display === 'none' && Math.abs(hiddenCase.delta) < 10,
      JSON.stringify(hiddenCase)
    );

    await js('api.settings.set({showQuicklinks:true})');
    await sleep(500);
    const shownBack = await js(
      '({display:getComputedStyle(document.getElementById("quickLinks")).display,' +
        'checked:document.getElementById("setQuicklinks").checked})'
    );
    record(
      '重新打开后快捷方式回来（设置项同步）',
      !!shownBack && shownBack.display !== 'none' && shownBack.checked === true,
      JSON.stringify(shownBack)
    );

    /* ---------- 31. 卡片观感：圆角、添加卡不是虚线框、logo 没有蓝光 ---------- */
    const cardLook = await js(
      '(function(){var c=document.querySelector("#quickLinks .ql-item");' +
        'var add=document.querySelector("#quickLinks .ql-add");' +
        'var b=document.querySelector(".brand-logo");' +
        'return {radius:c?getComputedStyle(c).borderRadius:null,' +
        'addBorder:add?getComputedStyle(add).borderStyle:null,' +
        'addBlur:add?getComputedStyle(add).backdropFilter||getComputedStyle(add).webkitBackdropFilter:null,' +
        'logoFilter:b?getComputedStyle(b).filter:null};})()'
    );
    record(
      '卡片圆角 16px、添加卡是毛玻璃（实线边 + 折射或模糊）、logo 无蓝光滤镜',
      !!cardLook &&
        cardLook.radius === '16px' &&
        cardLook.addBorder === 'solid' &&
        // 折射滤镜挂上后 backdrop-filter 是 url(#ggGlassCard)，没挂上时退回 blur()
        /blur|ggGlassCard/.test(cardLook.addBlur || '') &&
        cardLook.logoFilter === 'none',
      JSON.stringify(cardLook)
    );

    // Liquid Glass：位移贴图 + SVG 位移滤镜都真的生成了
    const glassState = await js(
      '(function(){try{var f=document.getElementById("ggGlassCard");var im=f&&f.querySelector("feImage");' +
        'var dm=f&&f.querySelector("feDisplacementMap");var h=im?(im.getAttribute("href")||""):"";' +
        'return {filter:!!f,map:h.indexOf("data:image/png")===0,' +
        'disp:!!dm,scale:dm?dm.getAttribute("scale"):null,mapBytes:h.length};}catch(e){return {err:String(e)};}})()'
    );
    record(
      'Liquid Glass 位移贴图与 feDisplacementMap 已就绪',
      !!glassState && glassState.filter === true && glassState.map === true &&
        glassState.disp === true && glassState.mapBytes > 500,
      JSON.stringify(glassState)
    );

    // 两个通道的贴图不是一片死值：边缘带必须真的有位移（采样几种颜色）
    const mapSpread = await js(
      '(function(){try{var im=document.querySelector("#ggGlassCard feImage");' +
        'var u=im.getAttribute("href")||"";var b=atob(u.split(",")[1]);' +
        'var min=255,max=0;for(var i=0;i<b.length;i+=97){var v=b.charCodeAt(i)||0;' +
        'if(v<min)min=v;if(v>max)max=v;}return {min:min,max:max,spread:max-min,bytes:b.length};}catch(e){return {err:String(e)};}})()'
    );
    record(
      '位移贴图边缘带位移量在 0-255 之间铺开（不是死值）',
      !!mapSpread && mapSpread.spread > 20,
      JSON.stringify(mapSpread)
    );

    /* ---------- 32. 粒子绘制节流：算得比画得多 ---------- */
    // 先把效果钉死成力场：上一次运行可能把「留影卡片」留在设置里，
    // 那种模式下没有 paintMs / ticks 这些指标，这里会假失败。
    await js("api.settings.set({startFx:'field'})");
    await sleep(500);
    if ((await js('window.__startFxState().mode')) !== 'field') {
      await js("window.__setStartFxMode('field', true); true");
      await sleep(600);
    }
    const paint1 = await js('window.__startFxState()');
    await sleep(1200);
    const paint2 = await js('window.__startFxState()');
    let tickDelta = paint2.ticks - paint1.ticks;
    let paintDelta = (paint2.paints || 0) - (paint1.paints || 0);
    let pumped = false;
    if (tickDelta <= 0) {
      // 同上：rAF 停了就手动推帧，至少能验「限帧常量在、重绘不会超过每帧一次」
      const before = await js('window.__startFxState()');
      const after = await js('window.__fxPump(60)');
      tickDelta = after.ticks - before.ticks;
      paintDelta = (after.paints || 0) - (before.paints || 0);
      pumped = true;
    }
    // 高刷屏（>72Hz）上 paints 应该明显少于 ticks；60Hz 屏上两者相等也是对的
    // —— 所以判据是「重绘不超过 72Hz 的限帧 + 不会比 ticks 还多」，不依赖屏幕刷新率
    record(
      '粒子在跑，重绘被限到 72Hz（paints ≤ ticks）',
      tickDelta > 20 &&
        paintDelta > 10 &&
        paintDelta <= Math.ceil(tickDelta * 1.02) &&
        (paint2.paintMs || 0) >= 1000 / 75,
      'ticks +' + tickDelta + ' / paints +' + paintDelta + ' / paintMs=' + (paint2.paintMs || 0) + (pumped ? ' / (手动推帧)' : '')
    );

    /* ---------- 33. 主题：白 / 黑 / 跟随系统 ---------- */
    await js("api.settings.set({theme:'dark'})");
    await sleep(600);
    const darkLook = await js(
      '(function(){var img=document.querySelector(".brand-logo img");' +
        'var h1=document.querySelector(".start-inner h1");' +
        'var sp=document.getElementById("startPage");' +
        'var sum=function(c){var m=c.match(/\\d+/g)||[];return (+m[0]+ +m[1]+ +m[2])/3;};' +
        'return {cls:document.body.classList.contains("theme-dark"),' +
        'filter:getComputedStyle(img).filter,' +
        'h1:Math.round(sum(getComputedStyle(h1).color)),' +
        'bg:Math.round(sum(getComputedStyle(sp).backgroundColor)),' +
        'fxDark:(window.__startFxState()||{}).dark};})()'
    );
    record(
      '黑主题：底色变深、logo 转白、标题变浅、粒子切反色',
      !!darkLook &&
        darkLook.cls === true &&
        /invert/.test(darkLook.filter || '') &&
        darkLook.h1 > 200 &&
        darkLook.bg < 80 &&
        darkLook.fxDark === true,
      JSON.stringify(darkLook)
    );

    // 黑主题下的点线网络：颜色应当是绿的反色（偏粉紫）
    await js("window.__setStartFxMode('links', true); true");
    await sleep(700);
    let darkDots = await js(
      '(function(){var s=window.__startFxState();return {dark:s.dark,dots:s.dots,links:s.links};})()'
    );
    if (!darkDots || !(darkDots.dots > 20) || !(darkDots.links > 0)) {
      // rAF 被系统停了：手动推几十帧把点线播起来
      await js('window.__fxPump(40)');
      darkDots = await js(
        '(function(){var s=window.__startFxState();return {dark:s.dark,dots:s.dots,links:s.links};})()'
      );
    }
    const dotColor = await js(
      '(function(){var c=document.getElementById("startFx");return window.__lkDotColors?window.__lkDotColors():null;})()'
    );
    record(
      '黑主题下点线网络仍有点有线（反色调色板）',
      !!darkDots && darkDots.dark === true && darkDots.dots > 20 && darkDots.links > 0,
      JSON.stringify(darkDots) + (dotColor ? ' / ' + JSON.stringify(dotColor).slice(0, 60) : '')
    );
    // 深色下应该是「灰白」：RGB 三通道彼此接近（不是粉紫），且明显亮于背景
    const grayish = Array.isArray(dotColor) && dotColor.length > 0 && dotColor.every((c) => {
      const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(String(c));
      if (!m) return false;
      const [r, g, b] = [+m[1], +m[2], +m[3]];
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      return spread <= 14 && lum >= 170;
    });
    record(
      '深色下点线是灰白（三通道接近且够亮，不偏粉紫）',
      grayish,
      JSON.stringify(dotColor)
    );

    // 吸附范围收小 + 惯性参数（阻尼接近 1、速度上限抬高）
    const lkCfg = await js('window.__lkCfg()');
    record(
      '点线吸附半径收小、惯性参数已放大',
      !!lkCfg && lkCfg.cursor <= 140 && lkCfg.damp >= 0.99 && lkCfg.maxSpd >= 2,
      JSON.stringify(lkCfg)
    );
    await js("window.__setStartFxMode('field', true); true");
    await sleep(400);

    await js("api.settings.set({theme:'system'})");
    await sleep(500);
    const sysLook = await js(
      '({dark:document.body.classList.contains("theme-dark"),' +
        'sys:!!matchMedia("(prefers-color-scheme: dark)").matches,' +
        'pref:(window.__themeState()||{}).pref})'
    );
    record(
      '跟随系统：实际深浅色与系统一致',
      !!sysLook && sysLook.dark === sysLook.sys && sysLook.pref === 'system',
      JSON.stringify(sysLook)
    );

    const persistedTheme = new SettingsStore(ctl.getSettings().file).get('theme');
    record('主题已落盘', persistedTheme === 'system', 'theme=' + persistedTheme);

    // 还原成白色，别把用户设置留成黑主题
    await js("api.settings.set({theme:'light'})");
    await sleep(400);
    const backLight = await js(
      '(function(){return {dark:document.body.classList.contains("theme-dark"),' +
        'bg:getComputedStyle(document.getElementById("startPage")).backgroundColor};})()'
    );
    record(
      '主题能切回白色',
      !!backLight && backLight.dark === false && backLight.bg === 'rgb(255, 255, 255)',
      JSON.stringify(backLight)
    );

    /* ---------- 34. 设置面板精简：两行去掉说明文字，粒子共五个选项（含恐龙闯关） ---------- */
    const panelLook = await js(
      '(function(){var out={quick:null,fx:null,btns:0,hasNone:false,hasCards:false,hasDino:false,dinoText:""};' +
        'Array.prototype.forEach.call(document.querySelectorAll(".sp-label"),function(l){' +
        'var t=(l.textContent||"").trim();var row=l.closest(".sp-row");' +
        'if(t==="显示快捷方式")out.quick=!!(row&&row.querySelector(".sp-desc"));' +
        'if(t==="粒子效果")out.fx=!!(row&&row.querySelector(".sp-desc"));});' +
        'var seg=document.getElementById("setStartFx");' +
        'out.btns=seg?seg.querySelectorAll(".sp-seg-btn").length:0;' +
        'out.hasNone=!!(seg&&seg.querySelector(\'.sp-seg-btn[data-fx="none"]\'));' +
        'out.hasCards=!!(seg&&seg.querySelector(\'.sp-seg-btn[data-fx="cards"]\'));' +
        'var db=seg&&seg.querySelector(\'.sp-seg-btn[data-fx="dino"]\');' +
        'out.hasDino=!!db;' +
        'out.dinoText=db?(db.textContent||"").trim():"";' +
        'return out;})()'
    );
    record(
      '「显示快捷方式」「粒子效果」不再有说明文字，粒子有五个选项（含「无」「留影卡片」「恐龙闯关」）',
      !!panelLook && panelLook.quick === false && panelLook.fx === false &&
        panelLook.btns === 5 && panelLook.hasNone === true && panelLook.hasCards === true &&
        panelLook.hasDino === true && panelLook.dinoText === '恐龙闯关',
      JSON.stringify(panelLook)
    );

    /* ---------- 35. 选「无」：两套动效都停、画布擦干净、设置落盘 ---------- */
    await js('document.querySelector(\'.sp-seg-btn[data-fx="none"]\').click(); true');
    await sleep(900);
    const noneState = await js(
      '(function(){var st=window.__startFxState();var c=document.getElementById("startFx");' +
        'var ctx=c.getContext("2d");var d=ctx.getImageData(0,0,c.width,c.height).data;var n=0;' +
        'for(var i=3;i<d.length;i+=4){if(d[i]>4)n++;}' +
        'return {mode:st.mode,running:st.running,ticks:st.ticks,dots:st.dots,painted:n,size:st.size};})()'
    );
    record(
      '选「无」后粒子停跑且画布被擦空',
      !!noneState && noneState.mode === 'none' && noneState.running === false &&
        noneState.painted === 0,
      JSON.stringify(noneState)
    );
    const noneDino = await js(
      '(function(){var ds=window.__dinoState();var sp=document.getElementById("startPage");' +
        'return {active:ds.active,fxDino:sp.classList.contains("fx-dino"),' +
        'game:getComputedStyle(document.getElementById("dinoGame")).display,' +
        'score:getComputedStyle(document.getElementById("dinoScore")).display,' +
        'scene:getComputedStyle(document.getElementById("dinoSky")).display};})()'
    );
    record(
      '选「无」时恐龙闯关隐藏且不运行',
      !!noneDino && noneDino.active === false && noneDino.fxDino === false &&
        noneDino.game === 'none' && noneDino.score === 'none' && noneDino.scene === 'none',
      JSON.stringify(noneDino)
    );

    const persistedFx = new SettingsStore(ctl.getSettings().file).get('startFx');
    record('「无」已落盘', persistedFx === 'none', 'startFx=' + persistedFx);
    const activeFx = await js(
      '(function(){var b=document.querySelector("#setStartFx .sp-seg-btn.active");' +
        'return b?b.dataset.fx:null;})()'
    );
    record('「无」按钮显示为选中态', activeFx === 'none', 'active=' + activeFx);

    /* ---------- 36. 「无」状态下重绘不会偷偷复活，切回力场能恢复 ---------- */
    await js('window.dispatchEvent(new Event("resize")); true');
    await sleep(500);
    const stillNone = await js('window.__startFxState()');
    record(
      '「无」状态下 resize 不会把粒子拉回来',
      !!stillNone && stillNone.mode === 'none' && stillNone.running === false,
      JSON.stringify({ mode: stillNone && stillNone.mode, running: stillNone && stillNone.running })
    );

    await js('document.querySelector(\'.sp-seg-btn[data-fx="field"]\').click(); true');
    await sleep(1000);
    let fxBack = await js('window.__startFxState()');
    if (!fxBack || fxBack.running !== true || !(fxBack.dots > 100)) {
      // rAF 被系统停了：手动推帧，等价于「把它跑起来」再验收
      fxBack = await js('window.__fxPump(30)');
    }
    record(
      '从「无」切回力场胶囊能重新跑起来',
      !!fxBack && fxBack.mode === 'field' && fxBack.running === true && fxBack.dots > 100,
      JSON.stringify({ mode: fxBack && fxBack.mode, running: fxBack && fxBack.running, dots: fxBack && fxBack.dots })
    );
    const restoredFx = new SettingsStore(ctl.getSettings().file).get('startFx');
    record('还原为力场胶囊', restoredFx === 'field', 'startFx=' + restoredFx);

    /* ---------- 37. 内存徽标 + 标签悬停（学 Edge） ---------- */
    const memReady = await js('window.__memState ? window.__memState() : null');
    record(
      '工具栏有内存徽标，并且读到了真实占用',
      !!memReady && memReady.mb > 50 && /mem-btn/.test(memReady.cls || '') && memReady.high === false,
      memReady ? 'mb=' + memReady.mb + ' cls=' + memReady.cls : 'no hook'
    );

    await js(
      '(function(){var b=document.getElementById("btnMem");' +
        'if(!b)return false;b.dispatchEvent(new MouseEvent("mouseenter"));return true;})()'
    );
    await sleep(700);
    const memHover = await js('window.__memState()');
    record(
      '悬停内存图标弹出浮层，含「刷新释放内存」的说明',
      !!memHover &&
        memHover.tipOpen === true &&
        /刷新/.test(memHover.tipText || '') &&
        /Flash/.test(memHover.tipText || ''),
      memHover ? memHover.tipText.slice(0, 90) : 'no hook'
    );

    const colorOf = (c) => {
      const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(String(c));
      if (!m) return null;
      return { r: +m[1], g: +m[2], b: +m[3] };
    };
    const isOrange = (c) => {
      const v = colorOf(c);
      return !!v && v.r > 200 && v.g >= 90 && v.g <= 190 && v.b < 110;
    };
    const isBlackish = (c) => {
      const v = colorOf(c);
      return !!v && v.r < 90 && v.g < 90 && v.b < 90;
    };

    const memLow = await js('window.__memSimulate(320)');
    record(
      '内存占用低时图标是黑色（不转橙）',
      !!memLow && memLow.high === false && !/mem-high/.test(memLow.cls || '') && isBlackish(memLow.color) && !isOrange(memLow.color),
      memLow ? memLow.color + ' / ' + memLow.cls : 'no hook'
    );

    const memHigh = await js('window.__memSimulate(1500)');
    record(
      '内存占用高时图标转橙色',
      !!memHigh && memHigh.high === true && /mem-high/.test(memHigh.cls || '') && isOrange(memHigh.color),
      memHigh ? memHigh.color + ' / ' + memHigh.cls : 'no hook'
    );

    await js(
      '(function(){var t=document.querySelector(".tab");' +
        'if(!t)return false;t.dispatchEvent(new MouseEvent("mouseenter"));return true;})()'
    );
    await sleep(700);
    const tabHover = await js('window.__memState()');
    record(
      '悬停标签页显示该标签的内存占用',
      !!tabHover && tabHover.tabTipOpen === true && /内存/.test(tabHover.tabTipText || ''),
      tabHover ? tabHover.tabTipText.slice(0, 60) : 'no hook'
    );
    await js(
      '(function(){var t=document.querySelector(".tab");' +
        'if(!t)return false;t.dispatchEvent(new MouseEvent("mouseleave"));return true;})()'
    );

    /* ---------- 38. 留影卡片：图片库 + 自定义选择页面 ---------- */
    const catalog = ctl.getFxCards().catalog();
    record(
      '内置留影卡片图库有 10 张，且都以 data URL 交出来（打包后也能用）',
      catalog.ok === true &&
        catalog.builtin.length === 10 &&
        catalog.builtin.every((b) => /^data:image\//.test(b.url) && b.url.length > 400) &&
        catalog.enabled.length === 10,
      'builtin=' + catalog.builtin.length +
        ' enabled=' + catalog.enabled.length +
        ' 首张=' + Math.round(catalog.builtin[0].url.length / 1024) + 'KB'
    );

    await js('document.querySelector(\'.sp-seg-btn[data-fx="cards"]\').click(); true');
    await sleep(900);
    const cardState = await js('window.__startFxState()');
    record(
      '切到「留影卡片」进入卡片模式，图片已就绪',
      !!cardState && cardState.mode === 'cards' && cardState.enabled === 10,
      JSON.stringify({ mode: cardState && cardState.mode, enabled: cardState && cardState.enabled })
    );

    // 先清空（切一圈模式），再手动撒两张，避免残留卡片干扰计数
    const cardSpawn = await js(
      '(function(){' +
        'window.__setStartFxMode("field");window.__setStartFxMode("cards");' +
        'var trail=document.getElementById("fxTrail");var r=trail.getBoundingClientRect();' +
        'var a=window.__cardsSpawn(r.left+r.width*0.4,r.top+r.height*0.5);' +
        'var b=window.__cardsSpawn(r.left+r.width*0.55,r.top+r.height*0.5);' +
        'var els=document.querySelectorAll("#fxTrail .trail-card");' +
        'var el=els[0];var img=el?el.querySelector("img"):null;' +
        'var cs=el?getComputedStyle(el):null;' +
        'return {a:!!a,b:!!b,alive:els.length,src:img?img.src.slice(0,22):"",' +
        'w:el?el.offsetWidth:0,' +
        'radius:cs?cs.borderTopLeftRadius:"",anim:cs?cs.animationName:""};})()'
    );
    record(
      '鼠标划过会生成照片卡片：真图片、168px 宽、圆角、有入场动画',
      !!cardSpawn &&
        cardSpawn.a === true &&
        cardSpawn.b === true &&
        cardSpawn.alive === 2 &&
        /^data:image\//.test(cardSpawn.src) &&
        cardSpawn.w === 168 &&
        cardSpawn.radius === '14px' &&
        /cardIn/.test(cardSpawn.anim || ''),
      JSON.stringify(cardSpawn)
    );

    const cardStagger = await js(
      '(function(){window.__setStartFxMode("field");window.__setStartFxMode("cards");' +
        'var trail=document.getElementById("fxTrail");var r=trail.getBoundingClientRect();' +
        'for(var i=0;i<5;i++){window.__cardsSpawn(r.left+r.width*(0.25+i*0.1),r.top+r.height*0.5);}' +
        'var info=window.__cardsInfo();var gaps=[];' +
        'for(var j=1;j<info.lives.length;j++){gaps.push(info.lives[j]-info.lives[j-1]);}' +
        'return {lives:info.lives,gaps:gaps,gap:info.exitGap,alive:info.alive,' +
        'min:gaps.length?Math.min.apply(null,gaps):0,' +
        'maxLife:info.lives.length?Math.max.apply(null,info.lives):0};})()'
    );
    // 鼠标停下来的时候，几张卡如果寿命差不多就会几乎同时淡出，看着像「一起消失」。
    // 现在每张的消失时间至少比前一张晚 exitGap；同时最后一张必须在 1.5s 内走完。
    record(
      '连划出的卡片一张接一张地消失（1.5s 内走完）',
      !!cardStagger &&
        cardStagger.alive === 5 &&
        cardStagger.gaps.length === 4 &&
        cardStagger.min >= cardStagger.gap * 0.9 &&
        cardStagger.maxLife <= 1520,
      '停留=' + JSON.stringify(cardStagger && cardStagger.lives) +
        ' / 间隔=' + JSON.stringify(cardStagger && cardStagger.gaps) +
        ' / gap=' + (cardStagger && cardStagger.gap) +
        ' / 最长=' + (cardStagger && cardStagger.maxLife)
    );

    const cardCap = await js(
      '(function(){var trail=document.getElementById("fxTrail");var r=trail.getBoundingClientRect();' +
        'for(var i=0;i<9;i++){window.__cardsSpawn(r.left+r.width*(0.2+i*0.06),r.top+r.height*0.6);}' +
        'return {alive:document.querySelectorAll("#fxTrail .trail-card").length,' +
        'info:window.__cardsInfo()};})()'
    );
    record(
      '同屏卡片有上限，撒再多也只留 5 张',
      !!cardCap && cardCap.alive === 5 && cardCap.info && cardCap.info.max === 5,
      'alive=' + (cardCap && cardCap.alive) + ' max=' + (cardCap && cardCap.info && cardCap.info.max)
    );

    /* ---------- 39. 自定义页面：勾选 / 至少一张 / 删除 ---------- */
    await js('document.getElementById("fxCardsOpen").click(); true');
    await sleep(900);
    const picker = await js(
      '(function(){var tiles=document.querySelectorAll("#fxcGrid .fxc-tile");' +
        'return {open:!document.getElementById("fxCardsPanel").classList.contains("hidden"),' +
        'tiles:tiles.length,on:document.querySelectorAll("#fxcGrid .fxc-tile.on").length,' +
        'dels:document.querySelectorAll("#fxcGrid .fxc-del").length,' +
        'count:document.getElementById("fxcCount").textContent,' +
        'row:document.getElementById("fxCardsDesc").textContent};})()'
    );
    record(
      '设置里能打开图片面板：列出 10 张、默认全勾、内置图没有删除按钮',
      !!picker &&
        picker.open === true &&
        picker.tiles === 10 &&
        picker.on === 10 &&
        picker.dels === 0 &&
        /10\/20/.test(picker.count || '') &&
        /10/.test(picker.row || ''),
      JSON.stringify(picker)
    );

    // 逐张取消到只剩 1 张，再试着关掉最后一张
    // 注意：每次点击都会重绘网格，旧节点会失效，所以每轮都要重新按 id 找
    const keepOne = await js(
      '(async function(){' +
        'for(var guard=0;guard<30;guard++){' +
        'var on=document.querySelectorAll("#fxcGrid .fxc-tile.on");' +
        'if(on.length<=1)break;' +
        'var id=on[on.length-1].dataset.id;' +
        'var t=document.querySelector(\'#fxcGrid .fxc-tile[data-id="\'+id+\'"]\');' +
        'if(!t)break;t.click();' +
        'await new Promise(function(r){setTimeout(r,90);});}' +
        'return document.querySelectorAll("#fxcGrid .fxc-tile.on").length;})()'
    );
    const lastOne = await js(
      '(async function(){var t=document.querySelector("#fxcGrid .fxc-tile.on");' +
        'if(t)t.click();await new Promise(function(r){setTimeout(r,250);});' +
        'return {on:document.querySelectorAll("#fxcGrid .fxc-tile.on").length,' +
        'msg:document.getElementById("fxcMsg").textContent,' +
        'enabled:window.__cardsInfo().urls};})()'
    );
    record(
      '图片最少保留 1 张：关到最后一张会被拦下，起始页仍可用',
      keepOne === 1 && !!lastOne && lastOne.on === 1 && /至少/.test(lastOne.msg || '') && lastOne.enabled === 1,
      'keepOne=' + keepOne + ' ' + JSON.stringify(lastOne)
    );

    // 上限 20 张（store 层直接验）
    const tooMany = Array.from({ length: 21 }, (_, i) => 'b:card-' + String(i + 1).padStart(2, '0'));
    const maxRes = ctl.getFxCards().setEnabled(tooMany);
    const emptyRes = ctl.getFxCards().setEnabled([]);
    record(
      '图片最多 20 张、最少 1 张（超限直接被拒）',
      maxRes.ok === false && maxRes.error === 'max' &&
        emptyRes.ok === false && emptyRes.error === 'min',
      'max=' + JSON.stringify(maxRes.error) + ' min=' + JSON.stringify(emptyRes.error)
    );

    // 用户上传：压缩复制进 userData，删得掉；内置的删不掉
    const builtinDir = ctl.getFxCards().builtinDir;
    const srcImg = path.join(
      builtinDir,
      fs.readdirSync(builtinDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))[0]
    );
    const imp = ctl.getFxCards().importFiles([srcImg, path.join(builtinDir, 'not-here.png')]);
    const afterImp = ctl.getFxCards().catalog();
    const dropBuiltin = ctl.getFxCards().removeUpload(catalog.builtin[0].id);
    record(
      '上传图片会被压进图库（坏文件只跳过），内置图删不掉',
      imp.ok === true &&
        imp.added === 1 &&
        imp.skipped.length === 1 &&
        afterImp.uploads.length === 1 &&
        dropBuiltin.ok === false &&
        dropBuiltin.error === 'builtin',
      'added=' + imp.added + ' skipped=' + imp.skipped.length +
        ' uploads=' + afterImp.uploads.length + ' builtin-del=' + dropBuiltin.error
    );

    // 上传的图在界面里能删
    await js('document.getElementById("fxcClose").click(); true');
    await sleep(200);
    await js('document.getElementById("fxCardsOpen").click(); true');
    await sleep(700);
    const upTile = await js(
      '(function(){var d=document.querySelectorAll("#fxcGrid .fxc-del");' +
        'var t=document.querySelector("#fxcGrid .fxc-tile .fxc-tag");' +
        'return {dels:d.length,tag:t?t.textContent:"",tiles:document.querySelectorAll("#fxcGrid .fxc-tile").length};})()'
    );
    record(
      '自己上传的图片带「我的」标签和删除按钮',
      !!upTile && upTile.dels === 1 && upTile.tag === '我的' && upTile.tiles === 11,
      JSON.stringify(upTile)
    );

    await js('(function(){var d=document.querySelector("#fxcGrid .fxc-del");if(d)d.click();return true;})()');
    await sleep(400);
    await js('document.getElementById("modalConfirm").click(); true');
    await sleep(900);
    const afterDel = await js(
      '(function(){return {tiles:document.querySelectorAll("#fxcGrid .fxc-tile").length,' +
        'dels:document.querySelectorAll("#fxcGrid .fxc-del").length,' +
        'msg:document.getElementById("fxcMsg").textContent};})()'
    );
    record(
      '删掉自己上传的图片后图库回到 10 张内置图',
      !!afterDel && afterDel.tiles === 10 && afterDel.dels === 0 && /删除/.test(afterDel.msg || ''),
      JSON.stringify(afterDel)
    );

    // 收尾：面板关掉、切回力场胶囊
    await js('document.getElementById("fxcDone").click(); true');
    await sleep(200);
    await js("document.querySelector('.sp-seg-btn[data-fx=\"field\"]').click(); true");
    await sleep(900);
    const cardsGone = await js(
      '(function(){return {left:document.querySelectorAll("#fxTrail .trail-card").length,' +
        'mode:window.__startFxState().mode};})()'
    );
    record(
      '切回力场后留影卡片从页面上清空',
      !!cardsGone && cardsGone.left === 0 && cardsGone.mode === 'field',
      JSON.stringify(cardsGone)
    );

    const persistedCards = new SettingsStore(ctl.getSettings().file).get('startFx');
    record('切回力场后设置已落盘', persistedCards === 'field', 'startFx=' + persistedCards);
    ctl.getFxCards().reset(); // 清掉测试上传的残留

    /* ---------- 40. 起始页自定义背景：持久化 / 单选 / 与粒子互斥 ---------- */
    const bgStore = ctl.getBackgrounds();
    bgStore.reset(); // 上次自测中断可能留下文件；这里用的是自测专用目录，不碰用户背景
    const bgBase = bgStore.catalog();
    record(
      '背景库默认没有文件、最多启用 1 个',
      bgBase.ok === true && bgBase.uploads.length === 0 && bgBase.enabled === null && bgBase.max === 1,
      JSON.stringify({ uploads: bgBase.uploads.length, enabled: bgBase.enabled, max: bgBase.max })
    );

    const os = require('os');
    const fakeVideo = path.join(os.tmpdir(), 'gg-selftest-bg-' + process.pid + '.mp4');
    fs.writeFileSync(fakeVideo, Buffer.from('not-a-real-video'));
    const bgSrc = path.join(
      builtinDir,
      fs.readdirSync(builtinDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))[0]
    );
    const bgImp = bgStore.importFiles([bgSrc, fakeVideo, path.join(builtinDir, 'not-here.png')]);
    try {
      fs.unlinkSync(fakeVideo);
    } catch (err) {
      /* ignore */
    }
    const bgAfter = bgStore.catalog();
    record(
      '背景文件会复制进本机（图片/视频分类，坏文件跳过，首个自动启用）',
      bgImp.ok === true &&
        bgImp.added === 2 &&
        bgImp.skipped.length === 1 &&
        bgAfter.uploads.length === 2 &&
        bgAfter.uploads[0].kind === 'image' &&
        bgAfter.uploads[1].kind === 'video' &&
        /^ggbg:\/\/media\//.test(bgAfter.uploads[0].url) &&
        bgAfter.enabled === bgAfter.uploads[0].id,
      'added=' + bgImp.added + ' skipped=' + bgImp.skipped.length +
        ' kinds=' + bgAfter.uploads.map((u) => u.kind).join(',') +
        ' enabled=' + bgAfter.enabled
    );

    const bgSecond = bgAfter.uploads[1];
    const bgSel = bgStore.setEnabled(bgSecond.id);
    const bgUnknown = bgStore.setEnabled('u:not-here.mp4');
    record(
      '背景最多启用一个（选新的会替换旧的），未知文件被拒',
      bgSel.ok === true && bgSel.enabled === bgSecond.id && bgSel.uploads.length === 2 &&
        bgUnknown.ok === false,
      'enabled=' + bgSel.enabled + ' unknown=' + bgUnknown.error
    );

    // UI：打开面板（背景启用中）→ 选「不使用背景」→ 再选背景时粒子自动关闭
    const bgBothBefore = ctl.getSettings().get('bgAllowBoth');
    await js('api.settings.set({startFx:"field",bgAllowBoth:true}); true');
    await sleep(400);
    await js('document.getElementById("bgOpen").click(); true');
    await sleep(800);
    const bgPickerUi = await js(
      '(function(){return {open:!document.getElementById("bgPanel").classList.contains("hidden"),' +
        'tiles:document.querySelectorAll("#bgGrid .fxc-tile").length,' +
        'none:!!document.querySelector("#bgGrid .fxc-tile.none-tile"),' +
        'on:document.querySelectorAll("#bgGrid .fxc-tile.on").length,' +
        'tags:Array.prototype.map.call(document.querySelectorAll("#bgGrid .fxc-tag"),' +
        'function(t){return t.textContent;}).join(","),' +
        'count:document.getElementById("bgCount").textContent};})()'
    );
    record(
      '背景面板列出「不使用背景」+ 已上传文件，当前启用项高亮',
      !!bgPickerUi &&
        bgPickerUi.open === true &&
        bgPickerUi.tiles === 3 &&
        bgPickerUi.none === true &&
        bgPickerUi.on === 1 &&
        /图片/.test(bgPickerUi.tags || '') &&
        /视频/.test(bgPickerUi.tags || '') &&
        /已启用/.test(bgPickerUi.count || ''),
      JSON.stringify(bgPickerUi)
    );

    await js('document.querySelector("#bgGrid .fxc-tile.none-tile").click(); true');
    await sleep(600);
    const bgNone = await js('window.__bgState()');
    record('可以选「不使用背景」关掉当前背景', !!bgNone && bgNone.active === null, JSON.stringify(bgNone));

    // 默认不允许背景和粒子同时开：选背景时粒子自动切到「无」
    await js('api.settings.set({startFx:"field",bgAllowBoth:false}); true');
    await sleep(400);
    await js(
      '(function(){var t=document.querySelectorAll("#bgGrid .fxc-tile:not(.none-tile)")[0];' +
        'if(t)t.click();return true;})()'
    );
    await sleep(900);
    const bgConflict = await js('({bg:window.__bgState(),fx:window.__startFxState().mode})');
    record(
      '默认背景下粒子自动关闭（二者不叠加）',
      !!bgConflict && !!bgConflict.bg.active && bgConflict.fx === 'none',
      JSON.stringify(bgConflict)
    );

    // 打开「同时显示」后，两者可以叠加
    await js('api.settings.set({bgAllowBoth:true}); true');
    await sleep(300);
    await js('document.querySelector(\'.sp-seg-btn[data-fx="field"]\').click(); true');
    await sleep(800);
    const bgBoth = await js(
      '({bg:window.__bgState(),fx:window.__startFxState().mode,' +
        'checked:document.getElementById("setBgBoth").checked})'
    );
    record(
      '打开「同时显示」后背景与粒子可以共存',
      !!bgBoth && !!bgBoth.bg.active && bgBoth.fx === 'field' && bgBoth.checked === true,
      JSON.stringify(bgBoth)
    );

    // 收尾：清掉测试背景，恢复默认设置
    await js('api.backgrounds.reset()');
    await js('api.settings.set({startFx:"field",bgAllowBoth:' + !!bgBothBefore + '}); true');
    await sleep(300);
    await js('window.__bgReload(); true');
    await js('document.getElementById("bgDone").click(); true');
    await sleep(300);
    const bgFinal = ctl.getBackgrounds().catalog();
    record(
      '测试背景已清理，设置恢复默认',
      bgFinal.uploads.length === 0 &&
        bgFinal.enabled === null &&
        ctl.getSettings().get('bgAllowBoth') === !!bgBothBefore &&
        ctl.getSettings().get('startFx') === 'field',
      'uploads=' + bgFinal.uploads.length + ' enabled=' + bgFinal.enabled
    );

    /* ---------- 41. 原子工作台：默认关闭 / 开启 / 隔离 / 退出只留当前页 ---------- */
    const wsStore = ctl.getWorkspaces();
    // 清掉上次中断可能留下的状态（自测专用 workspaces 文件，不碰用户数据）
    const wsPre = await js('window.__wsState()');
    if (wsPre && wsPre.on) {
      await js('document.getElementById("btnWs").click(); true');
      await sleep(250);
      await js('document.getElementById("modalConfirm").click(); true');
      await sleep(700);
    }
    wsStore.reset();
    await js('window.__wsDocReset(); true');

    const wsInit = await js(`(function(){
      var mem = document.getElementById('btnMem');
      var ws = document.getElementById('btnWs');
      return {
        btn: !!ws,
        title: ws ? ws.title : '',
        following: (mem && ws) ? ((mem.compareDocumentPosition(ws) & 4) === 4) : false,
        wsOn: document.body.classList.contains('ws-on'),
        state: window.__wsState(),
        views: document.querySelectorAll('#views webview').length
      };
    })()`);
    record(
      '工作台图标在内存指示器旁边，默认仍是经典布局',
      wsInit.btn === true &&
        wsInit.following === true &&
        /原子工作台/.test(wsInit.title) &&
        wsInit.wsOn === false &&
        wsInit.state.on === false &&
        wsInit.state.sidebarWidth <= 1,
      'title=' + wsInit.title + ' width=' + wsInit.state.sidebarWidth + ' views=' + wsInit.views
    );

    // 进入工作台不再弹确认，点一下直接开
    await js('document.getElementById("btnWs").click(); true');
    await sleep(900);
    const wsEnterAsk = await js(
      '({t:document.getElementById("modalTitle").textContent,' +
        'h:!document.getElementById("modalMask").classList.contains("hidden")})'
    );
    record(
      '点图标直接开启工作台，不再弹确认',
      wsEnterAsk.h === false,
      wsEnterAsk.h ? wsEnterAsk.t : 'no-confirm'
    );

    const wsOn = await js(`(function(){
      return {
        s: window.__wsState(),
        tabstrip: getComputedStyle(document.getElementById('tabstrip')).display,
        overflow: getComputedStyle(document.getElementById('wsList')).overflowY
      };
    })()`);
    record(
      '开启后侧栏展开、顶部标签收起，当前页面收进第一个工作台',
      wsOn.s.on === true &&
        wsOn.s.enabled === true &&
        wsOn.s.sidebarWidth >= 230 &&
        wsOn.tabstrip === 'none' &&
        wsOn.s.wsCount === 1 &&
        wsOn.s.workspaces[0].pages.length === wsInit.views &&
        wsOn.s.listItems === 1 &&
        wsOn.s.pageRows === 0, // 页面标签只在悬浮面板里展示，侧栏不再铺页面行
      'width=' + wsOn.s.sidebarWidth + ' tabs=' + wsInit.views + ' pages=' + wsOn.s.workspaces[0].pages.length
    );
    record(
      '工作台列表可滚轮上下滚动',
      wsOn.overflow === 'auto' || wsOn.overflow === 'scroll',
      'overflow-y=' + wsOn.overflow
    );

    const wsLook = await js(`(function(){
      var list = document.getElementById('wsList');
      var foot = document.querySelector('.ws-foot');
      var screen = list.querySelector('.ws-screen');
      return {
        screens: list.querySelectorAll('.ws-screen').length,
        shots: list.querySelectorAll('.ws-shot').length,
        dels: list.querySelectorAll('.ws-del').length,
        tilted: screen ? getComputedStyle(screen).transform !== 'none' : false,
        footOutside: foot ? !list.contains(foot) : false,
        footZ: foot ? getComputedStyle(foot).zIndex : ''
      };
    })()`);
    record(
      '工作台改成斜着的屏幕卡片，每张都有删除按钮',
      wsLook.screens === wsOn.s.listItems &&
        wsLook.shots === wsOn.s.listItems &&
        wsLook.dels === wsOn.s.listItems &&
        wsLook.tilted === true,
      'screens=' + wsLook.screens + ' shots=' + wsLook.shots + ' tilted=' + wsLook.tilted
    );
    record(
      '底部「＋」固定在列表外，卡片再多也盖不住',
      wsLook.footOutside === true && wsLook.footZ !== 'auto' && Number(wsLook.footZ) >= 1,
      'outside=' + wsLook.footOutside + ' z=' + wsLook.footZ
    );

    await js('document.getElementById("wsNewPage").click(); true');
    await sleep(300);
    await js('document.getElementById("wsNewPage").click(); true');
    await sleep(350);
    const wsPages = await js('window.__wsState()');
    const wsAId = wsPages.workspaces[0].id;
    record(
      '页面只在悬浮面板展示：「＋ 页面」追加进工作台记录，侧栏不铺页面行',
      wsPages.pageRows === 0 && wsPages.workspaces[0].pages.length === wsInit.views + 2,
      'pageRows=' + wsPages.pageRows + ' records=' + wsPages.workspaces[0].pages.length
    );

    // 同一个网址、两个工作台：cookie 不能串
    const wsUrlA = 'http://127.0.0.1:' + port + '/a.html';
    await js('go("' + wsUrlA + '"); true');
    await waitFor('工作台页面加载 A', async () => {
      const v = ctl.getView();
      return v && v.getURL() === wsUrlA;
    });
    const cookieA1 = await ctl.getView().executeJavaScript(
      'document.cookie="ggws=visita; path=/"; document.cookie'
    );
    const wsAAfterNav = await js('window.__wsState()');
    const pageAId = wsAAfterNav.workspaces[0].activePageId;
    record('工作台页面能正常访问网站并写入 cookie', /ggws=visita/.test(String(cookieA1)), String(cookieA1));

    // 卡片上的缩略图来自 webview.capturePage，异步抓帧，给足时间
    let wsShotLen = 0;
    await waitFor(
      '工作台卡片抓到页面缩略图',
      async () => {
        const shot = await js(`(function(){
          var img = document.querySelector('#wsList .ws-shot-img');
          var src = img ? String(img.getAttribute('src') || '') : '';
          return /^data:image\\//.test(src) ? src.length : 0;
        })()`);
        wsShotLen = Number(shot) || 0;
        return wsShotLen > 0;
      },
      20000
    );
    record('工作台卡片里能看到页面实时画面', wsShotLen > 0, 'dataURL=' + wsShotLen + 'B');

    await js('document.getElementById("wsNewWs").click(); true');
    await sleep(450);
    const wsBCreated = await js('window.__wsState()');
    const wsB = wsBCreated.workspaces.filter((w) => w.id !== wsAId)[0];
    const pageBId = wsB && wsB.pages[0] ? wsB.pages[0].id : '';
    await waitFor('新工作台成为当前页', async () => {
      const st = await js('window.__wsState()');
      const hit = st.tabs.filter((t) => t.wsId === (wsB && wsB.id) && t.gid)[0];
      if (!hit) return false;
      const v = ctl.getView();
      return v && v.id === hit.gid;
    });
    await js('go("' + wsUrlA + '"); true');
    await waitFor('第二工作台加载同站', async () => {
      const v = ctl.getView();
      return v && v.getURL() === wsUrlA;
    });
    const cookieB = await ctl.getView().executeJavaScript('document.cookie');
    record(
      '不同工作台登录同一个网站，cookie 相互隔离',
      !!wsB && !/ggws=visita/.test(String(cookieB)),
      'B cookie=' + JSON.stringify(cookieB)
    );

    const wsTabs = (await js('window.__wsState()')).tabs;
    const tabA = wsTabs.filter((t) => t.wsId === wsAId && t.pageId === pageAId)[0];
    const tabB = wsTabs.filter((t) => t.wsId === (wsB && wsB.id))[0];
    record(
      '工作台页面挂在独立分区上，分区同样套用安全策略',
      !!tabA &&
        !!tabB &&
        tabA.partition === 'persist:ws-' + wsAId &&
        tabB.partition === 'persist:ws-' + wsB.id &&
        ctl.isSessionSecured('persist:ws-' + wsAId) === true &&
        ctl.isSessionSecured('persist:ws-' + wsB.id) === true,
      'A=' + (tabA && tabA.partition) + ' B=' + (tabB && tabB.partition)
    );

    /* ---------- 41b. 单个标签页静音 ---------- */
    // 工作台模式下标签栏是隐藏的，但按钮还在 DOM 里；脚本点击与用户点击走同一个处理器
    const tabMute = await js(`(function(){
      var el = document.querySelector('#tabstrip .tab[data-id="${tabA.id}"] .tab-sound');
      if (!el) return { ok: false };
      el.click();
      var st = window.__wsState();
      var hit = st.tabs.filter(function (t) { return t.id === ${tabA.id}; })[0];
      return { ok: true, muted: !!(hit && hit.muted), cls: el.parentNode.className };
    })()`);
    const mainMuteA = await waitFor('标签静音下达到内核', async () => {
      const snap = await js('window.browserAPI.mem.get()');
      const hit = ((snap && snap.tabs) || []).filter((t) => t.id === tabA.gid)[0];
      return hit && hit.muted ? hit : null;
    }, 8000);
    record(
      '单个标签页可以独立静音',
      tabMute.ok === true && tabMute.muted === true && /muted/.test(tabMute.cls) && !!mainMuteA,
      'muted=' + tabMute.muted + ' 内核=' + !!(mainMuteA && mainMuteA.muted)
    );

    await js(`(function(){
      var el = document.querySelector('#tabstrip .tab[data-id="${tabA.id}"] .tab-sound');
      if (el) el.click();
      return !!el;
    })()`);
    await sleep(250);
    const tabUnmute = await js(`(function(){
      var st = window.__wsState();
      var hit = st.tabs.filter(function (t) { return t.id === ${tabA.id}; })[0];
      return { muted: !!(hit && hit.muted) };
    })()`);
    record('单个标签页可以取消静音', tabUnmute.muted === false, 'muted=' + tabUnmute.muted);

    // 侧栏不再铺页面行：切工作台直接点卡片
    await js(
      '(function(){var el=document.querySelector(\'.ws-item[data-ws="' + wsAId + '"] .ws-screen\');' +
        'if(el)el.click();return !!el;})()'
    );
    const gidA = (tabA || {}).gid;
    await waitFor('切回工作台 A', async () => {
      const v = ctl.getView();
      return v && v.id === gidA;
    });
    const cookieA2 = await ctl.getView().executeJavaScript('document.cookie');
    record('切回原来的工作台，登录状态还在', /ggws=visita/.test(String(cookieA2)), 'A=' + JSON.stringify(cookieA2));

    // 关闭 B 的页面：先点卡片切回 B，等它真正激活后再点顶部标签上的关闭按钮
    await js(
      '(function(){var el=document.querySelector(\'.ws-item[data-ws="' + wsB.id + '"] .ws-screen\');' +
        'if(el)el.click();return !!el;})()'
    );
    await waitFor('B 工作台成为当前页', async () => {
      const st = await js('window.__wsState()');
      return st.activeId === wsB.id;
    });

    /* ---------- 41c. 工作台级静音：批量生效 + 持久化 + 新页面继承 ---------- */
    await js(
      '(function(){var el=document.querySelector(\'.ws-item[data-ws="' + wsB.id + '"] .ws-sound\');' +
        'if(el)el.click();return !!el;})()'
    );
    await sleep(450);
    const wsMute = await js(`(function(){
      var st = window.__wsState();
      var b = st.workspaces.filter(function (w) { return w.id === '${wsB.id}'; })[0];
      var mine = st.tabs.filter(function (t) { return t.wsId === '${wsB.id}' && t.gid; })[0];
      var other = st.tabs.filter(function (t) { return t.wsId === '${wsAId}' && t.gid; })[0];
      var card = document.querySelector('.ws-item[data-ws="${wsB.id}"]');
      return {
        bMute: !!(b && b.mute),
        tabMuted: !!(mine && mine.muted),
        otherMuted: !!(other && other.muted),
        cardMuted: !!(card && card.classList.contains('muted'))
      };
    })()`);
    const mainMuteB = await waitFor('工作台静音下达到内核', async () => {
      const snap = await js('window.browserAPI.mem.get()');
      const hit = ((snap && snap.tabs) || []).filter((t) => t.id === tabB.gid)[0];
      return hit && hit.muted ? hit : null;
    }, 8000);
    record(
      '静音工作台会批量静音它的标签页，且不影响其他工作台',
      wsMute.bMute === true &&
        wsMute.tabMuted === true &&
        wsMute.otherMuted === false &&
        wsMute.cardMuted === true &&
        !!mainMuteB,
      'ws=' + wsMute.bMute + ' tab=' + wsMute.tabMuted + ' 其他=' + wsMute.otherMuted
    );

    const WorkspaceStore = require('./workspaces');
    let wsDiskMute = false;
    await waitFor('工作台静音写入磁盘', () => {
      try {
        const doc = new WorkspaceStore({ file: wsStore.file }).read();
        const b = doc.workspaces.filter((w) => w.id === wsB.id)[0];
        wsDiskMute = !!(b && b.mute);
        return wsDiskMute;
      } catch (err) {
        return false;
      }
    }, 8000);
    record('工作台静音状态写入磁盘（重读仍在）', wsDiskMute === true, wsStore.file);

    // 静音中的工作台里新开页面，必须自动继承静音
    await js('document.getElementById("wsNewPage").click(); true');
    await waitFor('B 新页面挂载', async () => {
      const st = await js('window.__wsState()');
      return st.tabs.some((t) => t.wsId === wsB.id && t.pageId !== pageBId && t.gid);
    }, 8000);
    const inherit = await js(`(function(){
      var st = window.__wsState();
      var fresh = st.tabs.filter(function (t) {
        return t.wsId === '${wsB.id}' && t.pageId !== '${pageBId}' && t.gid;
      })[0];
      var b = st.workspaces.filter(function (w) { return w.id === '${wsB.id}'; })[0];
      return { has: !!fresh, muted: !!(fresh && fresh.muted), pages: b ? b.pages.length : 0 };
    })()`);
    record(
      '静音工作台里新开的页面自动继承静音',
      inherit.has === true && inherit.muted === true && inherit.pages === 2,
      'newTab=' + inherit.has + ' muted=' + inherit.muted + ' pages=' + inherit.pages
    );

    // 收掉这张新页面，恢复 B 原有结构；再取消工作台静音
    await js(
      '(function(){var el=document.querySelector("#tabstrip .tab.active .tab-close");' +
        'if(el)el.click();return !!el;})()'
    );
    await sleep(500);
    await js(
      '(function(){var el=document.querySelector(\'.ws-item[data-ws="' + wsB.id + '"] .ws-sound\');' +
        'if(el)el.click();return !!el;})()'
    );
    await sleep(450);
    const wsUnmute = await js(`(function(){
      var st = window.__wsState();
      var b = st.workspaces.filter(function (w) { return w.id === '${wsB.id}'; })[0];
      var mine = st.tabs.filter(function (t) { return t.wsId === '${wsB.id}' && t.gid; })[0];
      return { bMute: !!(b && b.mute), tabMuted: !!(mine && mine.muted) };
    })()`);
    record(
      '取消工作台静音会恢复它名下的标签页',
      wsUnmute.bMute === false && wsUnmute.tabMuted === false,
      'ws=' + wsUnmute.bMute + ' tab=' + wsUnmute.tabMuted
    );

    await js(
      '(function(){var el=document.querySelector("#tabstrip .tab.active .tab-close");' +
        'if(el)el.click();return !!el;})()'
    );
    await sleep(400);
    const wsAfterClose = await js('window.__wsState()');
    const wsBAfter = wsAfterClose.workspaces.filter((w) => w.id === wsB.id)[0];
    // 当前工作台的最后一个页面被关掉时，会自动补一张空白页接住窗口；
    // 断言旧页面记录被删掉、出现的是一张新的空白页
    const wsBAfterNew = wsBAfter && wsBAfter.pages[0] ? wsBAfter.pages[0] : null;
    record(
      '关闭页面会同时删掉侧栏记录（当前工作台删光后自动补一张空白页）',
      !!wsBAfterNew &&
        wsBAfter.pages.length === 1 &&
        wsBAfterNew.id !== pageBId &&
        !wsBAfterNew.url,
      'B pages=' + (wsBAfter ? wsBAfter.pages.length : 'n/a') +
        ' oldGone=' + String(!!wsBAfterNew && wsBAfterNew.id !== pageBId) +
        ' blank=' + String(!!wsBAfterNew && !wsBAfterNew.url)
    );

    await js('document.getElementById("btnWs").click(); true');
    await sleep(250);
    const wsExitAsk = await js(
      '({t:document.getElementById("modalTitle").textContent,' +
        'h:!document.getElementById("modalMask").classList.contains("hidden")})'
    );
    record(
      '再次点图标询问是否退出工作台',
      wsExitAsk.h === true && /退出原子工作台/.test(wsExitAsk.t),
      wsExitAsk.t
    );

    await js('document.getElementById("modalConfirm").click(); true');
    await sleep(800);
    const wsExit = await js(`(function(){
      return {
        s: window.__wsState(),
        views: document.querySelectorAll('#views webview').length,
        wsOn: document.body.classList.contains('ws-on'),
        tabstrip: getComputedStyle(document.getElementById('tabstrip')).display,
        width: document.getElementById('wsSidebar').getBoundingClientRect().width
      };
    })()`);
    const wsStored = wsStore.read();
    const storedPages = wsStored.workspaces.reduce((n, w) => n + w.pages.length, 0);
    record(
      '退出后只保留当前页面，其余 webview 全部销毁',
      wsExit.s.on === false &&
        wsExit.wsOn === false &&
        wsExit.views === 1 &&
        wsExit.s.tabs.length === 1,
      'views=' + wsExit.views + ' tabs=' + wsExit.s.tabs.length
    );
    record(
      '退出后侧栏收起、顶部标签恢复',
      wsExit.tabstrip !== 'none' && wsExit.width < 2,
      'tabstrip=' + wsExit.tabstrip + ' width=' + wsExit.width
    );
    record(
      '退出后工作台记录清空，只留下当前这个页面',
      wsExit.s.enabled === false &&
        wsStored.enabled === false &&
        wsStored.workspaces.length === 0 &&
        storedPages === 0,
      'ws=' + wsStored.workspaces.length + ' pages=' + storedPages
    );

    // 再次开启不再弹确认；工作台已在退出时清空，会新建一个把当前页面收进去
    await js('document.getElementById("btnWs").click(); true');
    await sleep(900);
    const wsBack = await js('window.__wsState()');
    record(
      '退出清空后再次开启，从空白新建工作台收下当前页面',
      wsBack.on === true &&
        wsBack.wsCount === 1 &&
        wsBack.tabs.length === 1 &&
        wsBack.workspaces[0].pages.length === 1,
      'wsCount=' + wsBack.wsCount + ' liveTabs=' + wsBack.tabs.length
    );

    /* ---------- 41d. 内存明细：工作台分组 + 从浮层关闭工作台 ---------- */
    const memWsPanel = await js('window.__memRefresh()');
    record(
      '工作台模式下内存浮层按工作台分组，组头带合计和关闭按钮',
      !!memWsPanel &&
        memWsPanel.heads.length === 1 &&
        memWsPanel.heads[0].close === true &&
        /MB|GB/.test(memWsPanel.heads[0].mb || '') &&
        memWsPanel.rows.length === wsBack.tabs.filter((t) => t.gid).length &&
        memWsPanel.rows.every((r) => r.ws && r.reload && r.close),
      'heads=' + (memWsPanel && memWsPanel.heads.length) + ' rows=' + (memWsPanel && memWsPanel.rows.length)
    );

    const wsCardMem = await js(`(function(){
      var el = document.querySelector('#wsList .ws-item .ws-mem');
      return el ? String(el.textContent || '') : '';
    })()`);
    record('工作台卡片角上显示内存合计', /MB|GB/.test(wsCardMem), 'mem=' + wsCardMem);

    await js(
      '(function(){var b=document.querySelector(".mem-ws-head .mem-ws-close");if(!b)return false;b.click();return true;})()'
    );
    await sleep(300);
    const memCloseAsk = await js(
      '({t:document.getElementById("modalTitle").textContent,' +
        'h:!document.getElementById("modalMask").classList.contains("hidden")})'
    );
    record(
      '从内存浮层关闭工作台会先确认，避免误删',
      memCloseAsk.h === true && /删除工作台/.test(memCloseAsk.t),
      memCloseAsk.t
    );
    await js('document.getElementById("modalConfirm").click(); true');
    await sleep(900);
    const wsAfterMemClose = await js('window.__wsState()');
    const wsFreshId = wsAfterMemClose.workspaces[0] ? wsAfterMemClose.workspaces[0].id : '';
    record(
      '确认后工作台连同页面一起关闭，并自动补一张空白页',
      wsAfterMemClose.on === true &&
        wsAfterMemClose.wsCount === 1 &&
        !!wsFreshId &&
        wsFreshId !== wsBack.workspaces[0].id &&
        wsAfterMemClose.tabs.length === 1,
      'ws=' + wsAfterMemClose.wsCount + ' tabs=' + wsAfterMemClose.tabs.length
    );

    // 收尾：退出 → 清独立分区 → 清自测文件
    await js('document.getElementById("btnWs").click(); true');
    await sleep(250);
    await js('document.getElementById("modalConfirm").click(); true');
    await sleep(600);
    await js(
      'Promise.all([api.workspaces.clearPartition("' + wsAId + '"),api.workspaces.clearPartition("' + wsB.id + '")' +
        (wsFreshId ? ',api.workspaces.clearPartition("' + wsFreshId + '")' : '') +
        ']); true'
    );
    await sleep(300);
    wsStore.reset();
    await js('window.__wsDocReset(); true');
    const wsFinal = await js('window.__wsState()');
    record(
      '测试工作台与独立登录分区已清理',
      wsFinal.on === false && wsFinal.wsCount === 0 && wsStore.read().workspaces.length === 0,
      'on=' + wsFinal.on + ' ws=' + wsFinal.wsCount
    );

    /* ---------- 42. 内存明细清理（经典模式） ---------- */
    await js('document.getElementById("btnNewTab").click(); true');
    await sleep(400);
    await js('document.getElementById("btnNewTab").click(); true');
    await sleep(900);
    const memFlat = await js('window.__memRefresh()');
    record(
      '经典模式下每个标签页一行，行内带刷新和关闭按钮',
      !!memFlat && memFlat.rows.length === 3 && memFlat.rows.every((r) => r.reload && r.close),
      'rows=' + (memFlat && memFlat.rows.length)
    );
    record(
      '内存构成按「页面 / Flash 插件 / GPU」等进程类型拆分',
      !!memFlat && memFlat.chips.some((c) => c.key === 'tab') && memFlat.chips.length >= 2,
      memFlat ? memFlat.chips.map((c) => c.label).join(' / ') : 'no panel'
    );

    const memCloseOne = await js(`(function(){
      var rows = document.querySelectorAll('#memTipList .mem-row');
      for (var i = rows.length - 1; i >= 0; i -= 1) {
        if (!rows[i].classList.contains('is-active')) {
          var btn = rows[i].querySelector('.mem-act[data-act="close"]');
          if (btn) { btn.click(); return true; }
        }
      }
      return false;
    })()`);
    await sleep(700);
    const memAfterOne = await js(
      '({tabs: document.querySelectorAll("#tabstrip .tab").length, panel: window.__memPanel()})'
    );
    record(
      '点内存明细里的关闭按钮能直接关掉页面',
      memCloseOne === true && memAfterOne.tabs === 2 && memAfterOne.panel.rows.length === 2,
      'tabs=' + memAfterOne.tabs + ' rows=' + memAfterOne.panel.rows.length
    );

    await js('document.getElementById("memTipCloseOthers").click(); true');
    await sleep(300);
    const closeOthersAsk = await js(
      '({t:document.getElementById("modalTitle").textContent,' +
        'h:!document.getElementById("modalMask").classList.contains("hidden")})'
    );
    record(
      '「关闭其他页面」先确认再执行',
      closeOthersAsk.h === true && /关闭其他/.test(closeOthersAsk.t),
      closeOthersAsk.t
    );
    await js('document.getElementById("modalConfirm").click(); true');
    await sleep(900);
    const memAfterBulk = await js(
      '({tabs: document.querySelectorAll("#tabstrip .tab").length,' +
        'active: !!document.querySelector("#tabstrip .tab.active")})'
    );
    record(
      '确认后只留下当前页面',
      memAfterBulk.tabs === 1 && memAfterBulk.active === true,
      'tabs=' + memAfterBulk.tabs
    );

    /* ---------- 43. 起始页简笔画小恐龙闯关 ---------- */
    const dinoWasHidden = await js(
      'document.getElementById("startPage").classList.contains("hidden")'
    );
    await js('document.getElementById("startPage").classList.remove("hidden"); true');
    await sleep(300);
    // 先切到力场并画出粒子，再切到恐龙闯关：验证两者互斥、同一时间只存在一个
    await js('document.querySelector(\'.sp-seg-btn[data-fx="field"]\').click(); true');
    await sleep(400);
    const beforeDino = await js(
      'window.__fxPump ? window.__fxPump(30) : window.__startFxState()'
    );
    const fieldPixBefore = await js(
      '(function(){var c=document.getElementById("startFx");var d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;var n=0;' +
        'for(var i=3;i<d.length;i+=4){if(d[i]>4)n++;}return n;})()'
    );
    await js('document.querySelector(\'.sp-seg-btn[data-fx="dino"]\').click(); true');
    await waitFor(
      'dino game ready',
      () => js('!!window.__dinoState && !!window.__dinoState().active && !!window.__dinoState().gameW'),
      8000
    );
    const dinoExcl = await js(`(function(){
      var st = window.__startFxState();
      var ds = window.__dinoState();
      var sp = document.getElementById('startPage');
      var c = document.getElementById('startFx');
      var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      var painted = 0;
      for (var i = 3; i < d.length; i += 4) { if (d[i] > 4) painted++; }
      var trail = document.getElementById('fxTrail');
      var btn = document.querySelector('#setStartFx .sp-seg-btn.active');
      return {
        mode: st.mode, fxRunning: st.fxRunning, lkRunning: st.lkRunning,
        cardsAlive: st.cardsAlive, trail: trail ? trail.children.length : -1,
        painted: painted, dinoActive: ds.active, fxDino: sp.classList.contains('fx-dino'),
        game: getComputedStyle(document.getElementById('dinoGame')).display,
        score: getComputedStyle(document.getElementById('dinoScore')).display,
        scene: getComputedStyle(document.getElementById('dinoSky')).display,
        activeBtn: btn ? btn.dataset.fx : null
      };
    })()`);
    const dinoPersisted = new SettingsStore(ctl.getSettings().file).get('startFx');
    record(
      '恐龙闯关属于粒子效果之一：选中后力场/点线/卡片全停且画布清空，只显示恐龙',
      !!fieldPixBefore && fieldPixBefore > 100 &&
        !!beforeDino && beforeDino.mode === 'field' &&
        !!dinoExcl &&
        dinoExcl.mode === 'dino' &&
        dinoExcl.fxRunning === false &&
        dinoExcl.lkRunning === false &&
        dinoExcl.cardsAlive === 0 &&
        dinoExcl.trail === 0 &&
        dinoExcl.painted === 0 &&
        dinoExcl.dinoActive === true &&
        dinoExcl.fxDino === true &&
        dinoExcl.game === 'block' &&
        dinoExcl.score === 'flex' &&
        dinoExcl.scene === 'block' &&
        dinoExcl.activeBtn === 'dino' &&
        dinoPersisted === 'dino',
      JSON.stringify({ fieldPixBefore: fieldPixBefore, excl: dinoExcl, persisted: dinoPersisted })
    );
    const dinoOldBest = await js('localStorage.getItem("gg-dino-best")');
    await js(
      'window.__dinoSetLoop(false); window.__dinoAuto(false);' +
        'localStorage.removeItem("gg-dino-best"); window.__dinoReloadBest(); true'
    );
    await sleep(100);
    const dinoEntry = await js('window.__dinoState()');
    record(
      '刚切到恐龙闯关时不接受玩家操控，显示「开始游戏」按钮',
      !!dinoEntry &&
        dinoEntry.mode === 'demo' &&
        dinoEntry.demo === true &&
        dinoEntry.alive === true &&
        dinoEntry.startVisible === true &&
        dinoEntry.overVisible === false &&
        dinoEntry.countVisible === false &&
        dinoEntry.score === 0,
      JSON.stringify({
        mode: dinoEntry.mode,
        startVisible: dinoEntry.startVisible,
        over: dinoEntry.overVisible,
        count: dinoEntry.countVisible
      })
    );

    // 演示模式：点空白处不会跳，障碍靠近时电脑自己起跳；不计分也不覆盖最高分
    const dinoDemoAi = await js(`(function(){
      window.__dinoReset('demo');
      var sp = document.getElementById('startPage');
      sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
      sp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      var idle = window.__dinoState();
      window.__dinoSpawn('rock', 130);
      var mid = window.__dinoPump(300);
      var after = window.__dinoPump(900);
      return { idle: idle, mid: mid, after: after };
    })()`);
    record(
      '演示模式下点击不响应，障碍靠近时电脑自动起跳且不计分',
      !!dinoDemoAi &&
        dinoDemoAi.idle.mode === 'demo' &&
        dinoDemoAi.idle.jumps === 0 &&
        dinoDemoAi.idle.vy === 0 &&
        dinoDemoAi.mid.mode === 'demo' &&
        dinoDemoAi.mid.jumps >= 1 &&
        dinoDemoAi.mid.dy > 0 &&
        dinoDemoAi.after.mode === 'demo' &&
        dinoDemoAi.after.alive === true &&
        dinoDemoAi.after.score === 0 &&
        dinoDemoAi.after.best === 0,
      JSON.stringify({
        idle: { mode: dinoDemoAi.idle.mode, jumps: dinoDemoAi.idle.jumps },
        mid: { jumps: dinoDemoAi.mid.jumps, dy: dinoDemoAi.mid.dy },
        after: { mode: dinoDemoAi.after.mode, alive: dinoDemoAi.after.alive, score: dinoDemoAi.after.score }
      })
    );

    // 演示模式：遇到高石柱会靠近最高点自动补一次二段跳
    const dinoDemoPillar = await js(`(function(){
      window.__dinoReset('demo');
      window.__dinoSpawn('pillar', 560);
      var maxJumps = 0;
      for (var i = 0; i < 90; i++) {
        var s = window.__dinoPump(25);
        if (s.jumps > maxJumps) maxJumps = s.jumps;
      }
      var end = window.__dinoState();
      return { maxJumps: maxJumps, alive: end.alive, mode: end.mode, obstacles: end.obstacles };
    })()`);
    record(
      '演示模式遇到高石柱会自动二段跳越过去',
      !!dinoDemoPillar &&
        dinoDemoPillar.maxJumps === 2 &&
        dinoDemoPillar.alive === true &&
        dinoDemoPillar.mode === 'demo' &&
        dinoDemoPillar.obstacles === 0,
      JSON.stringify(dinoDemoPillar)
    );

    // 点「开始游戏」→ 立刻隐藏按钮，进入 3-2-1 倒计时，结束后才由玩家操控
    const dinoStartClick = await js(`(function(){
      window.__dinoReset('demo');
      var btn = document.getElementById('dinoStartBtn');
      var r = btn.getBoundingClientRect();
      var cs = getComputedStyle(btn);
      btn.click();
      var s0 = window.__dinoState();
      var s1 = window.__dinoPump(1000);
      var s2 = window.__dinoPump(1000);
      var s3 = window.__dinoPump(1200);
      return {
        before: {
          w: Math.round(r.width), h: Math.round(r.height),
          cursor: cs.cursor, transition: cs.transitionProperty,
          insideStrip: Math.abs((r.top + r.height / 2) - (document.getElementById('startPage').getBoundingClientRect().bottom - document.getElementById('dinoGame').getBoundingClientRect().height / 2)) < 30
        },
        s0: s0, s1: s1, s2: s2, s3: s3
      };
    })()`);
    record(
      '点「开始游戏」后按钮消失，出现 3-2-1 倒计时，结束后进入玩家操控',
      !!dinoStartClick &&
        dinoStartClick.before.w > 120 &&
        dinoStartClick.before.h > 40 &&
        dinoStartClick.before.cursor === 'pointer' &&
        /transform/.test(dinoStartClick.before.transition || '') &&
        dinoStartClick.before.insideStrip === true &&
        dinoStartClick.s0.mode === 'countdown' &&
        dinoStartClick.s0.startVisible === false &&
        dinoStartClick.s0.overVisible === false &&
        dinoStartClick.s0.countVisible === true &&
        dinoStartClick.s0.countText === '3' &&
        Math.abs(dinoStartClick.s0.countdown - 3) < 0.15 &&
        dinoStartClick.s1.countText === '2' &&
        dinoStartClick.s2.countText === '1' &&
        dinoStartClick.s3.mode === 'play' &&
        dinoStartClick.s3.alive === true &&
        dinoStartClick.s3.countVisible === false &&
        dinoStartClick.s3.startVisible === false,
      JSON.stringify({
        before: dinoStartClick.before,
        s0: { mode: dinoStartClick.s0.mode, text: dinoStartClick.s0.countText, start: dinoStartClick.s0.startVisible },
        s1: { text: dinoStartClick.s1.countText },
        s2: { text: dinoStartClick.s2.countText },
        s3: { mode: dinoStartClick.s3.mode, alive: dinoStartClick.s3.alive }
      })
    );
    await js('window.__dinoReset(); true');
    await sleep(100);

    const dinoLayout = await js(`(function(){
      var sp = document.getElementById('startPage');
      var g = document.getElementById('dinoGame');
      var sc = document.getElementById('dinoScore');
      var c = document.getElementById('dinoCanvas');
      var sky = document.getElementById('dinoSky');
      var skyBox = document.getElementById('startSky');
      if (!sp || !g || !sc || !c || !sky || !skyBox) return { missing: true };
      var pr = sp.getBoundingClientRect();
      var gr = g.getBoundingClientRect();
      var sr = sc.getBoundingClientRect();
      var br = skyBox.getBoundingClientRect();
      var cr = c.getBoundingClientRect();
      var st = window.__dinoState();
      return {
        gw: Math.round(gr.width), gh: Math.round(gr.height),
        gameBottom: Math.round(pr.bottom - gr.bottom),
        gameTop: Math.round(gr.top - pr.top),
        scoreRight: Math.round(pr.right - sr.right),
        scoreTop: Math.round(sr.top - pr.top),
        scoreVisible: getComputedStyle(sc).display !== 'none' && sr.width > 40 && sr.height > 10,
        skyH: Math.round(br.height),
        innerInSky: !!document.querySelector('#startSky .start-inner'),
        canvasW: c.width, canvasH: c.height,
        canvasCssH: Math.round(cr.height),
        canvasTop: Math.round(cr.top - pr.top),
        canvasZ: parseInt(getComputedStyle(c).zIndex, 10) || 0,
        skyZ: parseInt(getComputedStyle(sky).zIndex, 10) || 0,
        skyCanvasW: sky.width, skyCanvasH: sky.height,
        horizon: st.horizon,
        pageH: Math.round(pr.height),
        scoreText: st.scoreText, bestText: st.bestText,
        alive: st.alive, overVisible: st.overVisible
      };
    })()`);
    record(
      '起始页下方是独立闯关游戏区，上方承载 logo/搜索，右上角有记分板',
      !!dinoLayout &&
        !dinoLayout.missing &&
        dinoLayout.gw > 200 &&
        dinoLayout.gh >= 150 &&
        dinoLayout.gameBottom <= 2 &&
        dinoLayout.gameTop > 100 &&
        dinoLayout.skyH > 100 &&
        dinoLayout.innerInSky === true &&
        dinoLayout.scoreVisible === true &&
        dinoLayout.scoreTop >= 4 &&
        dinoLayout.scoreTop <= 48 &&
        dinoLayout.scoreRight >= 6 &&
        dinoLayout.scoreRight <= 70 &&
        dinoLayout.canvasW > 0 &&
        dinoLayout.canvasH > 0 &&
        dinoLayout.skyCanvasW > 0 &&
        dinoLayout.skyCanvasH > 0 &&
        Math.abs(dinoLayout.horizon - dinoLayout.gameTop) <= 2 &&
        dinoLayout.alive === true &&
        dinoLayout.overVisible === false &&
        dinoLayout.scoreText === '0' &&
        dinoLayout.bestText === '0',
      JSON.stringify(dinoLayout)
    );
    record(
      '游戏层画布铺满整页且层级在所有图层最上方，恐龙不会被裁切或遮盖',
      !!dinoLayout &&
        Math.abs(dinoLayout.canvasCssH - dinoLayout.pageH) <= 2 &&
        Math.abs(dinoLayout.canvasTop) <= 2 &&
        dinoLayout.canvasZ > dinoLayout.skyZ &&
        dinoLayout.canvasZ >= 6,
      JSON.stringify({
        canvasCssH: dinoLayout.canvasCssH,
        pageH: dinoLayout.pageH,
        canvasTop: dinoLayout.canvasTop,
        canvasZ: dinoLayout.canvasZ,
        skyZ: dinoLayout.skyZ
      })
    );

    // 点击空白处起跳；点输入框不触发跳跃
    const dinoClickJump = await js(`(function(){
      window.__dinoReset();
      var sp = document.getElementById('startPage');
      sp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return window.__dinoState();
    })()`);
    const dinoInputClick = await js(`(function(){
      window.__dinoReset();
      document.getElementById('startInput').click();
      return window.__dinoState();
    })()`);
    record(
      '点击空白处小恐龙起跳，点输入框不误触发',
      !!dinoClickJump &&
        dinoClickJump.jumps === 1 &&
        dinoClickJump.vy > 0 &&
        dinoClickJump.dy === 0 &&
        !!dinoInputClick &&
        dinoInputClick.jumps === 0 &&
        dinoInputClick.vy === 0,
      'click=' + JSON.stringify({ jumps: dinoClickJump.jumps, vy: dinoClickJump.vy }) +
        ' / input=' + JSON.stringify({ jumps: dinoInputClick.jumps, vy: dinoInputClick.vy })
    );

    // 按下鼠标（pointerdown）就立刻起跳；一次点击配对产生的 click 不重复触发
    const dinoDownJump = await js(`(function(){
      window.__dinoReset();
      var sp = document.getElementById('startPage');
      sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
      var s1 = window.__dinoState();
      sp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      var s2 = window.__dinoState();
      return { down: s1, afterClick: s2 };
    })()`);
    record(
      '按下即起跳（pointerdown），同一次点击的 click 不会跳两下',
      !!dinoDownJump &&
        !!dinoDownJump.down &&
        dinoDownJump.down.jumps === 1 &&
        dinoDownJump.down.vy > 0 &&
        !!dinoDownJump.afterClick &&
        dinoDownJump.afterClick.jumps === 1 &&
        dinoDownJump.afterClick.vy === dinoDownJump.down.vy,
      JSON.stringify({
        jumps: dinoDownJump && dinoDownJump.down.jumps,
        vy: dinoDownJump && dinoDownJump.down.vy,
        afterClick: dinoDownJump && dinoDownJump.afterClick.jumps
      })
    );

    // 空中再点一次二段跳；第三次不叠加；落地后恢复
    await js(`(function(){
      window.__dinoReset();
      document.getElementById('startPage').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return true;
    })()`);
    const dinoDj1 = await js('window.__dinoState()');
    await js('window.__dinoPump(150); true');
    const dinoDjMid = await js('window.__dinoState()');
    await js(
      "document.getElementById('startPage').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"
    );
    const dinoDj2 = await js('window.__dinoState()');
    await js(
      "document.getElementById('startPage').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"
    );
    const dinoDj3 = await js('window.__dinoState()');
    const dinoDjLand = await js('window.__dinoPump(1200)');
    record(
      '空中连续点击可二段跳，第三次不生效，落地后归零',
      !!dinoDj1 &&
        dinoDj1.jumps === 1 &&
        dinoDjMid.jumps === 1 &&
        dinoDjMid.dy > 20 &&
        dinoDj2.jumps === 2 &&
        dinoDj2.vy > 0 &&
        dinoDj3.jumps === 2 &&
        dinoDj3.vy === dinoDj2.vy &&
        dinoDjLand.alive === true &&
        dinoDjLand.dy === 0 &&
        dinoDjLand.jumps === 0,
      'j1=' + dinoDj1.jumps + ' midDy=' + dinoDjMid.dy + ' j2=' + dinoDj2.jumps +
        ' vy2=' + dinoDj2.vy + ' j3=' + dinoDj3.jumps + ' land=' + dinoDjLand.dy
    );

    // 跳过石头 → 得分 +1，记分板同步
    await js('window.__dinoReset(); window.__dinoSpawn("rock", 90); true');
    await js(
      "document.getElementById('startPage').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"
    );
    const dinoScore1 = await js('window.__dinoPump(800)');
    record(
      '跳过石头后得分 +1，记分板和最高分同步',
      !!dinoScore1 &&
        dinoScore1.alive === true &&
        dinoScore1.score === 1 &&
        dinoScore1.scoreText === '1' &&
        dinoScore1.bestText === '1',
      JSON.stringify({
        alive: dinoScore1.alive,
        score: dinoScore1.score,
        scoreText: dinoScore1.scoreText,
        bestText: dinoScore1.bestText
      })
    );

    // 同一局里用二段跳再越过一个箱子，累计 2 分、最高分跟着涨
    await js('window.__dinoSpawn("crate", 80); true');
    await js(
      "document.getElementById('startPage').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"
    );
    await js('window.__dinoPump(200); true');
    await js(
      "document.getElementById('startPage').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"
    );
    const dinoScore2 = await js('window.__dinoPump(900)');
    record(
      '同一局里用二段跳越过箱子累计 2 分，最高分跟着涨',
      !!dinoScore2 &&
        dinoScore2.alive === true &&
        dinoScore2.score === 2 &&
        dinoScore2.scoreText === '2' &&
        dinoScore2.bestText === '2' &&
        dinoScore2.best === 2,
      JSON.stringify({
        alive: dinoScore2.alive,
        score: dinoScore2.score,
        scoreText: dinoScore2.scoreText,
        bestText: dinoScore2.bestText
      })
    );

    // 高石柱：单段跳会撞上，二段跳才能越过
    await js('window.__dinoReset(); window.__dinoSpawn("pillar", 150); window.__dinoJump(); true');
    const dinoPillarSingle = await js('window.__dinoPump(900)');
    await js('window.__dinoReset(); window.__dinoSpawn("pillar", 170); window.__dinoJump(); true');
    await js('window.__dinoPump(300); true');
    const dinoPillarJump2 = await js('window.__dinoJump()');
    const dinoPillarDouble = await js('window.__dinoPump(800)');
    record(
      '高石柱需要二段跳：单段跳会撞上，二段跳能越过并得分',
      !!dinoPillarSingle &&
        dinoPillarSingle.mode === 'dead' &&
        dinoPillarSingle.alive === false &&
        !!dinoPillarJump2 &&
        dinoPillarJump2.jumps === 2 &&
        !!dinoPillarDouble &&
        dinoPillarDouble.alive === true &&
        dinoPillarDouble.mode === 'play' &&
        dinoPillarDouble.score === 1,
      JSON.stringify({
        single: { mode: dinoPillarSingle.mode, alive: dinoPillarSingle.alive },
        jump2: dinoPillarJump2.jumps,
        double: { alive: dinoPillarDouble.alive, score: dinoPillarDouble.score }
      })
    );

    // 撞上障碍 → 死亡，游戏区中间出放大的失败提示，带「重新开始 / 退出游戏」两个按钮
    await js('window.__dinoReset(); window.__dinoSpawn("rock", 60); true');
    const dinoDead = await js('window.__dinoPump(600)');
    const dinoDeadBox = await js(`(function(){
      var box = document.getElementById('dinoOverBox');
      var over = document.getElementById('dinoOver');
      var title = box ? box.querySelector('.dino-over-title') : null;
      var rb = document.getElementById('dinoRestartBtn');
      var qb = document.getElementById('dinoQuitBtn');
      if (!box || !over || !title || !rb || !qb) return { missing: true };
      var r = box.getBoundingClientRect();
      var ts = getComputedStyle(title);
      var rcs = getComputedStyle(rb);
      var qcs = getComputedStyle(qb);
      return {
        w: Math.round(r.width), h: Math.round(r.height),
        titleSize: parseFloat(ts.fontSize) || 0,
        titleWeight: parseInt(ts.fontWeight, 10) || 0,
        boxVisible: !box.classList.contains('hidden') && getComputedStyle(box).display !== 'none',
        restartText: rb.textContent.trim(),
        quitText: qb.textContent.trim(),
        restartVisible: rcs.display !== 'none' && rb.getBoundingClientRect().width > 40,
        quitVisible: qcs.display !== 'none' && qb.getBoundingClientRect().width > 40,
        restartPointer: rcs.pointerEvents,
        quitPointer: qcs.pointerEvents,
        overZ: parseInt(getComputedStyle(over).zIndex, 10) || 0,
        canvasZ: parseInt(getComputedStyle(document.getElementById('dinoCanvas')).zIndex, 10) || 0
      };
    })()`);
    record(
      '撞到障碍物死亡，游戏区显示放大的失败框和重新开始/退出游戏按钮',
      !!dinoDead &&
        !!dinoDeadBox &&
        !dinoDeadBox.missing &&
        dinoDead.mode === 'dead' &&
        dinoDead.dead === true &&
        dinoDead.alive === false &&
        dinoDead.jumps === 0 &&
        dinoDead.overVisible === true &&
        dinoDead.countVisible === false &&
        dinoDead.startVisible === false &&
        dinoDeadBox.boxVisible === true &&
        dinoDeadBox.w >= 300 &&
        dinoDeadBox.h >= 170 &&
        dinoDeadBox.titleSize >= 28 &&
        dinoDeadBox.titleWeight >= 700 &&
        dinoDeadBox.restartText === '重新开始' &&
        dinoDeadBox.quitText === '退出游戏' &&
        dinoDeadBox.restartVisible === true &&
        dinoDeadBox.quitVisible === true &&
        dinoDeadBox.restartPointer === 'auto' &&
        dinoDeadBox.quitPointer === 'auto' &&
        dinoDeadBox.overZ > dinoDeadBox.canvasZ &&
        /失败/.test(dinoDead.overText || '') &&
        /本次得分 0 · 最高 2/.test(dinoDead.overText || ''),
      JSON.stringify({
        dead: dinoDead.dead,
        mode: dinoDead.mode,
        overVisible: dinoDead.overVisible,
        overText: dinoDead.overText,
        box: dinoDeadBox
      })
    );

    // 死亡后点空白处不再重开，必须点按钮
    const dinoDeadBlank = await js(`(function(){
      var sp = document.getElementById('startPage');
      sp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
      return window.__dinoState();
    })()`);
    record(
      '死亡后点空白处不触发动作，等待选择按钮',
      !!dinoDeadBlank &&
        dinoDeadBlank.mode === 'dead' &&
        dinoDeadBlank.overVisible === true &&
        dinoDeadBlank.countVisible === false &&
        dinoDeadBlank.countdown === 0 &&
        dinoDeadBlank.jumps === 0,
      JSON.stringify({ mode: dinoDeadBlank.mode, countdown: dinoDeadBlank.countdown })
    );

    // 点「重新开始」→ 失败框立即隐藏，出现无框超大加粗的 3-2-1 数字 → 自动重开，最高分保留
    await js('document.getElementById("dinoRestartBtn").click(); true');
    const dinoWait0 = await js('window.__dinoState()');
    const dinoCountBox = await js(`(function(){
      var box = document.getElementById('dinoCount');
      var num = document.getElementById('dinoCountNum');
      if (!box || !num) return { missing: true };
      var bs = getComputedStyle(box);
      var ns = getComputedStyle(num);
      return {
        boxBorderWidth: parseFloat(bs.borderTopWidth) || 0,
        boxBorderStyle: bs.borderTopStyle,
        boxBackground: bs.backgroundColor,
        boxShadow: bs.boxShadow,
        numSize: parseFloat(ns.fontSize) || 0,
        numWeight: parseInt(ns.fontWeight, 10) || 0,
        numStroke: parseFloat(ns.webkitTextStrokeWidth) || 0,
        numColor: ns.color,
        numVisible: getComputedStyle(num).display !== 'none'
      };
    })()`);
    await js('window.__dinoPump(1000); true');
    const dinoWait1 = await js('window.__dinoState()');
    // 倒计时中再点也不会重置倒计时
    await js(
      "document.getElementById('startPage').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"
    );
    await js('window.__dinoPump(400); true');
    const dinoWait2 = await js('window.__dinoState()');
    await js('window.__dinoPump(700); true');
    const dinoWait3 = await js('window.__dinoState()');
    const dinoRestart = await js('window.__dinoPump(1200)');
    record(
      '点「重新开始」后隐藏失败框，显示无框超大加粗的 3-2-1 数字，结束后自动重开并保留最高分',
      !!dinoWait0 &&
        dinoWait0.mode === 'countdown' &&
        dinoWait0.dead === true &&
        Math.abs(dinoWait0.countdown - 3) < 0.15 &&
        dinoWait0.overVisible === false &&
        dinoWait0.countVisible === true &&
        dinoWait0.countText === '3' &&
        !!dinoCountBox &&
        !dinoCountBox.missing &&
        dinoCountBox.numVisible === true &&
        dinoCountBox.boxBorderWidth === 0 &&
        dinoCountBox.boxBorderStyle === 'none' &&
        dinoCountBox.boxBackground === 'rgba(0, 0, 0, 0)' &&
        dinoCountBox.boxShadow === 'none' &&
        dinoCountBox.numSize >= 140 &&
        dinoCountBox.numWeight >= 900 &&
        dinoCountBox.numStroke >= 3 &&
        dinoCountBox.numColor === 'rgb(0, 0, 0)' &&
        dinoWait1.dead === true &&
        dinoWait1.overVisible === false &&
        dinoWait1.countVisible === true &&
        dinoWait1.countText === '2' &&
        Math.abs(dinoWait1.countdown - 2) < 0.15 &&
        dinoWait2.dead === true &&
        dinoWait2.overVisible === false &&
        dinoWait2.countVisible === true &&
        dinoWait2.countdown < 1.75 &&
        dinoWait2.countText === '2' &&
        dinoWait3.dead === true &&
        dinoWait3.countVisible === true &&
        dinoWait3.countdown < 1.0 &&
        dinoWait3.countText === '1' &&
        dinoRestart.mode === 'play' &&
        dinoRestart.alive === true &&
        dinoRestart.dead === false &&
        dinoRestart.countdown === 0 &&
        dinoRestart.score === 0 &&
        dinoRestart.scoreText === '0' &&
        dinoRestart.best >= 2 &&
        dinoRestart.bestText === '2' &&
        dinoRestart.overVisible === false &&
        dinoRestart.countVisible === false,
      JSON.stringify({
        wait0: { mode: dinoWait0.mode, cd: dinoWait0.countdown, over: dinoWait0.overVisible, count: dinoWait0.countVisible, text: dinoWait0.countText },
        countBox: dinoCountBox,
        wait1: { cd: dinoWait1.countdown, text: dinoWait1.countText },
        wait2: { cd: dinoWait2.countdown, text: dinoWait2.countText },
        wait3: { cd: dinoWait3.countdown, text: dinoWait3.countText },
        restart: {
          mode: dinoRestart.mode,
          alive: dinoRestart.alive,
          score: dinoRestart.score,
          bestText: dinoRestart.bestText,
          over: dinoRestart.overVisible,
          count: dinoRestart.countVisible
        }
      })
    );

    // 死亡后点「退出游戏」→ 回到一开始电脑自己跳的演示模式
    const dinoQuit = await js(`(function(){
      window.__dinoReset();
      window.__dinoSpawn('rock', 60);
      var dead = window.__dinoPump(600);
      document.getElementById('dinoQuitBtn').click();
      var s = window.__dinoState();
      var sp = document.getElementById('startPage');
      sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
      sp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      var afterClick = window.__dinoState();
      return { dead: dead, s: s, afterClick: afterClick };
    })()`);
    record(
      '死亡后点「退出游戏」回到电脑自动演示模式，点击不响应',
      !!dinoQuit &&
        dinoQuit.dead.mode === 'dead' &&
        dinoQuit.s.mode === 'demo' &&
        dinoQuit.s.demo === true &&
        dinoQuit.s.alive === true &&
        dinoQuit.s.startVisible === true &&
        dinoQuit.s.overVisible === false &&
        dinoQuit.s.countVisible === false &&
        dinoQuit.s.score === 0 &&
        dinoQuit.s.bestText === '2' &&
        dinoQuit.afterClick.mode === 'demo' &&
        dinoQuit.afterClick.jumps === 0 &&
        dinoQuit.afterClick.vy === 0,
      JSON.stringify({
        deadMode: dinoQuit.dead.mode,
        s: {
          mode: dinoQuit.s.mode,
          start: dinoQuit.s.startVisible,
          over: dinoQuit.s.overVisible,
          count: dinoQuit.s.countVisible,
          score: dinoQuit.s.score,
          bestText: dinoQuit.s.bestText
        },
        afterClick: { mode: dinoQuit.afterClick.mode, jumps: dinoQuit.afterClick.jumps }
      })
    );

    // 昼夜循环：白天太阳从左到右，结束后进入夜晚出月亮和零散星星
    const dinoCycle = await js(`(function(){
      function skySum() {
        var sk = document.getElementById('dinoSky');
        var d = sk.getContext('2d').getImageData(0, 0, sk.width, sk.height).data;
        var sum = 0, ink = 0, i;
        for (i = 0; i < d.length; i += 64) {
          sum = (sum + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + d[i + 3] * 11) % 1000000007;
          if (d[i + 3] > 40) ink++;
        }
        return { sum: sum, ink: ink };
      }
      window.__dinoReset();
      var early = window.__dinoSetCycle(2);
      var sumEarly = skySum();
      var mid = window.__dinoSetCycle(13);
      var sumMid = skySum();
      var late = window.__dinoSetCycle(24);
      var sumLate = skySum();
      var night0 = window.__dinoSetCycle(26);
      var sumNight0 = skySum();
      var night = window.__dinoSetCycle(36);
      var sumNight = skySum();
      window.__dinoSetCycle(45.6);
      var wrap = window.__dinoPump(900);
      return {
        early: { phase: early.cyclePhase, p: early.cycleP, stars: early.stars, sum: sumEarly.sum, ink: sumEarly.ink },
        mid: { phase: mid.cyclePhase, p: mid.cycleP, stars: mid.stars, sum: sumMid.sum, ink: sumMid.ink },
        late: { phase: late.cyclePhase, p: late.cycleP, stars: late.stars, sum: sumLate.sum, ink: sumLate.ink },
        night0: { phase: night0.cyclePhase, p: night0.cycleP, stars: night0.stars, sum: sumNight0.sum, ink: sumNight0.ink },
        night: { phase: night.cyclePhase, p: night.cycleP, stars: night.stars, sum: sumNight.sum, ink: sumNight.ink },
        wrap: { phase: wrap.cyclePhase, cycle: wrap.cycle }
      };
    })()`);
    record(
      '白天太阳从左走到右，日落后切到夜晚出现月亮与零散星星，循环自动回到白天',
      !!dinoCycle &&
        dinoCycle.early.phase === 'day' &&
        dinoCycle.early.stars === 0 &&
        dinoCycle.early.p < 0.1 &&
        dinoCycle.mid.phase === 'day' &&
        dinoCycle.mid.stars === 0 &&
        Math.abs(dinoCycle.mid.p - 0.5) < 0.01 &&
        dinoCycle.late.phase === 'day' &&
        dinoCycle.late.p > 0.9 &&
        dinoCycle.night0.phase === 'night' &&
        dinoCycle.night0.stars > 20 &&
        dinoCycle.night.p > 0.4 &&
        dinoCycle.night.p < 0.6 &&
        dinoCycle.night.stars > 20 &&
        dinoCycle.early.sum !== dinoCycle.mid.sum &&
        dinoCycle.mid.sum !== dinoCycle.late.sum &&
        dinoCycle.mid.sum !== dinoCycle.night.sum &&
        dinoCycle.early.ink > 0 &&
        dinoCycle.night.ink > 0 &&
        dinoCycle.wrap.phase === 'day' &&
        dinoCycle.wrap.cycle < 1,
      JSON.stringify(dinoCycle)
    );

    // 切回力场：恐龙停跑、隐藏并擦净画布，上半区恢复占满整页
    await js('document.querySelector(\'.sp-seg-btn[data-fx="field"]\').click(); true');
    await sleep(500);
    const dinoOff = await js(`(function(){
      var ds = window.__dinoState();
      var st = window.__startFxState();
      var sp = document.getElementById('startPage');
      var skyBox = document.getElementById('startSky');
      var c = document.getElementById('dinoCanvas');
      var sk = document.getElementById('dinoSky');
      var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      var sd = sk.getContext('2d').getImageData(0, 0, sk.width, sk.height).data;
      var cp = 0, spx = 0, i;
      for (i = 3; i < d.length; i += 4) { if (d[i] > 4) cp++; }
      for (i = 3; i < sd.length; i += 4) { if (sd[i] > 4) spx++; }
      var pr = sp.getBoundingClientRect();
      var br = skyBox.getBoundingClientRect();
      var btn = document.querySelector('#setStartFx .sp-seg-btn.active');
      return {
        mode: st.mode, active: ds.active, raf: ds.raf, fxDino: sp.classList.contains('fx-dino'),
        game: getComputedStyle(document.getElementById('dinoGame')).display,
        score: getComputedStyle(document.getElementById('dinoScore')).display,
        scene: getComputedStyle(document.getElementById('dinoSky')).display,
        gamePix: cp, skyPix: spx,
        skyH: Math.round(br.height), pageH: Math.round(pr.height),
        activeBtn: btn ? btn.dataset.fx : null
      };
    })()`);
    // 非恐龙模式下点击首页不应让小恐龙起跳
    await js(
      "document.getElementById('startPage').dispatchEvent(new MouseEvent('click',{bubbles:true})); true"
    );
    const dinoOffJump = await js('window.__dinoState()');
    const fieldPersisted = new SettingsStore(ctl.getSettings().file).get('startFx');
    record(
      '切回其他粒子效果后恐龙停跑隐藏、画布清空，上半区恢复占满整页',
      !!dinoOff &&
        dinoOff.mode === 'field' &&
        dinoOff.active === false &&
        dinoOff.raf === 0 &&
        dinoOff.fxDino === false &&
        dinoOff.game === 'none' &&
        dinoOff.score === 'none' &&
        dinoOff.scene === 'none' &&
        dinoOff.gamePix === 0 &&
        dinoOff.skyPix === 0 &&
        Math.abs(dinoOff.skyH - dinoOff.pageH) <= 2 &&
        dinoOff.activeBtn === 'field' &&
        fieldPersisted === 'field' &&
        !!dinoOffJump &&
        dinoOffJump.jumps === 0 &&
        dinoOffJump.vy === 0,
      JSON.stringify({ off: dinoOff, persisted: fieldPersisted, jump: dinoOffJump.jumps })
    );

    // 收尾：还原最高分记录、恢复自动循环与自动出障碍
    const restoreBestCode =
      dinoOldBest == null
        ? 'localStorage.removeItem("gg-dino-best");'
        : 'localStorage.setItem("gg-dino-best",' + JSON.stringify(String(dinoOldBest)) + ');';
    await js(
      '(function(){' +
        'window.__dinoSetLoop(false);' +
        restoreBestCode +
        'window.__dinoAuto(true);' +
        'window.__dinoReloadBest();' +
        'window.__dinoReset();' +
        (dinoWasHidden ? 'document.getElementById("startPage").classList.add("hidden");' : '') +
        'window.__dinoSetLoop(true);' +
        'return true;})()'
    );
    await sleep(200);

    /* ---------- 43. 内核模式设置 + 数据目录拆分 ---------- */
    const stNow = ctl.getSettings();
    const kernelBefore = stNow.get('kernelMode');
    const kernelDefault = SettingsStore.DEFAULTS.kernelMode;
    stNow.set({ kernelMode: 'modern' });
    const kernelDisk = new SettingsStore(stNow.file).get('kernelMode');
    const kernelBad = stNow.set({ kernelMode: 'not-a-mode' }).kernelMode;
    const kernelHybrid = stNow.set({ kernelMode: 'hybrid' }).kernelMode;
    const kernelMigrateFile = path.join(OUT_DIR, 'kernel-migrate-test.json');
    fs.writeFileSync(kernelMigrateFile, JSON.stringify({ kernelMode: 'hybrid' }), 'utf8');
    const kernelMigrated = new SettingsStore(kernelMigrateFile).get('kernelMode');
    try {
      fs.unlinkSync(kernelMigrateFile);
    } catch (err) {
      /* 临时文件清理失败不影响断言 */
    }
    await js('window.browserAPI.settings.set({ kernelMode: "legacy" }); true');
    await sleep(250);
    const uiKernelLegacy = await js('window.__kernelState()');
    await js('window.browserAPI.settings.set({ kernelMode: "hybrid" }); true');
    await sleep(250);
    const uiKernelAfterHybrid = await js('window.__kernelState()');
    await js('window.browserAPI.settings.set({ kernelMode: "modern" }); true');
    await sleep(250);
    const uiKernelModern = await js('window.__kernelState()');
    const kernelNoHybridDom = await js(
      'document.querySelectorAll(\'[data-kernel-mode="hybrid"]\').length === 0 && ' +
        'document.querySelectorAll("#setKernelMode .kernel-mode-item").length === 2 && ' +
        'document.querySelectorAll("#qsKernelMode .qs-km-btn").length === 2'
    );
    const infoCommon = await js('window.browserAPI.app.info()');
    const kernelRestore = kernelBefore === 'modern' ? 'modern' : 'legacy';
    stNow.set({ kernelMode: kernelRestore });
    await js('window.browserAPI.settings.set({ kernelMode: ' + JSON.stringify(kernelRestore) + ' }); true');
    record(
      '默认内核模式为兼容版，旧混合模式配置回退兼容版，非法值与 hybrid 写入被忽略',
      kernelDefault === 'legacy' &&
        kernelDisk === 'modern' &&
        kernelBad === 'modern' &&
        kernelHybrid === 'modern' &&
        kernelMigrated === 'legacy',
      JSON.stringify({
        def: kernelDefault,
        disk: kernelDisk,
        bad: kernelBad,
        hybrid: kernelHybrid,
        migrated: kernelMigrated
      })
    );
    record(
      '内核模式只保留兼容版与现代版两项，设置面板同步状态且无混合模式入口',
      uiKernelLegacy.active === 'legacy' &&
        uiKernelLegacy.desc.indexOf('兼容版') >= 0 &&
        uiKernelAfterHybrid.active === 'legacy' &&
        uiKernelAfterHybrid.kernelMode === 'legacy' &&
        uiKernelModern.active === 'modern' &&
        uiKernelModern.desc.indexOf('现代版') >= 0 &&
        uiKernelModern.modeCount === 2 &&
        kernelNoHybridDom === true,
      JSON.stringify({
        legacy: uiKernelLegacy.active,
        afterHybrid: uiKernelAfterHybrid.active,
        modern: uiKernelModern.active,
        modes: uiKernelModern.modeCount,
        noHybridDom: kernelNoHybridDom
      })
    );
    const noKernelPill = await js(
      "document.getElementById('kernelPill') === null && document.getElementById('btnClear') === null && !!document.getElementById('setKernelMode') && !!document.getElementById('btnClearHistory2')"
    );
    record(
      '工具栏不再放置内核切换与清除按钮，内核模式全部列出并标注当前项',
      noKernelPill === true &&
        uiKernelModern.modeCount === 2 &&
        uiKernelModern.active === 'modern' &&
        uiKernelModern.actualDesc.indexOf('当前实际运行') >= 0,
      JSON.stringify({
        noKernelPill,
        modeCount: uiKernelModern.modeCount,
        active: uiKernelModern.active,
        actualDesc: uiKernelModern.actualDesc
      })
    );
    record(
      '业务数据目录与 Chromium Profile 目录相互独立',
      !!infoCommon &&
        infoCommon.commonDir === ctl.getCommonDir() &&
        infoCommon.profileDir === ctl.getProfileDir() &&
        path.resolve(infoCommon.commonDir) !== path.resolve(infoCommon.profileDir) &&
        /profiles/.test(infoCommon.profileDir) &&
        fs.existsSync(infoCommon.commonDir) &&
        fs.existsSync(infoCommon.profileDir),
      'common=' + (infoCommon && infoCommon.commonDir) + ' profile=' + (infoCommon && infoCommon.profileDir)
    );

    /* ---------- 44. Flash 静态预测与高敏站点规则 ---------- */
    const rules = ctl.flashRules;
    const pred4399 = rules.predictUrl('https://www.4399.com/flash/123.htm');
    const predSub = rules.predictUrl('https://sda.4399.com/game.html');
    const predSwf = rules.predictUrl('http://example.com/assets/game.swf?v=1');
    const predNormal = rules.predictUrl('https://example.com/index.html');
    record(
      'Flash 静态预测命中已知页游站、子域与 .swf，普通站点不误报',
      !!pred4399 &&
        pred4399.reason === 'site' &&
        pred4399.site === '4399.com' &&
        !!predSub &&
        predSub.site === '4399.com' &&
        !!predSwf &&
        predSwf.reason === 'swf' &&
        predSwf.site === 'example.com' &&
        predNormal === null &&
        rules.siteOfHost('a.b.4399.com') === '4399.com' &&
        rules.siteOfHost('game.demo.com.cn') === 'demo.com.cn' &&
        rules.isSwfContentType('application/x-shockwave-flash; charset=binary') === true &&
        rules.isSwfContentType('text/html') === false,
      JSON.stringify({
        site: pred4399 && pred4399.site,
        swf: predSwf && predSwf.reason,
        normal: predNormal,
        multi: rules.siteOfHost('game.demo.com.cn')
      })
    );
    record(
      '高敏站点（网银/支付/邮箱/登录入口）可识别且与页游站区分',
      rules.isHighSensitivityHost('www.alipay.com') === true &&
        rules.isHighSensitivityHost('mybank.example.com') === false &&
        rules.isHighSensitivityHost('ebank.icbc.com.cn') === true &&
        rules.isHighSensitivityHost('login.4399.com') === false &&
        rules.isHighSensitivityHost('accounts.example.org') === true &&
        rules.isHighSensitivityHost('www.4399.com') === false,
      [
        rules.isHighSensitivityHost('www.alipay.com'),
        rules.isHighSensitivityHost('login.4399.com'),
        rules.isHighSensitivityHost('accounts.example.org')
      ].join(',')
    );

    /* ---------- 45. Flash 站点记忆：读写、状态转换、归一化与高敏拦截 ---------- */
    const fhStore = ctl.getFlashHosts();
    if (fhStore) fhStore.reset();
    const fhSet1 = fhStore ? fhStore.set('WWW.FlashTest.example', 'legacy', 'user') : null;
    const fhGet1 = fhStore ? fhStore.get('flashtest.example') : null;
    const fhSet2 = fhStore ? fhStore.set('flashtest.example', 'ignore', 'auto') : null;
    const fhGet2 = fhStore ? fhStore.get('flashtest.example') : null;
    const fhList = fhStore ? fhStore.list() : [];
    const fhDiskRaw = fhStore && fs.existsSync(fhStore.file) ? fs.readFileSync(fhStore.file, 'utf8') : '';
    const fhRemoved = fhStore ? fhStore.remove('flashtest.example') : null;
    const fhAfterRemove = fhStore ? fhStore.get('flashtest.example') : 'no-store';
    const fhIpcSensitive = await js(
      'window.browserAPI.flashHosts.set({ host: "www.alipay.com", mode: "legacy" })'
    );
    const fhIpcNormal = await js(
      'window.browserAPI.flashHosts.set({ host: "flash-ipc.example", mode: "ignore" })'
    );
    const fhIpcList = await js('window.browserAPI.flashHosts.list()');
    await js('window.browserAPI.flashHosts.clear(); true');
    if (fhStore) {
      // 校验落盘结构后清掉自测记录，不留残留
      if (fhSet2) fhStore.remove('flashtest.example');
      fhStore.reset();
    }
    record(
      'Flash 站点记忆可读写、legacy↔ignore 转换、域名归一化与原子落盘',
      !!fhSet1 &&
        fhSet1.host === 'flashtest.example' &&
        !!fhGet1 &&
        fhGet1.mode === 'legacy' &&
        fhGet1.source === 'user' &&
        !!fhSet2 &&
        fhSet2.mode === 'ignore' &&
        fhSet2.source === 'auto' &&
        !!fhGet2 &&
        fhGet2.mode === 'ignore' &&
        fhList.length === 1 &&
        fhList[0].host === 'flashtest.example' &&
        fhList[0].mode === 'ignore' &&
        /"flashtest\.example"/.test(fhDiskRaw) &&
        /"version":\s*1/.test(fhDiskRaw) &&
        !!fhRemoved &&
        fhAfterRemove === null,
      JSON.stringify({ set1: fhSet1, get1: fhGet1, set2: fhSet2, removed: fhAfterRemove })
    );
    record(
      '高敏站点禁止写入旧版记忆，普通站点可通过 IPC 记忆并从设置面板展示',
      !!fhIpcSensitive &&
        fhIpcSensitive.ok === false &&
        fhIpcSensitive.error === 'sensitive' &&
        !!fhIpcNormal &&
        fhIpcNormal.ok === true &&
        !!fhIpcList &&
        fhIpcList.ok === true &&
        fhIpcList.hosts.some((h) => h.host === 'flash-ipc.example' && h.mode === 'ignore'),
      JSON.stringify({ sensitive: fhIpcSensitive, normal: fhIpcNormal && fhIpcNormal.ok })
    );

    /* ---------- 46. 自测探测模式：DOM / 网络信号 → 提示条 ---------- */
    const bootInfo = await js('window.browserAPI.app.info()');
    if (bootInfo && bootInfo.isLegacyKernel) {
      const legacyMode = ctl.setFlashProbeMode(true);
      record(
        '兼容版内核固定走自身 Flash 模式，不进入探测模式',
        legacyMode !== 'probe',
        'pageFlashMode=' + legacyMode
      );
    } else {
      const probeMode = ctl.setFlashProbeMode(true);
      record('现代版内核可进入探测模式（不注入 Ruffle）', probeMode === 'probe', 'pageFlashMode=' + probeMode);
      ctl.resetFlashDetection();
      if (fhStore) fhStore.reset();
      await js('window.browserAPI.flashHosts.clear(); true');

      const tabsBeforeProbe = await js('document.querySelectorAll("#tabstrip .tab").length');
      await js('document.getElementById("btnNewTab").click(); true');
      await waitFor(
        'probe tab created',
        async () => (await js('document.querySelectorAll("#tabstrip .tab").length')) === tabsBeforeProbe + 1,
        8000
      );
      await sleep(600);

      const probeDomUrl = 'http://127.0.0.1:' + port + '/probe-dom.html';
      await js(
        '(function(){var i=document.getElementById("addressInput");i.focus();i.value=' +
          JSON.stringify(probeDomUrl) +
          ';i.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));return true;})()'
      );
      await waitFor(
        'probe dom page loaded',
        () => ctl.getView() && /\/probe-dom\.html$/.test(ctl.getView().getURL()),
        20000
      );
      await waitFor('probe dom settled', () => !ctl.getView().isLoading());

      const domBar = await waitFor(
        'flash compat bar (dom)',
        async () => {
          const st = await js('window.__flashUiState()');
          return st && st.barHidden === false ? st : null;
        },
        10000
      ).catch(() => null);
      const domMsg = await js('document.getElementById("flashBarMsg").textContent.trim()');
      const domBtnTexts = await js(
        '[' +
          'document.getElementById("flashBarSwitch").textContent.trim(),' +
          'document.getElementById("flashBarOnce").textContent.trim(),' +
          'document.getElementById("flashBarNever").textContent.trim()' +
          ']'
      );
      const domReason = domBar && domBar.prompt ? domBar.prompt.reason : '';
      record(
        '探测模式捕获页面 DOM 中的 Flash 元素并弹出兼容提示条',
        !!domBar &&
          domBar.host === '127.0.0.1' &&
          domBar.riskHidden === true &&
          domBar.neverHidden === false &&
          domReason === 'dom',
        JSON.stringify({ bar: domBar && { host: domBar.host, reason: domReason } })
      );
      record(
        '兼容提示条文案与三个操作按钮符合方案要求',
        domMsg === '检测到此页面需要 Flash 支持，需进入 Flash 兼容模式（旧版内核）并刷新当前页面' &&
          domBtnTexts[0] === '进入兼容模式并刷新' &&
          domBtnTexts[1] === '仅本次忽略' &&
          domBtnTexts[2] === '此站不再提示',
        JSON.stringify({ msg: domMsg, buttons: domBtnTexts })
      );

      await js('document.getElementById("flashBarOnce").click(); true');
      await sleep(200);
      const afterOnce = await js('window.__flashUiState()');
      record('点「仅本次忽略」收起提示条但不写站点记忆', afterOnce.barHidden === true && !!fhStore && fhStore.list().length === 0, JSON.stringify({ hidden: afterOnce.barHidden }));

      const countBeforeNet = ctl.getFlashDetectedCount();
      const probeNetUrl = 'http://127.0.0.1:' + port + '/probe-net.html';
      await js(
        '(function(){var i=document.getElementById("addressInput");i.focus();i.value=' +
          JSON.stringify(probeNetUrl) +
          ';i.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));return true;})()'
      );
      await waitFor(
        'probe net page loaded',
        () => ctl.getView() && /\/probe-net\.html$/.test(ctl.getView().getURL()),
        20000
      );
      const netBar = await waitFor(
        'flash compat bar (net)',
        async () => {
          const st = await js('window.__flashUiState()');
          return st && st.barHidden === false ? st : null;
        },
        10000
      ).catch(() => null);
      record(
        '探测模式通过网络层 .swf 请求捕获 Flash 并再次提示',
        !!netBar &&
          ctl.getFlashDetectedCount() > countBeforeNet &&
          /^net-/.test((netBar.prompt && netBar.prompt.reason) || ''),
        JSON.stringify({ count: ctl.getFlashDetectedCount(), reason: netBar && netBar.prompt && netBar.prompt.reason })
      );

      await js('document.getElementById("flashBarNever").click(); true');
      await sleep(350);
      const ignoreEntry = fhStore ? fhStore.get('127.0.0.1') : null;
      const afterNever = await js('window.__flashUiState()');
      record(
        '点「此站不再提示」收起提示条并写入 ignore 记忆',
        afterNever.barHidden === true && !!ignoreEntry && ignoreEntry.mode === 'ignore',
        JSON.stringify({ entry: ignoreEntry, hidden: afterNever.barHidden })
      );

      const countBeforeIgnored = ctl.getFlashDetectedCount();
      const ignoreAgainUrl = 'http://127.0.0.1:' + port + '/probe-dom.html?ignored=1';
      await js(
        '(function(){var i=document.getElementById("addressInput");i.focus();i.value=' +
          JSON.stringify(ignoreAgainUrl) +
          ';i.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));return true;})()'
      );
      await waitFor(
        'ignored probe page loaded',
        () => ctl.getView() && /\/probe-dom\.html\?ignored=1$/.test(ctl.getView().getURL()),
        20000
      );
      await sleep(1400);
      const afterIgnored = await js('window.__flashUiState()');
      record(
        '已记为「不再提示」的站点不再弹出提示条也不重复计数',
        afterIgnored.barHidden === true && ctl.getFlashDetectedCount() === countBeforeIgnored,
        JSON.stringify({ hidden: afterIgnored.barHidden, count: ctl.getFlashDetectedCount(), before: countBeforeIgnored })
      );

      // 收尾：关闭探测标签页、恢复 Ruffle 模式并清掉自测记忆
      await js(
        '(function(){var b=document.querySelector("#tabstrip .tab.active .tab-close");if(b){b.click();return true;}return false;})()'
      );
      await sleep(600);
      await js('window.browserAPI.flashHosts.clear(); true');
      if (fhStore) fhStore.reset();
      ctl.setFlashProbeMode(false);
      ctl.resetFlashDetection();
    }

    /* ---------- 47. 热切换接力：handoff / 运行时布局 / 启动路由 / 重启 IPC ---------- */
    {
      const nodeOs = require('os');
      const HandoffMod = require('./handoff');
      const RuntimeLayoutMod = require('./runtime-layout');
      const KernelRouteMod = require('./kernel-route');

      const hoDir = fs.mkdtempSync(path.join(nodeOs.tmpdir(), 'gg-handoff-test-'));
      const hoAllowedFile = 'file:///D:/rj/llq/demo/flash-demo.html';
      const hoAllowFn = (u) => u === hoAllowedFile;
      const hoToken = HandoffMod.newToken();
      const hoNow = 1700000000000;
      const hoDoc = HandoffMod.buildDoc(
        {
          targetKernel: 'legacy',
          reason: 'user',
          triggerUrl: 'https://www.4399.com/play',
          window: { maximized: true, bounds: { x: -200, y: 10, width: 99999, height: 900 } },
          wsMode: true,
          ws: { activeId: 'w1', activePageId: 'p1' },
          tabs: [
            { url: 'https://user:pass@evil.example/x', title: 'a\u0001b', muted: true, active: true },
            { url: 'javascript:alert(1)', title: 'js', active: true },
            { url: 'data:text/html,<h1>x</h1>', title: 'data' },
            { url: 'file:///C:/Windows/win.ini', title: 'badfile' },
            { url: hoAllowedFile, title: 'demo', muted: false }
          ]
        },
        { token: hoToken, now: hoNow, allowLocalFile: hoAllowFn }
      );
      const hoActiveCount = hoDoc ? hoDoc.tabs.filter((t) => t.active).length : -1;
      record(
        'handoff 构建：URL 白名单过滤、标签页/窗口字段清洗、仅保留一个活动页',
        !!hoDoc &&
          HandoffMod.TOKEN_RE.test(hoToken) &&
          hoDoc.version === 1 &&
          hoDoc.targetKernel === 'legacy' &&
          hoDoc.triggerUrl === 'https://www.4399.com/play' &&
          hoDoc.window.maximized === true &&
          hoDoc.window.bounds.width === 10000 &&
          hoDoc.window.bounds.x === -200 &&
          hoDoc.wsMode === true &&
          !!hoDoc.ws &&
          hoDoc.ws.activeId === 'w1' &&
          hoDoc.tabs.length === 5 &&
          hoActiveCount === 1 &&
          hoDoc.tabs[0].url === 'about:blank' &&
          hoDoc.tabs[0].title === 'a b' &&
          hoDoc.tabs[0].active === true &&
          hoDoc.tabs[0].muted === true &&
          hoDoc.tabs[1].url === 'about:blank' &&
          hoDoc.tabs[1].active === false &&
          hoDoc.tabs[2].url === 'about:blank' &&
          hoDoc.tabs[3].url === 'about:blank' &&
          hoDoc.tabs[4].url === hoAllowedFile,
        JSON.stringify({
          trig: hoDoc && hoDoc.triggerUrl,
          win: hoDoc && hoDoc.window,
          tabs: hoDoc && hoDoc.tabs.map((t) => t.url)
        })
      );

      const hoBig = HandoffMod.buildDoc(
        {
          targetKernel: 'modern',
          tabs: Array.from({ length: 60 }, (_, i) => ({ url: 'about:blank', title: 't' + i }))
        },
        { token: HandoffMod.newToken(), now: hoNow }
      );
      const hoBadKernel = HandoffMod.buildDoc(
        { targetKernel: 'bogus' },
        { token: HandoffMod.newToken(), now: hoNow }
      );
      record(
        'handoff 构建：标签页最多 40 个、非法目标内核返回 null',
        !!hoBig &&
          hoBig.tabs.length === 40 &&
          hoBig.tabs.filter((t) => t.active).length === 1 &&
          hoBig.tabs[0].active === true &&
          hoBadKernel === null,
        JSON.stringify({ tabs: hoBig && hoBig.tabs.length, bad: hoBadKernel })
      );

      const hoFile = path.join(hoDir, 'handoff.json');
      const hoWritten = HandoffMod.write(hoFile, hoDoc);
      const hoBadToken = HandoffMod.consume(hoFile, {
        token: '0'.repeat(32),
        expectedKernel: 'legacy',
        now: hoNow + 1000,
        allowLocalFile: hoAllowFn
      });
      const hoStillThere = fs.existsSync(hoFile);
      const hoConsumed = HandoffMod.consume(hoFile, {
        token: hoToken,
        expectedKernel: 'legacy',
        now: hoNow + 1000,
        allowLocalFile: hoAllowFn
      });
      const hoGone = !fs.existsSync(hoFile);
      const hoSecond = HandoffMod.consume(hoFile, {
        token: hoToken,
        expectedKernel: 'legacy',
        now: hoNow + 1000,
        allowLocalFile: hoAllowFn
      });
      record(
        'handoff 一次性消费：token 错误不删除，正确 token 消费后立即删除',
        hoWritten === true &&
          hoBadToken.ok === false &&
          hoBadToken.error === 'bad-token' &&
          hoStillThere === true &&
          hoConsumed.ok === true &&
          hoConsumed.doc.targetKernel === 'legacy' &&
          hoConsumed.doc.tabs.length === 5 &&
          hoConsumed.doc.tabs[4].url === hoAllowedFile &&
          hoGone === true &&
          hoSecond.ok === false &&
          hoSecond.error === 'missing',
        JSON.stringify({
          badToken: hoBadToken.error,
          still: hoStillThere,
          ok: hoConsumed.ok,
          second: hoSecond.error
        })
      );

      const hoExpiredFile = path.join(hoDir, 'expired.json');
      HandoffMod.write(hoExpiredFile, hoDoc);
      const hoExpired = HandoffMod.consume(hoExpiredFile, {
        token: hoToken,
        expectedKernel: 'legacy',
        now: hoNow + HandoffMod.TTL_MS + 1,
        allowLocalFile: hoAllowFn
      });
      const hoExpiredGone = !fs.existsSync(hoExpiredFile);
      const hoMismatchFile = path.join(hoDir, 'mismatch.json');
      HandoffMod.write(hoMismatchFile, hoDoc);
      const hoMismatch = HandoffMod.consume(hoMismatchFile, {
        token: hoToken,
        expectedKernel: 'modern',
        now: hoNow + 1000,
        allowLocalFile: hoAllowFn
      });
      const hoMismatchGone = !fs.existsSync(hoMismatchFile);
      const hoBadJsonFile = path.join(hoDir, 'bad.json');
      fs.writeFileSync(hoBadJsonFile, '{not json', 'utf8');
      const hoBadJson = HandoffMod.consume(hoBadJsonFile, {
        token: hoToken,
        expectedKernel: 'legacy',
        now: hoNow
      });
      const hoBadJsonGone = !fs.existsSync(hoBadJsonFile);
      record(
        'handoff 校验：超时、内核不匹配、坏 JSON 均拒绝并删除文件',
        hoExpired.ok === false &&
          hoExpired.error === 'expired' &&
          hoExpiredGone &&
          hoMismatch.ok === false &&
          hoMismatch.error === 'kernel-mismatch' &&
          hoMismatchGone &&
          hoBadJson.ok === false &&
          hoBadJson.error === 'bad-json' &&
          hoBadJsonGone,
        JSON.stringify({
          expired: hoExpired.error,
          mismatch: hoMismatch.error,
          badJson: hoBadJson.error
        })
      );
      try {
        fs.readdirSync(hoDir).forEach((n) => fs.unlinkSync(path.join(hoDir, n)));
        fs.rmdirSync(hoDir);
      } catch (err) {
        /* ignore */
      }

      const rtOk = () => true;
      const rtDev = RuntimeLayoutMod.resolveRuntimeLayout({
        packaged: false,
        platform: 'win32',
        devRoot: 'D:\\gg-app',
        exists: rtOk,
        isFile: rtOk
      });
      const rtOuter = RuntimeLayoutMod.resolveRuntimeLayout({
        packaged: true,
        platform: 'win32',
        execPath: 'D:\\gg-app\\锅盖浏览器.exe',
        exists: rtOk,
        isFile: rtOk
      });
      const rtInner = RuntimeLayoutMod.resolveRuntimeLayout({
        packaged: true,
        platform: 'win32',
        execPath: 'D:\\gg-app\\modern-runtime\\gg-modern.exe',
        exists: rtOk,
        isFile: rtOk
      });
      const rtNoModern = RuntimeLayoutMod.resolveRuntimeLayout({
        packaged: true,
        platform: 'win32',
        execPath: 'D:\\gg-app\\锅盖浏览器.exe',
        exists: (p) => /锅盖浏览器\.exe$/i.test(p),
        isFile: rtOk
      });
      const rtNoFile = RuntimeLayoutMod.resolveRuntimeLayout({
        packaged: true,
        platform: 'win32',
        execPath: 'D:\\gg-app\\锅盖浏览器.exe',
        exists: rtOk,
        isFile: () => false
      });
      const rtRoot = path.resolve('D:\\gg-app');
      record(
        '双运行时布局：开发态/打包外层/打包内层都能定位 exe，并校验存在且在根目录内',
        !!rtDev.legacy &&
          !!rtDev.modern &&
          /node_modules[\\/]electron[\\/]dist[\\/]electron\.exe$/i.test(rtDev.legacy.exe) &&
          /\.cache[\\/]electron45[\\/]electron45[\\/]electron\.exe$/i.test(rtDev.modern.exe) &&
          rtDev.legacy.argsPrefix.length === 1 &&
          rtDev.legacy.argsPrefix[0] === rtDev.root &&
          rtDev.modern.argsPrefix.length === 1 &&
          rtDev.modern.argsPrefix[0] === rtDev.root &&
          rtOuter.root === rtRoot &&
          !!rtOuter.legacy &&
          rtOuter.legacy.exe === path.join(rtRoot, '锅盖浏览器.exe') &&
          rtOuter.legacy.argsPrefix.length === 0 &&
          !!rtOuter.modern &&
          rtOuter.modern.exe === path.join(rtRoot, 'modern-runtime', 'gg-modern.exe') &&
          rtInner.root === rtRoot &&
          !!rtInner.legacy &&
          rtInner.legacy.exe === rtOuter.legacy.exe &&
          !!rtInner.modern &&
          rtInner.modern.exe === rtOuter.modern.exe &&
          rtNoModern.legacy !== null &&
          rtNoModern.modern === null &&
          rtNoFile.legacy === null &&
          rtNoFile.modern === null &&
          RuntimeLayoutMod.isInside('D:\\gg-app', 'D:\\gg-app\\modern-runtime\\gg-modern.exe', 'win32') === true &&
          RuntimeLayoutMod.isInside('D:\\gg-app', 'D:\\gg-app-evil\\gg-modern.exe', 'win32') === false &&
          RuntimeLayoutMod.isInside('D:\\gg-app', 'D:\\gg-app', 'win32') === false &&
          RuntimeLayoutMod.trustedExecutable(
            'D:\\gg-app',
            'D:\\gg-app\\modern-runtime\\gg-modern.bat',
            'win32',
            rtOk,
            rtOk
          ) === false,
        JSON.stringify({
          devLegacy: rtDev.legacy && rtDev.legacy.exe,
          outerLegacy: rtOuter.legacy && rtOuter.legacy.exe,
          outerModern: rtOuter.modern && rtOuter.modern.exe,
          innerRoot: rtInner.root
        })
      );

      const krCases = {
        def: KernelRouteMod.decideStartupKernel({}),
        legacyMode: KernelRouteMod.decideStartupKernel({ mode: 'legacy' }),
        modernMode: KernelRouteMod.decideStartupKernel({ mode: 'modern' }),
        modernIgnoresOld: KernelRouteMod.decideStartupKernel({
          mode: 'modern',
          predicted: { sensitive: false, site: '4399.com' },
          remembered: 'legacy'
        }),
        legacyIgnoresOld: KernelRouteMod.decideStartupKernel({
          mode: 'legacy',
          predicted: { sensitive: true, site: 'alipay.com' },
          remembered: 'modern'
        }),
        unknownMode: KernelRouteMod.decideStartupKernel({ mode: 'hybrid' }),
        osLocked: KernelRouteMod.decideStartupKernel({
          osLegacyOnly: true,
          forceKernel: 'modern',
          mode: 'modern'
        }),
        forcedLegacy: KernelRouteMod.decideStartupKernel({ mode: 'modern', forceKernel: 'legacy' }),
        forcedModern: KernelRouteMod.decideStartupKernel({ mode: 'legacy', forceKernel: 'modern' })
      };
      record(
        '启动内核路由：默认兼容版、现代版可切换、Win7/8 锁定兼容版、强制参数生效',
        krCases.def === 'legacy' &&
          krCases.legacyMode === 'legacy' &&
          krCases.modernMode === 'modern' &&
          krCases.modernIgnoresOld === 'modern' &&
          krCases.legacyIgnoresOld === 'legacy' &&
          krCases.unknownMode === 'legacy' &&
          krCases.osLocked === 'legacy' &&
          krCases.forcedLegacy === 'legacy' &&
          krCases.forcedModern === 'modern' &&
          KernelRouteMod.shouldSwitchRuntime('legacy', 'modern') === true &&
          KernelRouteMod.shouldSwitchRuntime('modern', 'legacy') === true &&
          KernelRouteMod.shouldSwitchRuntime('legacy', 'legacy') === false &&
          KernelRouteMod.shouldSwitchRuntime('legacy', 'bogus') === false,
        JSON.stringify(krCases)
      );

      const hoInfo = await js('window.browserAPI.app.info()');
      const hoApi = await js(
        '(function(){var k=window.browserAPI&&window.browserAPI.kernel;return {restart:!!k&&typeof k.restart==="function",restore:!!k&&typeof k.restore==="function"};})()'
      );
      const hoRestore = await js('window.browserAPI.kernel.restore()');
      const hoBadTarget = await js('window.browserAPI.kernel.restart({target:"bogus"})');
      const hoSame = await js(
        'window.browserAPI.kernel.restart({target:' + JSON.stringify(hoInfo && hoInfo.actualKernel) + '})'
      );
      const hoOther = hoInfo && hoInfo.actualKernel === 'legacy' ? 'modern' : 'legacy';
      const hoBlocked = await js('window.browserAPI.kernel.restart({target:' + JSON.stringify(hoOther) + '})');
      const hoBlockedOk =
        hoBlocked &&
        hoBlocked.ok === false &&
        (hoInfo && hoInfo.osLegacyOnly ? hoBlocked.error === 'os-locked' : hoBlocked.error === 'selftest');
      record(
        'kernel IPC：preload 暴露接口、无接力时 restore 为 null、非法目标被拒、同内核 noop、自测中禁止切走',
        hoApi.restart === true &&
          hoApi.restore === true &&
          hoRestore === null &&
          !!hoInfo &&
          typeof hoInfo.hasLegacyRuntime === 'boolean' &&
          typeof hoInfo.hasModernRuntime === 'boolean' &&
          hoInfo.handoffRestored === false &&
          (hoInfo.actualKernel === 'legacy' ? hoInfo.hasLegacyRuntime : hoInfo.hasModernRuntime) === true &&
          !!hoBadTarget &&
          hoBadTarget.ok === false &&
          hoBadTarget.error === 'bad-target' &&
          !!hoSame &&
          hoSame.ok === true &&
          hoSame.noop === true &&
          hoBlockedOk === true,
        JSON.stringify({ hoInfo: hoInfo && { k: hoInfo.actualKernel, l: hoInfo.hasLegacyRuntime, m: hoInfo.hasModernRuntime }, hoBadTarget, hoSame, hoBlocked })
      );
    }

    /* ---------- 48. 自定义浏览器名称 / 图标 ---------- */
    {
      const SettingsMod = require('./settings');
      const BrandStoreMod = require('./brand');
      const brandStore = ctl.getBrand();
      const originalBrandName = ctl.getSettings().get('brandName') || '锅盖浏览器';
      const jstr = (v) => JSON.stringify(v);
      try {
        const cleanCases = {
          trim: SettingsMod.sanitizeBrandName('  我的 浏览器  '),
          empty: SettingsMod.sanitizeBrandName('   '),
          badType: SettingsMod.sanitizeBrandName(123),
          ctrl: SettingsMod.sanitizeBrandName('A\u0000B\nC'),
          max24: Array.from(SettingsMod.sanitizeBrandName('一二三四五六七八九十'.repeat(4))).length
        };
        const tmpBrandSettings = path.join(OUT_DIR, 'brand-settings-test.json');
        try { fs.unlinkSync(tmpBrandSettings); } catch (err) { /* ignore */ }
        const brandSettings = new SettingsMod(tmpBrandSettings);
        brandSettings.set({ brandName: '  测试名  ' });
        const brandPersisted = new SettingsMod(tmpBrandSettings).get('brandName');
        try { fs.unlinkSync(tmpBrandSettings); } catch (err) { /* ignore */ }
        record(
          '品牌名称清洗：去首尾空白/控制符、空值回默认、最多 24 字，可持久化',
          cleanCases.trim === '我的 浏览器' &&
            cleanCases.empty === '锅盖浏览器' &&
            cleanCases.badType === '锅盖浏览器' &&
            cleanCases.ctrl === 'A B C' &&
            cleanCases.max24 === 24 &&
            brandPersisted === '测试名',
          JSON.stringify(Object.assign({}, cleanCases, { brandPersisted }))
        );

        const brandNewName = '锅盖测试浏览器';
        await js('window.browserAPI.settings.set({brandName:' + jstr(brandNewName) + '})');
        await waitFor('brand name ui', () => js('window.__brandState().name === ' + jstr(brandNewName)), 8000);
        const brandNameState = await js('window.__brandState()');
        const brandAbout = await js('document.getElementById("aboutBrand").textContent');
        const brandMaxLen = await js('document.getElementById("brandNameInput").maxLength');
        record(
          '自定义名称同步：起始页标题、关于页、输入框与窗口标题',
          brandNameState.name === brandNewName &&
            brandNameState.startTitle === brandNewName &&
            brandNameState.inputValue === brandNewName &&
            brandNameState.documentTitle === brandNewName &&
            brandAbout === brandNewName &&
            brandMaxLen === 24,
          JSON.stringify({ brandNameState, brandAbout, brandMaxLen })
        );

        const brandUrl = 'http://127.0.0.1:' + port + '/a.html';
        await js(
          '(function(){var i=document.getElementById("addressInput");i.focus();i.value=' +
            jstr(brandUrl) +
            ';i.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));return true;})()'
        );
        await waitFor('brand page loaded', () => {
          const curView = ctl.getView();
          return !!curView && !curView.isDestroyed() && /\/a\.html$/.test(curView.getURL());
        }, 20000);
        const brandTabSuffix = '测试页 A - ' + brandNewName;
        await waitFor('brand tab title suffix', () => js('document.title === ' + jstr(brandTabSuffix)), 10000);
        const brandTabDocTitle = await js('document.title');
        record(
          '自定义名称同步：标签页标题后缀跟随品牌名',
          brandTabDocTitle === brandTabSuffix,
          brandTabDocTitle
        );
        await js('document.getElementById("btnHome").click(); true');
        await waitFor('brand home', () => js('!document.getElementById("startPage").classList.contains("hidden")'), 10000);

        // 上传图标：先确认非法 data URL 被拒，再保存一张 16x16 红图
        brandStore.reset();
        await js('window.browserAPI.brand.resetLogo()');
        await waitFor('brand reset pre-save', () => js('window.__brandState().custom === false'), 5000);
        const badLogo = await js(
          'window.browserAPI.brand.saveLogo("data:text/plain;base64,aGVsbG8=")'
        );
        const redPng =
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAl0lEQVR4nO3QMREAIAzAwMqpfz14ARk/kOH3XObs3p+NDtAaoAO0BugArQE6QGuADtAaoAO0BugArQE6QGuADtAaoAO0BugArQE6QGuADtAaoAO0BugArQE6QGuADtAaoAO0BugArQE6QGuADtAaoAO0BugArQE6QGuADtAaoAO0BugArQE6QHtG7LH/UgR9aQAAAABJRU5ErkJggg==';
        const savedLogo = await js('window.__brandApplyLogo(' + jstr(redPng) + ')');
        const customPngOk = fs.existsSync(brandStore.customFile) && fs.statSync(brandStore.customFile).size > 0;
        let icoOk = false;
        let icoCount = 0;
        if (fs.existsSync(brandStore.customIco)) {
          const icoBuf = fs.readFileSync(brandStore.customIco);
          icoCount = icoBuf.readUInt16LE(4);
          icoOk = icoBuf.readUInt16LE(0) === 0 && icoBuf.readUInt16LE(2) === 1 && icoCount >= 6;
        }
        record(
          '自定义图标落盘：非法格式被拒、合法 PNG 保存并生成多尺寸 ICO',
          badLogo && badLogo.ok === false && badLogo.error === 'format' &&
            savedLogo && savedLogo.ok === true && savedLogo.custom === true &&
            typeof savedLogo.dataUrl === 'string' && savedLogo.dataUrl.indexOf('data:image/png;base64,') === 0 &&
            customPngOk && icoOk,
          JSON.stringify({ badLogo, savedOk: savedLogo && savedLogo.ok, icoCount, customPngOk, icoOk })
        );

        await waitFor('brand logo ui', () => js('window.__brandState().custom === true && window.__brandState().startLogoCustom === true && window.__brandState().previewCustom === true'), 8000);
        const brandLogoState = await js('window.__brandState()');
        const brandLogoSync = await js(
          '(function(){var active=document.querySelector(".tab.active .tab-favicon img");' +
            'var logos=document.querySelectorAll(".ws-shot-logo");var allWs=true;' +
            'for(var i=0;i<logos.length;i++){if((logos[i].getAttribute("src")||"").indexOf("data:image/png")!==0)allWs=false;}' +
            'return {start:(document.getElementById("brandLogoImg").getAttribute("src")||"").slice(0,22),' +
            'activeTab:active?(active.getAttribute("src")||"").slice(0,22):"",' +
            'preview:(document.getElementById("brandLogoPreview").getAttribute("src")||"").slice(0,22),' +
            'wsCount:logos.length,wsOk:allWs};})()'
        );
        const brandIconImg = brandStore.iconImage();
        const brandIconSize = brandIconImg.getSize();
        record(
          '自定义图标同步：起始页、标签栏图标、设置预览、工作台占位与窗口图标',
          brandLogoState.custom === true &&
            brandLogoState.logoSrc === 'custom' &&
            brandLogoState.startLogoCustom === true &&
            brandLogoState.previewCustom === true &&
            brandLogoState.desc.indexOf('自定义图标') >= 0 &&
            brandLogoSync.start === 'data:image/png;base64,' &&
            brandLogoSync.activeTab === 'data:image/png;base64,' &&
            brandLogoSync.preview === 'data:image/png;base64,' &&
            brandLogoSync.wsOk === true &&
            !brandIconImg.isEmpty() &&
            brandIconSize.width >= 64 &&
            brandIconSize.height >= 64,
          JSON.stringify({ brandLogoState: { custom: brandLogoState.custom, logoSrc: brandLogoState.logoSrc }, brandLogoSync, icon: brandIconSize })
        );

        const syncBlocked = await js('window.browserAPI.brand.syncShortcuts()');
        record(
          '自测环境禁止真正改写用户快捷方式',
          syncBlocked && syncBlocked.ok === false && syncBlocked.error === 'selftest',
          JSON.stringify(syncBlocked)
        );

        if (process.platform === 'win32' && typeof shell.readShortcutLink === 'function') {
          const lnkDir = path.join(OUT_DIR, 'brand-lnk-test');
          try { fs.rmdirSync(lnkDir, { recursive: true }); } catch (err) { /* ignore */ }
          fs.mkdirSync(lnkDir, { recursive: true });
          const appLnk = path.join(lnkDir, '锅盖浏览器.lnk');
          const otherLnk = path.join(lnkDir, 'notepad.lnk');
          const mk1 = shell.writeShortcutLink(appLnk, 'create', {
            target: process.execPath,
            args: '--self-test-brand',
            cwd: path.dirname(process.execPath),
            description: 'brand test'
          });
          const mk2 = shell.writeShortcutLink(otherLnk, 'create', {
            target: 'C:\\Windows\\System32\\notepad.exe',
            args: ''
          });
          const curIco = brandStore.currentIconPath();
          const upd = BrandStoreMod.updateShortcutIcons([lnkDir], curIco, [process.execPath]);
          const infoApp = shell.readShortcutLink(appLnk);
          const infoOther = shell.readShortcutLink(otherLnk);
          const updPaths = (upd.updated || []).map((u) => path.basename(u.file));
          record(
            '快捷方式图标同步：只更新指向本程序的 .lnk，保留目标与参数，其它快捷方式不动',
            mk1 === true && mk2 === true &&
              upd && upd.ok === true &&
              updPaths.length === 1 && updPaths[0] === path.basename(appLnk) &&
              !!infoApp.icon &&
              path.resolve(infoApp.icon).toLowerCase() === path.resolve(curIco).toLowerCase() &&
              !!infoApp.args && infoApp.args.indexOf('--self-test-brand') >= 0 &&
              path.resolve(infoApp.target).toLowerCase() === path.resolve(process.execPath).toLowerCase() &&
              infoOther.target.toLowerCase() === 'c:\\windows\\system32\\notepad.exe' &&
              (infoOther.icon || '').toLowerCase().indexOf('custom-logo') < 0,
            JSON.stringify({ upd, appIcon: infoApp.icon, appArgs: infoApp.args, otherIcon: infoOther.icon })
          );
          try { fs.rmdirSync(lnkDir, { recursive: true }); } catch (err) { /* ignore */ }
        }

        const resetLogoRes = await js('window.browserAPI.brand.resetLogo()');
        await waitFor(
          'brand reset logo ui',
          () => js('window.__brandState().custom === false && window.__brandState().startLogoCustom === false && window.__brandState().previewCustom === false && window.__brandState().logoSrc === "logo.png"'),
          8000
        );
        const resetLogoDom = await js(
          '(function(){var active=document.querySelector(".tab.active .tab-favicon img");' +
            'return {logo:document.getElementById("brandLogoImg").getAttribute("src")||"",activeTab:active?(active.getAttribute("src")||""):""};})()'
        );
        const brandFilesGone = !fs.existsSync(brandStore.customFile) && !fs.existsSync(brandStore.customIco);
        record(
          '恢复默认图标：删除自定义文件，起始页/标签栏/预览回到内置 logo',
          resetLogoRes && resetLogoRes.ok === true && resetLogoRes.custom === false &&
            brandFilesGone && resetLogoDom.logo === 'logo.png' && resetLogoDom.activeTab === 'logo.png',
          JSON.stringify({ resetOk: resetLogoRes && resetLogoRes.ok, brandFilesGone, resetLogoDom })
        );

        await js('window.browserAPI.settings.set({brandName:"锅盖浏览器"})');
        await waitFor('brand default name', () => js('window.__brandState().name === "锅盖浏览器"'), 8000);
        const brandResetNameState = await js('window.__brandState()');
        const brandResetAbout = await js('document.getElementById("aboutBrand").textContent');
        record(
          '恢复默认名称：起始页/关于页/窗口标题回到「锅盖浏览器」',
          brandResetNameState.name === '锅盖浏览器' &&
            brandResetNameState.startTitle === '锅盖浏览器' &&
            brandResetNameState.documentTitle === '锅盖浏览器' &&
            brandResetAbout === '锅盖浏览器',
          JSON.stringify(Object.assign({}, brandResetNameState, { about: brandResetAbout }))
        );
      } finally {
        try {
          await js('window.browserAPI.settings.set({brandName:' + jstr(originalBrandName) + '})');
        } catch (err) { /* ignore */ }
        try {
          if (ctl.getSettings().get('brandName') !== originalBrandName) {
            ctl.getSettings().set({ brandName: originalBrandName });
          }
        } catch (err) { /* ignore */ }
        try {
          brandStore.reset();
        } catch (err) { /* ignore */ }
      }
    }

  } catch (err) {
    record('测试流程中断', false, err && err.message ? err.message : String(err));
  } finally {
    server.close();
  }

  const failed = results.filter((r) => !r.ok);
  const report = {
    time: new Date().toISOString(),
    engine: (engine.kind === 'flash' ? 'Flash ' : 'Ruffle ') + engine.version,
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    results
  };
  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2), 'utf8');

  console.log('\n===== SELF TEST: ' + report.passed + '/' + report.total + ' passed =====');
  app.exit(failed.length === 0 ? 0 : 1);
}

module.exports = { run };
