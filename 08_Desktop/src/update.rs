//! GitHub Releases 更新检查与下载（Windows 原生 WinHTTP，无第三方依赖）。
//!
//! 渠道：`https://api.github.com/repos/<owner>/<repo>/releases/latest`
//! - 检查：拉取最新 Release，与编译期版本号（Cargo.toml version）做语义比较；
//! - 下载：流式写入 `%TEMP%\personal-workflow-update\<安装包>`，边下边算 SHA-256，
//!   优先与 Release Asset 的 `digest` 字段核对，其次读取 `SHA256SUMS.txt`；
//! - 安装：生成 UTF-16 批处理，静默运行安装包（覆盖安装、数据不动），完成后重启应用。
//!
//! 网络：优先系统代理（WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY），失败后回退
//! `http://127.0.0.1:7890`（可用 `WF_UPDATE_PROXY` 覆盖）；仓库可用 `WF_UPDATE_REPO` 覆盖（测试用）。

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::ffi::c_void;
use std::fs;
use std::io::{Seek, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use windows::core::PCWSTR;
use windows::Win32::Networking::WinHttp::*;

/// 应用版本（与 Cargo.toml / 安装包版本一致）。
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
/// GitHub 仓库（owner/repo）。
pub const DEFAULT_REPO: &str = "goddog114514/personal-workflow";
/// 默认回退代理（本机 Clash 等）。
pub const DEFAULT_PROXY: &str = "http://127.0.0.1:7890";
const USER_AGENT: &str = "PersonalWorkflow-Updater";
const CACHE_TTL: Duration = Duration::from_secs(300);
const MAX_JSON_BYTES: usize = 2 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES: usize = 256 * 1024 * 1024;

// --------------------------------------------------------------------------
// 代理与 HTTP
// --------------------------------------------------------------------------
#[derive(Clone, Debug)]
enum Proxy {
    Auto,
    Named(String),
    Direct,
}

fn candidate_proxies() -> Vec<Proxy> {
    let mut v: Vec<Proxy> = Vec::new();
    if let Ok(p) = std::env::var("WF_UPDATE_PROXY") {
        let p = p.trim().to_string();
        if !p.is_empty() {
            if p.eq_ignore_ascii_case("direct") {
                v.push(Proxy::Direct);
            } else {
                v.push(Proxy::Named(p));
            }
        }
    }
    v.push(Proxy::Auto);
    v.push(Proxy::Named(DEFAULT_PROXY.to_string()));
    v
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn winhttp_err(stage: &str, e: &windows::core::Error) -> String {
    let code = (e.code().0 & 0xFFFF) as u32;
    match code {
        12007 => format!("{}失败：无法解析域名（错误码 12007）", stage),
        12029 => format!("{}失败：无法连接服务器（错误码 12029）", stage),
        12002 => format!("{}超时（错误码 12002）", stage),
        12152 | 12156 => format!("{}失败：服务器响应异常（错误码 {}）", stage, code),
        _ => format!("{}失败：{}（错误码 {}）", stage, e, code),
    }
}

struct Handle(*mut c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                let _ = WinHttpCloseHandle(self.0);
            }
        }
    }
}

/// 解析 https://host:port/path 形式 URL。
fn parse_url(url: &str) -> Result<(bool, String, u16, String), String> {
    let (scheme, rest) = url.split_once("://").ok_or_else(|| format!("URL 格式错误：{}", url))?;
    let https = scheme.eq_ignore_ascii_case("https");
    let (hostport, path) = match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, "/"),
    };
    let default_port = if https { 443 } else { 80 };
    let (host, port) = match hostport.rsplit_once(':') {
        Some((h, p)) => (h, p.parse::<u16>().map_err(|_| format!("端口错误：{}", p))?),
        None => (hostport, default_port),
    };
    if host.is_empty() {
        return Err("URL 缺少主机名".into());
    }
    Ok((https, host.to_string(), port, path.to_string()))
}

struct HttpResp {
    status: u16,
    body: Vec<u8>,
}

