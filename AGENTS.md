# 锅盖浏览器 · 项目规范（给 AI 接手用）

> 这份文件是**工程约定**，不是用户介绍。产品定位、免责声明、下载说明看 `README.md`。
> 接手任何改动前先读完本文件；改完按最后一节「完成检查清单」过一遍。

---

## 0. 一句话定位与红线

**为了在电脑上再玩一次 4399 等 Flash 页游而做的专用浏览器**，不是通用浏览器，不建议日常使用。

以下红线**不要动**，除非用户明确要求：

| 红线 | 原因 |
| --- | --- |
| Electron 锁死 **11.5.0**（Chromium 87 / Node 12） | 更高内核无法挂载 PPAPI Flash 插件，等于废掉项目存在的意义 |
| 下载功能默认关闭；`.exe/.msi/.bat/.ps1` 等可执行文件**永远**拦截 | 安全设计，见 `DOWNLOAD_BLOCKED` |
| `file://` 跳转拦截、危险协议白名单、弹窗/权限拦截 | 页游站广告多，内核又旧 |
| 不联网上报任何数据；无框架、无数据库、无云服务 | 项目定位就是「打开就玩，玩完就关」 |
| 不擅自升级依赖、不引入 React/Vue/构建工具 | 原生 JS + 手写 CSS 是既定路线 |

当前版本：`package.json` 为 **1.0.0**。自测当前 **174/174** 通过（README 里写的「94 条」是旧数字，待下次改 README 时一并更新）。

---

## 1. 环境与命令

```bash
npm install          # 依赖已在本地，electron-builder 配 electronDist 指向 node_modules/electron/dist
npm start            # 开发运行（可跟 URL 直接打开）
npm test             # 端到端自测，结尾打印 "SELF TEST: x/y passed"，退出码 0/1
npm run dist         # 打包 nsis + portable，再跑归档脚本
```

**环境变量**（宿主注入时尤其注意）：

| 变量 | 用途 |
| --- | --- |
| `NODE_OPTIONS` / `ELECTRON_RUN_AS_NODE` | 宿主工具常注入这两个，会让 Electron 以 Node 模式启动并崩溃。手动启动/打包/冒烟一律先 `env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS` |
| `FLASH_LITE_FLAGS` | 逗号分隔，追加任意 Chromium 开关，用于对比实验 |
| `FLASH_LITE_GL=swiftshader` | 实验性开软件 WebGL；默认**不开**（SwiftShader 顶点 uniform 上限不够，Ruffle 的 wgpu 后端会 panic） |
| `FLASH_LITE_DATA_DIR` | 覆盖数据目录（自测/调试用） |
| `FLASH_LITE_RUFFLE_DIR` | 覆盖 Ruffle 资源目录 |
| `PORTABLE_EXECUTABLE_DIR` | electron-builder portable target 自动注入，指向用户双击的 exe 所在目录 |

命令行参数：`--self-test` 跑自测；位置参数 / `FLASH_LITE_START_URL` 指定启动网址。

---

## 2. 目录结构与文件职责

```
src/
  main.js           2317 行  主进程：窗口/标签/导航/安全拦截/缩放/IPC/内存/引擎选择
  preload.js         119 行  UI 进程 contextBridge，暴露 window.browserAPI
  guest-preload.js   507 行  页面进程 preload：Ruffle 注入、Flash 兼容、定时器缩放
  flash-inject.js    300 行  伪 Flash 对象与检测绕过
  settings.js        138 行  设置项：白名单校验 + 原子写（tmp + rename）
  store.js           121 行  历史记录：500ms 合并写盘 + flush()
  jsonstore.js        58 行  通用 JSON 存储（快捷方式、prefs）
  passwords.js       165 行  密码：AES-256-GCM，密钥单独存 userData
  datadir.js          79 行  数据目录决策（便携版 / 安装版 / 覆盖）+ 迁移
  workspaces.js      119 行  原子工作台：结构落盘（白名单清洗 + 原子写，最多 20 台 × 40 页）
  fx-cards.js        309 行  留影卡片图库：内置只读 + 上传可删 + data URL
  selftest.js       3145 行  174 条端到端断言（真实窗口 + CDP）
  ui/
    app.js          6820 行  单页 UI：工具栏/标签/面板 + 起始页四种特效（含恐龙闯关）/主题/图库面板
    index.html       572 行  UI 骨架（含设置、历史、图库、确认弹窗）
    styles.css      3243 行  全部样式，含 body.theme-dark 覆盖段
    logo.png                 起始页 logo
resources/
  flash/            pepflashplayer64_34_0_0_384.dll（16M，PPAPI x64）
  ruffle/           ruffle.js + 两个 wasm（29M，0.8.0）
  fx-cards/         card-01..10.jpg（压缩后共 ~132K，打包进 extraResources）
demo/               本地 Flash 演示页（自测用）
scripts/            图标/图标源生成、打包归档、若干 debug-* 调试脚本
build/              icon.ico / icon.png
```

