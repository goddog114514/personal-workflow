use serde_json::{Map, Value};

#[derive(Clone, Copy)]
enum Kind {
    List,
    Dict,
    Str,
    Int,
}

impl Kind {
    fn py_name(self) -> &'static str {
        match self {
            Kind::List => "list",
            Kind::Dict => "dict",
            Kind::Str => "str",
            Kind::Int => "int",
        }
    }

    fn matches(self, v: &Value) -> bool {
        match self {
            Kind::List => v.is_array(),
            Kind::Dict => v.is_object(),
            Kind::Str => v.is_string(),
            Kind::Int => match v {
                Value::Number(n) => n.is_i64() || n.is_u64(),
                _ => false,
            },
        }
    }
}

use Kind::*;

fn schema(domain: &str) -> Option<Vec<(&'static str, Kind)>> {
    let list: Vec<(&'static str, Kind)> = match domain {
        "inbox" => vec![("items", List), ("archived", List), ("retentionDays", Int)],
        "schedule" => vec![
            ("term", Str), ("major", Str), ("source", Str), ("printWeek", Str), ("weekAnchor", Str), ("updatedAt", Str),
            ("sections", List), ("courses", List), ("noteCourses", List), ("fixedEvents", List),
            ("changes", List), ("openQuestions", List), ("todayDay", Str),
        ],
        "homework" => vec![("items", List), ("archive", List)],
        "exams" => vec![
            ("term", Str), ("campus", Str), ("updatedAt", Str), ("items", List),
            ("checklist", List), ("reviews", List), ("openQuestions", List),
        ],
        "review" => vec![("updatedAt", Str), ("items", List), ("stuck", List), ("logs", List)],
        "goals" => vec![
            ("term", Str), ("range", Str), ("keywords", List), ("core", List), ("habits", List),
            ("floor", Str), ("adjustments", List),
        ],
        "progress" => vec![("board", List), ("weekly", List), ("milestones", List)],
        "reading" => vec![("books", List), ("cards", List)],
        "ideas" => vec![("items", List), ("reviews", List), ("preferences", Dict)],
        "sleep" => vec![
            ("updatedAt", Str), ("target", Dict), ("wakeMap", List), ("anchors", List),
            ("weekly", List), ("adjustments", List),
        ],
        "exercise" => vec![("goal", Dict), ("logs", List), ("weekly", List), ("starter", Dict)],
        "diet" => vec![("conditions", Dict), ("logs", List), ("weekly", List), ("ideas", List)],
        "finance" => vec![
            ("updatedAt", Str), ("settings", Dict), ("monthly", List), ("categories", List), ("transactions", List),
            ("subscriptions", List), ("settlements", List),
        ],
        "social" => vec![("rhythm", Dict), ("logs", List), ("contacts", List)],
        "chores" => vec![("recurring", List), ("oneoffs", List), ("weekly", List)],
        "mood" => vec![("checkins", List), ("recovery", List), ("support", List), ("weekly", List)],
        "daily" => vec![("days", List)],
        "weekly" => vec![("items", List)],
        "monthly" => vec![("items", List)],
        _ => return None,
    };
    Some(list)
}