fn http_get(
    url: &str,
    headers: &str,
    proxy: &Proxy,
    timeouts: (i32, i32, i32, i32),
    max_bytes: usize,
    mut on_chunk: Option<&mut dyn FnMut(&[u8])>,
) -> Result<HttpResp, String> {
    let (https, host, port, path) = parse_url(url)?;
    unsafe {
        let agent = wide(USER_AGENT);
        let proxy_w = match proxy {
            Proxy::Named(p) => Some(wide(p)),
            _ => None,
        };
        let access = match proxy {
            Proxy::Auto => WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            Proxy::Named(_) => WINHTTP_ACCESS_TYPE_NAMED_PROXY,
            Proxy::Direct => WINHTTP_ACCESS_TYPE_NO_PROXY,
        };
        let session = WinHttpOpen(
            PCWSTR(agent.as_ptr()),
            access,
            proxy_w.as_ref().map_or(PCWSTR::null(), |w| PCWSTR(w.as_ptr())),
            PCWSTR::null(),
            0,
        );
        if session.is_null() {
            return Err("初始化网络会话失败".into());
        }
        let _session = Handle(session);
        let _ = WinHttpSetTimeouts(session, timeouts.0, timeouts.1, timeouts.2, timeouts.3);

        let host_w = wide(&host);
        let conn = WinHttpConnect(session, PCWSTR(host_w.as_ptr()), port, 0);
        if conn.is_null() {
            return Err("连接服务器句柄失败".into());
        }
        let _conn = Handle(conn);

        let verb = wide("GET");
        let path_w = wide(&path);
        let flags = if https { WINHTTP_FLAG_SECURE } else { WINHTTP_OPEN_REQUEST_FLAGS(0) };
        let req = WinHttpOpenRequest(
            conn,
            PCWSTR(verb.as_ptr()),
            PCWSTR(path_w.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            flags,
        );
        if req.is_null() {
            return Err("创建请求失败".into());
        }
        let _req_h = Handle(req);
        // GitHub Release 的下载地址会 302 到 objects.githubusercontent.com
        let _ = WinHttpSetOption(
            Some(req as *const c_void),
            WINHTTP_OPTION_REDIRECT_POLICY,
            Some(&WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS.to_ne_bytes()),
        );

        let mut hdr_w: Vec<u16> = headers.encode_utf16().collect();
        hdr_w.push(0);
        // 去掉末尾 NUL 再传长度：WinHttpSendRequest 按显式长度读取
        let hdr_slice = &hdr_w[..hdr_w.len() - 1];
        WinHttpSendRequest(req, Some(hdr_slice), None, 0, 0, 0).map_err(|e| winhttp_err("发送请求", &e))?;
        WinHttpReceiveResponse(req, std::ptr::null_mut()).map_err(|e| winhttp_err("接收响应", &e))?;

        let mut status: u32 = 0;
        let mut slen: u32 = std::mem::size_of::<u32>() as u32;
        WinHttpQueryHeaders(
            req,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some(&mut status as *mut u32 as *mut c_void),
            &mut slen,
            std::ptr::null_mut(),
        )
        .map_err(|e| winhttp_err("读取状态码", &e))?;

        let mut body: Vec<u8> = Vec::new();
        let mut chunk = vec![0u8; 64 * 1024];
        loop {
            let mut avail: u32 = 0;
            WinHttpQueryDataAvailable(req, &mut avail).map_err(|e| winhttp_err("读取数据", &e))?;
            if avail == 0 {
                break;
            }
            let want = avail.min(chunk.len() as u32);
            let mut read: u32 = 0;
            WinHttpReadData(req, chunk.as_mut_ptr() as *mut c_void, want, &mut read)
                .map_err(|e| winhttp_err("读取数据", &e))?;
            if read == 0 {
                break;
            }
            let data = &chunk[..read as usize];
            if body.len().saturating_add(data.len()) > max_bytes {
                return Err("响应体积超出上限".into());
            }
            match on_chunk.as_deref_mut() {
                Some(f) => f(data),
                None => body.extend_from_slice(data),
            }
        }
        Ok(HttpResp { status: status as u16, body })
    }
}

fn api_headers(extra: &str) -> String {
    format!(
        "User-Agent: {}/{}\r\nAccept: application/vnd.github+json\r\nX-GitHub-Api-Version: 2022-11-28\r\n{}",
        USER_AGENT, APP_VERSION, extra
    )
}

// --------------------------------------------------------------------------
// 版本比较与仓库信息
// --------------------------------------------------------------------------
pub fn repo_slug() -> String {
    std::env::var("WF_UPDATE_REPO")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_REPO.to_string())
}

pub fn repo_url() -> String {
    format!("https://github.com/{}", repo_slug())
}

fn parse_ver(s: &str) -> Vec<u64> {
    s.trim()
        .trim_start_matches(['v', 'V'])
        .split(|c: char| !(c.is_ascii_digit()))
        .take_while(|p| !p.is_empty())
        .filter_map(|p| p.parse::<u64>().ok())
        .collect()
}

/// 语义比较：>0 表示 a 比 b 新。
pub fn cmp_ver(a: &str, b: &str) -> i32 {
    let va = parse_ver(a);
    let vb = parse_ver(b);
    let n = va.len().max(vb.len());
    for i in 0..n {
        let x = *va.get(i).unwrap_or(&0);
        let y = *vb.get(i).unwrap_or(&0);
        if x != y {
            return if x > y { 1 } else { -1 };
        }
    }
    0
}

fn now_str() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

// --------------------------------------------------------------------------
// 检查更新
// --------------------------------------------------------------------------
static CHECK_CACHE: Mutex<Option<(Instant, Value)>> = Mutex::new(None);
static LAST_PROXY: Mutex<Option<Proxy>> = Mutex::new(None);
static LAST_ASSETS: Mutex<Vec<Value>> = Mutex::new(Vec::new());

fn pick_asset(assets: &[Value]) -> Option<&Value> {
    let name_of = |a: &Value| a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let is_setup = |n: &str| {
        let l = n.to_lowercase();
        l.ends_with(".exe") && (n.contains("Setup") || l.contains("setup") || l.contains("installer"))
    };
    assets.iter().find(|a| is_setup(&name_of(a))).or_else(|| {
        assets
            .iter()
            .find(|a| name_of(a).to_lowercase().ends_with(".exe") && !name_of(a).to_lowercase().contains("portable"))
    })
}

fn err_result(msg: &str) -> Value {
    json!({
        "ok": false,
        "current": APP_VERSION,
        "repoUrl": repo_url(),
        "repo": repo_slug(),
        "error": msg,
        "checkedAt": now_str(),
    })
}

