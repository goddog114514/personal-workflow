//! Markdown 镜像生成器：与 `07_WebUI/server.py` 的 19 个生成器逐字节对齐。

use super::{arr, f, now_str, py_str, truthy};
use chrono::Datelike;
use serde_json::Value;

// --------------------------------------------------------------------------
// 基础工具
// --------------------------------------------------------------------------
pub fn fmt(v: &Value) -> String {
    fmt_default(v, "待填写")
}

pub fn fmt_default(v: &Value, default: &str) -> String {
    match v {
        Value::Null => default.to_string(),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                default.to_string()
            } else {
                t.to_string()
            }
        }
        Value::Bool(b) => (if *b { "True" } else { "False" }).to_string(),
        Value::Number(n) => n.to_string(),
        _ => default.to_string(),
    }
}

pub fn cell(v: &Value) -> String {
    cell_default(v, "待填写")
}

pub fn cell_default(v: &Value, default: &str) -> String {
    fmt_default(v, default).replace('|', "\\|").replace('\n', " ")
}

/// `cs(v, "key")` = cell(v["key"])
fn cs(v: &Value, key: &str) -> String {
    cell(f(v, key))
}

/// `cds(v, "key", "—")` = cell(v.get("key"), "—")
fn cds(v: &Value, key: &str, default: &str) -> String {
    cell_default(f(v, key), default)
}

/// `fs(v, "key")` = fmt(v["key"])
fn fs(v: &Value, key: &str) -> String {
    fmt(f(v, key))
}

/// `fds(v, "key", "—")` = fmt(v.get("key"), "—")
fn fds(v: &Value, key: &str, default: &str) -> String {
    fmt_default(f(v, key), default)
}

/// 直接取字符串字段（对应 Python f"{x['k']}" 里的原始值）。
fn raw<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(|x| x.as_str()).unwrap_or("")
}

macro_rules! row {
    ($($e:expr),+ $(,)?) => {
        md_row(&[$( ($e).to_string() ),+])
    };
}

pub fn md_row(cells: &[String]) -> String {
    format!("| {} |", cells.join(" | "))
}

fn md_table(headers: &[&str], rows: Vec<String>) -> String {
    let mut out: Vec<String> = Vec::with_capacity(rows.len() + 2);
    let hs: Vec<String> = headers.iter().map(|x| x.to_string()).collect();
    out.push(md_row(&hs));
    let seps: Vec<&str> = vec!["---"; headers.len()];
    out.push(format!("|{}|", seps.join("|")));
    out.extend(rows);
    out.join("\n")
}

pub fn gen_note(title: &str, domain: &str) -> String {
    format!(
        "# {}\n\n> 本文件由 `07_WebUI/server.py` 从 `07_WebUI/store/{}.json` 自动生成（{}）。\n> **结构化 JSON 是事实源**；请优先在 WebUI 或通过 `07_WebUI` 本地 API 修改，直接手改本文件会在下次保存时被覆盖。\n",
        title,
        domain,
        now_str()
    )
}

// --------------------------------------------------------------------------
// 单文件域生成器
// --------------------------------------------------------------------------
fn gen_inbox(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("00_收件箱", "inbox")];
    out.push("\n> 作用：**先接住，再分类**。任何想法、任务、花费、身体感受、情绪、灵感都可以先丢这里，不用想属于哪个文件。\n".to_string());
    out.push("## 待分拣\n".to_string());
    let mut rows: Vec<String> = arr(doc, "items")
        .iter()
        .map(|it| {
            row![
                cds(it, "id", "—"),
                cds(it, "date", "—"),
                cds(it, "text", "—"),
                cds(it, "type", "—"),
                cds(it, "suggested", "—"),
                cds(it, "status", "待分拣")
            ]
        })
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "暂无", "—", "—", "—"]);
    }
    out.push(md_table(&["ID", "日期", "记录", "类型（可空）", "建议去向", "状态"], rows));
    out.push("\n类型可选：`课程 / 作业 / 考试 / 复习 / 阅读 / 目标 / 作息 / 运动 / 饮食 / 财务 / 社交 / 家务 / 情绪 / 灵感 / 其他`\n".to_string());
    let retention = match doc.get("retentionDays") {
        Some(v) => py_str(v),
        None => "14".to_string(),
    };
    out.push(format!("## 最近已处理（保留 {} 天）\n", retention));
    let mut rows: Vec<String> = arr(doc, "archived")
        .iter()
        .map(|it| {
            row![
                cds(it, "processedDate", "—"),
                cds(it, "text", "—"),
                cds(it, "target", "—"),
                cds(it, "result", "—")
            ]
        })
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—"]);
    }
    out.push(md_table(&["处理日期", "原记录", "去向", "处理结果"], rows));
    out.push("\n## 使用约定\n\n- 一条记录只说一件事；不确定类型就留空，Agent 分拣时再判断。\n- 同一天内重复记录不合并，除非明显是同一件事的补充。\n- 无法判断去向的记录标“待确认”，保留在待分拣区并向用户确认，不擅自归入财务、情绪等私密文件。\n- 已处理记录保留 14 天；月末复盘时经用户确认后清理已处理区，原始信息已进入对应领域文件。\n- 不在收件箱写密码、验证码、证件号、银行卡号等敏感信息。\n".to_string());
    out.join("\n")
}