**改动定位速查**

| 要改什么 | 去哪 |
| --- | --- |
| 新增设置开关 | `settings.js` 的 `DEFAULTS` +（`BOOL_KEYS` 或 `ENUM_KEYS`）→ `main.js` 读取处 → `ui/index.html` 控件 → `ui/app.js` 同步 → `selftest.js` 补断言 |
| 新增 IPC | `main.js` `registerIpc()` → `preload.js` `browserAPI` → `ui/app.js` 调用 → 自测 |
| 起始页特效参数 | `ui/app.js` 里的 `FX_CFG` / `LK_*` / `CARDS.cfg` / `initDinoGame` 常量段 |
| 主题配色 | `ui/styles.css`（`:root` 变量 + `body.theme-dark` 覆盖段）+ `ui/app.js` `applyTheme()`/`applyStartFxTheme()` |
| 安全策略 | `main.js` 顶部 `DOWNLOAD_BLOCKED` / `ALLOWED_NAV` / `DENIED_PERMISSIONS` 与 `applySecurity()` |

---

## 3. 进程模型与 IPC 契约

三层，互不共享内存，全部靠 IPC：

1. **主进程** `main.js` —— 窗口、标签（`webContents`）、导航、拦截、`app.getAppMetrics()`
2. **UI 渲染进程** `ui/index.html` + `preload.js` —— 工具栏、起始页、设置/历史/图库面板，暴露 `window.browserAPI`
3. **页面进程** `<webview>` + `guest-preload.js` —— 每标签独立进程，Flash/Ruffle 在这里

**约定**

- UI → 主进程：查询类用 `ipcRenderer.invoke` / `ipcMain.handle`；动作类用 `send` / `on`
- 主进程 → UI：`webContents.send`，UI 用 `browserAPI.onXxx()` 订阅
- **所有敏感 handler 必须校验发送方**：`e.sender === win.webContents`（图库、证书确认都这么写）。别让网页进程能调图库导入、证书放行这类入口。
- 新增通道时同步更新 `preload.js`；`ui/app.js` 不直接碰 `ipcRenderer`。

主要通道（主进程 `handle`）：

`settings:get/set`、`history:list/clear/remove`、`quick:list/add/remove`、`pwd:list/reveal/save/remove/match`、`cache:info/clear`、`sites:clear`、`speed:get/set`、`mem:get`、`app:info/demo-page/open-data-dir/start-url`、`fxcards:get/active/set-enabled/remove/reset/import`

主要通道（`on` / `send`）：

`view:navigate`、`view:action`、`view:activate`、`zoom:set`、`cert:answer`、`history:open`、`win:minimize/close/toggle-maximize`

主进程推送：`view:state`、`win:state`、`zoom:changed`、`cert:ask`、`history:changed`、`settings:changed`、`ui:*`（快捷键）、`pwd:offer`

---

## 4. 数据持久化

数据目录决策在 `datadir.js`，优先级：