fn do_check() -> Value {
    let repo = repo_slug();
    let url = format!("https://api.github.com/repos/{}/releases/latest", repo);
    let headers = api_headers("");
    let timeouts = (4000, 5000, 8000, 15000);
    let mut api_err = String::from("网络不可用");
    for p in candidate_proxies() {
        match http_get(&url, &headers, &p, timeouts, MAX_JSON_BYTES, None) {
            Ok(resp) => {
                let body = String::from_utf8_lossy(&resp.body).to_string();
                if resp.status == 200 {
                    if let Ok(rel) = serde_json::from_str::<Value>(&body) {
                        if let Ok(mut g) = LAST_PROXY.lock() {
                            *g = Some(p);
                        }
                        let assets = rel.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default();
                        return build_result(
                            rel.get("tag_name").and_then(|v| v.as_str()).unwrap_or(""),
                            rel.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                            rel.get("body").and_then(|v| v.as_str()).unwrap_or(""),
                            rel.get("published_at").and_then(|v| v.as_str()).unwrap_or(""),
                            rel.get("html_url").and_then(|v| v.as_str()).unwrap_or(""),
                            &assets,
                        );
                    }
                    api_err = "GitHub 返回了无法解析的数据".into();
                    break;
                }
                if resp.status == 404 {
                    api_err = "仓库尚未发布任何 Release".into();
                    break;
                }
                if resp.status == 403 || resp.status == 429 {
                    api_err = "GitHub API 匿名配额已用尽".into();
                    break;
                }
                api_err = format!("GitHub API 状态码 {}", resp.status);
                break;
            }
            Err(e) => api_err = e,
        }
    }
    // API 不可用（共享出口 IP 常触发匿名限流）时退回 Releases Atom 订阅（不限流、无需令牌）
    match atom_check(&repo) {
        Ok(v) => v,
        Err(fb_err) => {
            if api_err.contains("尚未发布") || fb_err.contains("尚未发布") {
                err_result("仓库尚未发布任何 Release（请先在 GitHub 发布 v* 标签）")
            } else {
                err_result(&format!("检查更新失败：{}；备用通道：{}", api_err, fb_err))
            }
        }
    }
}

fn build_result(tag: &str, name: &str, notes: &str, published: &str, html_url: &str, assets: &[Value]) -> Value {
    let tag = tag.trim();
    let latest = tag.trim_start_matches(['v', 'V']).to_string();
    let has_update = !latest.is_empty() && cmp_ver(&latest, APP_VERSION) > 0;
    if let Ok(mut g) = LAST_ASSETS.lock() {
        *g = assets.to_vec();
    }
    let asset = pick_asset(assets).map(|a| {
        let mut digest = a.get("digest").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if let Some(h) = digest.strip_prefix("sha256:") {
            digest = h.to_string();
        } else {
            digest.clear();
        }
        json!({
            "name": a.get("name").and_then(|v| v.as_str()).unwrap_or(""),
            "size": a.get("size").and_then(|v| v.as_u64()).unwrap_or(0),
            "url": a.get("browser_download_url").and_then(|v| v.as_str()).unwrap_or(""),
            "sha256": digest,
        })
    });
    json!({
        "ok": true,
        "current": APP_VERSION,
        "latest": latest,
        "hasUpdate": has_update,
        "tag": tag,
        "name": name,
        "notes": notes,
        "publishedAt": published,
        "htmlUrl": html_url,
        "repoUrl": repo_url(),
        "repo": repo_slug(),
        "asset": asset,
        "checkedAt": now_str(),
        "source": "github",
    })
}

// --------------------------------------------------------------------------
// 备用通道：Releases Atom 订阅 + expanded_assets 页面（不走 API，不受匿名限流）
// --------------------------------------------------------------------------
fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(h) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(v) = u8::from_str_radix(h, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn xml_unescape(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&hellip;", "…")
        .replace("&mdash;", "—")
        .replace("&ndash;", "–")
        .replace("&amp;", "&")
}

/// 极简 HTML → 纯文本（用于展示 Release Notes；页面只按纯文本渲染，天然防注入）。
/// 入参可能是 Atom 里二次转义过的 HTML，先解开 XML 转义再剥标签。
fn html_to_text(raw: &str) -> String {
    let decoded = xml_unescape(raw);
    let mut out = String::new();
    let mut chars = decoded.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '<' {
            let mut tag = String::new();
            for nc in chars.by_ref() {
                if nc == '>' {
                    break;
                }
                tag.push(nc);
            }
            let closing = tag.starts_with('/');
            let name = tag.trim_start_matches('/').split_whitespace().next().unwrap_or("").to_lowercase();
            match name.as_str() {
                "br" => out.push('\n'),
                "p" | "div" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "ul" | "ol" | "pre" | "blockquote" | "table" => {
                    if !out.is_empty() && !out.ends_with('\n') {
                        out.push('\n');
                    }
                }
                "li" => {
                    if !out.is_empty() && !out.ends_with('\n') {
                        out.push('\n');
                    }
                    if !closing {
                        out.push_str("- ");
                    }
                }
                _ => {}
            }
            continue;
        }
        out.push(c);
    }
    let text = xml_unescape(&out);
    let mut lines: Vec<String> = text
        .lines()
        .map(|l| l.trim_end().to_string())
        .map(|l| {
            // 压缩行首多余空白
            let t = l.trim_start().to_string();
            if t.starts_with("- ") { t } else { t.trim().to_string() }
        })
        .collect();
    // 去掉首尾空行与连续空行
    while lines.first().map(|l| l.is_empty()).unwrap_or(false) {
        lines.remove(0);
    }
    while lines.last().map(|l| l.is_empty()).unwrap_or(false) {
        lines.pop();
    }
    let mut final_lines: Vec<String> = Vec::new();
    for l in lines {
        if l.is_empty() && final_lines.last().map(|x: &String| x.is_empty()).unwrap_or(false) {
            continue;
        }
        final_lines.push(l);
    }
    final_lines.join("\n")
}

