# 锅盖浏览器 · 双版本内核兼容改造方案（工程实施文档）

> **文档定位**：本方案为供 AI 接手开发的**工程实施规范**，基于当前仓库代码实况编写。
> **现状更新**：混合模式已移除，当前仅保留「兼容版（默认，legacy）」与「现代版（modern）」两种模式；本文档保留作双运行时历史设计参考。
> **阅读前置**：实施任何代码改动前，请先完整阅读仓库根目录 [AGENTS.md](file:///d:/rj/llq/AGENTS.md)。
> **核心目标**：在不破坏现有 Electron 11.5.0（Chromium 87 / Node 12，支持真 PPAPI Flash）能力的前提下，让同一套业务源码兼容**当前最新稳定版 Electron 45.7.0**（Chromium 156.0.8078.129 / Node 24.23.0），并支持用户在设置中切换 **混合（默认） / 旧版 / 新版** 三种内核模式，以及单窗口内的**自动检测 + 提示进入 Flash 兼容模式刷新**。

---

## 1. 总体需求与产品边界

### 1.1 设置面板新增选项

在设置面板新增「**内核模式**」分段按钮组（沿用 `.sp-seg` 样式），落盘至 `settings.json`（枚举键 `kernelMode`），共三项：

| 选项值 | 显示名称 | 默认 | 行为定义 |
| --- | --- | --- | --- |
| `hybrid` | **混合（默认）** | 是 | 日常默认运行在 Electron 45.7.0（Chromium 156）；通过「**预测 + 进站记忆检测 + 系统检测**」三层机制判断是否需要真 Flash。**禁止在新版内核中走“先用 Ruffle 试跑、报错再切”的路径**（Ruffle 兼容性问题经常静默卡死或不报错，会漏判）。 |
| `legacy` | **旧版** | 否 | 始终运行在 Electron 11.5.0（Chromium 87 + 真 PPAPI Flash），不做内核切换提示。 |
| `modern` | **新版** | 否 | 始终运行在 Electron 45.7.0（Chromium 156 / Node 24.23），强制现代网页模式，不触发自动切回旧版的提示（若页面自带 Ruffle 或用户手动切换设置除外；建议明确标注：在此模式下需要真 Flash 的联网页游可能无法运行）。 |

### 1.2 单窗口运行约束与切换交互

- **单窗口原则**：同一时间只存在一个浏览器主窗口进程（Electron 单进程树无法在同一个 `BrowserWindow` 中混跑两个 Chromium 版本）。
- **用户手动切换设置**：在设置中把 `kernelMode` 改成需要另一套内核的模式时，提示「内核模式已更改，需要重启窗口生效 [立即重启切换] [稍后]」。
- **混合模式在运行态触发切换**：
  - 当处于新版内核、且当前标签页在运行态命中「系统检测」需要 Flash 时，**不静默强制杀死当前窗口**，而是在窗口内弹出明确提示条（可复用类似 `#pwdBar` 顶部横条或专用提示条 `#flashCompatBar`）：
    - 提示文案：`检测到此页面需要 Flash 支持，需进入 Flash 兼容模式（旧版内核）并刷新当前页面`
    - 操作按钮：**「进入兼容模式并刷新」**（主按钮）、**「仅本次忽略」**、**「此站不再提示」**
  - 用户点击「进入兼容模式并刷新」后：记录该站点到进站记忆 → 保存单窗口会话接力快照（`handoff.json`）→ 释放单实例锁并拉起旧版内核接管同一批标签页与当前页刷新 → 当前新版进程退出。
- **重要边界说明（登录态不互通）**：两套内核的 Chromium 原生 Profile（`Cookies` / `Local Storage`）**必须隔离**（见第 6 节安全与数据隔离）。如果用户在新版内核先登录了某网站，中途再切到旧版内核，登录态不会带过去，需要重新登录。**第一层（预测）+ 第二层（进站记忆）的目的，就是让已知 Flash 网站尽量在登录之前就走旧内核。**

---

## 2. 混合模式三层检测机制（核心逻辑）

> [!IMPORTANT]
> **严格遵循**：`预测` + `进站记忆检测` + `系统检测` 三层机制。**不要**在新版内核的混合模式下启用 Ruffle 作为先导渲染引擎，防止 Ruffle 静默不兼容导致无法触发切换提示。

```mermaid
flowchart TD
    A["混合模式：发起导航 / 启动恢复 URL"] --> B{"第一层：静态预测<br/>命中已知 Flash 域名或 .swf?"}
    B -- "是" --> F["目标需旧版内核"]
    B -- "否" --> C{"第二层：进站记忆<br/>flash-hosts.json 命中记录?"}
    C -- "legacy" --> F
    C -- "ignore" --> M["保持新版内核，禁止本页弹窗"]
    C -- "无记录" --> D["在新版内核中加载页面"]
    D --> E{"第三层：系统检测<br/>诱发探针 + DOM(.swf/embed/object) + 网络层(.swf/mime)"}
    E -- "命中" --> P["弹出提示条：需要进入 Flash 兼容模式并刷新"]
    P -- "用户点击切换" --> W["写入记忆(legacy) + 保存 handoff -> 热重启到旧版内核"]
    P -- "此站不再提示" --> I["写入记忆(ignore)"]
    P -- "仅本次忽略" --> M
```

### 2.1 第一层：预测（进站前静态预判）

新建模块 `src/flash-rules.js`（纯函数，主进程与自测共用），包含：
1. **已知高频 Flash 页游主域表**（匹配主机名及子域，使用 `siteOfHost()` 归一化）：
   - 如 `4399.com`、`7k7k.com`、`2144.cn`、`17yy.com`、`3366.com`、`4399api.com`、`37.com` 等常见页游入口（可配置化、后续可扩展）。
2. **URL 模式匹配**：
   - 直链匹配 `/\.swf(\?|#|$)/i`；
   - 本项目自带演示页 `demo/flash-demo.html`（除非测试新版能力，否则在混合模式可视需要纳入或保持可控）。
3. **预测命中后的动作**：
   - 若当前启动时目标就是预测站点，或当前在新版内核发起导航且**仅此一个空白/当前页签、无其他正在活跃的现代页面**，可弹出确认条（或根据用户配置的「已知站自动切」直接提示切换）进入旧版内核；若用户在旧版内核内浏览，则直接放行加载。

### 2.2 第二层：进站记忆检测（持久化站点记忆）

新建模块 `src/flash-hosts.js`（仿照 `src/workspaces.js` 的白名单清洗 + `tmp + rename` 原子写），存储在公共数据目录 `flash-hosts.json`：

- **数据结构**：
  ```json
  {
    "version": 1,
    "hosts": {
      "4399.com": { "mode": "legacy", "source": "auto", "updatedAt": 1700000000000 },
      "example.com": { "mode": "ignore", "source": "user", "updatedAt": 1700000000000 }
    }
  }
  ```
- **域归一化**：按注册域（复用 `main.js` 现有的 `siteOfHost()` 逻辑，需注意扩展双后缀如 `.com.cn` / `.net.cn` 的处理）或精确主机名存储，避免 `www.4399.com` 切完后跳到 `my.4399.com` 或 `sda.4399.com` 又重新问一遍。
- **管理入口**：设置面板「内核与兼容」区域增加「已记住的兼容站点（N 个）」查看/单条删除/清空按钮，避免用户误点「此站不再提示」后无法恢复。

### 2.3 第三层：系统检测（新版内核运行态精确捕获）

> [!CAUTION]
> **严禁把“页面读取了 `navigator.plugins`”当成自动切换信号！** 几乎所有现代反爬/浏览器指纹脚本都会遍历 `navigator.plugins`，拿它当判据会导致普通网站大面积误报。

混合模式下，在新版内核运行态采用**「轻量诱发探针 + 多通道真信号捕获」**：

1. **轻量诱发探针（只伪装、不注 Ruffle）**：
   - 在新版内核混合模式下，`guest-preload.js` 与 `flash-inject.js` 的 CDP 注入仅执行 `flashPluginSpoof()` 与 `legacyFlashApi()`（伪装存在 Flash 32 并补齐 `checkflash()` 等方法），**不注入 `ruffle.js`**。
   - 目的：让 4399 这类「先测 Flash 再插 `<embed>`」的网站正常把 SWF 节点插进 DOM，而不是提前停在「请安装 Flash」死页里。
2. **两路硬信号捕获（任一命中即确认需要 Flash）**：
   - **信号 A（DOM 节点扫描）**：`guest-preload.js`（主帧与同/跨源子帧）和 `flash-inject.js`（跨域 iframe OOPIF）中复用现有 `isFlashElement()` / `scanForFlash()`，发现 `<embed>` / `<object>` 带 `shockwave-flash` 或 `.swf` 时，向主进程发送 `flash:detected`（或走 CDP `Runtime.bindingCalled`）。
   - **信号 B（网络层拦截）**：在 `main.js` 的 `secureSession()` 中监听 `ses.webRequest.onHeadersReceived` / `onBeforeRequest`：
     - 请求 URL 匹配 `/\.swf(\?|#|$)/i`；或
     - 响应头 `Content-Type` 包含 `application/x-shockwave-flash`。
     - 通过 `details.webContentsId` 反查到对应标签页 `wc`，触发通知。
3. **去抖与防误触**：
   - 对同一标签页的同一 `siteOfHost` 在单次导航周期内只弹出一次提示条；
   - 若该站点已被记为 `ignore`，直接静默跳过；
   - 若页面跳转离开了需要 Flash 的 URL（导航到无 Flash 的普通新页面），自动收起旧的提示条。

---

## 3. 单窗口双运行时架构与热切换流程

### 3.1 运行时目录布局与打包形态

一个安装包/绿色包内携带两套 Electron 运行时二进制（**Electron 45.7.0 + Electron 11.5.0**），**共用同一份业务源码与静态资源**：

```text
锅盖浏览器/
  锅盖浏览器.exe                # 入口外壳 / 默认新版 Electron 45.7.0 运行时（Chromium 156）
  resources/
    app.asar                   # 同一份 src/ 业务代码（含双内核兼容层）
    flash/                     # pepflashplayer64_34_0_0_384.dll（16M）
    ruffle/                    # Ruffle WASM 兜底（29M，仅新版在 modern 模式或手动启用）
    fx-cards/                  # 留影卡片内置图
    demo/                      # 测试页
  legacy-runtime/              # Electron 11.5.0 完整运行时（Chromium 87，可重命名为 gg-legacy.exe）
    gg-legacy.exe
    ...（Chromium 87 DLL/pak，但 resources 指向外层共享资源）
```

> [!TIP]
> **共享资源路径解析**：`main.js` 中 `resolveResourceDir(name)` 和 `demoDir()` 需支持通过环境变量或相对路径回溯（如 `path.join(path.dirname(process.execPath), '..', 'resources', name)`），确保 `legacy-runtime/gg-legacy.exe` 启动时既能读到外层的 `resources/app.asar`，又能读到共享的 `resources/flash`、`resources/fx-cards` 与 `demo`。也可以通过启动参数传入 `--app-asar=...` 或在 `legacy-runtime/resources/` 放置指向同一份资源的配置/轻量入口引导脚本。

### 3.2 热切换状态机（Session Handoff）

从当前内核（假设为 A）切换到目标内核（假设为 B）的**精确步骤**：

1. **校验目标运行时存在性**：检查另一套内核的可执行文件是否存在且位于程序安装目录内的固定相对路径（安全校验见第 6 节）；若缺少（例如开发精简包），直接提示错误并阻止切换，不让用户退出后起不来。
2. **UI 采集当前窗口会话快照**：
   - 主进程向 UI 发送 `kernel:collect-session`（或由 UI 主动提交），收集：
     - `wsMode`（是否工作台模式）与当前激活工作台/页面（同时先触发一次 `wsStore.save()` 落盘）；
     - 普通模式下的所有标签页列表 `[{ url, title, muted, active }]`；
     - 触发本次切换的目标 URL 与 `tabIndex`（切换到旧版后直接激活并刷新该页）；
     - 窗口位置与最大化状态（`win.getBounds()` / `win.isMaximized()`）。
3. **写 `handoff.json`**（原子写 `tmp + rename` 至**公共数据目录**）：
   ```json
   {
     "version": 1,
     "token": "随机128位hex",
     "targetKernel": "legacy",
     "reason": "flash-detected",
     "triggerUrl": "https://www.4399.com/flash/...",
     "createdAt": 1700000000000,
     "window": { "maximized": false, "bounds": { "x": 100, "y": 80, "width": 1280, "height": 840 } },
     "wsMode": false,
     "tabs": [ { "url": "...", "muted": false, "active": true } ]
   }
   ```
4. **安全拉起新内核 & 优雅退出旧内核**：
   - 先调用 `store.flush()` 确保历史记录落盘；
   - 调用 `app.releaseSingleInstanceLock()` **释放单实例锁**（极其关键！）；
   - 构造干净的环境变量（**必须剔除 `ELECTRON_RUN_AS_NODE` 和 `NODE_OPTIONS`**）；
   - `child_process.spawn(targetExe, [appEntryIfNeeded, '--handoff=' + token, '--force-kernel=' + targetKernel], { detached: true, stdio: 'ignore', shell: false, env: cleanEnv })`；
   - 调用 `child.unref()` 后立即执行 `app.exit(0)`（不用 `app.quit()` 避免 `before-quit` 异步阻塞导致锁争抢）。
5. **目标内核启动恢复**：
   - 启动早期（`setupDataDir` 之后、创建窗口前）读取 `handoff.json`，校验：
     - `token` 与命令行 `--handoff=` 一致；
     - `Date.now() - createdAt <= 30000`（30 秒内有效，防陈旧文件误恢复）；
     - **读完立即删除 `handoff.json`**（一次性消费，防止崩溃循环）；
   - 遍历 `tabs` 做 `ALLOWED_NAV` + `isLocalFileAllowed` 清洗后，传给 UI 恢复标签页与激活状态。

### 3.3 混合模式下的“防横跳”规则

> [!WARNING]
> 最差的用户体验是：切到旧版内核玩完一个游戏、点开另一个普通网页，浏览器又立刻重启切回新版——用户每换一个网页就重启一次。

推荐采用**「升级谨慎、回切克制」**策略：
- **从新版 → 旧版**：仅在命中三层检测且用户确认（或命中预测/记忆且当前没有其他活跃现代标签）时切换。
- **进入旧版之后（在混合模式下）**：
  - 本次运行周期内**保持在旧版内核**，不要因为打开了一个无 Flash 的网页就自动重启回新版；
  - 当所有打开的标签页都**不再命中预测/记忆且非 Flash 页**时，仅在地址栏右侧或工具栏显示一个不打扰的轻态胶囊按钮：**`兼容模式 · 点此切回现代内核`**，由用户自主决定何时切回；
  - 下一次用户**冷启动**打开浏览器时，混合模式默认以新版内核启动（除非启动参数 `startupUrl()` 直接命中第一/二层的 Flash 预测或记忆）。

---

## 4. 代码层双内核兼容改造清单

根据对现有仓库的逐文件核对，两套内核（**Electron 11.5.0** 与 **Electron 45.7.0**）共用同一份 `src/` 代码时，必须修改以下兼容性点：

### 4.1 抽出内核能力探测模块 `src/kernel.js`

建议集中管理运行时版本与能力判断，避免业务代码四处写版本号硬编码：

```js
const electronMajor = Number(String(process.versions.electron || '0').split('.')[0]) || 0;
const chromeMajor = Number(String(process.versions.chrome || '0').split('.')[0]) || 0;

module.exports = {
  electronMajor,
  chromeMajor,
  isLegacyKernel: chromeMajor > 0 && chromeMajor < 88, // Electron 11.5.0 / Chromium 87
  supportsPPAPI: chromeMajor > 0 && chromeMajor < 88,
  // 具体 API 能力优先用 typeof 检测，如 ses.protocol.handle / contents.setWindowOpenHandler
};
```

### 4.2 [main.js](file:///d:/rj/llq/src/main.js) 逐项改造点

1. **合并重复的 `protocol.registerSchemesAsPrivileged`（现存隐患）**：
   - 目前第 42–47 行与第 243–254 行各调用了一次，必须合并为单次调用同时注册 `ruffle` 和 `ggbg`。Electron 45 等新版在 `app ready` 前仅允许调用一次，重复调用会报错或覆盖前次配置。
2. **自定义协议注册适配（Electron 25+）**：
   - 第 275 行 `registerBufferProtocol('ruffle', ...)` 与第 307 行 `registerFileProtocol('ggbg', ...)`：
   - 改为优先判断 `typeof ses.protocol.handle === 'function'`：
     - Electron 45 走 `ses.protocol.handle('ruffle', async (req) => new Response(data, { headers: { 'content-type': mime } }))`；`ggbg://` 走 `net.fetch(pathToFileURL(full).href)`（天然支持视频 `Range` 拖动播放，比旧 API 更稳）；
     - Electron 11 保留 `registerBufferProtocol` / `registerFileProtocol`。
3. **弹窗策略适配（Electron 12+ / 22+ 移除 `new-window`）**：
   - 第 973 行 `contents.on('new-window', ...)` 和第 577、1026 行 `nativeWindowOpen: true`、第 545、579、1029 行 `enableRemoteModule: false`：
   - 新增工具函数解析新版的 `details.features` 字符串（从中提取 `width` / `height` 供 `wantsPopupWindow` 判断）；
   - 当 `typeof contents.setWindowOpenHandler === 'function'` 时：
     - 注册 `contents.setWindowOpenHandler((details) => ...)`：校验 `ALLOWED_NAV`、`isLocalFileAllowed`、`about:blank`；普通链接发送 `ui:open-tab` 并返回 `{ action: 'deny' }`；扫码弹窗返回 `{ action: 'allow', overrideBrowserWindowOptions: applyChildOptions(parsedFeatures) }`；
     - 在 `contents.on('did-create-window', (childWin) => ...)` 中补充策略挂载；
   - Electron 11 保留 `contents.on('new-window', ...)`；构造 `webPreferences` 时仅在 `isLegacyKernel` 下附带 `nativeWindowOpen` 与 `enableRemoteModule`。
4. **PPAPI Flash 开关与命令行开关按内核门控**：
   - 第 187–201 行：`findFlashPlugin()` 与 `USE_REAL_FLASH` 仅当 `kernel.supportsPPAPI` 为真时启用；Electron 45 下强制 `USE_REAL_FLASH = false`，**严禁在新版内核下追加 `--no-sandbox`、`--ppapi-flash-path`、`--allow-outdated-plugins`**。
   - 第 209–229 行 `DISABLED_FEATURES`：`FlashDeprecationWarning` 仅在旧版加入；其它开关（如 `CalculateNativeWinOcclusion`）保留并按版本核验在 Chromium 156 中是否有效。
5. **动态 Chrome UA**：
   - 第 49–51 行 `CHROME_UA` 目前硬编码 `Chrome/87.0.4280.141`，改为：
     `` `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36` ``
     （在 Electron 11 仍得到 `Chrome/87.0.4280.141`，在 Electron 45.7.0 自动得到 `Chrome/156.x` 现代 UA）。
6. **`webPreferences` 沙箱与 `webviewTag` 兼容（Electron 20+ 默认开启 `sandbox: true`）**：
   - 主窗口 `createWindow()`（第 535–548 行）：`preload.js` 仅使用 `electron` 模块（`contextBridge`、`ipcRenderer`），不依赖 Node `fs/path`，在 Electron 45 开启 `sandbox: true` 之前需**实测 `sandbox: true` + `webviewTag: true` 在 Electron 45.7.0 下是否稳定**；若存在兼容性问题再显式控制 `sandbox`。
   - `will-attach-webview`（第 561–583 行）与 `childWebPreferences()`（第 1018–1033 行）：**Electron 45 默认 `sandbox: true`，会让 `guest-preload.js` 里的 `require('fs')` 报错崩溃**！必须二选一：
     - **推荐方案（最安全）**：重构 `guest-preload.js`，去掉 `require('fs')` 和 `require('path')`，Ruffle 源码改由主进程通过 IPC 或 `ruffle://assets/ruffle.js` 下发（见第 6 节安全方案），从而让网页渲染进程在 Electron 45 下**真正开启 `sandbox: true`**！
     - 过渡方案：仅在未重构完前临时显式传 `sandbox: false`（不推荐长期如此）。
7. **杂项 API 容错**：
   - 第 835 行 `contents.setVisualZoomLevelLimits(1, 1)` 改为 `Promise.resolve(contents.setVisualZoomLevelLimits(1, 1)).catch(() => {})`；
   - 第 1357 行 `clearStorageData({ storages: [...] })`：新版已移除 `'appcache'`，仅在旧版保留或过滤；
   - 第 1906 行 `app:info` 返回值新增字段：`kernelMode`、`actualKernel`（`'legacy'` / `'modern'`）、`hasLegacyRuntime`、`hasModernRuntime`、`flashDetectedCount` 等，供设置页「关于」和切换状态展示。

### 4.3 [guest-preload.js](file:///d:/rj/llq/src/guest-preload.js) 改造点

- 增加模式标志（可通过 `additionalArguments` 传入，如 `--flash-lite-mode=probe-only` vs `ruffle` vs `ppapi`）：
  - 旧版真 Flash 模式：维持现有逻辑，不挂 `startWatching()`；
  - 新版混合模式（`probe-only`）：只执行 `BOOTSTRAP`（`flashPluginSpoof` + `legacyFlashApi`）+ `startWatching()`，但 `injectEngine()` 不注入 Ruffle，而是调用 `ipcRenderer.send('flash:detected', { url: location.href, kind: 'dom' })`；
  - 新版纯净/Ruffle 模式：按 `kernelMode === 'modern'` 决定是否按需注入 Ruffle 或保持空白。

### 4.4 [selftest.js](file:///d:/rj/llq/src/selftest.js) 与 [settings.js](file:///d:/rj/llq/src/settings.js)

- `settings.js`：`DEFAULTS` 新增 `kernelMode: 'hybrid'`，`ENUM_KEYS` 新增 `kernelMode: ['hybrid', 'legacy', 'modern']`；另可增加可选开关 `autoSwitchKnownFlash: false`（或默认提示）。
- `selftest.js`：
  - 第 614–615 行 `fs.rmdirSync(tmpRoot, { recursive: true })` 替换为兼容 helper：`fs.rmSync ? fs.rmSync(p, { recursive: true, force: true }) : fs.rmdirSync(p, { recursive: true })`（Electron 45 的 Node 24 已彻底移除或强烈弃用 `rmdirSync` 递归参数）；
  - 新增测试用例：
    1. `kernelMode` 三档设置落盘与枚举校验；
    2. 预测模块 `flash-rules.js` 对 4399 / `.swf` / 普通现代站点的判定断言；
    3. 记忆模块 `flash-hosts.js` 读写、`legacy`/`ignore` 状态转换与域归一化断言；
    4. 新版内核混合模式下捕获 DOM `<embed src="...swf">` 与网络 `.swf` 响应后触发 `flash:detected` 提示条断言；
    5. `handoff.json` 构造、TTL 过期拒绝、非白名单 URL 清洗与一次性消费删除断言。

---

## 5. 注意事项与优化方案

### 5.1 关键注意事项（避坑清单）

1. **数据目录双层拆分（最高优先级！）**
   - 现状：[datadir.js](file:///d:/rj/llq/src/datadir.js) 直接将整套 `app.setPath('userData', dir)` 交给 Electron。
   - **问题**：Chromium 156 打开 Chromium 87 的 `userData` 会升级 `Cookies`、`Local Storage`（LevelDB）、`Cache` 和 `Partitions/`（工作台分区）的底层数据库版本；切回 Chromium 87 时，旧内核会读取失败、丢登录态甚至直接渲染进程崩溃。
   - **改造要求**：在 `setupDataDir()` 中将**业务数据目录（`commonDir`）**与**内核 Profile 目录（`profileDir`）**彻底分离：
     - `commonDir`（即原 `锅盖浏览器数据` 或 `%APPDATA%\锅盖浏览器`）：存放 `settings.json`、`history.json`、`quicklinks.json`、`prefs.json`、`passwords.json`、`passwords.key`、`workspaces.json`、`fx-cards*`、`backgrounds*`、`flash-hosts.json`、`handoff.json`。
     - `profileDir`（设置给 `app.setPath('userData', profileDir)`）：
       - 旧版内核 → `path.join(commonDir, 'profiles', 'legacy-c87')`
       - 新版内核 → `path.join(commonDir, 'profiles', 'modern-c' + chromeMajor)`
     - **老用户平滑迁移**：首次按新结构启动旧版内核时，若 `commonDir` 下存在旧的 `Cookies`/`Cache`/`Local Storage`/`Partitions` 而 `profiles/legacy-c87` 为空，保留兼容或迁移一次旧 Profile 至 `legacy-c87`（不要把旧 Profile 迁进 `modern-*`）。

2. **单实例锁与僵尸进程防卡死**
   - 切换内核时必须严格按「**先 `app.releaseSingleInstanceLock()` → 再 `spawn` → 后 `app.exit(0)`**」顺序执行；
   - 目标内核启动时若恰好遇到旧进程尚未完全退出（极端慢速磁盘场景，几十毫秒重叠），`requestSingleInstanceLock()` 失败时应支持带 `--handoff=` 启动时短暂重试 3~5 次（每次间隔 150ms），避免偶发切换失败导致窗口消失。

3. **环境变量清洗**
   - 沿用 [AGENTS.md](file:///d:/rj/llq/AGENTS.md) 规范，跨内核 `spawn` 前**必须**从 `env` 中 `delete` 掉 `ELECTRON_RUN_AS_NODE` 和 `NODE_OPTIONS`，否则如果用户从 VS Code / 终端带环境变量启动，切内核时子进程会直接崩掉。

4. **UI `<webview>`、操作系统门槛与打包工具核验**
   - **操作系统门槛差异**：Electron 11.5.0 仍可在 Windows 7/8/8.1 运行，而 Electron 23+（含 **45.7.0**）**仅支持 Windows 10 及以上系统**。检测到 Windows < 10 时应在启动阶段直接锁定走 `legacy-runtime`（不拉起 Electron 45，避免缺系统 API 直接崩溃），并在设置中置灰提示。
   - **`electron-builder` 版本检查**：仓库当前 `electron-builder` 为 `24.13.3`（见 [package.json](file:///d:/rj/llq/package.json#L18)），组装 Electron 45.7.0 时需验证其打包/`asar`/二进制复制是否兼容，必要时升级 `electron-builder` 或通过 `electronDist` 显式指向本地预下载的 Electron 45.7.0 dist 目录。
   - 检查 Electron 45（Chromium 156）下 [app.js](file:///d:/rj/llq/src/ui/app.js#L343) 中 `<webview webpreferences="backgroundThrottling=yes">` 是否被正确解析（建议写为 `backgroundThrottling=true` 或实测验证）；
   - 检查 Liquid Glass 卡片的 SVG `backdrop-filter: url(#ggGlassCard)` 在 Chromium 156 下的渲染效果，如有模糊/边缘异常，用条件类名微调 `styles.css`。

5. **本地调试脚本与打包**
   - 两套运行时打进便携/安装版会让最终压缩包明显增大（两套 Chromium 运行时 + 16MB Flash + 29MB Ruffle），打包配置需在 `scripts/` 中增加双运行时组装与校验步骤，确认两个 exe 都能独立通过 `npm test`（或双内核冒烟测试）。

### 5.2 体验与工程优化方案

1. **工具栏内核状态胶囊（可见可控）**
   - 在地址栏右侧或工具栏内存图标旁增加一个极简状态小标（仅在混合模式下显得有意义）：
     - 当前在 Electron 45：`现代`（鼠标悬停显示 Chromium 版本，点击可手动“切换到兼容模式刷新当前页”——解决极少数三层检测都未覆盖到的偏门 Flash 页游！）；
     - 当前在 Electron 11：`Flash 兼容`（橙/暖色轻提示，点击可选择“切回现代内核”或“将此站加入/移出兼容列表”）。
2. **工作台与内核联动友好性**
   - 切换内核重启后，恢复所有工作台结构、各标签页静音状态（`muted`）与当前焦点工作台；只对当前正在观看的激活页立刻加载 URL，后台未激活工作台标签维持现有懒加载策略（未点开前不建 `<webview>`，详见 `app.js` 现有工作台逻辑），大幅降低切换重启后的瞬间内存与 CPU 峰值。
3. **快速检测延迟优化**
   - 新版内核的混合模式不加载 683KB 的 `ruffle.js` 与 29MB WASM，仅挂载几 KB 的 DOM 探针与网络层正则匹配，几乎零额外开销。
4. **“不再提示”与“误切兜底”闭环**
   - 用户如果从设置页手动将当前站点从 `flash-hosts.json` 移除，无需重启即可生效于后续导航。

---

## 6. 提高安全性的方案（重点强化）

双内核模式本质上带来了一个巨大安全红利：**让 90% 的普通浏览与登录过程脱离老旧的 Chromium 87，运行在带完整漏洞补丁的 Electron 45.7.0（Chromium 156）下；把高风险的无沙箱旧版内核严格收敛为“仅限确认 Flash 游戏使用”的隔离运行态。** 为防止双内核引入新的攻击面（如**降级攻击**、**启动参数劫持**、**越权 IPC**），必须落实以下 6 项安全加固：

### 6.1 防降级攻击（Downgrade Attack Protection）— 最关键

恶意网页可能故意在页面里嵌入一个隐藏的 `1×1` 假 `<embed src="https://evil.test/x.swf">`，或者恶意诱导用户在访问高敏站点（网银、支付、邮箱、OAuth 认证页）时切入无漏洞补丁的 Chromium 87。
- **高敏域名保护（不可自动降级黑名单）**：内置高安全域列表/特征（如银行、支付平台、主流账号中心），即使出现 `.swf` 探测也**禁止自动记忆或静默切换**，弹窗明确警示风险。
- **显式用户确认 + 域名清晰展示**：第三层检测到 Flash 时，**绝不静默重启到旧内核**，必须由用户点击提示条确认；提示条上必须**高亮显示当前即将以旧版内核打开的主机名**（防跨域隐藏 iframe 借主站名义诱导切换）。
- **记忆表防网页污染**：`flash-hosts.json` 的写入 IPC（如 `flashHosts:set`）**必须校验 `e.sender === win.webContents`**，严禁页面 `<webview>` 或子帧直接篡改记忆表；自动记忆前必须校验 URL 为合法 `http:` / `https:` 且非 `file:` / `data:`。

### 6.2 新版内核彻底开启渲染进程沙箱（消除 `guest-preload.js` Node 暴露面）

- 现状中 `guest-preload.js` 使用了 `require('fs')` 读取 `ruffle.js`（虽然网页隔着 `contextIsolation`，但渲染进程一旦被漏洞击穿，`sandbox: false` 意味着攻击者离系统调用更近一步）。
- **加固做法**：
  - 把 `guest-preload.js` 改造成**纯隔离预加载脚本**，移除 `fs` 和 `path` 的直接引入；Ruffle（在 `modern` 模式下需要时）通过主进程注册的 `ruffle://` 特权协议或主进程 `webContents.executeJavaScript` 下发；
  - 在 Electron 45 下于 `createWindow`（视 `webviewTag` 兼容测试结果）、`will-attach-webview` 与 `childWebPreferences()` 中**强制开启 `sandbox: true`**，恢复 Chromium 现代内核的完整 **Site Isolation + Renderer Sandbox** 防线。

### 6.3 热切换接力文件（`handoff.json`）与子进程拉起防劫持

- **可信可执行路径校验**：`targetExe` 必须由 `path.resolve(appRoot, ...)` 固定拼接生成，校验文件存在且规范化路径严格落在程序根目录内部，**严禁**从环境变量或配置文件读取外部 exe 路径，防止同目录或临时目录二进制替换劫持。
- **严禁 `shell: true` 与 URL 注入命令行**：切换进程时用 `spawn(exePath, ['--handoff=' + safeToken], { shell: false })`；URL 列表**绝不**拼接到命令行参数里，全部走 `handoff.json` 传递，避免引号/空格/开关参数注入（Argument Injection）。
- **`handoff.json` 强校验与一次性消费**：
  - 读取后**立即删盘**（防重放）；
  - 校验 `token` 为 32 位 hex 匹配、校验 `Date.now() - createdAt <= 30_000`；
  - 对恢复的每一条 `tab.url` 重新执行 `ALLOWED_NAV` + `isLocalFileAllowed` 过滤，非法协议直接丢弃为 `about:blank`。

### 6.4 隔离新旧内核原生 Profile 与权限边界

- 两套内核各自使用独立的 `profiles/legacy-c87` 与 `profiles/modern-c156` 目录：
  - 旧内核下确认过的临时自签证书（`certConfirmedHosts` 仅内存态）**绝不**持久化跨内核共享；
  - 现代内核中访问高敏网站产生的 Cookie / Token，不暴露给无最新安全补丁且 `--no-sandbox` 运行的旧内核；
  - 新版内核下可考虑进一步收紧证书默认行为或明确区分「兼容模式允许临时确认自签证书 / 现代模式严格拦截或二次警示」。

### 6.5 跨内核统一的硬安全底线

两套内核共用同一份 `secureSession()` 与安全常量（不得因为切到新版就漏挂任何一项）：
- `DOWNLOAD_BLOCKED` 可执行文件扩展名无条件拦截；
- `downloadsEnabled` 默认关闭；
- `ALLOWED_NAV` + `isLocalFileAllowed` 拦截危险协议与任意 `file://` 读取；
- `ALLOWED_PERMISSIONS` 仅允许 `fullscreen` 与 `clipboard-sanitized-write`；
- 所有敏感 IPC（设置、图库、背景、工作台、接力切换、Flash 记忆管理）统一校验 `e.sender === win.webContents`。

### 6.6 旧内核运行时告警与最小驻留

- 在旧版内核运行时，窗口标题栏/状态胶囊保持清晰可见的「兼容模式」标识，并在关于/设置中提醒用户「当前为 Flash 兼容旧内核，请勿用于网银、支付或敏感账号登录」。
- 在混合模式下，若用户没有保存过任何特殊兼容需求，每次**重新打开浏览器**始终回到带完整补丁的 Electron 45.7.0 作为默认起点。

---

## 7. 建议实施分期（供接手 AI 参考）

| 阶段 | 任务内容 | 验收标准 |
| --- | --- | --- |
| **Phase 1：源码兼容层与单内核自测通过** | 1. 整理并提交当前工作区未提交代码<br>2. 抽 `src/kernel.js`，修复 `registerSchemesAsPrivileged` 重复调用<br>3. 完成 `main.js`（协议/弹窗/UA/PPAPI门控/沙箱）、`guest-preload.js`、`selftest.js` 兼容改造 | 在 Electron 11.5.0 下 `npm test` 全绿；用 **Electron 45.7.0** 直接启动并跑通非 PPAPI 全部自测项 |
| **Phase 2：数据目录拆分 + 规则/记忆/检测模块** | 1. 改造 `datadir.js` 分离 `commonDir` 与 `profileDir`<br>2. 新增 `flash-rules.js`、`flash-hosts.js`<br>3. `settings.js` + `ui` 增加三段式 `kernelMode` 选项与提示条 | 1. 老数据可平滑迁移到 `legacy-c87`<br>2. 新版内核混合模式下访问测试 `.swf` 页可准确弹出提示条且指纹脚本不误报 |
| **Phase 3：双运行时组装 + 热切换接力 + 安全加固** | 1. 实现 `handoff.json` 热重启切换与单实例锁释放/重试<br>2. 落实高敏域保护、可执行路径白名单校验、彻底启用新版 `sandbox: true`<br>3. 适配 `electron-builder` 打包脚本输出集成双运行时的产物 | 完整验证「Electron 45 发现 Flash → 点击进入兼容模式刷新 → 切至 Electron 11 渲染真 Flash → 保留标签/工作台 → 切回 Electron 45」全链路闭环 |