1. `FLASH_LITE_DATA_DIR`（覆盖）
2. 便携版：`PORTABLE_EXECUTABLE_DIR/锅盖浏览器数据`（跟着 exe 走，可整包拷走）
3. 安装版/开发版：`%APPDATA%\锅盖浏览器`

迁移只搬小文件（settings/history/quicklinks/prefs/passwords/key），**不搬 Cache/Code Cache**。

| 文件 | 模块 | 写盘策略 |
| --- | --- | --- |
| `settings.json` | `settings.js` | 布尔/枚举白名单校验；`tmp` + `rename` 原子写；`stats` 计数也在这里 |
| `history.json` | `store.js` | 上限 2000 条；`add/updateTitle` 攒 500ms 写一次，`remove/clear` 立即写；退出前 `flush()` |
| `quicklinks.json` | `jsonstore.js` | 最多 12 个；「添加」卡不落盘 |
| `prefs.json` | `jsonstore.js` | 变速档位等 |
| `passwords.json` / `passwords.key` | `passwords.js` | AES-256-GCM，密文 + 独立密钥 |
| `fx-cards.json` / `fx-cards/u-*.jpg` | `fx-cards.js` | 启用列表 1~20 张；上传图压到 720px/JPEG82 |

**性能教训**：历史原来每次导航同步整份重写 2000 条 JSON，实测单次写盘 5.62ms 且堵主进程事件循环 → 改 500ms 合并后 0.09ms。新增任何高频落盘都沿用这个模式。

---

## 5. 安全与 Flash 引擎

**安全**（`main.js` 顶部常量 + `applySecurity()`）：

- 下载默认全关；开启后普通文件放行，可执行文件按扩展名永久拒绝
- `ALLOWED_NAV = /^(https?|file|about|data):/i`，`file://` 仅允许程序自带页面
- 权限白名单 `fullscreen` / `clipboard-sanitized-write`，其余（摄像头、麦克风、定位、通知等）拦截并计数
- 证书：默认 `trustAllCerts: true`（大量页游站用过期/自签证书），但**首次访问仍弹确认**，确认过的站点记在 `certConfirmedHosts`
- 设置面板展示「已拦截」计数

**双引擎**：

- 优先真 Flash：`findFlashPlugin()` 找 `resources/flash/pepflashplayer64_*.dll`，主进程 `ppapi-flash-path` 挂载；联网页游必须用它（Ruffle 的 TCP 支持有限）
- 兜底 Ruffle：`ruffle://` 特权 scheme（`supportFetchAPI` + `corsEnabled`，否则 WASM fetch 会被跨域拒掉），`injectRuffle()` 注入
- 真实 Flash 模式下 `guest-preload.js` 不再 `startWatching()`，减少多子帧开销
- 缩放走主进程 `zoom-changed`，不受插件吞事件影响；档位表 `ZOOM_STOPS`

**性能开关**（`DISABLED_FEATURES`）：注意 Chromium **只认最后一次** `--disable-features`，必须攒成数组 `join(',')` 一次性下发，分多次 append 会互相覆盖。关掉的有 `FlashDeprecationWarning`、`CalculateNativeWinOcclusion`（页游掉帧头号原因）、备用渲染进程、BackForwardCache、Translate 等。后台网络/组件更新/breakpad/sync 也全关。**不要**加全局 `disable-renderer-backgrounding`——实测内存从 414MB 涨到 884MB，已撤销。

---

## 6. 起始页 UI 架构

主题、粒子、卡片都在 `ui/app.js`，样式在 `ui/styles.css`。

### 主题

`themePref ∈ {light, dark, system}`，落盘到 `settings.theme`。启动前用 `localStorage` 预置 `body.theme-dark` 防闪白。`applyStartFxTheme(dark)` 让粒子跟着换色：力场逐帧读 `fx.dark`；点线撒点时颜色就定死，换主题要重染现有点。深色下内存图标**不能用纯黑**（会消失在深底上），当前是浅灰 `#e3e6ea` / 高占用 `#ffa53d`。

### 四种特效 + 无（互斥）