fn between<'a>(s: &'a str, pre: &str, post: &str) -> Option<&'a str> {
    let i = s.find(pre)? + pre.len();
    let j = s[i..].find(post)? + i;
    Some(&s[i..j])
}

fn get_200(url: &str, headers: &str, timeouts: (i32, i32, i32, i32)) -> Result<(HttpResp, Proxy), String> {
    let mut last = String::from("网络不可用");
    for p in candidate_proxies() {
        match http_get(url, headers, &p, timeouts, MAX_JSON_BYTES, None) {
            Ok(resp) if resp.status == 200 => return Ok((resp, p)),
            Ok(resp) if resp.status == 404 => return Err("404".into()),
            Ok(resp) => last = format!("服务器返回状态码 {}", resp.status),
            Err(e) => last = e,
        }
    }
    Err(last)
}

fn fetch_expanded_assets(repo: &str, tag: &str, proxy: &Proxy) -> Vec<Value> {
    let url = format!("https://github.com/{}/releases/expanded_assets/{}", repo, tag);
    let headers = format!("User-Agent: {}/{}\r\nAccept: text/html\r\n", USER_AGENT, APP_VERSION);
    let resp = match http_get(&url, &headers, proxy, (4000, 5000, 8000, 12000), MAX_JSON_BYTES, None) {
        Ok(r) if r.status == 200 => r,
        _ => return Vec::new(),
    };
    let html = String::from_utf8_lossy(&resp.body).to_string();
    let needle = format!("/{}/releases/download/", repo);
    let mut out: Vec<Value> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    let mut cursor = 0usize;
    while let Some(pos) = html[cursor..].find("href=\"") {
        let href_start = cursor + pos + 6;
        let href_end = match html[href_start..].find('"') {
            Some(e) => href_start + e,
            None => break,
        };
        let href = &html[href_start..href_end];
        cursor = href_end + 1;
        if !href.starts_with(&needle) {
            continue;
        }
        let rest = &href[needle.len()..];
        let file_part = match rest.split_once('/') {
            Some((_, f)) => f,
            None => continue,
        };
        if file_part.is_empty() || seen.iter().any(|x| x == href) {
            continue;
        }
        seen.push(href.to_string());
        let name = percent_decode(file_part);
        let full = format!("https://github.com{}", href.replace("&amp;", "&"));
        out.push(json!({
            "name": name,
            "size": 0,
            "browser_download_url": full,
        }));
    }
    out
}

fn atom_check(repo: &str) -> Result<Value, String> {
    let url = format!("https://github.com/{}/releases.atom", repo);
    let headers = format!("User-Agent: {}/{}\r\nAccept: application/atom+xml, application/xml\r\n", USER_AGENT, APP_VERSION);
    let (resp, proxy) = match get_200(&url, &headers, (4000, 5000, 8000, 15000)) {
        Ok(v) => v,
        Err(e) if e == "404" => return Err("仓库尚未发布任何 Release".into()),
        Err(e) => return Err(e),
    };
    let xml = String::from_utf8_lossy(&resp.body).to_string();
    let entry = {
        let start = xml.find("<entry>").ok_or_else(|| "仓库尚未发布任何 Release".to_string())?;
        let end = xml[start..].find("</entry>").ok_or("订阅内容格式异常")? + start;
        &xml[start..end]
    };
    let link = between(entry, "<link ", ">")
        .and_then(|l| {
            let i = l.find("href=\"")? + 6;
            let j = l[i..].find('"')? + i;
            Some(l[i..j].to_string())
        })
        .ok_or("订阅内容缺少链接")?;
    let tag = percent_decode(link.rsplit('/').next().unwrap_or("").split(['?', '#']).next().unwrap_or("")).trim().to_string();
    if tag.is_empty() {
        return Err("无法解析版本标签".into());
    }
    let name = between(entry, "<title>", "</title>").map(xml_unescape).unwrap_or_default();
    let published = between(entry, "<updated>", "</updated>").unwrap_or("").to_string();
    let raw_content = entry
        .find("<content")
        .and_then(|i| entry[i..].find('>').map(|o| i + o + 1))
        .and_then(|s| between(&entry[s..], "", "</content>").map(|x| x.to_string()))
        .unwrap_or_default();
    let notes = html_to_text(&raw_content);
    if let Ok(mut g) = LAST_PROXY.lock() {
        *g = Some(proxy.clone());
    }
    let assets = fetch_expanded_assets(repo, &tag, &proxy);
    Ok(build_result(&tag, &name, &notes, &published, &link, &assets))
}