fn gen_schedule(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("02_学业 — 课程表", "schedule")];
    out.push(format!(
        "\n> 当前学期：{} ｜ 专业：{} ｜ 最后更新：{}\n>\n> 数据来源：`{}`（打印日期 2026-12-25，{}）。\n",
        fs(doc, "term"),
        fs(doc, "major"),
        fs(doc, "updatedAt"),
        fs(doc, "source"),
        fs(doc, "printWeek")
    ));
    out.push("## 1. 课程列表\n".to_string());
    let rows: Vec<String> = arr(doc, "courses")
        .iter()
        .map(|c| {
            row![
                cs(c, "id"),
                cs(c, "name"),
                cs(c, "teacher"),
                cs(c, "day"),
                format!("{}-{}", fs(c, "start"), fs(c, "end")),
                cs(c, "weeks"),
                cs(c, "location"),
                cds(c, "note", "—")
            ]
        })
        .collect();
    out.push(md_table(&["ID", "课程", "教师 / 答疑", "星期", "时间（起止）", "周次（导出原文）", "地点 / 线上", "备注"], rows));
    out.push("\n## 2. 节次与时间对照\n".to_string());
    let rows: Vec<String> = arr(doc, "sections")
        .iter()
        .map(|s| row![cs(s, "name"), cs(s, "periods"), format!("{}-{}", fs(s, "start"), fs(s, "end"))])
        .collect();
    out.push(md_table(&["大节", "节次", "时间"], rows));
    out.push("\n## 3. 备注课程（无固定时段）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "noteCourses")
        .iter()
        .map(|c| row![cs(c, "name"), cs(c, "teacher"), cs(c, "weeks"), cs(c, "location"), cs(c, "source")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["课程", "教师", "周次（导出原文）", "地点 / 时间", "来源"], rows));
    out.push("\n## 4. 固定日程（课程之外）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "fixedEvents")
        .iter()
        .map(|e| row![cs(e, "name"), cs(e, "day"), cs(e, "time"), cs(e, "frequency"), cs(e, "location"), cds(e, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["暂无", "—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["事项", "星期 / 日期", "时间", "频率", "地点", "备注"], rows));
    out.push("\n## 5. 调课 / 停课 / 临时变更\n".to_string());
    let mut rows: Vec<String> = arr(doc, "changes")
        .iter()
        .map(|e| row![cs(e, "date"), cs(e, "name"), cs(e, "before"), cs(e, "after"), cs(e, "source"), cs(e, "synced")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "课程 / 事项", "原安排", "变更后", "来源", "是否已同步日卡"], rows));
    out.push("\n## 6. 待确认项\n".to_string());
    for q in arr(doc, "openQuestions") {
        out.push(format!("- [ ] {}", py_str(q)));
    }
    out.join("\n") + "\n"
}

fn gen_homework(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("02_学业 — 作业清单", "homework")];
    out.push("\n## 1. 状态与优先级\n\n- 状态：`未开始` → `进行中` → `待提交` → `已完成`；取消写 `已取消`，暂缓写 `搁置`。\n- 优先级：`P1` 今天/明天截止或高权重；`P2` 3-7 天内截止；`P3` 7 天以上或低权重。\n".to_string());
    out.push("\n## 2. 进行中 / 待办\n".to_string());
    let mut rows: Vec<String> = arr(doc, "items")
        .iter()
        .map(|t| {
            row![
                cs(t, "id"),
                cs(t, "course"),
                cs(t, "task"),
                cs(t, "due"),
                cs(t, "estimate"),
                cs(t, "nextStep"),
                cs(t, "priority"),
                cs(t, "status"),
                cds(t, "note", "—")
            ]
        })
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["ID", "课程", "任务", "截止（日期 时间）", "估计用时", "进度 / 下一步", "优先级", "状态", "备注"], rows));
    out.push("\n## 3. 已完成归档\n".to_string());
    let mut rows: Vec<String> = arr(doc, "archive")
        .iter()
        .map(|t| row![cs(t, "id"), cs(t, "course"), cs(t, "task"), cs(t, "finishDate"), cs(t, "result"), cds(t, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["ID", "课程", "任务", "完成日期", "实际用时 / 结果", "备注"], rows));
    out.push("\n## 4. Agent 处理规则\n\n- 新增/变更：写入或更新本表；若截止在 3 天内，立即在下一份简报的截止雷达中体现。\n- 完成：普通作业只更新本表与日卡，不写入 `memory.md`。\n- 逾期：不删除，标 `逾期` 并在 R3 说明原因、约定新时间；同一任务连续顺延 2 次后必须与用户确认拆分/降级/放弃。\n- 截止日期或权重信息缺失：保留“待填写”，进入收件箱待确认，不编造提醒节点。\n".to_string());
    out.join("\n") + "\n"
}

fn gen_exams(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("02_学业 — 考试安排", "exams")];
    out.push(format!(
        "\n> 学年学期：{} ｜ 考试校区：{} ｜ 最后更新：{}\n",
        fs(doc, "term"),
        fs(doc, "campus"),
        fs(doc, "updatedAt")
    ));
    out.push("## 1. 考试日历\n".to_string());
    let mut rows: Vec<String> = arr(doc, "items")
        .iter()
        .map(|e| {
            row![
                cs(e, "id"),
                cs(e, "course"),
                cs(e, "code"),
                cs(e, "date"),
                cs(e, "weekday"),
                cs(e, "start"),
                cs(e, "end"),
                cs(e, "location"),
                cs(e, "seat"),
                cs(e, "teacher"),
                format!("{}；{}", fs(e, "status"), fds(e, "note", "—"))
            ]
        })
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—", "—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["ID", "课程 / 考试", "课程编号", "日期", "星期", "开始时间", "结束时间", "地点", "座位号", "授课教师", "状态 / 备注"], rows));
    out.push("\n## 2. 提醒节点（由 Agent 自动执行）\n\n| 距离考试 | Agent 动作 |\n|---|---|\n| D-14 | 在复习计划中生成或确认该考试的复习项，排入每周 1-2 个复习块 |\n| D-7 | 每日简报的“截止雷达”开始显示 |\n| D-3 | 提高优先级；建议一次限时模拟或错题回顾（通用建议） |\n| D-1 | 提醒时间、地点、证件与物品；不再安排高强度新内容 |\n\n## 3. 考前物品清单（通用，按学校要求删减）\n\n".to_string());
    for item in arr(doc, "checklist") {
        let mark = if truthy(f(item, "done")) { "x" } else { " " };
        out.push(format!("- [{}] {}", mark, py_str(f(item, "text"))));
    }
    out.push("\n## 4. 考后复盘\n".to_string());
    let mut rows: Vec<String> = arr(doc, "reviews")
        .iter()
        .map(|r| row![cs(r, "date"), cs(r, "ref"), cs(r, "good"), cs(r, "weak"), cs(r, "lesson"), cs(r, "saved")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "对应 ID", "做得好的", "失分 / 卡点", "可复用的经验", "是否写入 memory / Skill"], rows));
    out.push("\n## 5. 待确认项\n".to_string());
    for q in arr(doc, "openQuestions") {
        out.push(format!("- [ ] {}", py_str(q)));
    }
    out.join("\n") + "\n"
}

fn gen_review(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("02_学业 — 复习计划", "review")];
    out.push(format!("\n> 最后更新：{}\n", fs(doc, "updatedAt")));
    out.push("\n## 1. 复习原则\n\n1. **主动回忆优先于重看**：合上书回忆、做题、讲给别人听。\n2. **间隔重复**：按掌握度安排下次复习；参考间隔 1 天 / 3 天 / 7 天 / 14 天 / 30 天。\n3. **考试导向**：D-14 内的考试优先；一次只盯最紧的 1-2 门，不同时铺开所有科目。\n\n掌握度参考（1-5）：`1` 完全不会 → `3` 能独立做对基础题 → `5` 能限时做对并讲清楚。\n\n## 2. 复习队列\n\n".to_string());
    let mut rows: Vec<String> = Vec::new();
    for r in arr(doc, "items") {
        let mastery = if truthy(f(r, "mastery")) { cs(r, "mastery") } else { "待评估".to_string() };
        let link = format!("{}（{} {}，{}）", fs(r, "examRef"), fs(r, "examDate"), fs(r, "examTime"), fs(r, "location"));
        let nxt = if !truthy(f(r, "nextReview")) {
            format!("待排（D-14：{} 起）", fs(r, "d14"))
        } else {
            py_str(f(r, "nextReview"))
        };
        rows.push(row![
            cs(r, "id"),
            format!("{} · {}", cs(r, "course"), cs(r, "topic")),
            link,
            mastery,
            cds(r, "lastReview", "无"),
            nxt,
            cs(r, "method"),
            cs(r, "duration"),
            cs(r, "status")
        ]);
    }
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["ID", "课程 / 主题", "关联考试 / 作业", "掌握度（1-5）", "上次复习", "下次复习", "方式", "单次时长", "状态"], rows));
    out.push("\n## 3. 疑难清单\n".to_string());
    let mut rows: Vec<String> = arr(doc, "stuck")
        .iter()
        .map(|s| row![cs(s, "question"), cs(s, "course"), cs(s, "blocker"), cs(s, "next"), cs(s, "status")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—"]];
    }
    out.push(md_table(&["问题", "课程", "卡在哪里", "下一步 / 问谁", "状态"], rows));
    out.push("\n## 4. 复习日志（只追加）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "logs")
        .iter()
        .map(|l| row![cs(l, "date"), cs(l, "ref"), cs(l, "content"), cs(l, "result"), cs(l, "nextReview")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "对应 R ID", "复习内容", "结果 / 掌握度变化", "下次复习"], rows));
    out.push("\n> 结构化数据：`07_WebUI/store/review.json`。".to_string());
    out.join("\n") + "\n"
}

fn gen_goals(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("01_目标 — 学期目标", "goals")];
    out.push(format!(
        "\n> 当前学期：{} ｜ 起止日期：{} ｜ 最后更新：{}\n",
        fs(doc, "term"),
        fs(doc, "range"),
        now_str()
    ));
    out.push("\n## 1. 本学期关键词（1-3 个）\n".to_string());
    let kws: Vec<String> = arr(doc, "keywords").iter().map(py_str).collect();
    out.push(if kws.is_empty() { "待填写".to_string() } else { kws.join("、") });
    out.push("\n\n## 2. 核心目标（最多 3 个）\n".to_string());
    let rows: Vec<String> = arr(doc, "core")
        .iter()
        .map(|g| row![cs(g, "id"), cs(g, "title"), cs(g, "metric"), cs(g, "deadline"), cs(g, "area"), cs(g, "status")])
        .collect();
    out.push(md_table(&["ID", "目标", "衡量标准（怎么算完成）", "截止", "关联领域", "状态"], rows));
    out.push("\n## 3. 习惯目标（最多 2 个）\n".to_string());
    let rows: Vec<String> = arr(doc, "habits")
        .iter()
        .map(|g| row![cs(g, "id"), cs(g, "title"), cs(g, "frequency"), cs(g, "minimal"), cs(g, "track"), cs(g, "status")])
        .collect();
    out.push(md_table(&["ID", "习惯", "频率 / 触发", "最小版本（状态差时也做得到的版本）", "记录位置", "状态"], rows));
    out.push("\n## 4. 本学期底线（可选）\n\n".to_string());
    out.push(format!("- {}", fs(doc, "floor")));
    out.push("\n\n## 5. 目标调整记录\n".to_string());
    let mut rows: Vec<String> = arr(doc, "adjustments")
        .iter()
        .map(|a| row![cs(a, "date"), cs(a, "content"), cs(a, "reason"), cs(a, "confirmed"), cs(a, "logged")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "调整内容", "原因", "用户确认", "同步变更日志"], rows));
    out.push("\n> 约束：Agent 不得自行新增、删除或修改目标；只能提出建议。用户在 WebUI 中的直接编辑视为用户确认。\n".to_string());
    out.join("\n")
}

