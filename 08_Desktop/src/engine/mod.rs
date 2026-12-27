pub mod derive;
pub mod md;
pub mod validate;

use chrono::Local;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const DOMAIN_ORDER: [&str; 19] = [
    "inbox", "schedule", "homework", "exams", "review", "goals", "progress", "reading", "ideas",
    "sleep", "exercise", "diet", "finance", "social", "chores", "mood", "daily", "weekly", "monthly",
];

pub const MD_TARGETS: [(&str, &str); 16] = [
    ("inbox", "00_收件箱.md"),
    ("schedule", "02_学业/课程表.md"),
    ("homework", "02_学业/作业清单.md"),
    ("exams", "02_学业/考试安排.md"),
    ("review", "02_学业/复习计划.md"),
    ("goals", "01_目标/学期目标.md"),
    ("progress", "01_目标/目标进度.md"),
    ("reading", "03_成长/阅读清单.md"),
    ("ideas", "03_成长/灵感库.md"),
    ("sleep", "04_生活/作息.md"),
    ("exercise", "04_生活/运动.md"),
    ("diet", "04_生活/饮食.md"),
    ("finance", "04_生活/财务.md"),
    ("social", "04_生活/社交.md"),
    ("chores", "04_生活/家务.md"),
    ("mood", "04_生活/情绪.md"),
];

pub const MD_DYNAMIC: [&str; 3] = ["daily", "weekly", "monthly"];

pub const MAX_BODY: usize = 2 * 1024 * 1024;
pub const MAX_BACKUPS: usize = 40;
pub const SERVER_VERSION: &str = "webui-data-2.0";

pub const NULL: Value = Value::Null;

pub fn now_str() -> String {
    Local::now().format("%Y-%m-%d %H:%M").to_string()
}

pub fn today_str() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

/// 读取对象字段；缺失时返回静态 null。
pub fn f<'a>(v: &'a Value, key: &str) -> &'a Value {
    v.get(key).unwrap_or(&NULL)
}

/// 读取数组字段；缺失时返回空切片。
pub fn arr<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    match v.get(key).and_then(|x| x.as_array()) {
        Some(a) => a.as_slice(),
        None => &[],
    }
}

/// Python 真值判断。
pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().map(|x| x != 0.0).unwrap_or(true),
        Value::String(s) => !s.is_empty(),
        Value::Array(a) => !a.is_empty(),
        Value::Object(o) => !o.is_empty(),
    }
}

/// Python str() 的常用近似（数字/布尔/字符串）。
pub fn py_str(v: &Value) -> String {
    match v {
        Value::Null => "None".to_string(),
        Value::Bool(b) => (if *b { "True" } else { "False" }).to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => s.clone(),
        Value::Array(_) => "[]".to_string(),
        Value::Object(_) => "{}".to_string(),
    }
}

/// Python str(float)：整数值保留 .0（例如 800.0 -> "800.0"）。
pub fn py_float(x: f64) -> String {
    if !x.is_finite() {
        return if x.is_nan() { "nan".into() } else if x > 0.0 { "inf".into() } else { "-inf".into() };
    }
    if x.fract() == 0.0 && x.abs() < 1e16 {
        format!("{:.1}", x)
    } else {
        format!("{}", x)
    }
}

pub fn obj(pairs: Vec<(&str, Value)>) -> Value {
    let mut m = Map::new();
    for (k, v) in pairs {
        m.insert(k.to_string(), v);
    }
    Value::Object(m)
}

pub fn read_json(path: &Path) -> Result<Value, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取 {} 失败：{}", path.display(), e))?;
    serde_json::from_str(&raw).map_err(|e| format!("解析 {} 失败：{}", path.display(), e))
}