`startFxMode ∈ {field, links, cards, dino, none}`，对应设置里的五段按钮（`FX_NAMES`）；默认 `settings.startFx = 'dino'`。切换时务必停掉另一套循环并清空 canvas / DOM 卡片——`applyStartFxMode()` 已处理，新增模式要照做。

| 特效 | 关键常量（都在 `ui/app.js`） | 说明 |
| --- | --- | --- |
| 力场胶囊 `field` | `FX_PAINT_MS = 1000/72`、`FX_SPACING`、`FX_CELL = 40`、`FX_MIN_DIST = 40` | 物理按 rAF 全速，绘制节流到 72Hz，保证手感不掉帧 |
| 点线网络 `links` | `LK_LINK = 132`、`LK_CURSOR = 126`、`LK_DAMP = 0.9935`、`LK_MAX_SPD = 2.2` | 近邻连线 + 光标吸附，惯性偏滑；深色用 `LK_COLORS_DARK` 灰白 |
| 留影卡片 `cards` | `CARD_W=168`、`CARD_H=126`、`CARD_OUT_MS=180`、`CARDS.cfg = { spacing:92, life:500, exitGap:205, max:5 }` | 见下 |
| 恐龙闯关 `dino` | `initDinoGame()`：`GRAVITY=2600`、`JUMP_V=790`、`JUMP2_V=730`、`BASE_SPEED=330`、`OBST` | 见下 |
| 无 `none` | —— | 三套循环都停 + 擦画布 |

### 恐龙闯关 `dino`（也是粒子效果，五选一）

- **互斥开关**：`applyStartFxMode()` 里调 `dinoGameControl.setActive(next === 'dino')`——选中时给 `.start-page` 加 `.fx-dino`（CSS 才显示 `#dinoSky` / `#dinoGame` / `#dinoScore`），重置并启动循环；切走时去掉 class、停 rAF、清空两张画布并重置状态。非 dino 模式下 `press()` / resize / ResizeObserver 都直接 return，`applyStartFxTheme` 通过 `dinoGameControl.refresh()` 补一帧换主题。`startFxState()` 的 dino 分支返回 `fxRunning/lkRunning/cardsAlive`，自测用它断言互斥
- **布局**：`.start-page` 是纵向 flex，上半区 `.start-sky` 承载 logo / 搜索 / 快捷方式并垂直居中，下半区 `.dino-game` 是固定高度的简笔画跑道（`clamp(200px, 33vh, 310px)`，不透明纸面 `--dino-paper`），记分板 `.dino-score` 绝对定位右上角。未选中 dino 时这三块都是 `display:none`，`.start-sky` 恢复占满整页
- **画布与层级**：`#dinoSky`（z0）铺满整页画远景（云 / 地形 / 树，按 `horizon` 裁到游戏条以上）。远景地形不再由多座山、缓坡、基线拼出来，而是 `terrainHeightAt(wx, hor)` 单条平滑连续曲线（低频正弦 + 余弦钟形山头，处处斜率连续），高出来的部分就是山，山顶用锯齿雪线示意；树按同一世界坐标从 `terrainYAt()` 取地面高度、树根埋进曲线，且**所有远景元素只描线不填色**（云、松树、圆树、灌木都不 fill），互相叠过时不遮盖，自定义背景图也能透出来。`#dinoCanvas`（z6）**铺满整页且压在天空/内容之上**，`.dino-over`（z7，开始按钮/失败框/倒计时）和 `.dino-score`（z8）再压在画布之上——跳跃与障碍不会被裁切或穿模，障碍也盖不住按钮和记分板。`paintGame()` 先用单位矩阵清整张画布，再 `setTransform(dpr,0,0,dpr,0,horizon*dpr)` 把坐标系下移到游戏条——这样恐龙/障碍永远在顶层，跳起来不会被 `.dino-game` 裁切、不会被天空线穿过。恐龙腿部先铺一层纸色实心底再叠墨线，整只恐龙是不透明实心剪影。配色按 `body.theme-dark` 读 `--dino-ink` / `--dino-paper` / `--dino-strong` 对应色值
- **昼夜循环**：`dino.cycle` 每帧推进，`CYCLE_DURATION = DAY_DURATION(26) + NIGHT_DURATION(20)`；`cycleInfo()` 返回 `{phase:'day'|'night', t, p}`，`skyBodyPos()` 让太阳/月亮沿 `p: 0→1` 从左到右划弧线（`x=-70→w+70`），夜晚 `drawStars()` 画 `STAR_COUNT=46` 颗哈希散布的闪烁星星（进出夜各有淡入淡出）。天空按 ~30fps 节流重绘（`dino.lastSkyTs`，间隔 ≥32ms），游戏层每帧画
- **模式与玩法**：`dino.mode ∈ {demo, countdown, play, dead}`，`syncOverlay()` 按模式切换三个覆盖层（开始按钮 / 失败框 / 倒计时）。刚切到恐龙闯关是 `demo`：电脑操控、障碍靠近自动起跳、不计分不覆盖最高分，点击不响应，游戏条正中显示 `#dinoStartBtn`「开始游戏」（悬停 `scale(1.14)` 放大，点击后隐藏并进 3-2-1 倒计时）。倒计时结束进入 `play`：`pointerdown`（左键）立即起跳、`click` 兜底（合成点击 `detail===0` 或无近期 pointerdown 才生效），空中再点二段跳；越过障碍 +1 分。障碍 `OBST = {rock, crate, stump, pillar}`：前三种单段跳可过，随机约 20% 刷 `pillar`（高 135，柱身画双箭头提示），**必须靠近最高点补二段跳**才能越过；demo 的 AI 遇到 `pillar` 会提前起跳并在 `vy <= 0` 时自动补第二跳。撞到失败进 `dead`，出放大失败框 `#dinoOverBox`（336×184，含「重新开始」「退出游戏」两个按钮；点空白无效）：重新开始进 3 秒倒计时后重开，退出游戏回到 `demo`。倒计时用 `#dinoCount` **无边框透明底**的 `#dinoCountNum`（156px/900，4px 描边，`--dino-strong`，浅色即纯黑）显示 3-2-1。最高分存 `localStorage['gg-dino-best']`
- **自测钩子**：`__dinoState()` 额外暴露 `mode/demo/startVisible/countVisible/countText/cycle/cyclePhase/cycleP/stars`；`__dinoReset(mode)` 可指定模式（默认 `play`，传 `'demo'` 进演示）；`__dinoSetCycle(sec)` 直接跳到指定循环时刻并重绘（不依赖 rAF），用于断言太阳/月亮/星星