/// 检查更新（带 5 分钟缓存；force=true 强制刷新）。
pub fn check(force: bool) -> Value {
    if !force {
        if let Ok(g) = CHECK_CACHE.lock() {
            if let Some((t, v)) = g.as_ref() {
                if t.elapsed() < CACHE_TTL && v.get("ok").and_then(|x| x.as_bool()) == Some(true) {
                    return v.clone();
                }
            }
        }
    }
    let v = do_check();
    if let Ok(mut g) = CHECK_CACHE.lock() {
        *g = Some((Instant::now(), v.clone()));
    }
    v
}

// --------------------------------------------------------------------------
// 下载
// --------------------------------------------------------------------------
#[derive(Clone)]
struct DlState {
    state: String,
    downloaded: u64,
    total: u64,
    version: String,
    asset: String,
    path: String,
    sha256: String,
    error: String,
    message: String,
    started_at: String,
}

impl Default for DlState {
    fn default() -> Self {
        DlState {
            state: "idle".into(),
            downloaded: 0,
            total: 0,
            version: String::new(),
            asset: String::new(),
            path: String::new(),
            sha256: String::new(),
            error: String::new(),
            message: String::new(),
            started_at: String::new(),
        }
    }
}

static DL: Mutex<DlState> = Mutex::new(DlState {
    state: String::new(),
    downloaded: 0,
    total: 0,
    version: String::new(),
    asset: String::new(),
    path: String::new(),
    sha256: String::new(),
    error: String::new(),
    message: String::new(),
    started_at: String::new(),
});
static DL_RUNNING: AtomicBool = AtomicBool::new(false);

fn update_dl<F: FnOnce(&mut DlState)>(f: F) {
    if let Ok(mut g) = DL.lock() {
        f(&mut g);
    }
}

pub fn progress() -> Value {
    let st = DL.lock().map(|g| g.clone()).unwrap_or_default();
    let state = if st.state.is_empty() { "idle".to_string() } else { st.state.clone() };
    json!({
        "ok": true,
        "state": state,
        "downloaded": st.downloaded,
        "total": st.total,
        "percent": if st.total > 0 { ((st.downloaded.min(st.total) as f64 / st.total as f64) * 100.0).round() as u64 } else { 0 },
        "version": st.version,
        "asset": st.asset,
        "path": st.path,
        "sha256": st.sha256,
        "error": st.error,
        "message": st.message,
        "startedAt": st.started_at,
    })
}

/// 读取 SHA256SUMS.txt（可选）：返回安装包对应的小写十六进制哈希。
fn fetch_expected_sha(assets: &[Value], asset_name: &str, proxy: &Proxy) -> Option<String> {
    let sums = assets
        .iter()
        .find(|a| a.get("name").and_then(|v| v.as_str()).map(|n| n.eq_ignore_ascii_case("SHA256SUMS.txt")).unwrap_or(false))?;
    let url = sums.get("browser_download_url").and_then(|v| v.as_str())?;
    let resp = http_get(url, "User-Agent: PersonalWorkflow-Updater\r\n", proxy, (4000, 5000, 8000, 12000), 1024 * 1024, None).ok()?;
    if resp.status != 200 {
        return None;
    }
    let text = String::from_utf8_lossy(&resp.body);
    for line in text.lines() {
        // 格式：<64位hex>  <文件名>    或    <64位hex> *<文件名>
        let mut parts = line.trim().splitn(2, char::is_whitespace);
        let hash = parts.next()?.trim().to_lowercase();
        let name = parts.next()?.trim().trim_start_matches('*').to_lowercase();
        if hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit()) && name == asset_name.to_lowercase() {
            return Some(hash);
        }
    }
    None
}

/// 开始后台下载最新 Release 的安装包。
pub fn start_download() -> Result<Value, String> {
    if DL_RUNNING.swap(true, Ordering::SeqCst) {
        return Ok(progress());
    }
    let info = check(false);
    if info.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        DL_RUNNING.store(false, Ordering::SeqCst);
        return Err(info.get("error").and_then(|v| v.as_str()).unwrap_or("检查更新失败").to_string());
    }
    let asset = match info.get("asset") {
        Some(a) if a.is_object() => a.clone(),
        _ => {
            DL_RUNNING.store(false, Ordering::SeqCst);
            return Err("该版本没有提供可用的 Windows 安装包，请前往发布页手动下载".into());
        }
    };
    let url = asset.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let size = asset.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
    let version = info.get("latest").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let digest = asset.get("sha256").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if url.is_empty() || name.is_empty() {
        DL_RUNNING.store(false, Ordering::SeqCst);
        return Err("Release 资产信息不完整".into());
    }
    // 文件名只取末尾部分，避免路径穿越
    let safe_name: String = name.chars().filter(|c| *c != '/' && *c != '\\' && *c != ':').collect();

    update_dl(|s| {
        *s = DlState {
            state: "downloading".into(),
            downloaded: 0,
            total: size,
            version: version.clone(),
            asset: safe_name.clone(),
            path: String::new(),
            sha256: String::new(),
            error: String::new(),
            message: String::new(),
            started_at: now_str(),
        };
    });

    std::thread::spawn(move || {
        let result = run_download(&url, &safe_name, &size, &digest, &version);
        if let Err(e) = result {
            update_dl(|s| {
                s.state = "error".into();
                s.error = e;
            });
        }
        DL_RUNNING.store(false, Ordering::SeqCst);
    });
    Ok(progress())
}