fn gen_progress(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("01_目标 — 目标进度", "progress")];
    out.push("\n## 1. 当前进度看板\n".to_string());
    let rows: Vec<String> = arr(doc, "board")
        .iter()
        .map(|b| {
            let pct_v = f(b, "percent");
            let pct = if pct_v.is_null() || matches!(pct_v, Value::String(s) if s.is_empty()) {
                "—".to_string()
            } else {
                format!("{}%", py_str(pct_v))
            };
            row![
                cs(b, "id"),
                fs(b, "title"),
                fs(b, "milestone"),
                pct,
                format!("{}（{}）", fds(b, "evidence", "待填写"), fds(b, "kind", "目标")),
                fs(b, "updated")
            ]
        })
        .collect();
    out.push(md_table(&["ID", "目标", "本月里程碑", "进度（%）", "证据 / 下一步", "更新日期"], rows));
    out.push("\n## 2. 周度进度流水（只追加）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "weekly")
        .iter()
        .map(|w| row![cs(w, "week"), cs(w, "step"), cs(w, "effort"), cs(w, "next"), cs(w, "source")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—"]];
    }
    out.push(md_table(&["周起始（周一）", "本周推进了哪一步（按 G/H 编号写）", "本周投入（估计）", "下周最小下一步", "来源"], rows));
    out.push("\n## 3. 里程碑 / 证据记录（只追加）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "milestones")
        .iter()
        .map(|m| row![cs(m, "date"), cs(m, "ref"), cs(m, "content"), cds(m, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "对应 ID", "达成了什么 / 证据", "备注"], rows));
    out.join("\n") + "\n"
}

fn gen_reading(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("03_成长 — 阅读清单", "reading")];
    out.push("\n## 1. 书单\n".to_string());
    let mut rows: Vec<String> = arr(doc, "books")
        .iter()
        .map(|b| {
            row![
                cs(b, "id"),
                cs(b, "title"),
                cs(b, "author"),
                cs(b, "type"),
                cs(b, "status"),
                cs(b, "progress"),
                cs(b, "start"),
                cs(b, "finish"),
                cs(b, "rating"),
                cs(b, "takeaway")
            ]
        })
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["ID", "书名 / 文章", "作者 / 来源", "类型", "状态", "进度", "开始日期", "完成日期", "评分（1-5）", "一句话收获 / 下一步"], rows));
    out.push("\n状态可选：`想读 / 在读 / 已读 / 搁置`。类型可选：`课程 / 兴趣 / 技能 / 其他`。\n".to_string());
    out.push("\n## 2. 阅读卡片\n".to_string());
    out.push("```markdown\n### 《书名》｜B01\n- 读完日期 / 评分：\n- 一句话概括：\n- 最有用的 1-3 个点：\n- 我准备用上的一个行动：\n- 关联目标 / 课程：\n- 值得重读或推荐给谁：\n```\n".to_string());
    for c in arr(doc, "cards") {
        out.push(format!(
            "\n### 《{}》｜{}\n- 读完日期 / 评分：{} / {}\n- 一句话概括：{}\n- 最有用的 1-3 个点：{}\n- 我准备用上的一个行动：{}\n- 关联目标 / 课程：{}\n- 值得重读或推荐给谁：{}\n",
            fs(c, "title"),
            fs(c, "id"),
            fds(c, "finish", "—"),
            fds(c, "rating", "—"),
            fs(c, "summary"),
            fs(c, "points"),
            fs(c, "action"),
            fs(c, "link"),
            fs(c, "recommend")
        ));
    }
    out.join("\n") + "\n"
}

fn gen_ideas(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("03_成长 — 灵感库", "ideas")];
    out.push("\n## 1. 想试 / 尝试中\n".to_string());
    let mut rows: Vec<String> = arr(doc, "items")
        .iter()
        .map(|i| {
            row![
                cs(i, "id"),
                cs(i, "date"),
                cs(i, "type"),
                cs(i, "title"),
                cs(i, "why"),
                cs(i, "firstStep"),
                cs(i, "status"),
                cds(i, "review", "—")
            ]
        })
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "暂无（等待第一条被采纳的灵感）", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["ID", "日期", "类型", "灵感", "为什么是现在", "最小第一步", "状态", "复盘"], rows));
    out.push("\n状态可选：`想试 / 尝试中 / 有效 / 一般 / 不适合 / 搁置`。类型：`学习 / 生活 / 恢复`。\n".to_string());
    out.push("\n## 2. 灵感复盘（只追加）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "reviews")
        .iter()
        .map(|r| row![cs(r, "date"), cs(r, "ref"), cs(r, "result"), cs(r, "decision"), cs(r, "saved")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "对应 ID", "结果", "保留 / 调整 / 放弃", "是否写入 memory"], rows));
    out.push("\n## 3. 我的灵感偏好\n".to_string());
    let p = f(doc, "preferences");
    out.push(md_table(
        &["项目", "内容"],
        vec![
            row!["对我有效的类型", cs(p, "effective")],
            row!["我不喜欢 / 不想被推荐的", cs(p, "dislike")],
            row!["可以接受的花费上限（单次灵感）", cs(p, "budget")],
            row!["低能量时希望被怎么支持", cs(p, "lowEnergy")],
        ],
    ));
    out.push("\n> 只存被采纳或尝试过的灵感；每次最多 3 个，优先 1 个学习 + 1 个生活。\n".to_string());
    out.join("\n") + "\n"
}

