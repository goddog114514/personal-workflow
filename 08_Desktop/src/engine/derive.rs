//! data.js 与 agent-context.json 的派生计算（与 server.py 对齐）。

use super::{arr, f, now_str, obj, py_str, truthy, DOMAIN_ORDER, NULL};
use chrono::{Datelike, Duration, Local, NaiveDate, Weekday};
use serde_json::{Map, Value};

fn s<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(|x| x.as_str()).unwrap_or("")
}

pub fn parse_date(v: &Value) -> Option<NaiveDate> {
    let raw = match v {
        Value::String(x) => x.clone(),
        other => py_str(other),
    };
    let t: String = raw.trim().chars().take(10).collect();
    NaiveDate::parse_from_str(&t, "%Y-%m-%d").ok()
}

pub fn exam_dday(v: &Value, base: NaiveDate) -> Option<i64> {
    parse_date(v).map(|d| (d - base).num_days())
}

/* ---------------- 实时日期派生（不再依赖 meta.json 里可能过期的 date/today） ---------------- */
pub struct TodayInfo {
    pub date: NaiveDate,
    pub weekday: &'static str,
    pub day_state: String,
    pub keyword: String,
    pub status: String,
    pub top3: Value,
    pub blocks: Value,
    pub note: String,
}

pub fn cn_weekday(d: NaiveDate) -> &'static str {
    match d.weekday() {
        Weekday::Mon => "周一",
        Weekday::Tue => "周二",
        Weekday::Wed => "周三",
        Weekday::Thu => "周四",
        Weekday::Fri => "周五",
        Weekday::Sat => "周六",
        Weekday::Sun => "周日",
    }
}

fn str_value(v: &Value, key: &str) -> Value {
    Value::String(s(v, key).to_string())
}

/// 以真实系统日期为准：优先匹配 daily.days 中当天的日卡；否则仅当 meta.date 恰好是今天时才回退到 meta.today。
pub fn effective_today(meta: &Value, docs: &Map<String, Value>) -> TodayInfo {
    let date = Local::now().date_naive();
    let ds = date.format("%Y-%m-%d").to_string();
    let wd = cn_weekday(date);
    let daily_doc = docs.get("daily").unwrap_or(&NULL);
    if let Some(day) = arr(daily_doc, "days").iter().find(|d| s(d, "date") == ds) {
        let blocks: Vec<Value> = arr(day, "blocks")
            .iter()
            .map(|b| {
                obj(vec![
                    ("time", str_value(b, "time")),
                    ("title", str_value(b, "plan")),
                    ("note", str_value(b, "note")),
                    ("actual", str_value(b, "actual")),
                ])
            })
            .collect();
        let st = s(day, "status");
        return TodayInfo {
            date,
            weekday: wd,
            day_state: if st.is_empty() { "进行中".into() } else { st.to_string() },
            keyword: s(day, "keyword").to_string(),
            status: if st.is_empty() { "已排程".into() } else { st.to_string() },
            top3: f(day, "top3").clone(),
            blocks: Value::Array(blocks),
            note: String::new(),
        };
    }
    if s(meta, "date") == ds {
        let t = f(meta, "today");
        let st = s(t, "status");
        return TodayInfo {
            date,
            weekday: wd,
            day_state: s(meta, "dayState").to_string(),
            keyword: s(meta, "keyword").to_string(),
            status: if st.is_empty() { "待规划".into() } else { st.to_string() },
            top3: f(t, "top3").clone(),
            blocks: f(t, "blocks").clone(),
            note: s(t, "note").to_string(),
        };
    }
    TodayInfo {
        date,
        weekday: wd,
        day_state: "待规划".into(),
        keyword: String::new(),
        status: "待规划".into(),
        top3: Value::Array(vec![]),
        blocks: Value::Array(vec![]),
        note: "今日日卡尚未生成".into(),
    }
}

fn get_doc<'a>(docs: &'a Map<String, Value>, name: &str) -> &'a Value {
    docs.get(name).unwrap_or(&NULL)
}

fn not_in(status: &str, list: &[&str]) -> bool {
    !list.contains(&status)
}

