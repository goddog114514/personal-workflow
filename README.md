# 个人工作流 · Personal Workflow

> 本地优先的个人日常生活与学习工作流：一个文件夹装下 19 个领域的记录与规则，配一个原生 Windows 桌面应用（Tauri 2 + 纯 Rust 引擎）和一个可编辑的本地 WebUI。
> 当前桌面版 **v1.1.0**，支持 **GitHub Releases 检查更新 / 下载更新 / 静默安装**。

一套可以每天用、每周改、每月升级的个人系统：**你负责记录和决定，Agent 负责整理、排程、提醒和复盘。** 所有数据只存在本机文件夹里，应用不联网上传。

## 功能特性

| 模块 | 说明 |
|---|---|
| 原生桌面应用 | Tauri 2（系统 WebView2）+ 纯 Rust 引擎，单文件 exe 约 5.9 MB；托盘常驻、开机自启开关、单实例、关闭最小化到托盘 |
| 19 个领域 | 收件箱、课程表、作业、考试、复习、目标、进度、阅读、灵感、作息、运动、饮食、财务、社交、家务、情绪、日/周/月复盘 |
| 本地 WebUI | `07_WebUI/index.html` + 19 个领域页，5 套主题；`server.py`（Python 标准库，仅 `127.0.0.1:8765`）提供与桌面端一致的 REST API |
| 结构化事实源 | `07_WebUI/store/*.json` 为唯一事实源，保存时自动校验、备份（保留 40 份）、原子写入并生成 Markdown 镜像 / `data.js` / `agent-context.json` |
| 检查更新 | 应用右上角「更新」按钮或托盘「检查更新」：GitHub Releases → 版本比较 → 下载安装包 → SHA-256 校验 → 静默覆盖安装 → 自动重启，**不覆盖任何用户数据** |
| 安装 / 卸载 | NSIS 安装包（当前用户安装，无需管理员），可选桌面快捷方式与开始菜单项；卸载默认保留个人数据 |

## 安装与使用

1. 从本仓库根目录运行 `个人工作流-Setup-1.1.0.exe` 安装（推荐），或直接运行便携版 `个人工作流.exe`（放在包含 `07_WebUI/` 的工作流文件夹中）。
2. 首次启动：应用优先复用检测到的工作区（含 `07_WebUI/store` 的文件夹）；找不到时在 `%APPDATA%\个人工作流` 释放内置的**脱敏示例数据**独立运行。
3. 界面入口：桌面快捷方式 / 托盘图标；关闭窗口只是最小化到托盘，托盘右键菜单可「退出」「打开工作流文件夹」「检查更新」「开机自启」。
4. 也可以只用 WebUI：双击 `07_WebUI/start.cmd` 启动本地服务并在浏览器中编辑（需要 Python 3.10+）。

路径解析顺序（从高到低）：`WORKFLOW_DATA_DIR` → `WORKFLOW_ROOT` → exe 所在目录向上 5 层 → 当前目录 → 桌面 `个人日常生活与学习工作流` → `%APPDATA%\个人工作流`。

## 自动更新（GitHub 渠道）

- **入口**：顶栏「更新」按钮（启动后静默检查一次，发现新版本显示红点）或托盘菜单「检查更新（当前 vX.Y.Z）…」。
- **检查**：`GET https://api.github.com/repos/goddog114514/personal-workflow/releases/latest` 与编译期版本号做语义比较；当匿名 API 限流（共享出口 IP 常见 403）时，自动回退到 `https://github.com/goddog114514/personal-workflow/releases.atom` + `releases/expanded_assets` 页面解析，无需令牌。
- **下载**：安装包（Release 资产中文件名含 `Setup` 的 `.exe`）流式下载到 `%TEMP%\personal-workflow-update\`，同时计算 SHA-256；优先与 GitHub 资产的 `digest` 字段核对，其次读取资产 `SHA256SUMS.txt`，不一致立即删除并报错。
- **安装**：点击「立即安装并重启」后，应用把自身复制为 `%TEMP%\personal-workflow-update\wf-updater.exe`，以 `--wf-apply-update <安装包> <安装目录> <便携版回写路径|空> <启动路径>` 参数启动等待进程并退出；等待进程约 1.2 秒后静默运行安装包 `/S /D=<安装目录>`（原生 `raw_arg` 传参，不经过 cmd/批处理），完成后便携版会把新 exe 回写原路径，随后重新启动应用（过程日志：`%TEMP%\personal-workflow-update\apply-update.log`）。安装器只替换程序组件，用户数据逐字节保留。
- **网络**：优先使用系统代理（WinHTTP 自动代理），失败回退 `http://127.0.0.1:7890`；可用环境变量 `WF_UPDATE_PROXY`（`direct` 表示直连）与 `WF_UPDATE_REPO`（测试其它仓库）覆盖。
- **本地接口**（仅 `127.0.0.1`，与 WebUI 服务同端口）：

| 接口 | 作用 |
|---|---|
| `GET /api/health` | 含 `app: "workflow-desktop"`、`appVersion`，前端据此判断是否显示更新入口 |
| `GET /api/update/check?force=1` | 检查更新（默认缓存 5 分钟；`force=1` 强制刷新） |
| `POST /api/update/download` | 开始后台下载最新版本安装包 |
| `GET /api/update/progress` | 下载/校验进度：`state`（`downloading` / `verifying` / `ready` / `error`）、`downloaded`、`total`、`percent`、`sha256` |
| `POST /api/update/install` | 启动更新脚本并退出应用，完成覆盖安装与重启 |

