# 08_Desktop — 个人工作流桌面应用（Tauri 2 + 纯 Rust 引擎）

> 版本：v1.1.0 ｜ 产物：根目录 `个人工作流.exe`（约 6.1 MB，便携单文件）+ `个人工作流-Setup-1.1.0.exe`（约 1.7 MB，安装包）｜ 源码：本目录
>
> v1.1.0 新增：**GitHub Releases 检查更新 / 下载更新 / 校验 / 静默安装**（顶栏「更新」按钮 + 托盘「检查更新」）；内置初始数据改为脱敏的 `seed_res/`（公开发布不携带个人数据）。

## 1. 它是什么

把 `07_WebUI` 的「本地服务 + 浏览器」整套工作流，封装成**双击即用的原生 Windows 桌面应用**：

- **外壳**：Tauri 2（`tao` + `wry`，使用 Windows 11 系统自带的 WebView2 渲染），无 Chromium 附带、无 Node/Electron。
- **后端**：`src/engine/` + `src/server.rs` 是 `07_WebUI/server.py` 的**纯 Rust 完整移植**（tiny_http）。不再需要 Python。
- **前端**：直接加载工作流里的 `07_WebUI/index.html`、`domains/`、`assets/`（零改动，仍可随时修改；其中 `assets/update.js` 提供更新入口与弹窗，仅在桌面版 `/api/health` 含 `app=workflow-desktop` 时启用）。构建时把前端（`index.html` / `domains/` / `assets/`）直接编译进 exe，内置初始数据与文档则取自本目录下**脱敏的 `seed_res/`**（`store/*.json` + `meta.json` + `data.js` + 通用模板/文档），通过 `include_dir` / `include_bytes` 编译（`src/seed.rs`），公开发布的安装包不含任何个人数据。
- **数据**：仍然只读写 `<工作流根>/07_WebUI/store/*.json`，每次保存自动生成 Markdown 镜像、`data.js`、`agent-context.json`、备份与 `changes.jsonl`。
- **自动更新（v1.1.0）**：`src/update.rs`（WinHTTP，无第三方依赖）。`GET /api/update/check` 调 GitHub Releases latest（匿名 API 限流时回退 `releases.atom` + `expanded_assets`）；`POST /api/update/download` 流式下载安装包到 `%TEMP%\personal-workflow-update\` 边下边算 SHA-256（优先资产 `digest`，其次 `SHA256SUMS.txt`）；`POST /api/update/install` 生成 UTF-16 更新脚本：等本进程退出 → 安装包 `/S /D=<安装目录>` → 便携版同步覆盖原 exe → 自动重启。`installer.nsi` 在旧 exe 被占用时静默重试约 10 秒（`retry_rename_loop`），避免应用刚退出时重命名失败。
- **安装包**：NSIS 脚本 `installer/installer.nsi`：安装到 `%LOCALAPPDATA%\Programs\个人工作流`（当前用户，无需管理员），安装向导提供「创建桌面快捷方式」与「添加到开始屏幕 / 开始菜单」两个可勾选项（默认均选中，静默安装同样生效，可用 `/NoDesktopShortcut`、`/NoStartScreen` 跳过）；注册卸载项（设置 → 应用可见），卸载默认保留个人数据；应用运行中重装会先改名旧 exe 再替换。开始屏幕项会创建开始菜单快捷方式，并通过系统原生 `Shell.Application` COM（`installer/pin_start.ps1`）尝试固定磁贴；Windows 11 已移除公开固定动词，此时自动降级为开始菜单快捷方式并提示手动「固定到开始屏幕」，不影响安装成功。
- **安装 / 更新的数据保护约定**：安装器只写入或替换**非用户组件**（`个人工作流.exe`、`uninstall.exe`、快捷方式、卸载注册表项），从不递归删除目标文件夹、从不写入初始数据。目标文件夹若已有工作流用户数据（`07_WebUI\store\*.json`、`Agent.md`、`00_收件箱.md`、`memory.md` 等）则自动进入**更新模式**：仅替换程序组件，用户数据逐字节原样保留；安装器支持 `/D=路径` 指定自定义目录（默认目录不受影响）。此时启动应用按工作区模式读写该文件夹数据；若文件夹只有数据没有前端，启动时只补缺失的前端文件，不覆盖已有文件。卸载时同样只删程序组件，目录内仍有数据则保留。
- **独立运行**：安装版找不到任何工作区时，首次启动把内置前端与初始数据释放到 `%APPDATA%\个人工作流` 并以其为根目录；之后每次启动只覆盖前端组件（`index.html` / `domains/` / `assets/`，随 exe 版本升级），数据（`store/*.json`）、文档（`README.md` / `memory.md` 等）与模板只补缺失，绝不覆盖已有内容。工作区模式（数据文件夹里启动）只补缺失的前端文件，不覆盖任何已有文件。
- **体验**：原生窗口（1320×880）、托盘常驻（左键/菜单恢复窗口）、关闭时最小化到托盘、单实例（重复启动聚焦已有窗口）、托盘可开关开机自启、托盘可一键打开工作流文件夹。
- **实时刷新**：首页与 19 个领域页共用 `07_WebUI/assets/live.js`（无依赖）：秒级时钟、分钟级重绘课程表实时横幅（正在上课 / 下一节 / 今日已结束 / 下周首节）、跨日自动重算日卡与截止雷达；首页每 15 秒、领域页每分钟及回到窗口时静默拉取 `/api/state`，数据变化自动重绘。Rust / Python 引擎的 `data.js`、`agent-context.json` 与首页统计均以真实系统日期 + 当天 `daily.days` 日卡为准，不再依赖 `meta.json` 中可能过期的 `date/today`。

## 2. 怎么用

| 动作 | 说明 |
|---|---|
| 启动（安装版） | 双击 `个人工作流-Setup-1.0.0.exe` 安装一次，之后用桌面/开始菜单快捷方式启动 |
| 启动（便携版） | 双击根目录 `个人工作流.exe`（或本目录 `target/release/workflow-desktop.exe`） |
| 关闭 | 点 × 收起到托盘，进程继续运行；托盘菜单「退出」才真正退出 |
| 托盘菜单 | 打开主界面 / 打开工作流文件夹 / 开机自启（勾选）/ 退出 |
| 安装组件 | 向导中可勾选「创建桌面快捷方式」「添加到开始屏幕 / 开始菜单」；静默安装 `/S` 默认两项均启用，追加 `/NoDesktopShortcut` 或 `/NoStartScreen` 可跳过；`/D=路径` 指定安装目录（须为最后一项且不要经 Git Bash 传参） |
| 指定目录 | 根目录解析顺序：`WORKFLOW_DATA_DIR`（强制安装版数据目录）→ `WORKFLOW_ROOT`（指向含 `07_WebUI/store` 的工作区）→ exe 所在目录向上 5 层 → 当前目录 → 桌面 `个人日常生活与学习工作流` → `%APPDATA%\个人工作流`（安装版，首次释放内置数据） |
| 卸载 | 开始菜单「卸载 个人工作流」或 设置 → 应用 → 个人工作流；`uninstall.exe /S` 静默卸载（保留 `%APPDATA%\个人工作流` 数据；安装目录内若有数据也只删程序组件） |
| 更新 / 装到已有数据目录 | 重跑安装包即可；目标文件夹有用户数据时自动「更新模式」，只替换程序组件，不覆盖数据；`/D=路径` 可指定目录 |
| 端口 | 优先绑定 `127.0.0.1:8765`（与 WebUI 一致，主题等 localStorage 共享）；被占用则自动退回随机端口 |
| 日志 | `%TEMP%\workflow-desktop.log`（启动/建窗时间点）；`WF_SERVER_LOG=<路径>` 环境变量可记录 HTTP 请求 |

> **只在自动化/沙箱环境中**（例如从被注入沙箱的进程树内启动）：WebView2 的渲染子进程会被环境拦截，需临时加环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--no-sandbox` 才能渲染。用户正常双击启动**不需要**也不应加该参数（默认保留 WebView2 沙箱）。

## 3. 目录结构

```text
08_Desktop/
├─ Cargo.toml            # 默认 feature = desktop（Tauri 壳）；--no-default-features 只编引擎/自检工具
├─ build.rs / tauri.conf.json / capabilities/default.json
├─ src/
│  ├─ main.rs            # Tauri 启动、窗口、托盘（含「检查更新」）、单实例、开机自启、工作流根目录解析
│  ├─ seed.rs            # 编译进 exe 的前端 + seed_res/ 脱敏数据与文档 + 安装版首次释放（include_dir）
│  ├─ update.rs          # GitHub Releases 更新：检查 / 版本比较 / 流式下载 / SHA-256 校验 / 更新脚本（WinHTTP）
│  ├─ lib.rs             # 模块导出（engine / server / seed / update）
│  ├─ server.rs          # tiny_http 服务：静态托管 + REST API（含 /api/update/*）
│  ├─ engine/
│  │  ├─ mod.rs          # Ctx、原子写、备份/裁剪、rev、changes、regenerate_all、save
│  │  ├─ validate.rs     # 19 领域 schema + 嵌套字段/数值/一致性校验
│  │  ├─ md.rs           # 19 个 Markdown 生成器（16 单文件 + 日/周/月动态文件）
│  │  └─ derive.rs       # data.js、agent-context.json、首页统计、截止雷达
│  └─ bin/wfcheck.rs     # 无窗口自检工具：regen / serve / prepare / update check|download|version
├─ seed_res/             # 脱敏的内置种子（演示数据 store、data.js、通用文档与模板），编译进 exe 的只有这里
├─ vendor/
│  ├─ wry/               # 补丁：脚本注入不再同步等待完成回调（见 §6）
│  └─ webview2-com/      # 补丁：异步等待改用 CoWaitForMultipleHandles（见 §6）
├─ installer/              # NSIS 安装包脚本（组件选择、桌面/开始屏幕快捷方式、卸载项、数据保留）
│  ├─ installer.nsi        # 主安装脚本（MUI2 组件页 + 更新模式数据保护）
│  └─ pin_start.ps1        # 系统原生 Shell.Application COM 尝试固定到开始屏幕
├─ tools/nsis/           # NSIS 3.11（Tauri 官方 binary-releases 镜像包，仅构建安装包时使用，11 MB，可删）
├─ ui/                   # 找不到工作流目录时的占位页（Tauri frontendDist）
├─ icons/ + make_icons.py# 程序生成的 PNG/ICO 图标（无第三方依赖）
└─ .cargo/config.toml    # 使用 rsproxy 国内镜像加速 crates 下载
```

## 4. 与 `07_WebUI/server.py` 的一致性

接口完全对齐（路径、参数、状态码、错误文案、备份命名、审计行格式）：

| 接口 | 行为 |
|---|---|
| `GET /api/health` `GET /api/state` `GET /api/context` `GET /api/domains/<d>` `GET /api/mirror/<key>?file=` | 同 Python 版 |
| `PUT /api/domains/<d>` | 校验 → rev 指纹比对（不一致 409）→ 备份（保留 40 份）→ 原子写 → 追加 `changes.jsonl` → 全量 regenerate |
| `POST /api/regenerate` | 同 Python 版 |
| 静态白名单 | 仅 `/` `/index.html` `/data.js` `/domains/*` `/assets/*`；`store/`、`server.py` 等 404 |

可验证的测试结果（2026-12-27，环境：Windows 11 / Rust 1.101.0 / WebView2 159.0.4402.78）：

| 测试 | 结果 |
|---|---|
| 基线数据（当前真实 store）：Python vs Rust 生成 29 个文件逐字节对照（忽略生成时间戳） | **0 差异** |
| 富数据压力集（补全周/月复盘、跨月日卡、财务明细/订阅/结算、收件箱归档等全部填充分支）：33 个文件对照 | **0 差异** |
| API 回归 + 与 Python 服务对照（66 项：GET/静态/校验错误/保存/备份/409/审计/归档/regenerate 等） | **66 / 66 通过** |
| 19 个领域逐个 GET→PUT 后 `store/<d>.json` 的 rev（SHA-256 前 16 位） | **与 Python 写入逐字节一致** |
| Release 应用内（WebView2）页面加载：首页 19 张领域卡、`fetch /api/domains/inbox` → `PUT` 保存 | **200，编辑态正常** |

## 5. 技术栈与选型理由

| 项 | 选择 | 对比 |
|---|---|---|
| 外壳 | Tauri 2（系统 WebView2） | Electron：安装包 ~150 MB+、常驻内存 250 MB+、启动 1-3 s；本应用 exe **5.2 MB**、引擎为 0 依赖原生进程 |
| 后端 | Rust + tiny_http（同步、无 tokio 服务栈） | 启动时 19 个领域读写 + 全量镜像生成共 < 100 ms；Python 版单次保存需跨解释器、JSON 编解码与多次 f-string 拼接 |
| 序列化 | serde_json（`preserve_order`） | 键顺序、缩进与 `json.dumps(indent=2)` 一致（rev 相同已验证） |
| 时间/哈希 | chrono（本地时区）、sha2 | 与 Python `hashlib.sha256(...)[:16]` 一致 |
| 开机自启 | `windows` crate 直接读写 `HKCU\...\Run` | 不依赖 reg.exe 子进程 |

实测参考（本机，Release 版）：从启动到 `/api/health` 可用约 **0.6 s**（含启动时全量 regenerate）；到页面标题就绪约 1 s 内；主进程工作集约 **31 MB**（private 5.5 MB），WebView2 子进程合计约 400 MB（Chromium 多进程固有开销）。

## 6. 两处上游兼容补丁（`vendor/`）

WebView2 Evergreen 159 在本机存在已知问题（见 MicrosoftEdge/WebView2Feedback #5706）：`ICoreWebView2::AddScriptToExecuteOnDocumentCreated` 的完成回调可能永不派发，而 wry 同步等待它，导致窗口创建永久卡死（Tauri 2.13.1 / wry 0.58.2 复现，任何 Tauri 应用均如此）。处理：

1. **`vendor/wry`（`src/webview2/mod.rs`）**：`add_script_to_execute_on_document_created` 改为**不阻塞等待完成回调**（脚本注册仍按调用顺序生效，导航在其后发起；本应用页面不依赖 Tauri IPC 注入时序）。
2. **`vendor/webview2-com`（`src/lib.rs`）**：`wait_with_pump` 改用 `CoWaitForMultipleHandles(COWAIT_DISPATCH_CALLS | COWAIT_DISPATCH_WINDOW_MESSAGES, 50ms)` 循环等待，符合 COM STA 的可重入等待语义（对应 wry PR #1666 的思路）。

两处补丁通过 `Cargo.toml` 的 `[patch.crates-io]` 生效，保持与上游最小差异（见文件内注释）。若未来 wry/Tauri 修复该问题，可删除 `[patch.crates-io]` 与 `vendor/` 两行。

## 7. 更新（GitHub Releases 渠道，v1.1.0）

| 项 | 说明 |
|---|---|
| 仓库 / 渠道 | `goddog114514/personal-workflow`（`WF_UPDATE_REPO` 可覆盖，测试用）；公开仓库，匿名访问 |
| 入口 | 顶栏「更新」按钮（启动后静默检查一次，有更新显示红点）· 托盘「检查更新（当前 vX.Y.Z）…」（打开窗口并触发页面 `wf:check-update` 事件） |
| 版本比较 | 编译期 `CARGO_PKG_VERSION` 与 Release `tag_name` 按数字段比较；`hasUpdate` 仅在远端严格更新时为 true |
| 双通道检查 | ① `GET https://api.github.com/repos/<repo>/releases/latest`（含 Release Notes、资产大小、`digest`）；② 匿名 API 403/429/网络失败时回退 `https://github.com/<repo>/releases.atom`（标题、更新时间、备注 HTML→纯文本）+ `https://github.com/<repo>/releases/expanded_assets/<tag>`（资产清单） |
| 安装包选择 | 资产名含 `Setup` 且以 `.exe` 结尾（回退：任意非 portable 的 `.exe`）；没有则提示前往发布页 |
| 下载 | 流式写入 `%TEMP%\personal-workflow-update\<资产名>`，进度 `downloaded/total/percent`（Atom 通道无大小 → 显示已下载字节的不确定进度条）；校验失败或尺寸不符自动删文件 |
| 校验 | SHA-256：优先资产 `digest: sha256:…`，否则下载同 Release 的 `SHA256SUMS.txt` 匹配行；两者皆无时仅展示本地哈希并在提示中标注「未提供官方校验值」 |
| 安装 | `install()` 把当前 exe 复制为 `%TEMP%\personal-workflow-update\wf-updater.exe`，以 `--wf-apply-update <安装包> <安装目录> <便携版回写路径|空> <启动路径>` 启动它（`CREATE_NO_WINDOW`），HTTP 响应发出 0.9 秒后调用 Tauri `app.exit(0)`（`server::set_exit_hook`）。等待进程在 `main()` 最开头被拦截（不进入 Tauri）：等 1.2 秒 → `Command::raw_arg("/S /D=<安装目录>")` 原生运行安装器（安装目录取注册表 `HKCU\Software\个人工作流\InstallDir`，缺省 `%LOCALAPPDATA%\Programs\个人工作流`）→ 便携版把新 exe 复制回原路径 → 启动原路径或安装目录 exe → 写 `apply-update.log` 并退出。不用 cmd / 批处理，路径全程 UTF-16 原生传参 |
| 数据保护 | 安装器仍走「更新模式」：只替换 exe / uninstall.exe / 快捷方式 / 注册表，不写不删用户数据；静默模式下旧 exe 占用时重试重命名（最多 20×500ms） |
| 网络 | 依次尝试：`WF_UPDATE_PROXY`（若设）→ 系统自动代理（`WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY`）→ `http://127.0.0.1:7890`；下载记住检查成功所用的代理；GitHub 下载 302 重定向自动跟随（`WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS`） |
| 本地接口 | `GET /api/update/check[?force=1]`（5 分钟缓存）· `POST /api/update/download` · `GET /api/update/progress` · `POST /api/update/install`；`/api/health` 新增 `app` / `appVersion` / `updateChannel` |
| 前端 | `07_WebUI/assets/update.js`：自注入样式（跟随 5 主题 CSS 变量）、顶栏按钮、弹窗（检查中 / 已是最新 / 发现新版本 + 更新说明 / 下载进度 / 校验 / 就绪 / 安装中 / 错误重试）；非桌面环境（Python WebUI、离线 file://）静默跳过 |
| 自检 | `wfcheck update check`（打印 JSON）· `wfcheck update download`（下载并校验）· `cargo test --no-default-features --lib`（版本比较 / URL 解析 / 安装计划 portable 与已安装两种分支） |

## 8. 构建

环境：Rust（stable，msvc 目标）+ Visual Studio Build Tools（MSVC 链接器）+ WebView2 Runtime（Win11 自带）。

```bash
cd 08_Desktop
cargo build --release --bin workflow-desktop   # 产出 target/release/workflow-desktop.exe（约 6.1 MB，LTO= fat + strip）
cargo test --no-default-features --lib         # update 模块单元测试（版本比较 / URL 解析 / 安装计划）
cargo build --no-default-features --bin wfcheck # 仅引擎自检工具（不编译 Tauri）
# 自检：wfcheck.exe regen <工作流根目录> | serve <根目录> <端口> | prepare <数据目录> | update check|download|version

# 打安装包（先构建 exe；tools/nsis 来自 https://github.com/tauri-apps/binary-releases NSIS 3.11 包）
tools/nsis/nsis-3.11/makensis.exe installer/installer.nsi
# 产出：..\个人工作流-Setup-1.1.0.exe（约 1.7 MB，Solid LZMA）；版本可用 /DAPP_VERSION=1.2.0 覆盖
```

> 安装版回退数据目录（`%APPDATA%\个人工作流`）里的前端是 exe 构建时的 `07_WebUI` 快照：修改 `07_WebUI` 前端后需重新构建 exe 并重装，安装版才会更新页面；工作区模式（找到 `07_WebUI/store`）不受影响，改前端立即生效。

## 9. 已知事项 / 后续可做

- `target/` 目录（约 6 GB）为构建缓存，部分文件在本机沙箱环境下被残留编译进程占用而未能自动清理；可直接删除 `08_Desktop/target` 释放空间，不影响已交付的 `个人工作流.exe`。
- 安装包未做代码签名：从网上下载分发时 SmartScreen 可能提示未知发布者，选「仍要运行」即可；本机直接运行不受影响。
- 安装/卸载验证（2026-12-27）：静默安装 → 文件哈希与构建产物一致、桌面与开始菜单快捷方式、卸载注册表项齐全；运行中覆盖安装成功；静默卸载后安装目录、快捷方式与注册表项全部清除；`WORKFLOW_DATA_DIR` 指向空目录启动成功释放 59 个初始文件，首页统计与保存 API（200，备份 + 19 个镜像重生成）正常且不触碰工作区。
- 快捷方式组件验证（2026-12-27，Win11 26H2 / build 26300）：`installer.nsi` 加入 MUI2 组件页（3 个 section，1 必需）与 `pin_start.ps1`；`/S /NoDesktopShortcut /NoStartScreen /D=<临时目录>` 安装后原有快捷方式时间戳不变；默认 `/S /D=<临时目录>` 更新桌面与开始菜单快捷方式；`pin_start.ps1` 对开始菜单 .lnk 返回 5（Win11 无 Pin to Start 动词），安装器降级提示且退出码 0；静默卸载清除快捷方式、程序文件与注册表项；最后重装回默认目录恢复用户环境。
- 数据保护验证（2026-12-27）：① 目标文件夹预置 23 个用户文件（`store/*.json`、`Agent.md`、`memory.md`、自定义文件）后 `/S /D=<该文件夹>` 安装：仅新增 `个人工作流.exe` 与 `uninstall.exe`，23 个文件 SHA-256 全部一致、无删除；启动后只补缺失前端（`index.html`/`assets`/`domains`/`data.js`/`README.md`），首页 200、`/api/health` 指向该文件夹，`store/inbox.json` 内的用户改动与自定义文件保留；卸载后仅程序组件与快捷方式/注册表项被移除，数据目录原样保留。② 安装版数据目录重复执行释放：用户改过的 `store/inbox.json`、`memory.md`、`07_WebUI/README.md`、自定义 `assets/custom.js`、`store/custom.json` 全部保留，仅被改坏的 `index.html`（程序组件）被还原。③ 静默卸载保留 `%APPDATA%\个人工作流`。
- 页面内 `window.prompt` 的复制回退在 WebView2 中可用；若想彻底去掉弹窗，可在前端改为 `navigator.clipboard`（未改前端）。
- 后续可加：托盘显示今日三件事摘要、`alt+T` 主题已由前端自带、全局快捷键唤起、系统通知提醒（当前提醒仍由 WorkBuddy 定时任务承担）。
- 课程表校历锚点：`store/schedule.json` 新增 `weekAnchor`（= 打印周次对应周的日期，当前 2026-12-25 = 第 15 周）；编辑课表不会改变周次锚点。