const ITEM_KEYS: &[(&str, &[&str])] = &[
    ("inbox.items", &["id", "date", "text", "type", "suggested", "status"]),
    ("inbox.archived", &["id", "processedDate", "text", "target", "result"]),
    ("schedule.sections", &["no", "name", "periods", "start", "end"]),
    ("schedule.courses", &["id", "name", "teacher", "teacherShort", "day", "slot", "span", "start", "end", "weeks", "location", "short", "note", "tone"]),
    ("schedule.noteCourses", &["name", "teacher", "weeks", "location", "source", "highlight"]),
    ("schedule.fixedEvents", &["name", "day", "time", "frequency", "location", "note"]),
    ("schedule.changes", &["date", "name", "before", "after", "source", "synced"]),
    ("homework.items", &["id", "course", "task", "due", "estimate", "nextStep", "priority", "status", "note"]),
    ("homework.archive", &["id", "course", "task", "finishDate", "result", "note"]),
    ("exams.items", &["id", "course", "code", "date", "weekday", "start", "end", "location", "seat", "teacher", "status", "note"]),
    ("exams.checklist", &["text", "done"]),
    ("exams.reviews", &["date", "ref", "good", "weak", "lesson", "saved"]),
    ("review.items", &["id", "course", "topic", "examRef", "examDate", "examTime", "location", "mastery", "lastReview", "d14", "method", "duration", "status"]),
    ("review.stuck", &["question", "course", "blocker", "next", "status"]),
    ("review.logs", &["date", "ref", "content", "result", "nextReview"]),
    ("goals.core", &["id", "title", "metric", "deadline", "area", "status"]),
    ("goals.habits", &["id", "title", "frequency", "minimal", "track", "status"]),
    ("goals.adjustments", &["date", "content", "reason", "confirmed", "logged"]),
    ("progress.board", &["id", "kind", "title", "milestone", "percent", "evidence", "updated"]),
    ("progress.weekly", &["week", "step", "effort", "next", "source"]),
    ("progress.milestones", &["date", "ref", "content", "note"]),
    ("reading.books", &["id", "title", "author", "type", "status", "progress", "start", "finish", "rating", "takeaway"]),
    ("reading.cards", &["id", "title", "finish", "rating", "summary", "points", "action", "link", "recommend"]),
    ("ideas.items", &["id", "date", "type", "title", "why", "firstStep", "status", "review"]),
    ("ideas.reviews", &["date", "ref", "result", "decision", "saved"]),
    ("sleep.wakeMap", &["day", "wake", "course", "other"]),
    ("sleep.anchors", &["name", "time", "daily", "note"]),
    ("sleep.weekly", &["week", "days", "wakeAvg", "sleepAvg", "sleepHours", "energy", "note"]),
    ("sleep.adjustments", &["date", "content", "reason", "confirmed"]),
    ("exercise.logs", &["date", "activity", "minutes", "intensity", "feeling", "note"]),
    ("exercise.weekly", &["week", "count", "minutes", "mainType", "compare", "note"]),
    ("diet.logs", &["date", "breakfast", "lunch", "dinner", "snack", "feeling", "note"]),
    ("diet.weekly", &["week", "days", "breakfastDays", "water", "regularity", "note"]),
    ("diet.ideas", &["idea", "shopping", "cost", "scene", "status"]),
    ("finance.monthly", &["month", "budget", "savings", "note"]),
    ("finance.categories", &["name", "budget", "silent", "note"]),
    ("finance.transactions", &["id", "date", "type", "amount", "category", "note", "approx", "amortDays", "amortTotal", "amortStart", "created"]),
    ("finance.subscriptions", &["name", "amount", "cycle", "nextDate", "renew", "note", "category", "startDate", "duration", "split"]),
    ("finance.settlements", &["month", "income", "expense", "balance", "topCategory", "nextSuggestion", "confirmed"]),
    ("social.logs", &["date", "who", "scene", "initiative", "energy", "note"]),
    ("social.contacts", &["who", "lastContact", "activity", "nextStep", "status"]),
    ("chores.recurring", &["id", "name", "frequency", "estimate", "lastDone", "nextDue", "status", "note"]),
    ("chores.oneoffs", &["id", "name", "due", "estimate", "status", "note"]),
    ("chores.weekly", &["week", "done", "overdue", "note"]),
    ("mood.checkins", &["date", "emotion", "intensity", "energy", "trigger", "need", "action"]),
    ("mood.recovery", &["method", "minutes", "state", "effective", "note"]),
    ("mood.support", &["scene", "want", "dontWant"]),
    ("mood.weekly", &["week", "days", "mainEmotion", "avgEnergy", "triggers", "support", "note"]),
    ("daily.days", &["date", "weekday", "status", "keyword", "top3", "blocks", "summary", "closing"]),
    ("weekly.items", &["weekStart", "weekEnd", "status", "generatedAt", "completeness", "oneLine", "goals", "metrics", "keep", "problems", "tries", "draft", "distill", "confirm"]),
    ("weekly.items.goals", &["id", "title", "progress", "status", "next"]),
    ("weekly.items.metrics", &["dimension", "value", "compare", "note"]),
    ("weekly.items.keep", &["text"]),
    ("weekly.items.problems", &["fact", "guess"]),
    ("weekly.items.tries", &["title", "how", "success", "goal"]),
    ("monthly.items", &["month", "status", "generatedAt", "completeness", "oneLine", "goals", "metrics", "keep", "problems", "tries", "budget", "system", "confirm"]),
    ("monthly.items.goals", &["id", "start", "evidence", "status", "adjust"]),
    ("monthly.items.metrics", &["dimension", "value", "note"]),
    ("monthly.items.keep", &["text"]),
    ("monthly.items.problems", &["fact", "guess"]),
    ("monthly.items.tries", &["title", "firstStep", "success", "goal"]),
    ("monthly.items.budget", &["category", "current", "actual", "suggest", "reason"]),
];

