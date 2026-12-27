//! 内嵌本地 HTTP 服务（仅 127.0.0.1）：静态托管 + REST API，与 WebUI 的 server.py 接口一致。

use crate::engine::{self, obj, py_str, truthy, Ctx, SaveError, DOMAIN_ORDER, MD_TARGETS};
use crate::update;
use serde_json::{Map, Value};
use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tiny_http::{Header, Request, Response, Server};

/// 桌面壳注入的退出回调（更新安装后退出应用）。
type ExitHook = Box<dyn Fn() + Send + Sync>;
static EXIT_HOOK: Mutex<Option<ExitHook>> = Mutex::new(None);

/// 由桌面入口注册：退出回调（Tauri 的 app.exit(0)）。
pub fn set_exit_hook<F: Fn() + Send + Sync + 'static>(f: F) {
    if let Ok(mut g) = EXIT_HOOK.lock() {
        *g = Some(Box::new(f));
    }
}

fn run_exit_hook() {
    let hook = EXIT_HOOK.lock().ok().and_then(|mut g| g.take());
    match hook {
        Some(f) => f(),
        None => std::process::exit(0),
    }
}

const MIME_HTML: &str = "text/html; charset=utf-8";
const MIME_JSON: &str = "application/json; charset=utf-8";
const MIME_TEXT: &str = "text/plain; charset=utf-8";
const MIME_MD: &str = "text/markdown; charset=utf-8";

fn log_req(msg: &str) {
    if let Ok(path) = std::env::var("WF_SERVER_LOG") {
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            use std::io::Write;
            let _ = writeln!(f, "{}", msg);
        }
    }
}

fn hdr(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("valid header")
}

fn respond_bytes(request: Request, status: u16, body: Vec<u8>, ctype: &str, cache: &str) -> std::io::Result<()> {
    log_req(&format!("  -> {} {} bytes len={}", request.method(), request.url(), body.len()));
    let resp = Response::from_data(body)
        .with_chunked_threshold(usize::MAX)
        .with_status_code(status)
        .with_header(hdr("Content-Type", ctype))
        .with_header(hdr("Cache-Control", cache))
        .with_header(hdr("X-Content-Type-Options", "nosniff"))
        .with_header(hdr("Referrer-Policy", "no-referrer"));
    request.respond(resp)
}

fn respond_text(request: Request, status: u16, text: &str) -> std::io::Result<()> {
    respond_bytes(request, status, text.as_bytes().to_vec(), MIME_TEXT, "no-store")
}

fn respond_json(request: Request, status: u16, body: &Value) -> std::io::Result<()> {
    let bytes = serde_json::to_vec(body).unwrap_or_else(|_| b"{}".to_vec());
    respond_bytes(request, status, bytes, MIME_JSON, "no-store")
}

fn err_obj(msg: &str) -> Value {
    obj(vec![("ok", Value::Bool(false)), ("error", Value::String(msg.to_string()))])
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(v) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn query_param(query: &str, name: &str) -> String {
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if percent_decode(k) == name {
                return percent_decode(&v.replace('+', " "));
            }
        }
    }
    String::new()
}

/// 启动服务线程（优先 8765，被占用则随机端口），返回实际端口。
pub fn start(ctx: Arc<Ctx>) -> u16 {
    let server = match Server::http(("127.0.0.1", 8765)) {
        Ok(s) => s,
        Err(_) => match Server::http(("127.0.0.1", 0)) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("无法绑定本地端口：{}", e);
                return 0;
            }
        },
    };
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
    thread::spawn(move || {
        for request in server.incoming_requests() {
            let ctx2 = ctx.clone();
            thread::spawn(move || {
                let _ = handle(request, &ctx2);
            });
        }
    });
    port
}

/// 阻塞式服务（供测试/命令行使用）。
pub fn serve_blocking(ctx: Arc<Ctx>, port: u16) -> Result<(), String> {
    let server = Server::http(("127.0.0.1", port)).map_err(|e| e.to_string())?;
    for request in server.incoming_requests() {
        let ctx2 = ctx.clone();
        thread::spawn(move || {
            let _ = handle(request, &ctx2);
        });
    }
    Ok(())
}