### 留影卡片的硬约束（踩过坑，别改错）

- 光标移动 ≥ `spacing` 才生成一张；同屏最多 `max=5` 张；随机抽取已启用图片，不与上一张重复
- 鼠标停下后：**最老一张停留 `life=500ms` 开始淡出**，相邻两张错开 `exitGap=205ms`，淡出 `CARD_OUT_MS=180ms`
- **1.5s 内全部消失**：`500 + 4×205 + 180 = 1500ms`，改任一参数都要重新守住这条
- 淡出时间用**重排**而非累加：`cardsScheduleExits()` 每次新卡进来重排所有活着的卡，时间锚定「现在」。曾经用单调递增的 `nextExitAt`，连续划动时无限堆积、寿命全顶到上限，最后又变成「一起消失」——不要回退到那个写法
- **动画走 CSS `@keyframes` + `setTimeout`，不要 rAF 逐帧驱动**（见第 8 节坑 2）
- 位置/角度塞进 CSS 变量 `--tx/--ty/--r0/--r1`；`.trail-card.out` 的动画时长必须和 `CARD_OUT_MS` 一致

### 图片选择面板

`fxcards:*` 六个 IPC，全部校验 `e.sender === win.webContents`。图库来源：内置 `resources/fx-cards`（只读，不可删）+ 用户上传（`userData/fx-cards`，只有这些有删除按钮，带「我的」标签）。上传走 `dialog.showOpenDialog`，压到 720px/JPEG82；启用列表最少 1、最多 20。