fn due_item(level: &str, label: &str, text: String) -> Value {
    obj(vec![
        ("level", Value::String(level.to_string())),
        ("label", Value::String(label.to_string())),
        ("text", Value::String(text)),
    ])
}

pub fn build_due(docs: &Map<String, Value>, base_date: NaiveDate) -> Value {
    let mut due: Vec<Value> = Vec::new();

    // 考试
    let exams_doc = docs.get("exams").unwrap_or(&NULL);
    let mut exams: Vec<&Value> = arr(exams_doc, "items").iter().collect();
    exams.sort_by(|a, b| py_str(f(a, "date")).cmp(&py_str(f(b, "date"))));
    let mut first: Option<(i64, &Value)> = None;
    for e in &exams {
        if let Some(d) = exam_dday(f(e, "date"), base_date) {
            if d >= 0 {
                first = Some((d, e));
                break;
            }
        }
    }
    if let Some((d, e)) = first {
        let level = if d <= 3 { "high" } else if d <= 14 { "mid" } else { "low" };
        let d14 = parse_date(f(e, "date"))
            .map(|dt| (dt - Duration::days(14)).format("%m-%d").to_string())
            .unwrap_or_default();
        due.push(due_item(
            level,
            "考试",
            format!(
                "{} {} · {} {} {}（D-{}；{} 进入 D-14）",
                s(e, "id"),
                s(e, "course"),
                s(e, "date"),
                s(e, "start"),
                s(e, "location"),
                d,
                d14
            ),
        ));
    }

    // 作业：未完成任务，按截止日可解析时取 7 天内
    let hw_doc = docs.get("homework").unwrap_or(&NULL);
    let active: Vec<&Value> = arr(hw_doc, "items")
        .iter()
        .filter(|t| not_in(s(t, "status"), &["已完成", "已取消"]))
        .collect();
    let mut hw_lines: Vec<Value> = Vec::new();
    for t in &active {
        let d = if truthy(f(t, "due")) { exam_dday(f(t, "due"), base_date) } else { None };
        if let Some(d) = d {
            if d <= 7 {
                let level = if d <= 1 { "high" } else if d <= 3 { "mid" } else { "low" };
                hw_lines.push(due_item(
                    level,
                    "作业",
                    format!("{} {} · {}（{}，D-{}）", s(t, "id"), s(t, "course"), s(t, "task"), py_str(f(t, "due")), d),
                ));
            }
        }
    }
    for line in hw_lines.iter().take(3) {
        due.push(line.clone());
    }
    if hw_lines.is_empty() {
        let text = if active.is_empty() { "暂无作业条目" } else { "近期没有 7 天内截止的作业" };
        due.push(due_item("none", "作业", text.to_string()));
    }

    // 收件箱
    let inbox_doc = docs.get("inbox").unwrap_or(&NULL);
    let pending = arr(inbox_doc, "items").len();
    if pending > 0 {
        due.push(due_item("mid", "收件箱", format!("{} 条待分拣", pending)));
    }

    // 家务
    let chores_doc = docs.get("chores").unwrap_or(&NULL);
    let mut due_chores: Vec<Value> = Vec::new();
    for c in arr(chores_doc, "recurring") {
        let d = exam_dday(f(c, "nextDue"), base_date);
        if let Some(d) = d {
            if d <= 7 && not_in(s(c, "status"), &["暂停", "不提醒", "已完成"]) {
                let level = if d <= 0 { "high" } else if d <= 3 { "mid" } else { "low" };
                let suffix = if d == 0 {
                    "今天到期".to_string()
                } else if d < 0 {
                    format!("已逾期 {} 天", -d)
                } else {
                    format!("D-{}", d)
                };
                due_chores.push(due_item(
                    level,
                    "家务",
                    format!("{} · 下次到期 {}（{}）", s(c, "name"), py_str(f(c, "nextDue")), suffix),
                ));
            }
        }
    }
    for c in due_chores.iter().take(2) {
        due.push(c.clone());
    }
    if due_chores.is_empty() {
        due.push(due_item("none", "家务", "频率未设置，不会自动排程".to_string()));
    }

    Value::Array(due)
}