fn handle(request: Request, ctx: &Arc<Ctx>) -> std::io::Result<()> {
    let method = request.method().as_str().to_ascii_uppercase();
    let raw_url = request.url().to_string();
    let (path, query) = match raw_url.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (raw_url.clone(), String::new()),
    };
    log_req(&format!("{} {}", method, raw_url));
    match method.as_str() {
        "GET" => {
            if path.starts_with("/api/") {
                api_get(request, &path, &query, ctx)
            } else {
                serve_static(request, &path, ctx)
            }
        }
        "PUT" => {
            if path.starts_with("/api/domains/") { api_put(request, &path, ctx) } else { respond_json(request, 404, &err_obj("未知接口")) }
        }
        "POST" => api_post(request, &path, ctx),
        _ => {
            if path.starts_with("/api/") {
                respond_json(request, 404, &err_obj("未知接口"))
            } else {
                respond_text(request, 405, "Method Not Allowed")
            }
        }
    }
}

// --------------------------------------------------------------------------
// GET /api/*
// --------------------------------------------------------------------------
fn api_get(request: Request, path: &str, query: &str, ctx: &Ctx) -> std::io::Result<()> {
    match path {
        "/api/health" => {
            let body = obj(vec![
                ("ok", Value::Bool(true)),
                ("version", Value::String(engine::SERVER_VERSION.to_string())),
                ("generatedAt", Value::String(engine::now_str())),
                ("store", Value::String(ctx.store.display().to_string())),
                ("app", Value::String("workflow-desktop".to_string())),
                ("appVersion", Value::String(update::APP_VERSION.to_string())),
                ("updateChannel", Value::String("github".to_string())),
            ]);
            respond_json(request, 200, &body)
        }
        "/api/update/check" => {
            let force = query_param(query, "force") == "1";
            let body = update::check(force);
            respond_json(request, 200, &body)
        }
        "/api/update/progress" => respond_json(request, 200, &update::progress()),
        "/api/state" => {
            let meta = match ctx.load_meta() {
                Ok(m) => m,
                Err(e) => return respond_json(request, 500, &err_obj(&e)),
            };
            let docs = match ctx.load_all() {
                Ok(d) => d,
                Err(e) => return respond_json(request, 500, &err_obj(&e)),
            };
            let mut revs = Map::new();
            for d in DOMAIN_ORDER {
                revs.insert(d.to_string(), Value::String(engine::file_rev(&ctx.store.join(format!("{}.json", d)))));
            }
            let body = obj(vec![
                ("ok", Value::Bool(true)),
                ("generatedAt", Value::String(engine::now_str())),
                ("meta", meta),
                ("domains", Value::Object(docs)),
                ("revisions", Value::Object(revs)),
            ]);
            respond_json(request, 200, &body)
        }
        "/api/context" => {
            if !ctx.agent_context.exists() {
                let _ = ctx.regenerate_all();
            }
            match fs::read(&ctx.agent_context) {
                Ok(bytes) => respond_bytes(request, 200, bytes, MIME_JSON, "no-store"),
                Err(e) => respond_json(request, 500, &err_obj(&format!("服务器内部错误：{}", e))),
            }
        }
        _ if path.starts_with("/api/mirror/") => api_mirror(request, path, query, ctx),
        _ if path.starts_with("/api/domains/") => {
            let domain = path.rsplit('/').next().unwrap_or("");
            if !DOMAIN_ORDER.contains(&domain) {
                return respond_json(request, 404, &err_obj("未知领域"));
            }
            let data = match ctx.load_domain(domain) {
                Ok(d) => d,
                Err(e) => return respond_json(request, 500, &err_obj(&e)),
            };
            let body = obj(vec![
                ("ok", Value::Bool(true)),
                ("domain", Value::String(domain.to_string())),
                ("data", data),
                ("rev", Value::String(engine::file_rev(&ctx.store.join(format!("{}.json", domain))))),
                ("generatedAt", Value::String(engine::now_str())),
            ]);
            respond_json(request, 200, &body)
        }
        _ => respond_json(request, 404, &err_obj("未知接口")),
    }
}

fn dynamic_dir(domain: &str) -> Option<&'static str> {
    match domain {
        "daily" => Some("05_复盘/每日记录"),
        "weekly" => Some("05_复盘/周复盘"),
        "monthly" => Some("05_复盘/月复盘"),
        _ => None,
    }
}