fn gen_sleep(doc: &Value) -> String {
    let t = f(doc, "target");
    let mut out: Vec<String> = vec![gen_note("04_生活 — 作息", "sleep")];
    out.push(format!("\n> 最后更新：{}\n", fs(doc, "updatedAt")));
    out.push("\n## 1. 目标作息\n".to_string());
    let wake_text = arr(t, "wakeScenarios")
        .iter()
        .map(|sc| format!("{}：**{}**（{}）", raw(sc, "label"), raw(sc, "time"), raw(sc, "detail")))
        .collect::<Vec<_>>()
        .join("；");
    out.push(md_table(
        &["项目", "目标", "备注"],
        vec![
            row!["起床时间", wake_text, "按当天上午最早课程分场景"],
            row!["上床睡觉时间", format!("周日-周四 {}；周五、周六 {}", fs(t, "bedWeekday"), fs(t, "bedWeekend")), "指上床时间，非实际入睡"],
            row!["入睡时间", fs(t, "sleepTime"), "实际入睡记在日卡"],
            row!["午休", fs(t, "nap"), "可选"],
            row!["睡前 30 分钟", format!("周日-周四 {} 起；周五、周六 {} 起", fs(t, "preSleepWeekday"), fs(t, "preSleepWeekend")), "离屏、洗漱、收尾；不排高强度新内容"],
            row!["咖啡因截止", fs(t, "caffeine"), "可选，仅作个人提醒"],
            row!["最晚高强度学习结束", fs(t, "latestStudy"), "保护睡眠窗口"],
        ],
    ));
    out.push("\n### 起床时间映射（依据课程表）\n".to_string());
    let rows: Vec<String> = arr(doc, "wakeMap")
        .iter()
        .map(|w| row![cs(w, "day"), cs(w, "wake"), cs(w, "course"), cds(w, "other", "—")])
        .collect();
    out.push(md_table(&["星期", "默认起床", "对应上午最早课程", "其余周次"], rows));
    out.push("\n## 2. 固定锚点（用于排程）\n".to_string());
    let rows: Vec<String> = arr(doc, "anchors")
        .iter()
        .map(|a| row![cs(a, "name"), cs(a, "time"), cs(a, "daily"), cds(a, "note", "—")])
        .collect();
    out.push(md_table(&["锚点", "时间", "是否每天固定", "备注"], rows));
    out.push("\n## 3. 每周作息汇总\n".to_string());
    let mut rows: Vec<String> = arr(doc, "weekly")
        .iter()
        .map(|w| row![cs(w, "week"), cs(w, "days"), cs(w, "wakeAvg"), cs(w, "sleepAvg"), cs(w, "sleepHours"), cs(w, "energy"), cds(w, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—", "—", "—", "暂无数据"]];
    }
    out.push(md_table(&["周起始（周一）", "记录天数", "平均起床", "平均入睡", "平均睡眠（小时）", "平均精力（1-5）", "备注"], rows));
    out.push("\n## 4. 作息调整记录\n".to_string());
    let mut rows: Vec<String> = arr(doc, "adjustments")
        .iter()
        .map(|a| row![cs(a, "date"), cs(a, "content"), cs(a, "reason"), cs(a, "confirmed")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—"]];
    }
    out.push(md_table(&["日期", "调整内容", "原因", "用户确认"], rows));
    out.push("\n> 口径：只按有记录的天数计算；缺失不算 0；睡眠时长以用户记录为准，不反推。\n".to_string());
    out.join("\n") + "\n"
}

fn gen_exercise(doc: &Value) -> String {
    let g = f(doc, "goal");
    let mut out: Vec<String> = vec![gen_note("04_生活 — 运动", "exercise")];
    out.push("\n## 1. 我的目标与限制\n".to_string());
    out.push(md_table(
        &["项目", "内容"],
        vec![
            row!["周目标", cs(g, "weekly")],
            row!["喜欢的项目", cs(g, "likes")],
            row!["不喜欢的项目", cs(g, "dislikes")],
            row!["身体限制 / 注意事项", cs(g, "limits")],
            row!["可用场地 / 器材", cs(g, "places")],
        ],
    ));
    out.push("\n## 2. 运动日志\n".to_string());
    let mut rows: Vec<String> = arr(doc, "logs")
        .iter()
        .map(|l| row![cs(l, "date"), cs(l, "activity"), cs(l, "minutes"), cs(l, "intensity"), cs(l, "feeling"), cds(l, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "项目", "时长（分钟）", "强度（轻/中/高）", "感受 / 身体反馈", "备注"], rows));
    out.push("\n## 3. 每周汇总\n".to_string());
    let mut rows: Vec<String> = arr(doc, "weekly")
        .iter()
        .map(|w| row![cs(w, "week"), cs(w, "count"), cs(w, "minutes"), cs(w, "mainType"), cs(w, "compare"), cds(w, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—", "—", "暂无数据"]];
    }
    out.push(md_table(&["周起始（周一）", "次数", "总时长（分钟）", "主要类型", "与周目标相比", "备注"], rows));
    out.push("\n## 4. 最小启动与备用方案\n".to_string());
    let st = f(doc, "starter");
    out.push(format!("- 状态差时的最小版本：{}", fs(st, "minimal")));
    out.push(format!("- 下雨或没场地时：{}", fs(st, "rainy")));
    out.push("- 原则：**完成比强度重要**；累了休息不算失败；身体不适立即停止。\n".to_string());
    out.join("\n") + "\n"
}

fn gen_diet(doc: &Value) -> String {
    let c = f(doc, "conditions");
    let mut out: Vec<String> = vec![gen_note("04_生活 — 饮食", "diet")];
    out.push("\n## 1. 原则与条件\n".to_string());
    out.push(md_table(
        &["项目", "内容"],
        vec![
            row!["我的饮食目标 / 原则", cs(c, "principle")],
            row!["过敏 / 忌口 / 宗教或习惯限制", format!("{}（必须由用户确认；未填时 Agent 不推荐新食材）", cs(c, "allergies"))],
            row!["就餐条件", cs(c, "dining")],
            row!["可用厨具 / 冰箱", cs(c, "kitchen")],
            row!["单餐或每日预算参考", format!("{}（见财务文件）", cs(c, "budget"))],
        ],
    ));
    out.push("\n## 2. 饮食记录\n".to_string());
    let mut rows: Vec<String> = arr(doc, "logs")
        .iter()
        .map(|l| row![cs(l, "date"), cs(l, "breakfast"), cs(l, "lunch"), cs(l, "dinner"), cs(l, "snack"), cs(l, "feeling"), cds(l, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "暂无", "—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["日期", "早餐", "午餐", "晚餐", "加餐 / 饮水", "感受（饱腹/精力/肠胃）", "备注"], rows));
    out.push("\n## 3. 每周汇总\n".to_string());
    let mut rows: Vec<String> = arr(doc, "weekly")
        .iter()
        .map(|w| row![cs(w, "week"), cs(w, "days"), cs(w, "breakfastDays"), cs(w, "water"), cs(w, "regularity"), cds(w, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—", "—", "暂无数据"]];
    }
    out.push(md_table(&["周起始（周一）", "记录天数", "吃早餐天数", "饮水记录", "整体规律度（自评/观察）", "备注"], rows));
    out.push("\n## 4. 想尝试的饭 / 备餐点子\n".to_string());
    let mut rows: Vec<String> = arr(doc, "ideas")
        .iter()
        .map(|i| row![cs(i, "idea"), cs(i, "shopping"), cs(i, "cost"), cs(i, "scene"), cs(i, "status")])
        .collect();
    if rows.is_empty() {
        rows = vec![row!["—", "—", "—", "—", "—"]];
    }
    out.push(md_table(&["想法", "需要买什么", "预计花费（¥）", "适合场景", "状态"], rows));
    out.push("\n> 花费记在财务，这里只记“吃了什么、感觉如何”；不做医疗营养治疗。\n".to_string());
    out.join("\n") + "\n"
}

/* ---------------- 财务页引擎（与 server.py 逐字节对齐） ---------------- */
fn fin_num(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() { None } else { t.parse::<f64>().ok() }
        }
        _ => None,
    }
}

fn fin_r2(v: f64) -> f64 {
    ((v + 1e-9) * 100.0).round() / 100.0
}

fn fin_money(v: Option<f64>) -> String {
    match v {
        Some(x) => format!("{:.2}", fin_r2(x)),
        None => "—".to_string(),
    }
}

fn fin_date(v: &Value) -> Option<chrono::NaiveDate> {
    let raw = match v {
        Value::String(x) => x.clone(),
        other => py_str(other),
    };
    let t: String = raw.trim().chars().take(10).collect();
    chrono::NaiveDate::parse_from_str(&t, "%Y-%m-%d").ok()
}

fn fin_add(s: &str, n: i64) -> String {
    let t: String = s.chars().take(10).collect();
    match chrono::NaiveDate::parse_from_str(&t, "%Y-%m-%d") {
        Ok(d) => (d + chrono::Duration::days(n)).format("%Y-%m-%d").to_string(),
        Err(_) => String::new(),
    }
}

fn fin_diff(a: &str, b: &str) -> Option<i64> {
    let da = chrono::NaiveDate::parse_from_str(&a.chars().take(10).collect::<String>(), "%Y-%m-%d").ok()?;
    let db = chrono::NaiveDate::parse_from_str(&b.chars().take(10).collect::<String>(), "%Y-%m-%d").ok()?;
    Some((da - db).num_days())
}

fn fin_date_or(vals: &[&Value]) -> String {
    for v in vals {
        if let Some(d) = fin_date(v) {
            return d.format("%Y-%m-%d").to_string();
        }
    }
    String::new()
}

fn fin_rec_days(t: &Value) -> i64 {
    match fin_num(f(t, "amortDays")) {
        Some(x) if (x as i64) > 1 => (x as i64).min(3650),
        _ => 1,
    }
}

fn fin_rec_start(t: &Value) -> String {
    fin_date_or(&[f(t, "amortStart"), f(t, "date")])
}

fn fin_rec_total(t: &Value) -> f64 {
    let d = fin_rec_days(t);
    if d == 1 {
        return fin_num(f(t, "amount")).unwrap_or(0.0);
    }
    match fin_num(f(t, "amortTotal")) {
        Some(x) => x,
        None => fin_r2(fin_num(f(t, "amount")).unwrap_or(0.0) * d as f64),
    }
}

fn fin_rec_amount(t: &Value, lo: &str, hi: &str) -> f64 {
    let s = fin_rec_start(t);
    if s.is_empty() {
        return 0.0;
    }
    let d = fin_rec_days(t);
    let e = if d > 1 { fin_add(&s, d - 1) } else { s.clone() };
    if s.as_str() > hi || e.as_str() < lo {
        return 0.0;
    }
    if d == 1 {
        return fin_num(f(t, "amount")).unwrap_or(0.0);
    }
    let a = if s.as_str() > lo { s.as_str() } else { lo };
    let b = if e.as_str() < hi { e.as_str() } else { hi };
    fin_r2(fin_num(f(t, "amount")).unwrap_or(0.0) * (fin_diff(b, a).unwrap_or(0) + 1) as f64)
}

fn fin_sum(tx: &[Value], lo: &str, hi: &str, typ: Option<&str>, cat: Option<&str>) -> f64 {
    let mut total = 0.0f64;
    for t in tx {
        if let Some(tp) = typ {
            if raw(t, "type") != tp { continue; }
        }
        if let Some(c) = cat {
            if t.get("category").and_then(|v| v.as_str()) != Some(c) { continue; }
        }
        total += fin_rec_amount(t, lo, hi);
    }
    fin_r2(total)
}

fn fin_periods(st: &Value, tx: &[Value], today: &str) -> Vec<(String, String)> {
    let mode = raw(st, "periodMode");
    let mut dates: Vec<String> = tx.iter()
        .filter(|t| fin_date(f(t, "date")).is_some())
        .map(|t| fds(t, "date", ""))
        .collect();
    dates.sort();
    let earliest = if dates.is_empty() { today.to_string() } else { dates[0].clone() };
    let mut periods: Vec<(String, String)> = Vec::new();
    if mode == "rolling" {
        let days = fin_num(f(st, "periodDays")).unwrap_or(15.0) as i64;
        let days = days.clamp(2, 366);
        let anchor = fin_date_or(&[f(st, "periodAnchor")]);
        let base = if anchor.is_empty() { earliest.clone() } else { anchor };
        let diff = fin_diff(today, &base).unwrap_or(0);
        let back = if diff > 0 { (diff / days) * days } else { 0 };
        let mut start = fin_add(&base, -back);
        for _ in 0..40 {
            let end = fin_add(&start, days - 1);
            periods.push((start.clone(), end.clone()));
            start = fin_add(&end, 1);
            if end.as_str() >= today && periods.len() >= 3 { break; }
        }
        return periods.into_iter().filter(|p| p.1.as_str() >= earliest.as_str()).collect();
    }
    let ms = (fin_num(f(st, "monthStart")).unwrap_or(1.0) as i64).clamp(1, 28);
    let d = fin_date(&Value::String(today.to_string())).unwrap_or_else(|| chrono::Local::now().date_naive());
    let m0 = d.month() as i64 - 1;
    for offset in -2..3 {
        let v = m0 + offset;
        let y = d.year() as i64 + v.div_euclid(12);
        let m = v.rem_euclid(12) + 1;
        let s = format!("{:04}-{:02}-{:02}", y, m, ms);
        let (y2, m2) = if m == 12 { (y + 1, 1) } else { (y, m + 1) };
        let e = fin_add(&format!("{:04}-{:02}-01", y2, m2), -1);
        periods.push((s, e));
    }
    periods
}

fn gen_finance(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("04_生活 — 财务", "finance")];
    let tx = arr(doc, "transactions");
    let st = doc.get("settings").unwrap_or(&Value::Null);
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    let periods = fin_periods(st, tx, &today);
    let default_budget = fin_num(f(st, "budget"));
    let daily_limit = fin_num(f(st, "dailyLimit"));
    let warn = (fin_num(f(st, "alertWarn")).unwrap_or(80.0) as i64).clamp(1, 100);
    let over = (fin_num(f(st, "alertOver")).unwrap_or(100.0) as i64).clamp(2, 300);
    let on = default_budget.is_some()
        || arr(doc, "monthly").iter().any(|m| fin_num(f(m, "budget")).is_some());

    let budget_of = |start: &str| -> Option<f64> {
        if let Some(b) = default_budget { return Some(b); }
        let ym: String = start.chars().take(7).collect();
        for m in arr(doc, "monthly") {
            if fds(m, "month", "") == ym {
                if let Some(b) = fin_num(f(m, "budget")) { return Some(b); }
            }
        }
        None
    };

    out.push("\n> **怎么用**：每笔收支当天记一行，类别拿不准先记“其他”或丢收件箱。Agent 在用户说“记一笔/花了/收入/预算”、R4/R5 时读取。**只记金额、类别与说明，不记银行卡号、密码、账号、身份证号。**\n> 周期预算按「发放 − 消费」结转/透支；分摊记录的金额是**每天金额**，按落在统计区间内的天数累计。可从 Budget-terminal 导出的 CSV 直接导入（仅保留日期、金额、类别、备注与分摊字段）。\n\n## 1. 周期与额度\n".to_string());
    out.push(md_table(&["项目", "值"], vec![
        row!["周期模式", if raw(st, "periodMode") == "rolling" { "滚动 N 天" } else { "按月周期" }],
        row!["每月起始日 / 滚动天数", format!("{} / {}", cell_default(f(st, "monthStart"), "1"), cell_default(f(st, "periodDays"), "15"))],
        row!["账本起点", cell_default(f(st, "periodAnchor"), "未设置")],
        row!["默认每期预算（¥）", fin_money(default_budget)],
        row!["每日可用额度（¥）", fin_money(daily_limit)],
        row!["预警 / 超支阈值", format!("{}% / {}%", warn, over)],
    ]));
    out.push("\n## 2. 周期预算与结转\n".to_string());
    let mut carry = 0.0f64;
    let mut p_rows: Vec<String> = Vec::new();
    let mut cur: Option<(String, String)> = None;
    for (s, e) in &periods {
        let b = budget_of(s);
        let spent = fin_sum(tx, s, e, Some("支出"), None);
        let left = b.map(|bv| fin_r2(bv - spent));
        if on {
            if let Some(l) = left { carry = fin_r2(carry + l); }
        }
        if s.as_str() <= today.as_str() && today.as_str() <= e.as_str() {
            cur = Some((s.clone(), e.clone()));
        }
        p_rows.push(row![
            format!("{} ~ {}", s, e),
            fin_money(b),
            fin_money(Some(spent)),
            fin_money(left),
            if on { fin_money(Some(carry)) } else { "—".to_string() }
        ]);
    }
    out.push(md_table(&["周期", "发放预算（¥）", "消费（¥）", "结余 / 透支（¥）", "累计可用（¥）"], p_rows));
    let (lo, hi) = match cur {
        Some((s, e)) => (s, e),
        None => match periods.last() {
            Some(p) => (p.0.clone(), p.1.clone()),
            None => (String::new(), today.clone()),
        },
    };

    out.push("\n## 3. 分类余额（当前周期）\n".to_string());
    let mut rows: Vec<String> = Vec::new();
    for c in arr(doc, "categories") {
        let b = fin_num(f(c, "budget"));
        let e = if !lo.is_empty() {
            fin_sum(tx, &lo, &hi, Some("支出"), Some(raw(c, "name")))
        } else {
            fin_sum(tx, "", "9999-12-31", Some("支出"), Some(raw(c, "name")))
        };
        let left = b.map(|bv| fin_r2(bv - e));
        let ratio = match b {
            Some(bv) if bv != 0.0 => format!("{}%", (e / bv * 100.0 + 0.5).floor() as i64),
            _ => "—".to_string(),
        };
        rows.push(row![
            cs(c, "name"),
            fin_money(b),
            fin_money(Some(e)),
            fin_money(left),
            ratio,
            if truthy(f(c, "silent")) { "是" } else { "否" },
            cds(c, "note", "—")
        ]);
    }
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "—", "—", "暂无分类"]);
    }
    out.push(md_table(&["类别", "本期额度（¥）", "本期已支出（¥）", "剩余（¥）", "使用率", "静默", "备注"], rows));
    out.push("\n> 预算为空表示未设置；Agent 不自行填预算。调整预算、修改类别需用户确认。周复盘只做小计，月末做正式结算。\n".to_string());

    out.push("\n## 4. 收支明细\n".to_string());
    let mut rows: Vec<String> = tx.iter().map(|t| {
        let d = fin_rec_days(t);
        let amt_text = if d > 1 {
            format!("{:.2}/天", fin_r2(fin_num(f(t, "amount")).unwrap_or(0.0)))
        } else {
            cds(t, "amount", "—")
        };
        let s = fin_rec_start(t);
        let amort = if d > 1 {
            format!("分摊 {} 天 · 总 {} · {} ~ {}", d, fin_money(Some(fin_rec_total(t))), s, fin_add(&s, d - 1))
        } else {
            String::new()
        };
        row![
            format!("{} · {}", fds(t, "date", "—"), fds(t, "id", "—")),
            cds(t, "type", "待填写"),
            amt_text,
            cds(t, "category", "—"),
            cds(t, "note", "—"),
            amort,
            if truthy(f(t, "approx")) { "约" } else { "" }
        ]
    }).collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "暂无记录", "", ""]);
    }
    out.push(md_table(&["日期 / ID", "类型", "金额（¥）", "类别", "说明", "分摊", "估计"], rows));
    out.push("\n规则：类型写 `支出` 或 `收入`；金额只写数字（如 `15` 或 `15.5`）；分摊记录写每天金额 + 分摊天数；退款记为负数支出或备注“退款”，由用户说明为准。用户说“大概/左右”时按口述金额记，并标“约”。\n".to_string());

    out.push("\n## 5. 固定订阅 / 周期支出\n".to_string());
    let mut rows: Vec<String> = arr(doc, "subscriptions").iter().map(|s| {
        row![
            cs(s, "name"), cs(s, "amount"), cs(s, "cycle"),
            cds(s, "startDate", "—"), cs(s, "nextDate"),
            cds(s, "duration", "不限"),
            if truthy(f(s, "split")) { "是" } else { "否" },
            cds(s, "category", "—"), cs(s, "renew"), cds(s, "note", "—")
        ]
    }).collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "—", "—", "—", "—", "—", "—"]);
    }
    out.push(md_table(&["项目", "金额（¥）", "周期", "首次扣费", "下次扣费", "持续次数", "分摊", "类别", "是否续费", "备注"], rows));

    out.push("\n## 6. 月度总览与结算（Agent 在 R5 生成）\n".to_string());
    let mut rows: Vec<String> = Vec::new();
    for m in arr(doc, "monthly") {
        let month = if truthy(f(m, "month")) { py_str(f(m, "month")) } else { String::new() };
        let b = fin_num(f(m, "budget"));
        let sv = fin_num(f(m, "savings"));
        let e = if !month.is_empty() {
            let y = month.chars().take(4).collect::<String>().parse::<i64>().unwrap_or(2026);
            let mo = month.chars().skip(5).take(2).collect::<String>().parse::<i64>().unwrap_or(1);
            let (y2, m2) = if mo == 12 { (y + 1, 1) } else { (y, mo + 1) };
            let end = fin_add(&format!("{:04}-{:02}-01", y2, m2), -1);
            fin_sum(tx, &format!("{}-01", month), &end, Some("支出"), None)
        } else {
            fin_sum(tx, "", "9999-12-31", Some("支出"), None)
        };
        let left = b.map(|bv| fin_r2(bv - e));
        rows.push(row![
            cell_default(f(m, "month"), "待填写"),
            fin_money(b),
            fin_money(Some(e)),
            fin_money(left),
            fin_money(sv),
            cds(m, "note", "—")
        ]);
    }
    if rows.is_empty() {
        rows.push(row!["待填写", "—", "—", "—", "—", "预算未填时只统计实际支出，不假设额度"]);
    }
    out.push(md_table(&["月份", "月可用预算（¥）", "已支出（¥）", "剩余（¥）", "储蓄 / 备用金目标（¥）", "备注"], rows));
    out.push("\n".to_string());
    let mut rows: Vec<String> = arr(doc, "settlements").iter().map(|s| {
        row![cs(s, "month"), cs(s, "income"), cs(s, "expense"), cs(s, "balance"), cs(s, "topCategory"), cs(s, "nextSuggestion"), cs(s, "confirmed")]
    }).collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "—", "—", "—"]);
    }
    out.push(md_table(&["月份", "收入（¥）", "支出（¥）", "结余（¥）", "支出最多类别", "下月预算建议", "用户确认"], rows));
    out.push(format!("\n## 7. Agent 处理规则\n\n- 记账：追加一行；按周期与类别重算；同一类别达预算 {}% 提示一次，达 {}%/超支提示一次，不每笔重复；静默类别不提示。\n- 分摊与周期口径：分摊成本按每天金额 × 落在统计区间内的天数计；预算结余自动结转、透支自下期扣除。\n- 算术必须核对；无法确定的金额或类别标“待确认”，不估算；口述“约”的金额标注。\n- 不提供投资、借贷、分期建议；不评判消费；不因超支羞辱用户，只给一个可执行的下月调整选项。\n- 预算与财务底线（如“每月至少留 200 元应急”）可写入 `memory.md` 供灵感过滤；财务明细本身不进入 memory。\n", warn, over));
    out.join("\n")
}