fn run_download(url: &str, safe_name: &str, expected_size: &u64, digest: &str, version: &str) -> Result<(), String> {
    let dir = std::env::temp_dir().join("personal-workflow-update");
    fs::create_dir_all(&dir).map_err(|e| format!("创建下载目录失败：{}", e))?;
    let path = dir.join(safe_name);
    let _ = fs::remove_file(&path);

    let mut file = fs::File::create(&path).map_err(|e| format!("创建下载文件失败：{}", e))?;
    let mut hasher = Sha256::new();
    let mut failed: Option<String> = None;
    let mut wrote: u64 = 0;

    let proxies = {
        let mut v: Vec<Proxy> = Vec::new();
        if let Ok(g) = LAST_PROXY.lock() {
            if let Some(p) = g.as_ref() {
                v.push(p.clone());
            }
        }
        for p in candidate_proxies() {
            v.push(p);
        }
        v
    };

    let headers = format!("User-Agent: {}/{}\r\nAccept: application/octet-stream\r\n", USER_AGENT, APP_VERSION);
    let mut attempt_err = String::new();
    let mut ok = false;
    for p in &proxies {
        let _ = file.seek(std::io::SeekFrom::Start(0));
        let _ = file.set_len(0);
        hasher = Sha256::new();
        wrote = 0;
        update_dl(|s| s.downloaded = 0);
        let mut sink_err: Option<String> = None;
        let res = {
            let mut cb = |data: &[u8]| {
                if sink_err.is_some() {
                    return;
                }
                if let Err(e) = file.write_all(data) {
                    sink_err = Some(format!("写入下载文件失败：{}", e));
                    return;
                }
                hasher.update(data);
                wrote += data.len() as u64;
                update_dl(|s| s.downloaded = wrote);
            };
            http_get(url, &headers, p, (5000, 8000, 15000, 60000), MAX_DOWNLOAD_BYTES, Some(&mut cb))
        };
        if let Some(e) = sink_err {
            failed = Some(e);
            break;
        }
        match res {
            Ok(resp) if resp.status == 200 => {
                ok = true;
                break;
            }
            Ok(resp) => {
                attempt_err = format!("下载失败：服务器返回状态码 {}", resp.status);
                if wrote > 0 {
                    break;
                }
            }
            Err(e) => {
                attempt_err = e;
                if wrote > 0 {
                    break;
                }
            }
        }
    }
    let _ = file.flush();
    drop(file);
    if let Some(e) = failed {
        let _ = fs::remove_file(&path);
        return Err(e);
    }
    if !ok {
        let _ = fs::remove_file(&path);
        return Err(format!("{}（已尝试 {} 个网络通道）", attempt_err, proxies.len()));
    }
    if *expected_size > 0 && wrote != *expected_size {
        let _ = fs::remove_file(&path);
        return Err(format!("下载不完整：{}/{} 字节，请重试", wrote, expected_size));
    }

    // 校验
    update_dl(|s| {
        s.state = "verifying".into();
        s.message = "正在校验安装包完整性…".into();
    });
    let sha = hasher.finalize().iter().map(|b| format!("{:02x}", b)).collect::<String>();

    // 若 Release 未带 digest，则尝试从 SHA256SUMS.txt 取期望值
    let mut expected = digest.trim().to_lowercase();
    if expected.is_empty() {
        let assets = LAST_ASSETS.lock().map(|g| g.clone()).unwrap_or_default();
        let proxy = LAST_PROXY.lock().ok().and_then(|g| g.clone()).unwrap_or(Proxy::Auto);
        if let Some(sh) = fetch_expected_sha(&assets, safe_name, &proxy) {
            expected = sh;
        }
    }
    if !expected.is_empty() && expected != sha {
        let _ = fs::remove_file(&path);
        return Err("SHA-256 校验失败：安装包可能被篡改或下载损坏，已删除".into());
    }

    update_dl(|s| {
        s.state = "ready".into();
        s.path = path.to_string_lossy().to_string();
        s.sha256 = sha;
        s.message = if expected.is_empty() {
            format!("下载完成（未提供官方校验值，已计算本地 SHA-256），版本 {}", version)
        } else {
            format!("下载完成并通过 SHA-256 校验，版本 {}", version)
        };
    });
    Ok(())
}

// --------------------------------------------------------------------------
// 安装
// --------------------------------------------------------------------------
fn read_reg_str(subkey: &str, value: &str) -> Option<String> {
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
    let sub_w = wide(subkey);
    let val_w = wide(value);
    let mut size: u32 = 0;
    let exists = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            PCWSTR(val_w.as_ptr()),
            RRF_RT_REG_SZ,
            None,
            None,
            Some(&mut size),
        ) == ERROR_SUCCESS
    };
    if !exists || size == 0 {
        return None;
    }
    let mut buf = vec![0u16; (size as usize + 1) / 2 + 1];
    let ok = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            PCWSTR(val_w.as_ptr()),
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr() as *mut c_void),
            Some(&mut size),
        ) == ERROR_SUCCESS
    };
    if !ok {
        return None;
    }
    let len = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..len]);
    if s.trim().is_empty() { None } else { Some(s) }
}

fn install_dir() -> PathBuf {
    if let Some(d) = read_reg_str("Software\\个人工作流", "InstallDir") {
        return PathBuf::from(d);
    }
    let local = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| std::env::temp_dir().to_string_lossy().to_string());
    PathBuf::from(local).join("Programs").join("个人工作流")
}