fn api_mirror(request: Request, path: &str, query: &str, ctx: &Ctx) -> std::io::Result<()> {
    let key = path.rsplit('/').next().unwrap_or("");
    let target: Option<PathBuf> = if key == "readme" {
        Some(ctx.base.join("README.md"))
    } else if let Some((_, rel)) = MD_TARGETS.iter().find(|(d, _)| *d == key) {
        Some(ctx.root.join(rel))
    } else if let Some(dir_rel) = dynamic_dir(key) {
        let folder = ctx.root.join(dir_rel);
        let qfile = query_param(query, "file");
        if !qfile.is_empty() {
            let name = if qfile.ends_with(".md") { qfile.clone() } else { format!("{}.md", qfile) };
            if name.contains('/') || name.contains('\\') || name.contains("..") {
                return respond_text(request, 400, "Bad Request");
            }
            let cand = folder.join(&name);
            if !cand.is_file() {
                return respond_text(request, 404, "Not Found");
            }
            return match fs::read(&cand) {
                Ok(bytes) => respond_bytes(request, 200, bytes, MIME_MD, "no-store"),
                Err(e) => respond_text(request, 500, &format!("服务器内部错误：{}", e)),
            };
        }
        let mut cands: Vec<PathBuf> = Vec::new();
        if let Ok(rd) = fs::read_dir(&folder) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with('_') || !name.to_lowercase().ends_with(".md") {
                    continue;
                }
                cands.push(e.path());
            }
        }
        cands.sort_by(|a, b| a.file_name().cmp(&b.file_name()));
        match cands.last() {
            Some(last) => Some(last.clone()),
            None => {
                let label = match key {
                    "daily" => "每日记录",
                    "weekly" => "周复盘",
                    _ => "月复盘",
                };
                let hint = format!(
                    "# {}镜像\n\n> 尚无已生成的{}文件。在页面新增并保存后，会按日期/月份自动生成 Markdown 镜像；模板见 `_模板.md`。\n",
                    label, label
                );
                return respond_bytes(request, 200, hint.into_bytes(), MIME_MD, "no-store");
            }
        }
    } else {
        return respond_text(request, 404, "Not Found");
    };

    match target {
        Some(t) if t.is_file() => match fs::read(&t) {
            Ok(bytes) => respond_bytes(request, 200, bytes, MIME_MD, "no-store"),
            Err(e) => respond_text(request, 500, &format!("服务器内部错误：{}", e)),
        },
        _ => respond_text(request, 404, "Not Found"),
    }
}