pub fn domain_meta(domain: &str, docs: &Map<String, Value>, base_date: NaiveDate) -> String {
    let d = docs.get(domain).unwrap_or(&NULL);
    match domain {
        "inbox" => format!("待分拣 {}", arr(d, "items").len()),
        "schedule" => format!("{} 条 · {} 条备注课程", arr(d, "courses").len(), arr(d, "noteCourses").len()),
        "homework" => {
            let active = arr(d, "items").iter().filter(|t| not_in(s(t, "status"), &["已完成", "已取消"])).count();
            format!("{} 项", active)
        }
        "exams" => {
            let mut ups: Vec<i64> = arr(d, "items")
                .iter()
                .filter_map(|e| exam_dday(f(e, "date"), base_date))
                .filter(|x| *x >= 0)
                .collect();
            ups.sort();
            if let Some(first) = ups.first() {
                format!("{} 场 · 最近 D-{}", arr(d, "items").len(), first)
            } else {
                format!("{} 场", arr(d, "items").len())
            }
        }
        "review" => {
            let waiting = arr(d, "items").iter().filter(|r| s(r, "status") == "待启动").count();
            if waiting > 0 {
                format!("{} 项 · 待启动 {}", arr(d, "items").len(), waiting)
            } else {
                format!("{} 项", arr(d, "items").len())
            }
        }
        "goals" => {
            let filled = arr(d, "core")
                .iter()
                .filter(|g| !s(g, "title").trim().is_empty())
                .count();
            if filled == 0 {
                "待填写".to_string()
            } else {
                format!("{} / 3 核心已填", filled)
            }
        }
        "progress" => {
            let board = arr(d, "board");
            let filled = board
                .iter()
                .filter(|b| {
                    !s(b, "evidence").trim().is_empty()
                        || !(f(b, "percent").is_null() || matches!(f(b, "percent"), Value::String(x) if x.is_empty()))
                })
                .count();
            if filled == 0 {
                "待更新".to_string()
            } else {
                format!("已更新 {} / {}", filled, board.len())
            }
        }
        "reading" => format!("{} 本", arr(d, "books").len()),
        "ideas" => format!("{} 条", arr(d, "items").len()),
        "sleep" => {
            let times: Vec<&str> = arr(f(d, "target"), "wakeScenarios").iter().map(|x| s(x, "time")).collect();
            format!("起床 {}", times.join(" / "))
        }
        "exercise" => format!("{} 条", arr(d, "logs").len()),
        "diet" => format!("{} 条", arr(d, "logs").len()),
        "finance" => {
            let set_budget = |list: &[Value]| list.iter().any(|x| !(f(x, "budget").is_null() || matches!(f(x, "budget"), Value::String(y) if y.is_empty())));
            let budget_set = set_budget(arr(d, "monthly")) || set_budget(arr(d, "categories"));
            format!(
                "{} 笔 · {}",
                arr(d, "transactions").len(),
                if budget_set { "预算已设" } else { "未设预算" }
            )
        }
        "social" => format!("{} 条", arr(d, "logs").len()),
        "chores" => {
            let due = arr(d, "recurring").iter().filter(|c| truthy(f(c, "nextDue"))).count();
            format!("{} 项 · 已排期 {}", arr(d, "recurring").len(), due)
        }
        "mood" => format!("{} 次打卡", arr(d, "checkins").len()),
        "daily" => format!("{} 天", arr(d, "days").len()),
        "weekly" => format!("{} 份", arr(d, "items").len()),
        "monthly" => format!("{} 份", arr(d, "items").len()),
        _ => String::new(),
    }
}