fn gen_social(doc: &Value) -> String {
    let r = f(doc, "rhythm");
    let mut out: Vec<String> = vec![gen_note("04_生活 — 社交", "social")];
    out.push("\n> **怎么用**：可选记录，不必每次社交都写。重点是观察“什么让我充电、什么让我耗电”，而不是攒人脉。姓名可用代号/昵称。Agent 在用户提到社交、或周复盘可选回顾时读取；不主动催社交。\n\n## 1. 我的社交节奏\n".to_string());
    out.push(md_table(
        &["项目", "内容"],
        vec![
            row!["我对社交能量的观察", cs(r, "energy")],
            row!["想维持的关系或活动", cs(r, "maintain")],
            row!["目前不太想参加的", cs(r, "avoid")],
            row!["社交边界 / 不希望被建议的", cs(r, "boundary")],
        ],
    ));
    out.push("\n## 2. 社交记录\n".to_string());
    let mut rows: Vec<String> = arr(doc, "logs")
        .iter()
        .map(|l| row![cs(l, "date"), cs(l, "who"), cs(l, "scene"), cs(l, "initiative"), cs(l, "energy"), cds(l, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "暂无", "—", "—", "—", "—"]);
    }
    out.push(md_table(&["日期", "对象 / 群体（可用代号）", "场景", "主动 / 被动", "能量变化", "备注"], rows));
    out.push("\n能量变化可写：`充电 / 中性 / 耗电`，或简单记 `+ / 0 / -`。只记录用户愿意说的内容，不追问细节。\n".to_string());
    out.push("\n## 3. 想联系的人（可选）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "contacts")
        .iter()
        .map(|c| row![cs(c, "who"), cs(c, "lastContact"), cs(c, "activity"), cs(c, "nextStep"), cs(c, "status")])
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "—"]);
    }
    out.push(md_table(&["对象 / 群体", "上次联系", "想一起做的事", "下一步（何时 / 怎么联系）", "状态"], rows));
    out.push("\n> 只有用户明确写了“下一步”且愿意被提醒时，Agent 才把这件事放进可选日程；不自动催促联系，不擅自代发消息。\n\n## 4. Agent 处理规则\n\n- 用户提到社交事件：只记事实、感受与能量变化，不评价对方，不站队，不把社交细节写进周复盘（除非用户同意或只写“本周社交负荷”这类概括）。\n- 社交建议只在用户主动问“怎么拒绝/怎么开口/周末和谁出去”时给，最多 1-2 个具体做法，不施加“应该多社交”的压力。\n- 独处是合法选择；不把“朋友少/没参加活动”当问题。涉及冲突、霸凌、安全风险时，优先倾听并建议寻求可信任的师长或学校支持，不擅自介入。\n- 不记录他人的敏感隐私；不替用户联系任何人。\n".to_string());
    out.join("\n")
}