// --------------------------------------------------------------------------
// PUT /api/domains/<domain>
// --------------------------------------------------------------------------
fn read_json_body(request: &mut Request) -> Result<Value, String> {
    let len = request.body_length().unwrap_or(0);
    if len == 0 {
        return Err("请求体为空".to_string());
    }
    if len > engine::MAX_BODY {
        return Err("请求体过大".to_string());
    }
    let mut buf: Vec<u8> = Vec::with_capacity(len);
    request
        .as_reader()
        .take(len as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取请求体失败：{}", e))?;
    serde_json::from_slice::<Value>(&buf).map_err(|e| format!("JSON 解析失败：{}", e))
}

fn api_put(mut request: Request, path: &str, ctx: &Arc<Ctx>) -> std::io::Result<()> {
    let domain = path.rsplit('/').next().unwrap_or("").to_string();
    if !DOMAIN_ORDER.contains(&domain.as_str()) {
        return respond_json(request, 404, &err_obj("未知领域"));
    }
    let payload = match read_json_body(&mut request) {
        Ok(v) => v,
        Err(e) => return respond_json(request, 400, &err_obj(&e)),
    };
    let (doc, base_rev): (Value, Option<String>) = match payload.as_object() {
        Some(o) => {
            let d = if let Some(x) = o.get("data") { x.clone() } else { payload.clone() };
            let br = o.get("baseRev").filter(|v| truthy(v)).map(py_str);
            (d, br)
        }
        None => (payload.clone(), None),
    };
    let doc_resp = doc.clone();
    match ctx.save_domain(&domain, doc, base_rev.as_deref()) {
        Ok(ok) => {
            let body = obj(vec![
                ("ok", Value::Bool(true)),
                ("domain", Value::String(domain)),
                ("data", doc_resp),
                ("rev", Value::String(ok.rev)),
                ("generatedAt", Value::String(engine::now_str())),
                ("backup", Value::String(ok.backup)),
                ("generated", Value::Array(ok.generated.into_iter().map(Value::String).collect())),
            ]);
            respond_json(request, 200, &body)
        }
        Err(SaveError::Bad(msg)) => respond_json(request, 400, &err_obj(&msg)),
        Err(SaveError::Conflict { rev }) => {
            let body = obj(vec![
                ("ok", Value::Bool(false)),
                ("conflict", Value::Bool(true)),
                ("rev", Value::String(rev)),
                (
                    "error",
                    Value::String("数据已被其他来源（Agent 或另一页面）更新，已拒绝覆盖；请重新加载后再编辑。".to_string()),
                ),
            ]);
            respond_json(request, 409, &body)
        }
        Err(SaveError::Internal(msg)) => {
            respond_json(request, 500, &err_obj(&format!("服务器内部错误：{}", msg)))
        }
    }
}

// --------------------------------------------------------------------------
// POST /api/regenerate
// --------------------------------------------------------------------------
fn api_post(request: Request, path: &str, ctx: &Arc<Ctx>) -> std::io::Result<()> {
    if path == "/api/update/download" {
        return match update::start_download() {
            Ok(v) => respond_json(request, 200, &v),
            Err(e) => respond_json(request, 400, &err_obj(&e)),
        };
    }
    if path == "/api/update/install" {
        return match update::install() {
            Ok(body) => {
                let res = respond_json(request, 200, &body);
                // 给 HTTP 响应留出写出时间，再退出应用，让更新脚本接管安装与重启
                thread::spawn(|| {
                    thread::sleep(Duration::from_millis(900));
                    run_exit_hook();
                });
                res
            }
            Err(e) => respond_json(request, 400, &err_obj(&e)),
        };
    }
    if path != "/api/regenerate" {
        return respond_json(request, 404, &err_obj("未知接口"));
    }
    let written = {
        let _guard = ctx.lock.lock().unwrap_or_else(|e| e.into_inner());
        ctx.regenerate_all()
    };
    match written {
        Ok(w) => {
            let body = obj(vec![
                ("ok", Value::Bool(true)),
                ("generated", Value::Array(w.into_iter().map(Value::String).collect())),
                ("generatedAt", Value::String(engine::now_str())),
            ]);
            respond_json(request, 200, &body)
        }
        Err(e) => respond_json(request, 500, &err_obj(&e)),
    }
}

// --------------------------------------------------------------------------
// 静态文件
// --------------------------------------------------------------------------
fn mime_for(ext: &str) -> &'static str {
    match ext {
        ".html" => MIME_HTML,
        ".css" => "text/css; charset=utf-8",
        ".js" => "application/javascript; charset=utf-8",
        ".json" => MIME_JSON,
        ".svg" => "image/svg+xml",
        ".png" => "image/png",
        ".ico" => "image/x-icon",
        ".md" => MIME_MD,
        _ => "application/octet-stream",
    }
}

fn serve_static(request: Request, path: &str, ctx: &Ctx) -> std::io::Result<()> {
    let mut decoded = percent_decode(path);
    if decoded == "/" {
        decoded = "/index.html".to_string();
    }
    let rel = decoded.trim_start_matches('/');
    let parts: Vec<&str> = rel.split('/').filter(|p| !p.is_empty()).collect();
    if parts.is_empty() || parts.iter().any(|p| *p == ".." || *p == "." || p.contains('\\')) {
        return respond_text(request, 404, "Not Found");
    }
    let allowed = if parts.len() == 1 {
        matches!(parts[0], "index.html" | "data.js")
    } else {
        matches!(parts[0], "domains" | "assets")
    };
    if !allowed {
        return respond_text(request, 404, "Not Found");
    }
    let target = ctx.base.join(rel);
    if !target.is_file() {
        return respond_text(request, 404, "Not Found");
    }
    let ext = target.extension().map(|e| format!(".{}", e.to_string_lossy().to_lowercase())).unwrap_or_default();
    if !matches!(ext.as_str(), ".html" | ".css" | ".js" | ".svg" | ".png" | ".ico") {
        return respond_text(request, 404, "Not Found");
    }
    match fs::read(&target) {
        Ok(bytes) => {
            let cache = if ext == ".html" { "no-cache" } else { "no-store" };
            respond_bytes(request, 200, bytes, mime_for(&ext), cache)
        }
        Err(e) => respond_text(request, 500, &format!("服务器内部错误：{}", e)),
    }
}