**图片一律以 data URL 交给 UI**：界面页是 `file://` 且 CSP 只允许 `img-src 'self' data:`，直接给文件路径会被挡掉。

### 内存指示器

工具栏变速齿轮右边的芯片图标（`ui/index.html` `#btnMem`），悬停出浮层；标签悬停出该标签内存（学 Edge）。主进程 `mem:get`：`app.getAppMetrics()` 汇总 workingSet，`webContents.getAllWebContents()` 按 `getType()==='webview'` + `getOSProcessId()` 匹配每个标签。阈值 `MEM_WARN_MB = 900`，UI 每 2500ms 轮询，`document.hidden` 时跳过。

浮层分三层：**进程构成**（`MEM_GROUPS` / `memGroupKey()` 把 ProcessMetric 归到 页面 / Flash 插件 / GPU / 主进程 / 界面 / 服务进程 / 基础进程；界面窗口自己也是 `Tab` 类型渲染进程，用 `win.webContents.getOSProcessId()` 单列成「界面」，否则「页面」会比明细总和多出一截；`mem:get` 额外返回 `groups` 与 `tabMB`）、**占用明细**（每页一行，带刷新 / 关闭按钮）、**底部操作**（刷新当前页 / 关闭其他页面，后者先确认，只剩一页时禁用）。工作台模式下明细按工作台分组，组头显示页数 + 合计 + 关闭整个工作台（`wsAskDelete`，会连独立登录分区一起清），点组头切到该工作台；工作台卡片角上也有内存合计（`paintWsCardMem()`）。高占用且 `tabMB` 占少数时，浮层提示「大头是 Flash 插件和系统进程」，避免用户误以为多开了页面。

**列表 DOM 用签名比对**（`memRowsSignature()`）：每 2.5s 轮询时只有「页集合 / 工作台归属 / 标题」变了才重建，否则只改数字——否则鼠标下的刷新/关闭按钮每轮被换掉，点不中。

### Liquid Glass 快捷方式卡片

`ensureGlassFilter()` 注入 SVG filter：圆角矩形 SDF 生成位移贴图 → `feImage` + `feDisplacementMap` + `feGaussianBlur` → `backdrop-filter: url(#ggGlassCard) saturate(1.35)`。参考 `liquid-glass-react`。**已知限制**：Chromium 87 只支持单通道位移，彩虹色散做不干净，当前 `aberration: 0`。

---

## 7. 调试与自测

### CDP 调试

开发实例带端口启动，然后用脚本连 `/json/list` 拿 target、走手写 WebSocket 客户端发 CDP 命令：

```bash
env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron . \
  --remote-debugging-port=9338 > .cache/dev.log 2>&1 &
curl -s http://127.0.0.1:9338/json/list
```

`.cache/` 下的 `cards-*.js`、`fx-shot.js`、`icon-zoom.js` 等是一次性调试脚本（不入库），可直接复用它们的 CDP 客户端写法。**手写客户端注意 `req.end()`**，否则请求永远不发。截图用 `Page.captureScreenshot`，支持 `clip` + `scale`。

### 自测（`src/selftest.js`）

跑法：`npm test`（等价于 `electron . --self-test`）。会起一个真实窗口 + 本地 HTTP server（测试页、`/dl.exe` 下载样本、4399 搜索结构等价页等），逐条 `record(name, ok, detail)` 打印 `PASS/FAIL`，最后写 `report.json` 到 `.cache/test/`（打包后是 `userData/selftest/`），并 `app.exit(0/1)`。

**加用例的方式**：在 `run(ctl)` 里用 `record(...)`，`ctl` 提供 `getWindow()` / `getView()` / `getSettings()` / `getFxCards()`；`js(code)` 在 UI 进程执行，`vjs(code)` 在页面进程执行；`waitFor(desc, fn)` 轮询等待。UI 断言优先用 `window.__xxx()` 钩子而不是猜 DOM。

**已有钩子**（在 `ui/app.js` 暴露，供自测/排查）：