pub fn write_text_atomic(path: &Path, text: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let name = path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let tmp = path.with_file_name(format!("{}.tmp", name));
    {
        let mut fh = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        fh.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        fh.flush().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn write_json(path: &Path, data: &Value) -> Result<(), String> {
    let text = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
    write_text_atomic(path, &format!("{}\n", text))
}

pub fn file_rev(path: &Path) -> String {
    match fs::read(path) {
        Ok(bytes) => {
            let mut hasher = Sha256::new();
            hasher.update(&bytes);
            let digest = hasher.finalize();
            let hex: String = digest.iter().take(8).map(|b| format!("{:02x}", b)).collect();
            hex
        }
        Err(_) => String::new(),
    }
}

/// Python json.dumps(..., ensure_ascii=False) 默认分隔符风格（逗号/冒号后带空格）。
pub fn py_json_compact(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => (if *b { "true" } else { "false" }).into(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into()),
        Value::Array(a) => {
            let inner: Vec<String> = a.iter().map(py_json_compact).collect();
            format!("[{}]", inner.join(", "))
        }
        Value::Object(o) => {
            let inner: Vec<String> = o
                .iter()
                .map(|(k, val)| format!("{}: {}", serde_json::to_string(k).unwrap_or_default(), py_json_compact(val)))
                .collect();
            format!("{{{}}}", inner.join(", "))
        }
    }
}

pub struct Ctx {
    pub root: PathBuf,
    pub base: PathBuf,
    pub store: PathBuf,
    pub backups: PathBuf,
    pub changes: PathBuf,
    pub agent_context: PathBuf,
    pub lock: Mutex<()>,
}

pub enum SaveError {
    Bad(String),
    Conflict { rev: String },
    Internal(String),
}

pub struct SaveOk {
    pub rev: String,
    pub backup: String,
    pub generated: Vec<String>,
}

impl Ctx {
    pub fn new(root: PathBuf) -> Ctx {
        let base = root.join("07_WebUI");
        let store = base.join("store");
        let backups = base.join("backups");
        let changes = store.join("changes.jsonl");
        let agent_context = store.join("agent-context.json");
        Ctx { root, base, store, backups, changes, agent_context, lock: Mutex::new(()) }
    }

    pub fn load_meta(&self) -> Result<Value, String> {
        read_json(&self.store.join("meta.json"))
    }

    pub fn load_domain(&self, domain: &str) -> Result<Value, String> {
        read_json(&self.store.join(format!("{}.json", domain)))
    }

    pub fn load_all(&self) -> Result<Map<String, Value>, String> {
        let mut m = Map::new();
        for d in DOMAIN_ORDER {
            m.insert(d.to_string(), self.load_domain(d)?);
        }
        Ok(m)
    }

    pub fn backup_domain(&self, domain: &str) -> Result<PathBuf, String> {
        fs::create_dir_all(&self.backups).map_err(|e| e.to_string())?;
        let stamp = Local::now().format("%Y%m%d-%H%M%S-%3f").to_string();
        let folder = self.backups.join(&stamp);
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let src = self.store.join(format!("{}.json", domain));
        if src.exists() {
            fs::copy(&src, folder.join(format!("{}.json", domain))).map_err(|e| e.to_string())?;
        }
        let mut dirs: Vec<PathBuf> = fs::read_dir(&self.backups)
            .map_err(|e| e.to_string())?
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        dirs.sort_by(|a, b| a.file_name().cmp(&b.file_name()));
        if dirs.len() > MAX_BACKUPS {
            for old in &dirs[..dirs.len() - MAX_BACKUPS] {
                let _ = fs::remove_dir_all(old);
            }
        }
        Ok(folder)
    }

    pub fn append_change(&self, domain: &str, action: &str, detail: &str) {
        let record = obj(vec![
            ("ts", Value::String(now_str())),
            ("domain", Value::String(domain.to_string())),
            ("action", Value::String(action.to_string())),
            ("detail", Value::String(detail.to_string())),
        ]);
        let line = py_json_compact(&record);
        let _ = fs::OpenOptions::new().create(true).append(true).open(&self.changes).and_then(|mut fh| {
            fh.write_all(line.as_bytes())?;
            fh.write_all(b"\n")
        });
    }

    /// 从 store 重新生成 Markdown 镜像、data.js、agent-context.json。返回已写文件列表。
    pub fn regenerate_all(&self) -> Result<Vec<String>, String> {
        let meta = self.load_meta()?;
        let docs = self.load_all()?;
        let mut written: Vec<String> = Vec::new();

        for (domain, rel) in MD_TARGETS.iter() {
            let doc = docs.get(*domain).ok_or_else(|| format!("缺少领域数据：{}", domain))?;
            let md = md::generate_single(domain, doc);
            write_text_atomic(&self.root.join(rel), &md)?;
            written.push(rel.to_string());
        }

        let dyn_dirs = [
            ("daily", "05_复盘/每日记录"),
            ("weekly", "05_复盘/周复盘"),
            ("monthly", "05_复盘/月复盘"),
        ];
        for (domain, dir_rel) in dyn_dirs.iter() {
            let doc = docs.get(*domain).ok_or_else(|| format!("缺少领域数据：{}", domain))?;
            let files = md::generate_dynamic(domain, doc);
            let folder = self.root.join(dir_rel);
            fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
            let marker = format!("07_WebUI/store/{}.json", domain);
            let current_names: Vec<String> = files
                .iter()
                .map(|(rel, _)| Path::new(rel).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default())
                .collect();
            if let Ok(rd) = fs::read_dir(&folder) {
                for entry in rd.flatten() {
                    let p = entry.path();
                    let name = entry.file_name().to_string_lossy().to_string();
                    if name.starts_with('_') || !name.to_lowercase().ends_with(".md") {
                        continue;
                    }
                    if current_names.contains(&name) {
                        continue;
                    }
                    if let Ok(text) = fs::read_to_string(&p) {
                        if text.contains(&marker) {
                            let _ = fs::remove_file(&p);
                        }
                    }
                }
            }
            for (rel, text) in files.iter() {
                write_text_atomic(&self.root.join(rel), text)?;
                written.push(rel.clone());
            }
        }

        let data_js = derive::build_data_js(&meta, &docs);
        write_text_atomic(&self.base.join("data.js"), &data_js)?;
        written.push("07_WebUI/data.js".to_string());

        let ctx = derive::build_agent_context(&meta, &docs);
        write_json(&self.agent_context, &ctx)?;
        written.push("07_WebUI/store/agent-context.json".to_string());

        Ok(written)
    }

    pub fn save_domain(&self, domain: &str, mut doc: Value, base_rev: Option<&str>) -> Result<SaveOk, SaveError> {
        if domain == "finance" {
            validate::normalize_finance(&mut doc);
        }
        validate::validate_doc(domain, &doc).map_err(SaveError::Bad)?;
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let store_path = self.store.join(format!("{}.json", domain));
        let cur_rev = file_rev(&store_path);
        if let Some(br) = base_rev {
            if !br.is_empty() && !cur_rev.is_empty() && br != cur_rev {
                return Err(SaveError::Conflict { rev: cur_rev });
            }
        }
        let backup = self.backup_domain(domain).map_err(SaveError::Internal)?;
        write_json(&store_path, &doc).map_err(SaveError::Internal)?;
        let bname = backup.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        self.append_change(domain, "save", &format!("backup={}", bname));
        let written = self.regenerate_all().map_err(SaveError::Internal)?;
        let new_rev = file_rev(&store_path);
        Ok(SaveOk { rev: new_rev, backup: bname, generated: written })
    }
}