> 实时刷新：首页每 15 秒、领域页每分钟静默拉取 `/api/state`；页面跨日自动重算。`07_WebUI` 下的 `assets/update.js` 自包含更新弹窗与进度条，跟随 5 套主题。

## 目录结构（仓库）

```text
.
├─ README.md                    # 本文件（公开说明）
├─ Agent.md / Skill.md          # Agent 运行规则、可复用 SOP
├─ 06_系统/迭代路线图.md         # 版本路线（变更日志为个人日志，不入库）
├─ 05_复盘/*/_模板.md            # 日 / 周 / 月复盘模板（真实复盘不入库）
├─ 07_WebUI/
│  ├─ index.html + domains/     # 首页与 19 个领域页（数据驱动、可编辑）
│  ├─ assets/                   # app.js / views*.js / live.js / ui.js / ui.css / finance.js / update.js
│  ├─ server.py + start.cmd     # Python 标准库本地服务（与 Rust 引擎接口一致）
│  ├─ seed_example.py           # 公开仓库内置的通用示例种子（无个人数据）
│  └─ store/.gitkeep            # 事实源目录（真实 JSON 不入库）
├─ 08_Desktop/                  # 桌面应用源码（Rust + Tauri 2）
│  ├─ src/main.rs               # 窗口、托盘、单实例、开机自启、工作流路径解析
│  ├─ src/server.rs             # tiny_http 服务：静态托管 + REST API + 更新接口
│  ├─ src/update.rs             # GitHub Releases 检查 / 下载 / 校验 / 安装（WinHTTP）
│  ├─ src/engine/               # 校验、备份、Markdown 镜像、派生数据
│  ├─ src/seed.rs               # 内置前端 + 脱敏种子（seed_res/）释放逻辑
│  ├─ seed_res/                 # 编译进 exe 的脱敏演示数据与文档模板
│  ├─ installer/                # NSIS 安装脚本（数据保护、快捷方式、更新重试）
│  ├─ vendor/                   # 两个上游兼容补丁（wry / webview2-com）
│  └─ Cargo.toml
├─ .github/workflows/release.yml # 推送 v* 标签自动构建并发布 Release
└─ 个人工作流-Setup-1.1.0.exe    # 当前版本安装包
```

> 不入库（`.gitignore`）：`07_WebUI/store/*.json`、`backups/`、`data.js`、`seed.py`、各领域 Markdown 镜像与日卡、`memory.md`、`06_系统/变更日志.md`、`.workbuddy/`、`08_Desktop/target/`、便携版 exe 等。公开仓库只包含程序、模板、文档、脱敏种子与安装包。

## 构建

环境：Windows 10/11、Rust stable（MSVC 工具链）、Visual Studio Build Tools、WebView2 Runtime（Win11 自带）。crates 使用 `.cargo/config.toml` 中的 rsproxy 镜像。

```bash
cd 08_Desktop
cargo build --release --bin workflow-desktop    # 产出 target/release/workflow-desktop.exe
cargo test --no-default-features --lib          # update 模块单元测试（版本比较 / URL 解析 / 更新脚本）
cargo build --no-default-features --bin wfcheck # 无窗口自检工具
# wfcheck regen <root> | serve <root> <port> | prepare <data_dir> | update check|download|version

# 安装包（NSIS 3.11：makensis.exe installer/installer.nsi；可加 /DAPP_VERSION=1.2.0 覆盖版本）
08_Desktop/tools/nsis/nsis-3.11/makensis.exe installer/installer.nsi
```

Python WebUI 单独运行：`python 07_WebUI/server.py [--port 8765] [--no-browser]`。

## 发布新版本

1. 同步版本号：`08_Desktop/Cargo.toml`、`08_Desktop/tauri.conf.json`、`08_Desktop/installer/installer.nsi`（`APP_VERSION` / `VIProductVersion`）。
2. 提交并打标签：`git tag v1.2.0 && git push origin v1.2.0`。
3. GitHub Actions（`.github/workflows/release.yml`）在 windows-latest 上构建、打包安装包、生成 `SHA256SUMS.txt`，并创建 GitHub Release 上传 `个人工作流-Setup-<版本>.exe`、`个人工作流-Portable-<版本>.exe` 与校验文件。
4. 已装旧版的用户在应用内点「更新」即可检查、下载并静默升级。也可以本地构建后用 `gh release create` 上传同样命名的资产。

## 隐私与数据

- 应用**不上传**任何工作流数据；唯一的对外请求是更新检查与从 GitHub 下载安装包（可在界面里主动触发或启动时静默检查一次）。
- 本仓库不含任何个人记录：`store/*.json`、备份、Markdown 镜像、`memory.md`、变更日志等全部通过 `.gitignore` 留在本地；编译进安装包的内置数据来自脱敏的 `08_Desktop/seed_res/`。
- 本地服务只绑定 `127.0.0.1`，无账号、无遥测、无第三方脚本 / CDN / 字体。
- 卸载默认保留个人数据；安装 / 更新只替换程序组件与快捷方式。

## 说明

- 安装包未做代码签名，从网络下载分发时 SmartScreen 可能提示未知发布者，选择「仍要运行」即可。
- 更新下载走系统代理；若所在网络无法直连 GitHub，请开启本机代理（默认回退 `127.0.0.1:7890`）。
- 个人自用项目，按现状提供，未附开源许可证。