fn gen_chores(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("04_生活 — 家务", "chores")];
    out.push("\n> **怎么用**：先填“频率”和“上次完成”，Agent 才能算下次到期；频率空着时不会自动排入日程。Agent 在 R1/R3 检查到期、用户说“做完了”时更新。\n\n## 1. 周期家务\n".to_string());
    let mut rows: Vec<String> = arr(doc, "recurring")
        .iter()
        .map(|c| {
            row![
                cs(c, "id"),
                cs(c, "name"),
                cs(c, "frequency"),
                cs(c, "estimate"),
                cs(c, "lastDone"),
                cs(c, "nextDue"),
                cds(c, "status", "—"),
                cds(c, "note", "—")
            ]
        })
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "暂无", "—", "—", "—", "—", "—", "—"]);
    }
    out.push(md_table(&["ID", "事项", "频率", "预计用时", "上次完成", "下次到期", "状态", "备注"], rows));
    out.push("\n## 2. 一次性 / 本周家务\n".to_string());
    let mut rows: Vec<String> = arr(doc, "oneoffs")
        .iter()
        .map(|c| row![cs(c, "id"), cs(c, "name"), cs(c, "due"), cs(c, "estimate"), cs(c, "status"), cds(c, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "—", "暂无"]);
    }
    out.push(md_table(&["ID", "事项", "截止", "预计用时", "状态", "备注"], rows));
    out.push("\n## 3. 每周汇总（Agent 在 R4 生成）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "weekly")
        .iter()
        .map(|w| row![cs(w, "week"), cs(w, "done"), cs(w, "overdue"), cds(w, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "暂无数据"]);
    }
    out.push(md_table(&["周起始（周一）", "完成项数", "顺延 / 逾期", "备注"], rows));
    out.push("\n## 4. Agent 处理规则\n\n- “做完了某个家务” → 更新上次完成、按频率推下次到期（频率未填则只记录完成，不推算）。\n- 到期日当天在简报提醒一次；逾期并入次日简报，不连发；5-15 分钟能做完的可建议放入“碎片时间/睡前收尾前”，但不挤占睡眠。\n- 用户不想被提醒某个家务 → 该项频率改“暂停/不提醒”，不催促、不说教。\n- 涉及宿舍公共家务：只做个人可控制的部分，不替用户协调室友；建议用“值日表/一句协商”这类通用方法，最多一条。\n".to_string());
    out.join("\n")
}