const OBJECT_KEYS: &[(&str, &[&str])] = &[
    ("ideas.preferences", &["effective", "dislike", "budget", "lowEnergy"]),
    ("sleep.target", &["wakeScenarios", "bedWeekday", "bedWeekend", "preSleepWeekday", "preSleepWeekend", "sleepTime", "nap", "caffeine", "latestStudy"]),
    ("exercise.goal", &["weekly", "likes", "dislikes", "limits", "places"]),
    ("exercise.starter", &["minimal", "rainy"]),
    ("diet.conditions", &["principle", "allergies", "dining", "kitchen", "budget"]),
    ("social.rhythm", &["energy", "maintain", "avoid", "boundary"]),
    ("daily.days.summary", &["sleep", "energy", "mood", "exercise", "diet", "expense", "chores", "social"]),
    ("daily.days.closing", &["done", "blocked", "tomorrow", "feedback"]),
    ("weekly.items.draft", &["fixed", "top3", "due", "buffer"]),
    ("weekly.items.distill", &["memory", "agent", "skill", "logged"]),
    ("weekly.items.confirm", &["done", "feedback", "actions"]),
    ("monthly.items.system", &["unused", "friction", "proposal", "logged"]),
    ("monthly.items.confirm", &["done", "goals", "budget", "system"]),
];

fn is_num(v: &Value) -> bool {
    matches!(v, Value::Number(_))
}

fn check_numeric(obj: &Map<String, Value>, keys: &[&str], label: &str) -> Result<(), String> {
    for key in keys {
        let val = obj.get(*key).unwrap_or(&Value::Null);
        let is_empty = val.is_null() || matches!(val, Value::String(s) if s.is_empty());
        if is_empty {
            continue;
        }
        if !is_num(val) {
            return Err(format!("{}.{} 需为数字或留空", label, key));
        }
    }
    Ok(())
}

/// 按点分路径取出所有对象；经过列表时逐元素展开。
fn walk<'a>(doc: &'a Value, path: &str) -> Vec<&'a Map<String, Value>> {
    let mut cur: Vec<&'a Value> = vec![doc];
    for part in path.split('.') {
        let mut nxt: Vec<&'a Value> = Vec::new();
        for node in cur.iter().copied() {
            let val: Option<&'a Value> = if let Some(obj) = node.as_object() {
                obj.get(part)
            } else if let Some(list) = node.as_array() {
                for item in list {
                    if let Some(obj) = item.as_object() {
                        if let Some(v) = obj.get(part) {
                            match v {
                                Value::Array(a) => {
                                    for x in a {
                                        if x.is_object() {
                                            nxt.push(x);
                                        }
                                    }
                                }
                                Value::Object(_) => nxt.push(v),
                                _ => {}
                            }
                        }
                    }
                }
                None
            } else {
                None
            };
            if let Some(v) = val {
                match v {
                    Value::Array(a) => {
                        for x in a {
                            if x.is_object() {
                                nxt.push(x);
                            }
                        }
                    }
                    Value::Object(_) => nxt.push(v),
                    _ => {}
                }
            }
        }
        cur = nxt;
    }
    cur.into_iter().filter_map(|v| v.as_object()).collect()
}

/// 财务页旧数据兼容：缺 settings 或扩展字段时补默认（与 server.py 一致）。
pub fn normalize_finance(doc: &mut Value) {
    let obj = match doc.as_object_mut() {
        Some(o) => o,
        None => return,
    };
    if !obj.contains_key("settings") {
        obj.insert("settings".to_string(), serde_json::json!({
            "periodMode": "natural", "monthStart": 1, "periodDays": 15, "periodAnchor": "",
            "budget": null, "dailyLimit": null, "alertWarn": 80, "alertOver": 100
        }));
    }
    if let Some(cats) = obj.get_mut("categories").and_then(|v| v.as_array_mut()) {
        for c in cats {
            if let Some(o) = c.as_object_mut() {
                o.entry("silent").or_insert(Value::Bool(false));
            }
        }
    }
    if let Some(tx) = obj.get_mut("transactions").and_then(|v| v.as_array_mut()) {
        for t in tx {
            if let Some(o) = t.as_object_mut() {
                o.entry("amortDays").or_insert(Value::Null);
                o.entry("amortTotal").or_insert(Value::Null);
                o.entry("amortStart").or_insert(Value::String(String::new()));
                o.entry("created").or_insert(Value::String(String::new()));
            }
        }
    }
    if let Some(subs) = obj.get_mut("subscriptions").and_then(|v| v.as_array_mut()) {
        for s in subs {
            if let Some(o) = s.as_object_mut() {
                o.entry("category").or_insert(Value::String(String::new()));
                o.entry("startDate").or_insert(Value::String(String::new()));
                o.entry("duration").or_insert(Value::Null);
                o.entry("split").or_insert(Value::Bool(false));
            }
        }
    }
}