pub fn build_data_js(meta: &Value, docs: &Map<String, Value>) -> String {
    let base_date = Local::now().date_naive();
    let ti = effective_today(meta, docs);

    // domains
    let mut domains_out: Vec<Value> = Vec::new();
    for item in arr(meta, "domainCatalog") {
        let id = s(item, "id");
        let mut row = Map::new();
        row.insert("group".into(), f(item, "group").clone());
        row.insert("char".into(), f(item, "char").clone());
        row.insert("title".into(), f(item, "title").clone());
        row.insert("desc".into(), f(item, "desc").clone());
        row.insert("href".into(), f(item, "href").clone());
        row.insert("tone".into(), f(item, "tone").clone());
        row.insert("id".into(), f(item, "id").clone());
        let meta_val = if s(item, "kind") == "page" {
            Value::String(domain_meta(id, docs, base_date))
        } else {
            item.get("meta").cloned().unwrap_or(Value::String(String::new()))
        };
        row.insert("meta".into(), meta_val);
        domains_out.push(Value::Object(row));
    }

    // 最近考试
    let mut upcoming: Vec<(i64, &Value)> = arr(docs.get("exams").unwrap_or(&NULL), "items")
        .iter()
        .filter_map(|e| exam_dday(f(e, "date"), base_date).filter(|d| *d >= 0).map(|d| (d, e)))
        .collect();
    upcoming.sort_by_key(|x| x.0);

    let next_exam_stat = match upcoming.first() {
        Some((d, e)) => obj(vec![
            ("label", Value::String("最近考试".into())),
            ("value", Value::String(format!("D-{}", d))),
            (
                "sub",
                Value::String(format!(
                    "{} {} {} {}",
                    s(e, "date"),
                    s(e, "course"),
                    s(e, "start"),
                    s(e, "location")
                )),
            ),
        ]),
        None => obj(vec![
            ("label", Value::String("最近考试".into())),
            ("value", Value::String("暂无".into())),
            ("sub", Value::String("暂无未来考试".into())),
        ]),
    };

    let empty_map = Map::new();
    let rem_cfg: &Map<String, Value> = match meta.get("reminderConfig") {
        Some(v) if truthy(v) => match v.as_object() {
            Some(m) => m,
            None => &empty_map,
        },
        _ => &empty_map,
    };
    let rem_on = truthy(f(meta, "reminderEnabled"));
    let rem_sub = if rem_on && !rem_cfg.is_empty() {
        let interval = rem_cfg.get("intervalHours").cloned().unwrap_or(Value::Number(6.into()));
        let items = [
            rem_cfg.get("channel").map(|v| py_str(v)).unwrap_or_default(),
            format!("每 {} 小时", py_str(&interval)),
            rem_cfg.get("timezone").map(|v| py_str(v)).unwrap_or_default(),
        ];
        items.iter().filter(|x| !x.is_empty()).cloned().collect::<Vec<_>>().join(" · ")
    } else if !rem_on {
        "未启用定时任务".to_string()
    } else {
        "已启用".to_string()
    };

    let baseline = f(meta, "baseline");
    let goals_on = truthy(f(baseline, "goals"));
    let baseline_count = ["schedule", "sleep", "goals"]
        .iter()
        .filter(|k| truthy(f(baseline, k)))
        .count();

    let stats = Value::Array(vec![
        obj(vec![
            ("label", Value::String("今日三件事".into())),
            ("value", Value::String(ti.status.clone())),
            (
                "sub",
                Value::String(
                    if !goals_on { "课表与作息已入，等学期目标" } else { "课表、作息、目标已入" }.to_string(),
                ),
            ),
        ]),
        next_exam_stat,
        obj(vec![
            ("label", Value::String("定时提醒".into())),
            ("value", Value::String(if rem_on { "已启用" } else { "未启用" }.into())),
            ("sub", Value::String(rem_sub)),
        ]),
        obj(vec![
            ("label", Value::String("最小基线".into())),
            ("value", Value::String(format!("{} / 3", baseline_count))),
            (
                "sub",
                Value::String(
                    if !goals_on { "课表 · 作息 已填；目标待填" } else { "课表 · 作息 · 目标 已填" }.to_string(),
                ),
            ),
        ]),
    ]);

    let today_out = obj(vec![
        ("status", Value::String(ti.status.clone())),
        ("top3", ti.top3.clone()),
        ("blocks", ti.blocks.clone()),
        ("due", build_due(docs, base_date)),
        ("note", Value::String(ti.note.clone())),
    ]);

    let get_or = |k: &str, default: &str| -> Value {
        match meta.get(k) {
            Some(v) => v.clone(),
            None => Value::String(default.to_string()),
        }
    };

    let data = obj(vec![
        (
            "meta",
            obj(vec![
                ("version", get_or("version", "v0.1.0")),
                ("generatedAt", Value::String(now_str())),
                ("date", Value::String(ti.date.format("%Y-%m-%d").to_string())),
                ("weekday", Value::String(ti.weekday.to_string())),
                ("dayState", Value::String(ti.day_state.clone())),
                ("keyword", Value::String(ti.keyword.clone())),
                ("reminderEnabled", Value::Bool(rem_on)),
                ("designReference", get_or("designReference", "")),
            ]),
        ),
        ("source", Value::String("07_WebUI/store/*.json".into())),
        ("hero", meta.get("hero").cloned().unwrap_or(Value::Object(Map::new()))),
        ("onboarding", meta.get("onboarding").cloned().unwrap_or(Value::Array(vec![]))),
        ("stats", stats),
        ("today", today_out),
        ("domains", Value::Array(domains_out)),
        ("reminders", meta.get("reminders").cloned().unwrap_or(Value::Array(vec![]))),
        ("prompts", meta.get("prompts").cloned().unwrap_or(Value::Array(vec![]))),
        ("rules", meta.get("rules").cloned().unwrap_or(Value::Array(vec![]))),
        ("links", meta.get("links").cloned().unwrap_or(Value::Array(vec![]))),
        ("records", Value::Object(docs.clone())),
    ]);

    let body = serde_json::to_string_pretty(&data).unwrap_or_else(|_| "{}".into());
    format!(
        "// 个人工作流 WebUI 快照（由 07_WebUI/server.py 自动生成，请勿手改）\n// 结构化事实源：07_WebUI/store/*.json；离线打开页面时用作只读数据。\nwindow.WORKFLOW_DATA = {};\n",
        body
    )
}