fn gen_mood(doc: &Value) -> String {
    let mut out: Vec<String> = vec![gen_note("04_生活 — 情绪", "mood")];
    out.push("\n> **重要说明**：这里是自我觉察的记录本，**不是心理诊断或治疗**。如情绪持续困扰、明显影响吃饭/睡眠/学习，或出现伤害自己的想法，请联系你信任的人、学校心理中心或当地专业机构；紧急情况请直接联系当地急救/危机干预资源。\n>\n> **怎么用**：不用每天写，想记时记；情绪没有好坏。Agent 在用户主动谈起情绪、给恢复类灵感、周复盘做概括时读取；不主动翻看，不在其他领域引用。\n\n## 1. 情绪打卡\n".to_string());
    let mut rows: Vec<String> = arr(doc, "checkins")
        .iter()
        .map(|c| row![cs(c, "date"), cs(c, "emotion"), cs(c, "intensity"), cs(c, "energy"), cs(c, "trigger"), cs(c, "need"), cs(c, "action")])
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "暂无", "—", "—", "—", "—", "—"]);
    }
    out.push(md_table(&["日期", "情绪词", "强度（1-5）", "精力（1-5）", "触发 / 事件", "我需要的", "小行动 / 下一步"], rows));
    out.push("\n情绪词示例（通用）：平静、开心、有动力、焦虑、烦躁、低落、疲惫、孤单、充实、麻木。强度 1=很轻，5=很强。\n".to_string());
    out.push("\n## 2. 对我有效的恢复方式\n".to_string());
    let mut rows: Vec<String> = arr(doc, "recovery")
        .iter()
        .map(|r| row![cs(r, "method"), cs(r, "minutes"), cs(r, "state"), cs(r, "effective"), cds(r, "note", "—")])
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "待填写（如 散步、洗澡、听歌、整理桌面一角、给朋友发消息、早睡）"]);
    }
    out.push(md_table(&["方式", "大约耗时", "适合什么状态", "试过有效吗", "备注"], rows));
    out.push("\n## 3. 支持偏好（告诉 Agent 怎么陪你）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "support")
        .iter()
        .map(|s| row![cs(s, "scene"), cs(s, "want"), cs(s, "dontWant")])
        .collect();
    if rows.is_empty() {
        rows.push(row!["情绪低落 / 压力大", "待填写", "待填写"]);
    }
    out.push(md_table(&["场景", "我希望", "我不希望"], rows));
    out.push("\n## 4. 每周情绪汇总（Agent 在 R4 生成，仅写概括）\n".to_string());
    let mut rows: Vec<String> = arr(doc, "weekly")
        .iter()
        .map(|w| {
            row![
                cs(w, "week"),
                cs(w, "days"),
                cs(w, "mainEmotion"),
                cs(w, "avgEnergy"),
                cs(w, "triggers"),
                cs(w, "support"),
                cds(w, "note", "—")
            ]
        })
        .collect();
    if rows.is_empty() {
        rows.push(row!["—", "—", "—", "—", "—", "—", "暂无数据"]);
    }
    out.push(md_table(&["周起始（周一）", "记录天数", "主要情绪", "平均精力（1-5）", "常见触发（概括）", "有效的支持", "备注"], rows));
    out.push("\n## 5. Agent 处理规则\n\n- 用户表达情绪时：先复述感受、确认需求（“想让我听一听，还是一起想个小办法？”），不急着解决，不评判，不说“别想太多”。\n- 情绪差/强度 ≥4 或连续 3 天低落：先关心当下安全与基本需要（吃饭、喝水、休息），可建议联系可信任的人或学校心理中心；**不诊断、不擅自联系任何人、不把内容告诉第三方**。\n- 出现自伤/伤人表达：优先确认当下安全，鼓励立即联系身边可信任的人与当地紧急资源，不用“明天再说”敷衍。\n- 周复盘只写概括（如“本周后半段精力偏低，社交后耗电”），不逐条复述隐私细节；用户不愿写入复盘时尊重。\n".to_string());
    out.join("\n")
}

// --------------------------------------------------------------------------
// 动态域生成器（按日期 / 月份分文件）
// --------------------------------------------------------------------------
fn gen_daily_files(doc: &Value) -> Vec<(String, String)> {
    let mut days: Vec<&Value> = arr(doc, "days").iter().collect();
    days.sort_by(|a, b| py_str(f(a, "date")).cmp(&py_str(f(b, "date"))));

    let mut groups: Vec<(String, Vec<&Value>)> = Vec::new();
    for d in days {
        let date = py_str(f(d, "date"));
        let mut month: String = date.chars().take(7).collect();
        if month.is_empty() {
            month = "未分月".to_string();
        }
        match groups.iter_mut().find(|(m, _)| *m == month) {
            Some((_, v)) => v.push(d),
            None => groups.push((month, vec![d])),
        }
    }

    let mut files: Vec<(String, String)> = Vec::new();
    for (month, days) in groups {
        let mut out: Vec<String> = vec![gen_note(&format!("{} 每日记录", month), "daily")];
        for d in days {
            let title = format!("## {} {}", fs(d, "date"), fds(d, "weekday", "")).trim_end().to_string();
            out.push(format!("\n{}\n", title));
            out.push(format!("> 状态：{} ｜ 今日关键词：{}\n", fds(d, "status", "进行中"), fds(d, "keyword", "待填写")));
            out.push("\n### 今日三件事\n".to_string());
            for (i, t) in arr(d, "top3").iter().enumerate() {
                let mut extra = String::new();
                if truthy(f(t, "estimate")) {
                    extra.push_str(&format!("｜预计 {}", fs(t, "estimate")));
                }
                if truthy(f(t, "source")) {
                    extra.push_str(&format!("｜来源：{}", fs(t, "source")));
                }
                out.push(format!(
                    "- [{}] {}. {}{}",
                    if truthy(f(t, "done")) { "x" } else { " " },
                    i + 1,
                    fs(t, "text"),
                    extra
                ));
            }
            out.push("\n### 时间块与实际\n".to_string());
            let mut rows: Vec<String> = arr(d, "blocks")
                .iter()
                .map(|b| row![cs(b, "time"), cs(b, "plan"), cds(b, "actual", "—"), cds(b, "note", "—")])
                .collect();
            if rows.is_empty() {
                rows.push(row!["—", "暂无", "—", "—"]);
            }
            out.push(md_table(&["时间", "计划", "实际", "备注"], rows));
            out.push("\n### 生活摘要（明细在对应领域文件，这里只写摘要）\n".to_string());
            let summary = f(d, "summary");
            let labels = [
                ("sleep", "睡眠"),
                ("energy", "精力（1-5）｜情绪"),
                ("exercise", "运动"),
                ("diet", "饮食"),
                ("expense", "支出"),
                ("chores", "家务"),
                ("social", "社交"),
            ];
            for (key, label) in labels.iter() {
                if *key == "energy" {
                    out.push(format!(
                        "- 精力（1-5）：{} ｜ 情绪：{}",
                        fds(summary, "energy", "未记录"),
                        fds(summary, "mood", "未记录")
                    ));
                } else {
                    out.push(format!("- {}：{}", label, fds(summary, key, "未记录")));
                }
            }
            out.push("\n### 收尾（3 分钟）\n".to_string());
            let closing = f(d, "closing");
            let closing_labels = [
                ("done", "今天完成了"),
                ("blocked", "卡在哪 / 原因"),
                ("tomorrow", "明天最重要的一件事"),
                ("feedback", "想对 Agent 说 / 需要调整"),
            ];
            for (key, label) in closing_labels.iter() {
                out.push(format!("- {}：{}", label, fds(closing, key, "")));
            }
        }
        files.push((format!("05_复盘/每日记录/{}.md", month), out.join("\n") + "\n"));
    }
    files
}

