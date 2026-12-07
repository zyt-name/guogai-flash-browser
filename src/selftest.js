'use strict';

const { app } = require('electron');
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
      '<button type="submit">登录</button></form></body></html>'
  };
  const attachments = {
    '/dl.txt': { name: 'blocked-test.txt', type: 'text/plain', body: 'download test' },
    '/dl.exe': { name: 'blocked-test.exe', type: 'application/octet-stream', body: 'MZ fake exe' }
  };
  const server = http.createServer((req, res) => {
    const key = req.url.split('?')[0];
    if (attachments[key]) {
      const f = attachments[key];
      res.writeHead(200, {
        'Content-Type': f.type,
        'Content-Disposition': 'attachment; filename="' + f.name + '"',
        'Content-Length': Buffer.byteLength(f.body)
      });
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
    await js('document.getElementById("btnClear").click(); true');
    await waitFor('confirm dialog', () => js('!document.getElementById("modalMask").classList.contains("hidden")'));
    await shot('05-clear-confirm');
    await js('document.getElementById("modalConfirm").click(); true');
    await waitFor('history cleared', () => ctl.getStore().list().length === 0, 10000);
    record('清除全部历史记录', countBefore > 0, '清除前 ' + countBefore + ' 条，清除后 0 条');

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

    /* ---------- 11. 设置面板 ---------- */
    await js('document.getElementById("btnSettings").click(); true');
    await waitFor('settings panel open', () =>
      js('!document.getElementById("settingsPanel").classList.contains("hidden")')
    );
    await sleep(600);
    const dlChecked = await js('document.getElementById("setDownloads").checked');
    const localChecked = await js('document.getElementById("setBlockLocalFile").checked');
    record('设置面板可打开', true, '开关已渲染');
    record('下载功能默认关闭', dlChecked === false, 'checked=' + dlChecked);
    record('默认禁止网页打开本机文件', localChecked === true, 'checked=' + localChecked);
    await shot('09-settings');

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
    const pwdFile = path.join(app.getPath('userData'), 'passwords.json');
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
    await js('document.getElementById("setDownloads").click(); true');
    await waitFor('download confirm dialog', () => js('!document.getElementById("modalMask").classList.contains("hidden")'));
    const confirmTitle = await js('document.getElementById("modalTitle").textContent');
    await shot('10-download-confirm');
    await js('document.getElementById("modalConfirm").click(); true');
    await waitFor('downloads enabled', () => ctl.getSettings().get('downloadsEnabled') === true, 10000);
    record('开启下载需二次确认', /开启下载/.test(confirmTitle), confirmTitle);
    record('设置可开启下载功能', ctl.getSettings().get('downloadsEnabled') === true, 'downloadsEnabled=true');

    /* ---------- 14. 开启后普通文件可以下载 ---------- */
    await js('document.getElementById("spClose").click(); true');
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
    await js('document.getElementById("spClose").click(); true');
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
    if (fs.existsSync(tmpRoot)) fs.rmdirSync(tmpRoot, { recursive: true });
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
      !!infoNow && infoNow.userData === app.getPath('userData'),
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
    record(
      '起始页粒子力场在跑且光标处有粒子',
      !!fx1 &&
        !!fx2 &&
        fx1.running === true &&
        fx2.mode === 'field' &&
        fx2.ticks > fx1.ticks &&
        fx2.hasPointer === true &&
        fx2.dots > 100 &&
        fx2.near > 0,
      'ticks ' + (fx1 && fx1.ticks) + ' -> ' + (fx2 && fx2.ticks) +
        ' / 粒子=' + (fx2 && fx2.dots) + ' / 场内=' + (fx2 && fx2.near) +
        ' / 画布=' + (fx2 && fx2.size)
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
    record(
      '切到点线网络后有点有线在动',
      !!lk1 &&
        !!lk2 &&
        lk1.mode === 'links' &&
        lk1.running === true &&
        lk2.ticks > lk1.ticks &&
        lk2.dots > 20 &&
        lk2.links > 0,
      'ticks ' + (lk1 && lk1.ticks) + ' -> ' + (lk2 && lk2.ticks) +
        ' / 点=' + (lk2 && lk2.dots) + ' / 线=' + (lk2 && lk2.links)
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
    const qlFx = await js(
      '(function(){var q=document.querySelector(".ql-item");if(!q)return null;return {' +
        'mx:q.style.getPropertyValue("--mx"),my:q.style.getPropertyValue("--my"),' +
        'ox:q.style.getPropertyValue("--ox"),oy:q.style.getPropertyValue("--oy")};})()'
    );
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
      '(function(){var sp=document.getElementById("startPage");var ql=document.getElementById("quickLinks");' +
        'var b=document.querySelector(".brand").getBoundingClientRect();' +
        'var f=document.getElementById("startForm").getBoundingClientRect();' +
        'var p=sp.getBoundingClientRect();' +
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
    const paint1 = await js('window.__startFxState()');
    await sleep(1200);
    const paint2 = await js('window.__startFxState()');
    const tickDelta = paint2.ticks - paint1.ticks;
    const paintDelta = (paint2.paints || 0) - (paint1.paints || 0);
    record(
      '粒子在跑但画布重绘被节流（paints < ticks）',
      tickDelta > 20 && paintDelta > 10 && paintDelta < tickDelta * 0.95,
      'ticks +' + tickDelta + ' / paints +' + paintDelta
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
    const darkDots = await js(
      '(function(){var s=window.__startFxState();return {dark:s.dark,dots:s.dots,links:s.links};})()'
    );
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

    /* ---------- 34. 设置面板精简：两行去掉说明文字，粒子多一个「无」 ---------- */
    const panelLook = await js(
      '(function(){var out={quick:null,fx:null,btns:0,hasNone:false};' +
        'Array.prototype.forEach.call(document.querySelectorAll(".sp-label"),function(l){' +
        'var t=(l.textContent||"").trim();var row=l.closest(".sp-row");' +
        'if(t==="显示快捷方式")out.quick=!!(row&&row.querySelector(".sp-desc"));' +
        'if(t==="粒子效果")out.fx=!!(row&&row.querySelector(".sp-desc"));});' +
        'var seg=document.getElementById("setStartFx");' +
        'out.btns=seg?seg.querySelectorAll(".sp-seg-btn").length:0;' +
        'out.hasNone=!!(seg&&seg.querySelector(\'.sp-seg-btn[data-fx="none"]\'));' +
        'return out;})()'
    );
    record(
      '「显示快捷方式」「粒子效果」不再有说明文字，粒子上有三个选项（含「无」）',
      !!panelLook && panelLook.quick === false && panelLook.fx === false &&
        panelLook.btns === 3 && panelLook.hasNone === true,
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
    const fxBack = await js('window.__startFxState()');
    record(
      '从「无」切回力场胶囊能重新跑起来',
      !!fxBack && fxBack.mode === 'field' && fxBack.running === true && fxBack.dots > 100,
      JSON.stringify({ mode: fxBack && fxBack.mode, running: fxBack && fxBack.running, dots: fxBack && fxBack.dots })
    );
    const restoredFx = new SettingsStore(ctl.getSettings().file).get('startFx');
    record('还原为力场胶囊', restoredFx === 'field', 'startFx=' + restoredFx);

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