fn same_dir(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| p.to_string_lossy().replace('/', "\\").trim_end_matches('\\').to_lowercase();
    norm(a) == norm(b)
}

fn ulog(msg: &str) {
    use std::io::Write;
    let path = std::env::temp_dir().join("workflow-desktop.log");
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{} [update] {}", chrono::Local::now().format("%H:%M:%S"), msg);
    }
}

/// 更新执行计划：把安装包静默装到哪、便携版是否回写自身、装完启动谁。
#[derive(Debug, PartialEq)]
struct UpdatePlan {
    install_dir: PathBuf,
    copy_to: Option<PathBuf>,
    launch: PathBuf,
}

fn plan_update(current_exe: &Path, install_dir: &Path) -> UpdatePlan {
    let installed_exe = install_dir.join("个人工作流.exe");
    let portable = match current_exe.parent() {
        Some(p) => !same_dir(p, install_dir),
        None => false,
    };
    if portable {
        UpdatePlan {
            install_dir: install_dir.to_path_buf(),
            copy_to: Some(current_exe.to_path_buf()),
            launch: current_exe.to_path_buf(),
        }
    } else {
        UpdatePlan {
            install_dir: install_dir.to_path_buf(),
            copy_to: None,
            launch: installed_exe,
        }
    }
}

/// 更新模式等待进程（`--wf-apply-update <安装包> <安装目录> <便携版回写路径|空> <启动路径>`）。
///
/// 由主程序安装前复制到 `%TEMP%\personal-workflow-update\wf-updater.exe` 后以参数启动，
/// 因此不占用原 exe，安装器与便携版回写都不会遇到文件占用；全程不经过 cmd.exe / 批处理。
/// main() 最开头调用；普通启动返回 None。
pub fn handle_apply_mode() -> Option<i32> {
    let args: Vec<std::ffi::OsString> = std::env::args_os().collect();
    let flag = args.iter().position(|a| a == "--wf-apply-update")?;
    let get = |i: usize| args.get(flag + 1 + i).cloned();
    let installer = PathBuf::from(get(0)?);
    let install_dir = PathBuf::from(get(1)?);
    let copy_to = get(2).filter(|s| !s.is_empty()).map(PathBuf::from);
    let launch = PathBuf::from(get(3)?);
    Some(apply_update_watcher(&installer, &install_dir, copy_to, &launch))
}

fn apply_log(path: &Path, msg: &str) {
    use std::io::Write;
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{} {}", chrono::Local::now().format("%Y-%m-%d %H:%M:%S"), msg);
    }
}

fn apply_update_watcher(installer: &Path, install_dir: &Path, copy_to: Option<PathBuf>, launch: &Path) -> i32 {
    use std::os::windows::process::CommandExt;
    let log_dir = std::env::temp_dir().join("personal-workflow-update");
    let _ = fs::create_dir_all(&log_dir);
    let log_path = log_dir.join("apply-update.log");
    apply_log(&log_path, &format!("start installer={} dir={}", installer.display(), install_dir.display()));

    // 等原进程完全退出并释放 exe
    std::thread::sleep(Duration::from_millis(1200));

    // `/D=` 必须是安装器最后一个参数且不能带引号：用 raw_arg 原样追加
    let mut cmd = std::process::Command::new(installer);
    cmd.current_dir(std::env::temp_dir());
    cmd.raw_arg(format!("/S /D={}", install_dir.display()));
    match cmd.status() {
        Ok(st) => apply_log(&log_path, &format!("installer exit={:?}", st.code())),
        Err(e) => {
            apply_log(&log_path, &format!("spawn installer failed: {}", e));
            return 1;
        }
    }

    let installed_exe = install_dir.join("个人工作流.exe");
    if let Some(dst) = copy_to {
        if installed_exe.is_file() {
            match fs::copy(&installed_exe, &dst) {
                Ok(n) => apply_log(&log_path, &format!("portable copy {} bytes -> {}", n, dst.display())),
                Err(e) => apply_log(&log_path, &format!("portable copy failed: {}", e)),
            }
        } else {
            apply_log(&log_path, &format!("installed exe missing: {}", installed_exe.display()));
        }
    }
    if launch.is_file() {
        match std::process::Command::new(launch).spawn() {
            Ok(c) => apply_log(&log_path, &format!("relaunched pid={}", c.id())),
            Err(e) => apply_log(&log_path, &format!("relaunch failed: {}", e)),
        }
    } else {
        apply_log(&log_path, &format!("launch exe missing: {}", launch.display()));
    }
    0
}