fn gen_weekly_files(doc: &Value) -> Vec<(String, String)> {
    let mut files: Vec<(String, String)> = Vec::new();
    for w in arr(doc, "items") {
        let key: String = py_str(f(w, "weekStart")).chars().take(10).collect();
        if key.is_empty() {
            continue;
        }
        let mut out: Vec<String> = vec![gen_note(&format!("周复盘 · {}", key), "weekly")];
        out.push(format!("\n# 周复盘 · {} 至 {}\n", fs(w, "weekStart"), fs(w, "weekEnd")));
        out.push(format!(
            "> 状态：{} ｜ 数据完整度：{} ｜ 生成日期：{}\n>\n> 本周一句话：{}\n",
            fds(w, "status", "Agent 草稿"),
            fds(w, "completeness", "无数据"),
            fs(w, "generatedAt"),
            fs(w, "oneLine")
        ));
        out.push("\n## 1. 目标进度\n".to_string());
        let goals: Vec<String> = arr(w, "goals")
            .iter()
            .map(|g| row![cs(g, "id"), cs(g, "title"), cs(g, "progress"), cs(g, "status"), cs(g, "next")])
            .collect();
        let goals = if goals.is_empty() { vec![row!["—", "—", "—", "—", "—"]] } else { goals };
        out.push(md_table(&["ID", "目标", "本周推进 / 证据", "状态", "下周最小一步"], goals));
        out.push("\n## 2. 数据盘点\n".to_string());
        let metrics: Vec<String> = arr(w, "metrics")
            .iter()
            .map(|m| row![cs(m, "dimension"), cs(m, "value"), cs(m, "compare"), cs(m, "note")])
            .collect();
        let metrics = if metrics.is_empty() { vec![row!["—", "—", "—", "—"]] } else { metrics };
        out.push(md_table(&["维度", "本周数据", "与上周 / 目标相比", "备注"], metrics));
        out.push("\n## 3. Keep（本周做对了什么，≤3 条）\n".to_string());
        let keeps = arr(w, "keep");
        if keeps.is_empty() {
            out.push("-".to_string());
        } else {
            for k in keeps {
                out.push(format!("- {}", fs(k, "text")));
            }
        }
        out.push("\n## 4. Problem（本周关键卡点，1-2 个）\n".to_string());
        let problems = arr(w, "problems");
        if problems.is_empty() {
            out.push("- 无".to_string());
        } else {
            for p in problems {
                out.push(format!("- 事实（引用记录）：{}\n- 可能原因（推测，待验证）：{}", fs(p, "fact"), fs(p, "guess")));
            }
        }
        out.push("\n## 5. Try（下周 1-3 个实验）\n".to_string());
        let tries: Vec<String> = arr(w, "tries")
            .iter()
            .enumerate()
            .map(|(i, t)| row![(i + 1).to_string(), cs(t, "how"), cs(t, "success"), cs(t, "goal")])
            .collect();
        let tries = if tries.is_empty() { vec![row!["—", "—", "—", "—"]] } else { tries };
        out.push(md_table(&["实验", "怎么做（何时 / 何地 / 第一步）", "怎么算成功", "关联目标"], tries));
        out.push("\n## 6. 下周草案\n".to_string());
        let dr = f(w, "draft");
        for (k, label) in [
            ("fixed", "固定事项（课程 / 考试 / 约定）"),
            ("top3", "三件大事"),
            ("due", "截止雷达（D-7 内）"),
            ("buffer", "预留缓冲 / 休息"),
        ] {
            out.push(format!("- {}：{}", label, fds(dr, k, "待填写")));
        }
        out.push("\n## 7. 待沉淀（按 Agent.md 第 9 节判定）\n".to_string());
        let di = f(w, "distill");
        for (k, label) in [
            ("memory", "memory.md 候选"),
            ("agent", "Agent.md 候选（需确认）"),
            ("skill", "Skill.md 候选（需确认）"),
            ("logged", "变更日志是否已记录"),
        ] {
            out.push(format!("- {}：{}", label, fds(di, k, "待填写")));
        }
        out.push("\n## 8. 用户确认\n".to_string());
        let cf = f(w, "confirm");
        out.push(format!("- [{}] 已确认本复盘", if truthy(f(cf, "done")) { "x" } else { " " }));
        out.push(format!("- 调整意见：{}", fds(cf, "feedback", "待填写")));
        out.push(format!(
            "- 确认后动作：{}",
            fds(cf, "actions", "更新目标进度；目标/规则变更需再次确认并记日志。")
        ));
        files.push((format!("05_复盘/周复盘/{}.md", key), out.join("\n") + "\n"));
    }
    files
}

fn gen_monthly_files(doc: &Value) -> Vec<(String, String)> {
    let mut files: Vec<(String, String)> = Vec::new();
    for m in arr(doc, "items") {
        let key: String = py_str(f(m, "month")).chars().take(7).collect();
        if key.is_empty() {
            continue;
        }
        let mut out: Vec<String> = vec![gen_note(&format!("月复盘 · {}", key), "monthly")];
        out.push(format!("\n# 月复盘 · {}\n", key));
        out.push(format!(
            "> 状态：{} ｜ 生成日期：{} ｜ 数据完整度：{}\n>\n> 本月一句话：{}\n",
            fds(m, "status", "Agent 草稿"),
            fs(m, "generatedAt"),
            fds(m, "completeness", "无数据"),
            fs(m, "oneLine")
        ));
        out.push("\n## 1. 目标进度与调整\n".to_string());
        let goals: Vec<String> = arr(m, "goals")
            .iter()
            .map(|g| row![cs(g, "id"), cs(g, "start"), cs(g, "evidence"), cs(g, "status"), cs(g, "adjust")])
            .collect();
        let goals = if goals.is_empty() { vec![row!["—", "—", "—", "—", "—"]] } else { goals };
        out.push(md_table(&["ID", "月初目标 / 里程碑", "月末证据", "进度 / 状态", "下月调整建议（需确认）"], goals));
        out.push("\n## 2. 数据总览\n".to_string());
        let metrics: Vec<String> = arr(m, "metrics")
            .iter()
            .map(|r| row![cs(r, "dimension"), cs(r, "value"), cs(r, "note")])
            .collect();
        let metrics = if metrics.is_empty() { vec![row!["—", "—", "—"]] } else { metrics };
        out.push(md_table(&["维度", "本月数据", "备注"], metrics));
        out.push("\n## 3. Keep（本月做对了什么，≤3 条）\n".to_string());
        let keeps = arr(m, "keep");
        if keeps.is_empty() {
            out.push("-".to_string());
        } else {
            for k in keeps {
                out.push(format!("- {}", fs(k, "text")));
            }
        }
        out.push("\n## 4. Problem（本月主要卡点，1-2 个）\n".to_string());
        let problems = arr(m, "problems");
        if problems.is_empty() {
            out.push("- 无".to_string());
        } else {
            for p in problems {
                out.push(format!("- 事实：{}\n- 推测 / 可能原因：{}", fs(p, "fact"), fs(p, "guess")));
            }
        }
        out.push("\n## 5. 下月重点与实验（Try，≤3 条）\n".to_string());
        let tries: Vec<String> = arr(m, "tries")
            .iter()
            .enumerate()
            .map(|(i, t)| row![(i + 1).to_string(), cs(t, "firstStep"), cs(t, "success"), cs(t, "goal")])
            .collect();
        let tries = if tries.is_empty() { vec![row!["—", "—", "—", "—"]] } else { tries };
        out.push(md_table(&["重点 / 实验", "最小第一步", "怎么算成功", "关联目标"], tries));
        out.push("\n## 6. 下月预算草案（需用户确认）\n".to_string());
        let budget: Vec<String> = arr(m, "budget")
            .iter()
            .map(|b| row![cs(b, "category"), cs(b, "current"), cs(b, "actual"), cs(b, "suggest"), cs(b, "reason")])
            .collect();
        let budget = if budget.is_empty() { vec![row!["—", "—", "—", "—", "—"]] } else { budget };
        out.push(md_table(&["类别", "本月预算", "本月实际", "下月建议", "理由"], budget));
        out.push("\n## 7. 系统维护（工作流本身）\n".to_string());
        let sy = f(m, "system");
        for (k, label) in [
            ("unused", "哪些文件 / 字段一直没填"),
            ("friction", "哪些规则不好用"),
            ("proposal", "建议修改"),
            ("logged", "已登记变更日志"),
        ] {
            out.push(format!("- {}：{}", label, fds(sy, k, "待填写")));
        }
        out.push("\n## 8. 用户确认\n".to_string());
        let cf = f(m, "confirm");
        out.push(format!("- [{}] 已确认本复盘", if truthy(f(cf, "done")) { "x" } else { " " }));
        out.push(format!("- 目标调整（逐条确认）：{}", fds(cf, "goals", "待填写")));
        out.push(format!("- 下月预算（确认）：{}", fds(cf, "budget", "待填写")));
        out.push(format!("- 系统改进（确认后执行并记日志）：{}", fds(cf, "system", "待填写")));
        files.push((format!("05_复盘/月复盘/{}.md", key), out.join("\n") + "\n"));
    }
    files
}

pub fn generate_single(domain: &str, doc: &Value) -> String {
    match domain {
        "inbox" => gen_inbox(doc),
        "schedule" => gen_schedule(doc),
        "homework" => gen_homework(doc),
        "exams" => gen_exams(doc),
        "review" => gen_review(doc),
        "goals" => gen_goals(doc),
        "progress" => gen_progress(doc),
        "reading" => gen_reading(doc),
        "ideas" => gen_ideas(doc),
        "sleep" => gen_sleep(doc),
        "exercise" => gen_exercise(doc),
        "diet" => gen_diet(doc),
        "finance" => gen_finance(doc),
        "social" => gen_social(doc),
        "chores" => gen_chores(doc),
        "mood" => gen_mood(doc),
        _ => String::new(),
    }
}

pub fn generate_dynamic(domain: &str, doc: &Value) -> Vec<(String, String)> {
    match domain {
        "daily" => gen_daily_files(doc),
        "weekly" => gen_weekly_files(doc),
        "monthly" => gen_monthly_files(doc),
        _ => Vec::new(),
    }
}
