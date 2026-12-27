//! 安装版内置资源：把前端（07_WebUI）与初始工作流数据编译进 exe。
//!
//! 前端（index.html / domains / assets）直接取自 07_WebUI；
//! **内置数据与文档取自本目录下脱敏的 `seed_res/`**（通用演示数据与模板，不含任何个人记录），
//! 这样公开发布的安装包 / 仓库不会携带用户本机数据。
//!
//! 便携模式（工作区里存在 07_WebUI/store）直接读写工作区目录，不使用本模块；
//! 安装版（找不到工作区）首次启动时把内置前端与初始数据释放到数据目录
//! `%APPDATA%\个人工作流`（或环境变量 `WORKFLOW_DATA_DIR` 指定的目录）。
//!
//! 写入策略（与安装程序一致：只替换非用户组件，绝不覆盖用户数据）：
//! - 前端组件（`index.html` / `domains/` / `assets/`）每次启动按 exe 内置版本覆盖；
//! - 用户数据（`store/*.json`、Markdown 镜像/日卡/周月复盘、`memory.md` 等）与
//!   文档模板只在缺失时补齐，已有文件一律不覆盖、不删除；
//! - 工作区模式（安装在已有工作流数据的文件夹上）只补缺失的前端组件，不覆盖已有文件。

use include_dir::{include_dir, Dir};
use std::fs;
use std::path::Path;

static ASSETS: Dir<'static> = include_dir!("$CARGO_MANIFEST_DIR/../07_WebUI/assets");
static DOMAINS: Dir<'static> = include_dir!("$CARGO_MANIFEST_DIR/../07_WebUI/domains");
static STORE: Dir<'static> = include_dir!("$CARGO_MANIFEST_DIR/seed_res/07_WebUI/store");

const INDEX_HTML: &[u8] = include_bytes!("../../07_WebUI/index.html");
const DATA_JS: &[u8] = include_bytes!("../seed_res/07_WebUI/data.js");
const WEBUI_README: &[u8] = include_bytes!("../seed_res/07_WebUI/README.md");

/// 释放到数据目录根部的文档（缺失才写入）。
const DOCS: &[(&str, &[u8])] = &[
    ("README.md", include_bytes!("../seed_res/README.md")),
    ("Agent.md", include_bytes!("../seed_res/Agent.md")),
    ("memory.md", include_bytes!("../seed_res/memory.md")),
    ("Skill.md", include_bytes!("../seed_res/Skill.md")),
    ("06_系统/变更日志.md", include_bytes!("../seed_res/06_系统/变更日志.md")),
    ("06_系统/迭代路线图.md", include_bytes!("../seed_res/06_系统/迭代路线图.md")),
    ("05_复盘/每日记录/_模板.md", include_bytes!("../seed_res/05_复盘/每日记录/_模板.md")),
    ("05_复盘/周复盘/_模板.md", include_bytes!("../seed_res/05_复盘/周复盘/_模板.md")),
    ("05_复盘/月复盘/_模板.md", include_bytes!("../seed_res/05_复盘/月复盘/_模板.md")),
];

fn write_file(path: &Path, bytes: &[u8], overwrite: bool) -> Result<(), String> {
    if !overwrite && path.is_file() {
        return Ok(());
    }
    if let Some(p) = path.parent() {
        fs::create_dir_all(p).map_err(|e| format!("创建目录 {} 失败：{}", p.display(), e))?;
    }
    fs::write(path, bytes).map_err(|e| format!("写入 {} 失败：{}", path.display(), e))
}

fn walk(dir: &Dir, rel: &Path, dest: &Path, overwrite: bool, skip: &[&str]) -> Result<(), String> {
    for f in dir.files() {
        let name = f.path().file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        if skip.contains(&name.as_str()) {
            continue;
        }
        write_file(&dest.join(rel).join(&name), f.contents(), overwrite)?;
    }
    for d in dir.dirs() {
        let name = d.path().file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        walk(d, &rel.join(&name), dest, overwrite, skip)?;
    }
    Ok(())
}

/// 准备安装版数据目录：同步内置前端 + 补齐缺失的初始数据/文档。
pub fn prepare_installed(root: &Path) -> Result<(), String> {
    let base = root.join("07_WebUI");
    let store = base.join("store");
    fs::create_dir_all(&store).map_err(|e| format!("创建目录 {} 失败：{}", store.display(), e))?;

    // 前端组件：每次启动按 exe 内置版本覆盖（非用户组件）
    write_file(&base.join("index.html"), INDEX_HTML, true)?;
    if !base.join("data.js").is_file() {
        write_file(&base.join("data.js"), DATA_JS, true)?;
    }
    walk(&ASSETS, Path::new(""), &base.join("assets"), true, &[])?;
    walk(&DOMAINS, Path::new(""), &base.join("domains"), true, &[])?;

    // 前端说明文档按用户文档处理：只补缺失
    write_file(&base.join("README.md"), WEBUI_README, false)?;

    // 初始事实源：只补缺失（agent-context.json / changes.jsonl 由引擎重新生成）
    walk(&STORE, Path::new(""), &store, false, &["agent-context.json", "changes.jsonl"])?;

    // 文档与模板：只补缺失
    for (rel, bytes) in DOCS {
        write_file(&root.join(rel), bytes, false)?;
    }
    Ok(())
}

/// 工作区已存在数据但缺少前端组件时（例如安装/更新到只有数据的文件夹），
/// 只补齐缺失的前端文件，不覆盖工作区里任何已有文件。
pub fn ensure_frontend_present(root: &Path) -> Result<(), String> {
    let base = root.join("07_WebUI");
    write_file(&base.join("index.html"), INDEX_HTML, false)?;
    write_file(&base.join("README.md"), WEBUI_README, false)?;
    write_file(&base.join("data.js"), DATA_JS, false)?;
    walk(&ASSETS, Path::new(""), &base.join("assets"), false, &[])?;
    walk(&DOMAINS, Path::new(""), &base.join("domains"), false, &[])?;
    Ok(())
}