`__startFxState()`、`__setStartFxMode(m)`、`__fxPump(n)`、`__lkCfg()`、`__lkDotColors()`、`__cardsInfo()`、`__cardsSpawn(x,y)`、`__memState()`、`__memSimulate(mb)`、`__memPanel()`、`__memRefresh()`、`__themeState()`、`__setTheme(pref)`、`__dinoState()`、`__dinoReset()`、`__dinoJump()`、`__dinoPump(ms)`、`__dinoSpawn(type, offset)`、`__dinoAuto(on)`、`__dinoSetLoop(on)`、`__dinoReloadBest()`、`__dinoSetBest(n)`、`__dinoSetCycle(sec)`

**自测收尾**：切回 `field`、清掉上传残留图，别把测试状态留在用户设置里。

**openssl 用例**：`findOpenssl()` 逐个探测 Git 自带路径，找不到就跳过——别硬编码 `openssl`，否则打包后从干净 PATH 启动会假失败。

### 自测踩过的雷

| 现象 | 根因 / 解法 |
| --- | --- |
| `ticks` 卡死、粒子/卡片用例时好时坏 | 窗口被遮挡或息屏时系统把 rAF **整个停掉**，`setBackgroundThrottling(false)` 也救不了。用 `window.__fxPump(n)` 手动推帧（绕过 `document.hidden`，重播种 + 直接打帧） |
| 节流断言假失败 | 高刷屏 `paints < ticks`，60Hz 屏两者相等。判据改成「`paints ≤ ticks` 且 `paintMs ≥ 13.3`」，不依赖屏幕刷新率 |
| 上次 UI 点过 `cards` 导致节流用例挂 | 开跑前先把 `settings.set({startFx:'field'})` 钉死 |
| 逐张点图库格子没反应 | `renderFxPicker()` 会重建 DOM，缓存的节点已脱离文档。每轮按 `data-id` 重新查 |
| 恐龙闯关用例时好时坏 | 同样受 rAF 停摆影响：先点「恐龙闯关」按钮激活，再 `__dinoSetLoop(false); __dinoAuto(false); __dinoReset()`，用 `__dinoPump(ms)` 按 1/60 步进推进并断言；跑完保存/还原 `gg-dino-best` 和 settings |

---

## 8. 已知坑清单（别再踩）