pub fn validate_doc(domain: &str, doc: &Value) -> Result<(), String> {
    let schema = match schema(domain) {
        Some(s) => s,
        None => return Err(format!("未知领域：{}", domain)),
    };
    let obj = match doc.as_object() {
        Some(o) => o,
        None => return Err("数据结构必须是 JSON 对象".to_string()),
    };
    let mut missing: Vec<&str> = Vec::new();
    let mut extra: Vec<&str> = Vec::new();
    for (key, _) in schema.iter() {
        if !obj.contains_key(*key) {
            missing.push(key);
        }
    }
    for key in obj.keys() {
        if !schema.iter().any(|(k, _)| k == key) {
            extra.push(key.as_str());
        }
    }
    if !missing.is_empty() {
        missing.sort();
        return Err(format!("缺少顶层字段：{}", missing.join("、")));
    }
    if !extra.is_empty() {
        extra.sort();
        return Err(format!("包含未知顶层字段：{}", extra.join("、")));
    }
    for (key, typ) in schema.iter() {
        let val = obj.get(*key).unwrap_or(&Value::Null);
        if let Kind::Int = *typ {
            if !typ.matches(val) {
                return Err(format!("{} 必须是整数", key));
            }
        } else if !typ.matches(val) {
            return Err(format!("{} 类型应为 {}", key, typ.py_name()));
        }
    }
    let all_checks = ITEM_KEYS.iter().chain(OBJECT_KEYS.iter());
    for (compound, sub_keys) in all_checks {
        let mut it = compound.splitn(2, '.');
        let d = it.next().unwrap_or("");
        let field_path = it.next().unwrap_or("");
        if d != domain {
            continue;
        }
        for (idx, row) in walk(doc, field_path).iter().enumerate() {
            let miss: Vec<&str> = sub_keys.iter().copied().filter(|k| !row.contains_key(*k)).collect();
            if !miss.is_empty() {
                return Err(format!("{}[{}] 缺少字段：{}", field_path, idx, miss.join("、")));
            }
            let extra2: Vec<&str> = row
                .keys()
                .map(|s| s.as_str())
                .filter(|k| !sub_keys.contains(k))
                .collect();
            if !extra2.is_empty() {
                return Err(format!("{}[{}] 包含未知字段：{}", field_path, idx, extra2.join("、")));
            }
        }
    }

    // 领域内轻量一致性检查
    if domain == "schedule" {
        let allowed_days = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
        for (i, c) in arr_of(doc, "courses").iter().enumerate() {
            let slot = c.get("slot").unwrap_or(&Value::Null);
            let slot_ok = match slot {
                Value::Number(n) => n.is_i64() && (1..=5).contains(&n.as_i64().unwrap_or(0)),
                _ => false,
            };
            if !slot_ok {
                return Err(format!("courses[{}].slot 需为 1-5", i));
            }
            let day = c.get("day").and_then(|v| v.as_str()).unwrap_or("");
            if !allowed_days.contains(&day) {
                let shown = match c.get("day").unwrap_or(&Value::Null) {
                    Value::String(s) => s.clone(),
                    other => crate::engine::py_str(other),
                };
                return Err(format!("courses[{}].day 非法：{}", i, shown));
            }
        }
    }
    if domain == "progress" {
        for (i, row) in arr_of(doc, "board").iter().enumerate() {
            let pct = row.get("percent").unwrap_or(&Value::Null);
            let is_empty = pct.is_null() || matches!(pct, Value::String(s) if s.is_empty());
            if !is_empty && !is_num(pct) {
                return Err(format!("board[{}].percent 需为数字或留空", i));
            }
        }
    }
    if domain == "finance" {
        let valid_date = |v: &Value| -> bool {
            match v {
                Value::String(s) if !s.trim().is_empty() => {
                    let t: String = s.trim().chars().take(10).collect();
                    chrono::NaiveDate::parse_from_str(&t, "%Y-%m-%d").is_ok()
                }
                _ => true,
            }
        };
        let st = obj_of(doc.get("settings").unwrap_or(&Value::Null));
        if let Some(mode) = st.get("periodMode").and_then(|v| v.as_str()) {
            if !mode.is_empty() && mode != "natural" && mode != "rolling" {
                return Err("settings.periodMode 需为 natural / rolling".to_string());
            }
        }
        check_numeric(st, &["monthStart", "periodDays", "budget", "dailyLimit", "alertWarn", "alertOver"], "settings")?;
        if !valid_date(st.get("periodAnchor").unwrap_or(&Value::Null)) {
            return Err("settings.periodAnchor 需为 YYYY-MM-DD".to_string());
        }
        for (i, row) in arr_of(doc, "monthly").iter().enumerate() {
            check_numeric(obj_of(row), &["budget", "savings"], &format!("monthly[{}]", i))?;
        }
        for (i, row) in arr_of(doc, "categories").iter().enumerate() {
            check_numeric(obj_of(row), &["budget"], &format!("categories[{}]", i))?;
        }
        for (i, row) in arr_of(doc, "transactions").iter().enumerate() {
            check_numeric(obj_of(row), &["amount", "amortDays", "amortTotal"], &format!("transactions[{}]", i))?;
            if let Some(t) = row.get("type").and_then(|v| v.as_str()) {
                if !t.is_empty() && t != "支出" && t != "收入" {
                    return Err(format!("transactions[{}].type 需为 支出 / 收入", i));
                }
            }
            if !valid_date(row.get("amortStart").unwrap_or(&Value::Null)) {
                return Err(format!("transactions[{}].amortStart 需为 YYYY-MM-DD", i));
            }
        }
        for (i, row) in arr_of(doc, "subscriptions").iter().enumerate() {
            check_numeric(obj_of(row), &["amount", "duration"], &format!("subscriptions[{}]", i))?;
        }
        for (i, row) in arr_of(doc, "settlements").iter().enumerate() {
            check_numeric(obj_of(row), &["income", "expense", "balance"], &format!("settlements[{}]", i))?;
        }
    }
    if domain == "mood" {
        for (i, row) in arr_of(doc, "checkins").iter().enumerate() {
            for key in ["intensity", "energy"] {
                let val = row.get(key).unwrap_or(&Value::Null);
                let is_empty = val.is_null() || matches!(val, Value::String(s) if s.is_empty());
                if is_empty {
                    continue;
                }
                let ok = match val {
                    Value::Number(n) => n.as_f64().map(|x| (1.0..=5.0).contains(&x)).unwrap_or(false),
                    _ => false,
                };
                if !ok {
                    return Err(format!("checkins[{}].{} 需为 1-5 或留空", i, key));
                }
            }
        }
    }
    if domain == "daily" {
        for (i, day) in arr_of(doc, "days").iter().enumerate() {
            let top3 = day.get("top3").unwrap_or(&Value::Null);
            let blocks = day.get("blocks").unwrap_or(&Value::Null);
            if !top3.is_array() || !blocks.is_array() {
                return Err(format!("days[{}].top3 与 blocks 需为数组", i));
            }
            let top3 = top3.as_array().unwrap();
            if top3.len() > 3 {
                return Err(format!("days[{}].top3 最多 3 条", i));
            }
            let top3_keys = ["text", "tag", "estimate", "done", "source"];
            for t in top3 {
                let ok = match t.as_object() {
                    Some(o) => o.len() == top3_keys.len() && top3_keys.iter().all(|k| o.contains_key(*k)),
                    None => false,
                };
                if !ok {
                    return Err(format!("days[{}].top3 字段不完整", i));
                }
            }
            let block_keys = ["time", "plan", "actual", "note"];
            for b in blocks.as_array().unwrap() {
                let ok = match b.as_object() {
                    Some(o) => o.len() == block_keys.len() && block_keys.iter().all(|k| o.contains_key(*k)),
                    None => false,
                };
                if !ok {
                    return Err(format!("days[{}].blocks 字段不完整", i));
                }
            }
        }
    }
    if domain == "weekly" || domain == "monthly" {
        let allowed = ["Agent 草稿", "待用户确认", "已确认"];
        for (i, item) in arr_of(doc, "items").iter().enumerate() {
            if let Some(st) = item.get("status").and_then(|v| v.as_str()) {
                if !st.is_empty() && !allowed.contains(&st) {
                    return Err(format!("items[{}].status 需为 Agent 草稿 / 待用户确认 / 已确认", i));
                }
            }
        }
    }
    Ok(())
}

fn arr_of<'a>(doc: &'a Value, key: &str) -> &'a [Value] {
    match doc.get(key).and_then(|v| v.as_array()) {
        Some(a) => a.as_slice(),
        None => &[],
    }
}

fn obj_of(v: &Value) -> &Map<String, Value> {
    // 校验路径已经确保元素字段完整；兜底返回空对象会触发字段校验错误
    static EMPTY: std::sync::OnceLock<Map<String, Value>> = std::sync::OnceLock::new();
    v.as_object().unwrap_or_else(|| EMPTY.get_or_init(Map::new))
}