pub fn build_agent_context(meta: &Value, docs: &Map<String, Value>) -> Value {
    let base_date = Local::now().date_naive();
    let ti = effective_today(meta, docs);

    let exams_doc = docs.get("exams").unwrap_or(&NULL);
    let mut upcoming: Vec<(i64, &Value)> = arr(exams_doc, "items")
        .iter()
        .filter_map(|e| exam_dday(f(e, "date"), base_date).filter(|d| *d >= 0).map(|d| (d, e)))
        .collect();
    upcoming.sort_by_key(|x| x.0);
    let next_exam = match upcoming.first() {
        Some((d, e)) => obj(vec![
            ("id", f(e, "id").clone()),
            ("course", f(e, "course").clone()),
            ("date", f(e, "date").clone()),
            ("start", f(e, "start").clone()),
            ("location", f(e, "location").clone()),
            ("seat", f(e, "seat").clone()),
            ("dday", Value::Number((*d).into())),
        ]),
        None => Value::Null,
    };

    let hw_doc = docs.get("homework").unwrap_or(&NULL);
    let active_hw: Vec<Value> = arr(hw_doc, "items")
        .iter()
        .filter(|t| not_in(s(t, "status"), &["已完成", "已取消"]))
        .cloned()
        .collect();

    let inbox_doc = get_doc(docs, "inbox");
    let schedule_doc = get_doc(docs, "schedule");
    let review_doc = get_doc(docs, "review");
    let goals_doc = get_doc(docs, "goals");
    let reading_doc = get_doc(docs, "reading");
    let ideas_doc = get_doc(docs, "ideas");
    let sleep_doc = get_doc(docs, "sleep");
    let exercise_doc = get_doc(docs, "exercise");
    let diet_doc = get_doc(docs, "diet");
    let finance_doc = get_doc(docs, "finance");
    let social_doc = get_doc(docs, "social");
    let chores_doc = get_doc(docs, "chores");
    let mood_doc = get_doc(docs, "mood");
    let daily_doc = get_doc(docs, "daily");
    let weekly_doc = get_doc(docs, "weekly");
    let monthly_doc = get_doc(docs, "monthly");

    let mut files = Map::new();
    files.insert("meta".into(), Value::String("07_WebUI/store/meta.json".into()));
    for d in DOMAIN_ORDER {
        files.insert(d.to_string(), Value::String(format!("07_WebUI/store/{}.json", d)));
    }

    let summary = obj(vec![
        ("inboxPending", f(inbox_doc, "items").clone()),
        ("homeworkActive", Value::Array(active_hw.clone())),
        ("nextExam", next_exam),
        ("exams", f(exams_doc, "items").clone()),
        ("reviewQueue", f(review_doc, "items").clone()),
        ("goalsCore", f(goals_doc, "core").clone()),
        ("goalsHabits", f(goals_doc, "habits").clone()),
        ("readingCount", Value::from(arr(reading_doc, "books").len())),
        ("ideasCount", Value::from(arr(ideas_doc, "items").len())),
        ("sleepTarget", f(sleep_doc, "target").clone()),
        ("exerciseLogCount", Value::from(arr(exercise_doc, "logs").len())),
        ("dietLogCount", Value::from(arr(diet_doc, "logs").len())),
        ("financeTransactionCount", Value::from(arr(finance_doc, "transactions").len())),
        ("socialLogCount", Value::from(arr(social_doc, "logs").len())),
        ("choresRecurringCount", Value::from(arr(chores_doc, "recurring").len())),
        ("moodCheckinCount", Value::from(arr(mood_doc, "checkins").len())),
        ("dailyDays", Value::from(arr(daily_doc, "days").len())),
        ("weeklyReviews", Value::from(arr(weekly_doc, "items").len())),
        ("monthlyReviews", Value::from(arr(monthly_doc, "items").len())),
    ]);

    let counts = obj(vec![
        ("inboxPending", Value::from(arr(inbox_doc, "items").len())),
        ("scheduleCourses", Value::from(arr(schedule_doc, "courses").len())),
        ("homeworkActive", Value::from(active_hw.len())),
        ("exams", Value::from(arr(exams_doc, "items").len())),
        ("reviewItems", Value::from(arr(review_doc, "items").len())),
        ("readingBooks", Value::from(arr(reading_doc, "books").len())),
        ("ideas", Value::from(arr(ideas_doc, "items").len())),
        ("exerciseLogs", Value::from(arr(exercise_doc, "logs").len())),
        ("dietLogs", Value::from(arr(diet_doc, "logs").len())),
        ("financeTransactions", Value::from(arr(finance_doc, "transactions").len())),
        ("socialLogs", Value::from(arr(social_doc, "logs").len())),
        ("choresRecurring", Value::from(arr(chores_doc, "recurring").len())),
        ("moodCheckins", Value::from(arr(mood_doc, "checkins").len())),
        ("dailyDays", Value::from(arr(daily_doc, "days").len())),
        ("weeklyReviews", Value::from(arr(weekly_doc, "items").len())),
        ("monthlyReviews", Value::from(arr(monthly_doc, "items").len())),
    ]);

    let reminder_cfg = match meta.get("reminderConfig") {
        Some(v) if truthy(v) => v.clone(),
        _ => Value::Object(Map::new()),
    };

    obj(vec![
        ("generatedAt", Value::String(now_str())),
        ("snapshotDate", Value::String(ti.date.format("%Y-%m-%d").to_string())),
        ("purpose", Value::String("供 AI 直接读取的精简结构化摘要；完整字段见 07_WebUI/store/*.json".into())),
        (
            "sourceOfTruth",
            Value::String("07_WebUI/store/<domain>.json（用户在 WebUI 的编辑已直接写入并视为用户确认）".into()),
        ),
        (
            "runtime",
            obj(vec![
                ("reminderEnabled", Value::Bool(truthy(f(meta, "reminderEnabled")))),
                ("reminderConfig", reminder_cfg),
            ]),
        ),
        ("files", Value::Object(files)),
        ("summary", summary),
        ("counts", counts),
        (
            "privacy",
            Value::String("财务金额、社交与情绪明细仅保留计数，不进入 AI 摘要；需要细节时按最小必要原则单独读取对应 store/<domain>.json。".into()),
        ),
    ])
}