1. **别用 rAF 驱动卡片动画**。窗口被遮挡/息屏时 rAF 停摆，卡片卡在 `opacity:0`，截图干干净净什么都看不到。用 CSS `@keyframes` + `setTimeout`。
2. **Chromium 87 没有 `ctx.roundRect`、没有 CSS `aspect-ratio`**。图库格子给固定高度；圆角自己写 SDF。
3. **`backdrop-filter` 滤镜区域必须 `0/0/100%/100%`**。曾设 `-30%~160%`，贴图外的透明像素被当通道 0，卡片内出现矩形青边。
4. **三通道色散会留彩边**（`feComposite arithmetic` alpha 叠 3 倍、`feBlend screen` 也不干净）→ `aberration: 0`，单通道。
5. **卡片「假毛玻璃」**：根因是白底 `rgba(255,255,255,0.55)` 太不透明。降到 0.12 / hover 0.22，配合 blur + 位移才透光。backdrop-filter 在 Chromium 87 本身可用。
6. **`disable-features` 只认最后一次 append**，见第 5 节。
7. **全局 `disable-renderer-backgrounding` 反增内存**，已撤销，别再加。
8. **历史面板限 240 条渲染**（`HP_RENDER_MAX`），超出给提示，否则两千条历史一次建上万 DOM。
9. **指针事件别做强同步布局**：`pointermove` 曾一次触发 14 次强制布局，合批后 1 次；rect 用 WeakMap 缓存，resize 时换新。
10. **toJPEG / data URL 中文路径**：界面拿 data URL，避开路径转义问题。
11. **GitHub API 调用必须 `curl --ssl-no-revoke`**：本机走 `127.0.0.1` MITM 代理，schannel 校验证书吊销失败报 `CRYPT_E_NO_REVOCATION_CHECK`，表现为 HTTP=000 / exit 35，很容易误判成断网。
12. **GitHub Release 资产文件名只接受 ASCII**：中文（无论百分号编码还是 `\u` 转义）都被压成 `-`，两个中文名还会撞车报 422。做法：上传用 ASCII 名（`guogai-browser-setup-x.y.z.exe` / `guogai-browser-portable-x.y.z.exe`），中文放进资产 `label`。
13. **本机 Git 凭据管理器里存着 `gho_` token**，`printf 'protocol=https\nhost=github.com\n\n' | git credential fill` 可取。临时凭据文件用完即删，`.git/config` 里不留密码。远程历史原本只有一个 Initial commit，用 `fetch` + `reset --mixed FETCH_HEAD` 对齐，别用 `--allow-unrelated-histories` 硬并。
14. **Electron 11 只有二值静音**：`webContents.setAudioMuted` / `<webview>.setAudioMuted` 没有对应的 `setVolume`，Flash 音频也走这条内核通路。所以声音控制做成「标签页喇叭 + 工作台喇叭」开关（`.tab-sound` / `.ws-sound` / `.wrp-sound`），不做音量滑杆；工作台的 `mute` 落盘在 `workspaces.json`，新开页面和进入工作台时批量套用。
15. **托管 Shell 里跑 GUI 程序要用 `cmd //c` 包一层**：在 AI 的 Bash 工具里直接调 `electron.exe`（或 `env -u ... node script.js`）会静默退出、exit 0 且不产生任何 stdout。打包冒烟/自测改成 `cmd //c "cd /d D:\rj\llq && node_modules\electron\dist\electron.exe D:\rj\llq --self-test"`，调试脚本直接用 `node script.js > log 2>&1`；普通终端下 `npm test` 不受影响。
16. **长驻浮层别每轮全量重建 DOM**：内存浮层 2.5s 刷一次，全量重绘会把鼠标正悬停的刷新/关闭按钮换成新节点，点击落空。用 `memRowsSignature()` 比对结构，只更新数字和 active 态；新增其他轮询面板沿用这个模式。

---

## 9. 打包与发布

```bash
npm run dist
# = electron-builder --win nsis portable --publish never && node scripts/archive-dist.js
```

- 产物归档到 `dist/<大版本>/<完整版本>/`，如 `dist/1.0/1.0.0/`
- `artifactName`：`锅盖浏览器-安装版-${version}.${ext}` / `锅盖浏览器-便携版-${version}.${ext}`
- `extraResources` 把 `resources/flash`、`resources/ruffle`、`resources/fx-cards`、`demo`、`icon.png` 放进 `resources/`
- 打包后冒烟：跑 `dist/win-unpacked/锅盖浏览器.exe`，记得 `env -u ...`
- **不要擅自打包**：用户说「先不要打包」就别动 `dist/`。临时给人看的包可以只打便携版并复制一份不带版本号的名字。
- Release 与 README 只在用户要求时更新；README 里特效数量/自测条数容易滞后，改了功能记得同步。

---

## 10. 完成检查清单

每次改动结束，逐条确认：

- [ ] `node --check` 过一遍改过的 JS 文件
- [ ] `npm test` 全绿；新增行为补了对应 `record(...)` 断言
- [ ] 自测收尾把设置还原（尤其 `startFx`），没把测试残留留在用户目录
- [ ] 新增枚举值同时更新 `settings.js` `ENUM_KEYS` 和 `ui/app.js` 的名字映射
- [ ] 新增 IPC 同时更新 `preload.js`，敏感 handler 校验 `e.sender`
- [ ] 改了特效参数，复查「1.5s 全消失」等硬约束
- [ ] 改了主题配色，浅色和深色都截图看过
- [ ] 用户没说打包就别打包；版本号不要擅自改
- [ ] 有视觉改动时，用 CDP 截图确认（别只看代码）
- [ ] 需要长期记住的约定，写进 `.workbuddy/memory/YYYY-MM-DD.md`（追加，不覆写）