/// 启动已下载的安装包（静默覆盖安装并重启应用）。调用方应在响应返回后退出当前进程。
pub fn install() -> Result<Value, String> {
    let st = DL.lock().map(|g| g.clone()).unwrap_or_default();
    if st.state != "ready" {
        return Err("更新包尚未下载完成".into());
    }
    let installer = PathBuf::from(&st.path);
    if !installer.is_file() {
        return Err("更新包文件不存在，请重新下载".into());
    }
    let current_exe = std::env::current_exe().map_err(|e| format!("无法确定当前程序路径：{}", e))?;
    let dir = install_dir();
    let plan = plan_update(&current_exe, &dir);
    ulog(&format!("install: current={:?} dir={:?} plan={:?}", current_exe, dir, plan));

    // 把自身复制成临时等待进程，避免安装/回写时占用原 exe
    let work_dir = std::env::temp_dir().join("personal-workflow-update");
    fs::create_dir_all(&work_dir).map_err(|e| format!("创建更新目录失败：{}", e))?;
    let watcher = work_dir.join("wf-updater.exe");
    if let Err(e) = fs::copy(&current_exe, &watcher) {
        // 极少数情况下自身被占用无法复制：退而直接运行原 exe 的等待模式（安装目录模式不受影响）
        apply_log(&work_dir.join("apply-update.log"), &format!("copy watcher failed: {}，回退原 exe", e));
        ulog(&format!("install: copy watcher failed: {}", e));
        let _ = fs::remove_file(&watcher);
        let mut cmd = std::process::Command::new(&current_exe);
        cmd.arg("--wf-apply-update")
            .arg(&installer)
            .arg(&plan.install_dir)
            .arg(plan.copy_to.clone().unwrap_or_default())
            .arg(&plan.launch);
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        match cmd.creation_flags(CREATE_NO_WINDOW).spawn() {
            Ok(c) => ulog(&format!("install: spawned fallback watcher pid={}", c.id())),
            Err(e) => {
                ulog(&format!("install: spawn fallback failed: {}", e));
                return Err(format!("启动更新进程失败：{}", e));
            }
        }
    } else {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut cmd = std::process::Command::new(&watcher);
        cmd.arg("--wf-apply-update")
            .arg(&installer)
            .arg(&plan.install_dir)
            .arg(plan.copy_to.clone().unwrap_or_default())
            .arg(&plan.launch)
            .creation_flags(CREATE_NO_WINDOW);
        match cmd.spawn() {
            Ok(c) => ulog(&format!("install: spawned watcher pid={}", c.id())),
            Err(e) => {
                ulog(&format!("install: spawn watcher failed: {}", e));
                return Err(format!("启动更新进程失败：{}", e));
            }
        }
    }
    Ok(json!({
        "ok": true,
        "version": st.version,
        "installer": st.path,
        "installDir": dir.to_string_lossy(),
        "portable": plan.copy_to.is_some(),
        "message": "正在安装更新，应用将自动重启…",
    }))
}

// --------------------------------------------------------------------------
// 自带自检（wfcheck update ...，不依赖 Tauri）
// --------------------------------------------------------------------------
pub fn cli(args: &[String]) -> i32 {
    let sub = args.get(0).map(|s| s.as_str()).unwrap_or("check");
    match sub {
        "check" => {
            let v = check(true);
            println!("{}", serde_json::to_string_pretty(&v).unwrap_or_default());
            if v.get("ok").and_then(|x| x.as_bool()) == Some(true) { 0 } else { 1 }
        }
        "download" => {
            if let Err(e) = start_download() {
                eprintln!("{}", e);
                return 1;
            }
            loop {
                std::thread::sleep(Duration::from_millis(200));
                let p = progress();
                if p.get("state").and_then(|v| v.as_str()) != Some("downloading")
                    && p.get("state").and_then(|v| v.as_str()) != Some("verifying")
                {
                    println!("{}", serde_json::to_string_pretty(&p).unwrap_or_default());
                    return if p.get("state").and_then(|v| v.as_str()) == Some("ready") { 0 } else { 1 };
                }
            }
        }
        "version" => {
            println!("{}", APP_VERSION);
            0
        }
        other => {
            eprintln!("未知子命令：{}（可用：check | download | version）", other);
            1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_compare() {
        assert_eq!(cmp_ver("1.2.0", "1.1.9"), 1);
        assert_eq!(cmp_ver("v1.1.0", "1.1.0"), 0);
        assert_eq!(cmp_ver("1.0.9", "1.1.0"), -1);
        assert_eq!(cmp_ver("1.1", "1.1.0"), 0);
        assert_eq!(cmp_ver("v2.0.0-beta.1", "1.9.9"), 1);
    }

    #[test]
    fn url_parse() {
        let (https, host, port, path) = parse_url("https://api.github.com/repos/a/b/releases/latest?x=1").unwrap();
        assert!(https);
        assert_eq!(host, "api.github.com");
        assert_eq!(port, 443);
        assert_eq!(path, "/repos/a/b/releases/latest?x=1");
        let (https, host, port, path) = parse_url("http://127.0.0.1:7890/").unwrap();
        assert!(!https);
        assert_eq!(host, "127.0.0.1");
        assert_eq!(port, 7890);
        assert_eq!(path, "/");
    }

    #[test]
    fn update_plan_portable_and_installed() {
        let p1 = plan_update(
            Path::new("C:////Users////u////Desktop////wf////个人工作流.exe"),
            Path::new("C:////Users////u////AppData////Local////Programs////个人工作流"),
        );
        assert_eq!(
            p1.copy_to,
            Some(PathBuf::from("C:////Users////u////Desktop////wf////个人工作流.exe"))
        );
        assert_eq!(p1.launch, PathBuf::from("C:////Users////u////Desktop////wf////个人工作流.exe"));
        let p2 = plan_update(
            Path::new("C:////Users////u////AppData////Local////Programs////个人工作流////个人工作流.exe"),
            Path::new("C:////Users////u////AppData////Local////Programs////个人工作流"),
        );
        assert!(p2.copy_to.is_none());
        assert_eq!(
            p2.launch,
            PathBuf::from("C:////Users////u////AppData////Local////Programs////个人工作流////个人工作流.exe")
        );
    }
}
