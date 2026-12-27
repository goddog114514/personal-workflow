#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""个人工作流 WebUI 本地服务（仅 Python 标准库）。

- 只监听 127.0.0.1；不联网、不加载远程资源。
- 事实源：07_WebUI/store/*.json（每个领域一份结构化 JSON）。
- 每次保存：校验 -> 备份到 07_WebUI/backups/ -> 原子写入 -> 生成 Markdown 镜像、
  data.js 首页快照、agent-context.json，并追加 changes.jsonl 审计日志。

用法：
    python server.py [--port 8765] [--no-browser]
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import shutil
import sys
import threading
import traceback
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    from seed import DOMAIN_ORDER, DOMAIN_TITLES, DOMAINS as SEED_DOMAINS, META as SEED_META
except Exception:  # 公开仓库不含个人 seed.py，回退到通用示例种子
    try:
        from seed_example import DOMAIN_ORDER, DOMAIN_TITLES, DOMAINS as SEED_DOMAINS, META as SEED_META
    except Exception as exc:  # pragma: no cover
        print("无法导入 seed.py / seed_example.py:", exc)
        sys.exit(1)

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
STORE = BASE / "store"
BACKUPS = BASE / "backups"
CHANGES = STORE / "changes.jsonl"
AGENT_CONTEXT = STORE / "agent-context.json"
MAX_BODY = 2 * 1024 * 1024
MAX_BACKUPS = 40
LOCK = threading.Lock()
SERVER_VERSION = "webui-data-2.0"

# Markdown 镜像的落点（相对仓库根目录）；单文件域
MD_TARGETS = {
    "inbox": "00_收件箱.md",
    "schedule": "02_学业/课程表.md",
    "homework": "02_学业/作业清单.md",
    "exams": "02_学业/考试安排.md",
    "review": "02_学业/复习计划.md",
    "goals": "01_目标/学期目标.md",
    "progress": "01_目标/目标进度.md",
    "reading": "03_成长/阅读清单.md",
    "ideas": "03_成长/灵感库.md",
    "sleep": "04_生活/作息.md",
    "exercise": "04_生活/运动.md",
    "diet": "04_生活/饮食.md",
    "finance": "04_生活/财务.md",
    "social": "04_生活/社交.md",
    "chores": "04_生活/家务.md",
    "mood": "04_生活/情绪.md",
}

# 多文件域：按日期/月份分文件生成 Markdown 镜像，不删除目录内其他文件
MD_DYNAMIC = {"daily", "weekly", "monthly"}

# 每个领域的顶层键与类型校验（list / dict / str）
SCHEMA = {
    "inbox": {"items": list, "archived": list, "retentionDays": int},
    "schedule": {"term": str, "major": str, "source": str, "printWeek": str, "weekAnchor": str, "updatedAt": str,
                 "sections": list, "courses": list, "noteCourses": list, "fixedEvents": list,
                 "changes": list, "openQuestions": list, "todayDay": str},
    "homework": {"items": list, "archive": list},
    "exams": {"term": str, "campus": str, "updatedAt": str, "items": list, "checklist": list,
              "reviews": list, "openQuestions": list},
    "review": {"updatedAt": str, "items": list, "stuck": list, "logs": list},
    "goals": {"term": str, "range": str, "keywords": list, "core": list, "habits": list,
              "floor": str, "adjustments": list},
    "progress": {"board": list, "weekly": list, "milestones": list},
    "reading": {"books": list, "cards": list},
    "ideas": {"items": list, "reviews": list, "preferences": dict},
    "sleep": {"updatedAt": str, "target": dict, "wakeMap": list, "anchors": list,
              "weekly": list, "adjustments": list},
    "exercise": {"goal": dict, "logs": list, "weekly": list, "starter": dict},
    "diet": {"conditions": dict, "logs": list, "weekly": list, "ideas": list},
    "finance": {"updatedAt": str, "settings": dict, "monthly": list, "categories": list, "transactions": list,
                "subscriptions": list, "settlements": list},
    "social": {"rhythm": dict, "logs": list, "contacts": list},
    "chores": {"recurring": list, "oneoffs": list, "weekly": list},
    "mood": {"checkins": list, "recovery": list, "support": list, "weekly": list},
    "daily": {"days": list},
    "weekly": {"items": list},
    "monthly": {"items": list},
}

ITEM_KEYS = {
    "inbox.items": ["id", "date", "text", "type", "suggested", "status"],
    "inbox.archived": ["id", "processedDate", "text", "target", "result"],
    "schedule.sections": ["no", "name", "periods", "start", "end"],
    "schedule.courses": ["id", "name", "teacher", "teacherShort", "day", "slot", "span", "start", "end",
                         "weeks", "location", "short", "note", "tone"],
    "schedule.noteCourses": ["name", "teacher", "weeks", "location", "source", "highlight"],
    "schedule.fixedEvents": ["name", "day", "time", "frequency", "location", "note"],
    "schedule.changes": ["date", "name", "before", "after", "source", "synced"],
    "homework.items": ["id", "course", "task", "due", "estimate", "nextStep", "priority", "status", "note"],
    "homework.archive": ["id", "course", "task", "finishDate", "result", "note"],
    "exams.items": ["id", "course", "code", "date", "weekday", "start", "end", "location", "seat",
                    "teacher", "status", "note"],
    "exams.checklist": ["text", "done"],
    "exams.reviews": ["date", "ref", "good", "weak", "lesson", "saved"],
    "review.items": ["id", "course", "topic", "examRef", "examDate", "examTime", "location", "mastery",
                     "lastReview", "d14", "method", "duration", "status"],
    "review.stuck": ["question", "course", "blocker", "next", "status"],
    "review.logs": ["date", "ref", "content", "result", "nextReview"],
    "goals.core": ["id", "title", "metric", "deadline", "area", "status"],
    "goals.habits": ["id", "title", "frequency", "minimal", "track", "status"],
    "goals.adjustments": ["date", "content", "reason", "confirmed", "logged"],
    "progress.board": ["id", "kind", "title", "milestone", "percent", "evidence", "updated"],
    "progress.weekly": ["week", "step", "effort", "next", "source"],
    "progress.milestones": ["date", "ref", "content", "note"],
    "reading.books": ["id", "title", "author", "type", "status", "progress", "start", "finish",
                      "rating", "takeaway"],
    "reading.cards": ["id", "title", "finish", "rating", "summary", "points", "action", "link", "recommend"],
    "ideas.items": ["id", "date", "type", "title", "why", "firstStep", "status", "review"],
    "ideas.reviews": ["date", "ref", "result", "decision", "saved"],
    "sleep.wakeMap": ["day", "wake", "course", "other"],
    "sleep.anchors": ["name", "time", "daily", "note"],
    "sleep.weekly": ["week", "days", "wakeAvg", "sleepAvg", "sleepHours", "energy", "note"],
    "sleep.adjustments": ["date", "content", "reason", "confirmed"],
    "exercise.logs": ["date", "activity", "minutes", "intensity", "feeling", "note"],
    "exercise.weekly": ["week", "count", "minutes", "mainType", "compare", "note"],
    "diet.logs": ["date", "breakfast", "lunch", "dinner", "snack", "feeling", "note"],
    "diet.weekly": ["week", "days", "breakfastDays", "water", "regularity", "note"],
    "diet.ideas": ["idea", "shopping", "cost", "scene", "status"],
    "finance.monthly": ["month", "budget", "savings", "note"],
    "finance.categories": ["name", "budget", "silent", "note"],
    "finance.transactions": ["id", "date", "type", "amount", "category", "note", "approx",
                             "amortDays", "amortTotal", "amortStart", "created"],
    "finance.subscriptions": ["name", "amount", "cycle", "nextDate", "renew", "note",
                              "category", "startDate", "duration", "split"],
    "finance.settlements": ["month", "income", "expense", "balance", "topCategory", "nextSuggestion", "confirmed"],
    "social.logs": ["date", "who", "scene", "initiative", "energy", "note"],
    "social.contacts": ["who", "lastContact", "activity", "nextStep", "status"],
    "chores.recurring": ["id", "name", "frequency", "estimate", "lastDone", "nextDue", "status", "note"],
    "chores.oneoffs": ["id", "name", "due", "estimate", "status", "note"],
    "chores.weekly": ["week", "done", "overdue", "note"],
    "mood.checkins": ["date", "emotion", "intensity", "energy", "trigger", "need", "action"],
    "mood.recovery": ["method", "minutes", "state", "effective", "note"],
    "mood.support": ["scene", "want", "dontWant"],
    "mood.weekly": ["week", "days", "mainEmotion", "avgEnergy", "triggers", "support", "note"],
    "daily.days": ["date", "weekday", "status", "keyword", "top3", "blocks", "summary", "closing"],
    "weekly.items": ["weekStart", "weekEnd", "status", "generatedAt", "completeness", "oneLine",
                     "goals", "metrics", "keep", "problems", "tries", "draft", "distill", "confirm"],
    "weekly.items.goals": ["id", "title", "progress", "status", "next"],
    "weekly.items.metrics": ["dimension", "value", "compare", "note"],
    "weekly.items.keep": ["text"],
    "weekly.items.problems": ["fact", "guess"],
    "weekly.items.tries": ["title", "how", "success", "goal"],
    "monthly.items": ["month", "status", "generatedAt", "completeness", "oneLine",
                      "goals", "metrics", "keep", "problems", "tries", "budget", "system", "confirm"],
    "monthly.items.goals": ["id", "start", "evidence", "status", "adjust"],
    "monthly.items.metrics": ["dimension", "value", "note"],
    "monthly.items.keep": ["text"],
    "monthly.items.problems": ["fact", "guess"],
    "monthly.items.tries": ["title", "firstStep", "success", "goal"],
    "monthly.items.budget": ["category", "current", "actual", "suggest", "reason"],
}

OBJECT_KEYS = {
    "ideas.preferences": ["effective", "dislike", "budget", "lowEnergy"],
    "sleep.target": ["wakeScenarios", "bedWeekday", "bedWeekend", "preSleepWeekday", "preSleepWeekend",
                     "sleepTime", "nap", "caffeine", "latestStudy"],
    "exercise.goal": ["weekly", "likes", "dislikes", "limits", "places"],
    "exercise.starter": ["minimal", "rainy"],
    "diet.conditions": ["principle", "allergies", "dining", "kitchen", "budget"],
    "social.rhythm": ["energy", "maintain", "avoid", "boundary"],
    "daily.days.summary": ["sleep", "energy", "mood", "exercise", "diet", "expense", "chores", "social"],
    "daily.days.closing": ["done", "blocked", "tomorrow", "feedback"],
    "weekly.items.draft": ["fixed", "top3", "due", "buffer"],
    "weekly.items.distill": ["memory", "agent", "skill", "logged"],
    "weekly.items.confirm": ["done", "feedback", "actions"],
    "monthly.items.system": ["unused", "friction", "proposal", "logged"],
    "monthly.items.confirm": ["done", "goals", "budget", "system"],
}


# --------------------------------------------------------------------------
# 基础工具
# --------------------------------------------------------------------------
def now_str() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M")


def today_str() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d")


def read_json(path: Path):
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def write_text_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    os.replace(tmp, path)


def write_json(path: Path, data) -> None:
    write_text_atomic(path, json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def file_rev(path: Path) -> str:
    """内容指纹：用于乐观并发控制（检测页面打开期间 Agent/其他页面是否改过数据）。"""
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()[:16]
    except Exception:
        return ""


def fmt(value, default="待填写") -> str:
    if value is None:
        return default
    text = str(value).strip()
    return text if text else default


def cell(value, default="待填写") -> str:
    return fmt(value, default).replace("|", "\\|").replace("\n", " ")


def md_row(*cells) -> str:
    return "| " + " | ".join(cells) + " |"


def md_table(headers, rows) -> str:
    out = [md_row(*headers), "|" + "|".join(["---"] * len(headers)) + "|"]
    out.extend(rows)
    return "\n".join(out)


def parse_date(value):
    try:
        return dt.date.fromisoformat(str(value).strip()[:10])
    except Exception:
        return None


def _walk(doc, path):
    """按点分路径取出所有对象；经过列表时逐元素展开。"""
    cur = [doc]
    for part in path.split("."):
        nxt = []
        for node in cur:
            if isinstance(node, dict) and part in node:
                val = node[part]
            elif isinstance(node, list):
                for item in node:
                    if isinstance(item, dict) and part in item:
                        val = item[part]
                        if isinstance(val, list):
                            nxt.extend([x for x in val if isinstance(x, dict)])
                        elif isinstance(val, dict):
                            nxt.append(val)
                continue
            else:
                continue
            if isinstance(val, list):
                nxt.extend([x for x in val if isinstance(x, dict)])
            elif isinstance(val, dict):
                nxt.append(val)
        cur = nxt
    return cur


def _check_numeric(obj, keys, label):
    for key in keys:
        val = obj.get(key)
        if val in (None, ""):
            continue
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            raise ValueError(f"{label}.{key} 需为数字或留空")
    return None


def gen_note(title: str, domain: str) -> str:
    return (f"# {title}\n\n"
            f"> 本文件由 `07_WebUI/server.py` 从 `07_WebUI/store/{domain}.json` 自动生成（{now_str()}）。\n"
            f"> **结构化 JSON 是事实源**；请优先在 WebUI 或通过 `07_WebUI` 本地 API 修改，直接手改本文件会在下次保存时被覆盖。\n")


# --------------------------------------------------------------------------
# store 初始化与读取
# --------------------------------------------------------------------------
def ensure_store() -> None:
    STORE.mkdir(parents=True, exist_ok=True)
    meta_path = STORE / "meta.json"
    if not meta_path.exists():
        write_json(meta_path, SEED_META)
    for domain in DOMAIN_ORDER:
        path = STORE / f"{domain}.json"
        if not path.exists():
            write_json(path, SEED_DOMAINS[domain])
    if not CHANGES.exists():
        CHANGES.write_text("", encoding="utf-8")


def load_meta():
    return read_json(STORE / "meta.json")


def load_domain(domain: str):
    return read_json(STORE / f"{domain}.json")


def load_all():
    return {d: load_domain(d) for d in DOMAIN_ORDER}


# --------------------------------------------------------------------------
# 校验
# --------------------------------------------------------------------------
def validate_doc(domain: str, doc) -> None:
    if domain not in SCHEMA:
        raise ValueError(f"未知领域：{domain}")
    if not isinstance(doc, dict):
        raise ValueError("数据结构必须是 JSON 对象")
    # 财务页旧数据兼容：缺 settings 或扩展字段时补默认，再走严格白名单校验
    if domain == "finance":
        doc.setdefault("settings", {
            "periodMode": "natural", "monthStart": 1, "periodDays": 15, "periodAnchor": "",
            "budget": None, "dailyLimit": None, "alertWarn": 80, "alertOver": 100
        })
        for c in doc["categories"]:
            if isinstance(c, dict):
                c.setdefault("silent", False)
        for t in doc["transactions"]:
            if isinstance(t, dict):
                t.setdefault("amortDays", None)
                t.setdefault("amortTotal", None)
                t.setdefault("amortStart", "")
                t.setdefault("created", "")
        for s in doc["subscriptions"]:
            if isinstance(s, dict):
                s.setdefault("category", "")
                s.setdefault("startDate", "")
                s.setdefault("duration", None)
                s.setdefault("split", False)
    schema = SCHEMA[domain]
    required = set(schema)
    got = set(doc)
    missing = sorted(required - got)
    extra = sorted(got - required)
    if missing:
        raise ValueError("缺少顶层字段：" + "、".join(missing))
    if extra:
        raise ValueError("包含未知顶层字段：" + "、".join(extra))
    for key, typ in schema.items():
        val = doc[key]
        if typ is int:
            if not isinstance(val, int) or isinstance(val, bool):
                raise ValueError(f"{key} 必须是整数")
        elif not isinstance(val, typ):
            raise ValueError(f"{key} 类型应为 {typ.__name__}")
    for compound, keys in list(ITEM_KEYS.items()) + list(OBJECT_KEYS.items()):
        d, k = compound.split(".", 1)
        if d != domain:
            continue
        field_path, sub_keys = k, keys
        # 顶层 12 个域的既有路径形如 "items"；新增嵌套路径形如 "items.goals"
        for idx, obj in enumerate(_walk(doc, field_path)):
            miss = [x for x in sub_keys if x not in obj]
            extra2 = [x for x in obj if x not in sub_keys]
            if miss:
                raise ValueError(f"{field_path}[{idx}] 缺少字段：{'、'.join(miss)}")
            if extra2:
                raise ValueError(f"{field_path}[{idx}] 包含未知字段：{'、'.join(extra2)}")
    # 领域内轻量一致性检查
    if domain == "schedule":
        allowed_days = {"周一", "周二", "周三", "周四", "周五", "周六", "周日"}
        for i, c in enumerate(doc["courses"]):
            if not isinstance(c["slot"], int) or not 1 <= c["slot"] <= 5:
                raise ValueError(f"courses[{i}].slot 需为 1-5")
            if c["day"] not in allowed_days:
                raise ValueError(f"courses[{i}].day 非法：{c['day']}")
    if domain == "progress":
        for i, row in enumerate(doc["board"]):
            pct = row.get("percent")
            if pct not in (None, "") and not isinstance(pct, (int, float)):
                raise ValueError(f"board[{i}].percent 需为数字或留空")
    if domain == "finance":
        st = doc.get("settings", {})
        if not isinstance(st, dict):
            raise ValueError("settings 需为 JSON 对象")
        if st.get("periodMode") and st["periodMode"] not in ("natural", "rolling"):
            raise ValueError("settings.periodMode 需为 natural / rolling")
        _check_numeric(st, ["monthStart", "periodDays", "budget", "dailyLimit", "alertWarn", "alertOver"], "settings")
        if st.get("periodAnchor") and parse_date(st["periodAnchor"]) is None:
            raise ValueError("settings.periodAnchor 需为 YYYY-MM-DD")
        for i, row in enumerate(doc["monthly"]):
            _check_numeric(row, ["budget", "savings"], f"monthly[{i}]")
        for i, row in enumerate(doc["categories"]):
            _check_numeric(row, ["budget"], f"categories[{i}]")
        for i, row in enumerate(doc["transactions"]):
            _check_numeric(row, ["amount", "amortDays", "amortTotal"], f"transactions[{i}]")
            if row.get("type") and row["type"] not in ("支出", "收入"):
                raise ValueError(f"transactions[{i}].type 需为 支出 / 收入")
            if row.get("amortStart") and parse_date(row["amortStart"]) is None:
                raise ValueError(f"transactions[{i}].amortStart 需为 YYYY-MM-DD")
        for i, row in enumerate(doc["subscriptions"]):
            _check_numeric(row, ["amount", "duration"], f"subscriptions[{i}]")
        for i, row in enumerate(doc["settlements"]):
            _check_numeric(row, ["income", "expense", "balance"], f"settlements[{i}]")
    if domain == "mood":
        for i, row in enumerate(doc["checkins"]):
            for key in ("intensity", "energy"):
                val = row.get(key)
                if val in (None, ""):
                    continue
                if isinstance(val, bool) or not isinstance(val, (int, float)) or not 1 <= val <= 5:
                    raise ValueError(f"checkins[{i}].{key} 需为 1-5 或留空")
    if domain == "daily":
        for i, day in enumerate(doc["days"]):
            if not isinstance(day.get("top3"), list) or not isinstance(day.get("blocks"), list):
                raise ValueError(f"days[{i}].top3 与 blocks 需为数组")
            if len(day["top3"]) > 3:
                raise ValueError(f"days[{i}].top3 最多 3 条")
            for t in day["top3"]:
                if set(t) != {"text", "tag", "estimate", "done", "source"}:
                    raise ValueError(f"days[{i}].top3 字段不完整")
            for b in day["blocks"]:
                if set(b) != {"time", "plan", "actual", "note"}:
                    raise ValueError(f"days[{i}].blocks 字段不完整")
    if domain in ("weekly", "monthly"):
        allowed = {"Agent 草稿", "待用户确认", "已确认"}
        for i, item in enumerate(doc["items"]):
            if item.get("status") and item["status"] not in allowed:
                raise ValueError(f"items[{i}].status 需为 Agent 草稿 / 待用户确认 / 已确认")


# --------------------------------------------------------------------------
# 备份与审计
# --------------------------------------------------------------------------
def backup_domain(domain: str) -> Path:
    BACKUPS.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S-%f")[:-3]
    folder = BACKUPS / stamp
    folder.mkdir(parents=True, exist_ok=True)
    src = STORE / f"{domain}.json"
    if src.exists():
        shutil.copy2(src, folder / f"{domain}.json")
    dirs = sorted([p for p in BACKUPS.iterdir() if p.is_dir()], key=lambda p: p.name)
    for old in dirs[:-MAX_BACKUPS]:
        shutil.rmtree(old, ignore_errors=True)
    return folder


def append_change(domain: str, action: str, detail: str = "") -> None:
    record = {"ts": now_str(), "domain": domain, "action": action, "detail": detail}
    with CHANGES.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write(json.dumps(record, ensure_ascii=False) + "\n")


# --------------------------------------------------------------------------
# Markdown 生成
# --------------------------------------------------------------------------
def gen_inbox(doc) -> str:
    out = [gen_note("00_收件箱", "inbox")]
    out.append("\n> 作用：**先接住，再分类**。任何想法、任务、花费、身体感受、情绪、灵感都可以先丢这里，不用想属于哪个文件。\n")
    out.append("## 待分拣\n")
    rows = []
    for it in doc["items"]:
        rows.append(md_row(cell(it["id"], "—"), cell(it["date"], "—"), cell(it["text"], "—"),
                           cell(it["type"], "—"), cell(it["suggested"], "—"), cell(it["status"], "待分拣")))
    if not rows:
        rows.append(md_row("—", "—", "暂无", "—", "—", "—"))
    out.append(md_table(["ID", "日期", "记录", "类型（可空）", "建议去向", "状态"], rows))
    out.append(f"\n类型可选：`课程 / 作业 / 考试 / 复习 / 阅读 / 目标 / 作息 / 运动 / 饮食 / 财务 / 社交 / 家务 / 情绪 / 灵感 / 其他`\n")
    out.append(f"## 最近已处理（保留 {doc.get('retentionDays', 14)} 天）\n")
    rows = []
    for it in doc["archived"]:
        rows.append(md_row(cell(it["processedDate"], "—"), cell(it["text"], "—"), cell(it["target"], "—"), cell(it["result"], "—")))
    if not rows:
        rows.append(md_row("—", "—", "—", "—"))
    out.append(md_table(["处理日期", "原记录", "去向", "处理结果"], rows))
    out.append("""
## 使用约定

- 一条记录只说一件事；不确定类型就留空，Agent 分拣时再判断。
- 同一天内重复记录不合并，除非明显是同一件事的补充。
- 无法判断去向的记录标“待确认”，保留在待分拣区并向用户确认，不擅自归入财务、情绪等私密文件。
- 已处理记录保留 14 天；月末复盘时经用户确认后清理已处理区，原始信息已进入对应领域文件。
- 不在收件箱写密码、验证码、证件号、银行卡号等敏感信息。
""")
    return "\n".join(out)


def gen_schedule(doc) -> str:
    out = [gen_note("02_学业 — 课程表", "schedule")]
    out.append(f"\n> 当前学期：{fmt(doc['term'])} ｜ 专业：{fmt(doc['major'])} ｜ 最后更新：{fmt(doc['updatedAt'])}\n>\n"
               f"> 数据来源：`{fmt(doc['source'])}`（打印日期 2026-12-25，{fmt(doc['printWeek'])}）。\n")
    out.append("## 1. 课程列表\n")
    rows = []
    for c in doc["courses"]:
        rows.append(md_row(cell(c["id"]), cell(c["name"]), cell(c["teacher"]), cell(c["day"]),
                           f"{fmt(c['start'])}-{fmt(c['end'])}", cell(c["weeks"]), cell(c["location"]),
                           cell(c["note"], "—")))
    out.append(md_table(["ID", "课程", "教师 / 答疑", "星期", "时间（起止）", "周次（导出原文）", "地点 / 线上", "备注"], rows))
    out.append("\n## 2. 节次与时间对照\n")
    rows = [md_row(cell(s["name"]), cell(s["periods"]), f"{fmt(s['start'])}-{fmt(s['end'])}") for s in doc["sections"]]
    out.append(md_table(["大节", "节次", "时间"], rows))
    out.append("\n## 3. 备注课程（无固定时段）\n")
    rows = [md_row(cell(c["name"]), cell(c["teacher"]), cell(c["weeks"]), cell(c["location"]), cell(c["source"]))
            for c in doc["noteCourses"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—", "—")]
    out.append(md_table(["课程", "教师", "周次（导出原文）", "地点 / 时间", "来源"], rows))
    out.append("\n## 4. 固定日程（课程之外）\n")
    rows = [md_row(cell(e["name"]), cell(e["day"]), cell(e["time"]), cell(e["frequency"]), cell(e["location"]), cell(e["note"], "—"))
            for e in doc["fixedEvents"]]
    if not rows:
        rows = [md_row("暂无", "—", "—", "—", "—", "—")]
    out.append(md_table(["事项", "星期 / 日期", "时间", "频率", "地点", "备注"], rows))
    out.append("\n## 5. 调课 / 停课 / 临时变更\n")
    rows = [md_row(cell(e["date"]), cell(e["name"]), cell(e["before"]), cell(e["after"]), cell(e["source"]), cell(e["synced"]))
            for e in doc["changes"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—", "—")]
    out.append(md_table(["日期", "课程 / 事项", "原安排", "变更后", "来源", "是否已同步日卡"], rows))
    out.append("\n## 6. 待确认项\n")
    for q in doc["openQuestions"]:
        out.append(f"- [ ] {q}")
    return "\n".join(out) + "\n"


def gen_homework(doc) -> str:
    out = [gen_note("02_学业 — 作业清单", "homework")]
    out.append("""
## 1. 状态与优先级

- 状态：`未开始` → `进行中` → `待提交` → `已完成`；取消写 `已取消`，暂缓写 `搁置`。
- 优先级：`P1` 今天/明天截止或高权重；`P2` 3-7 天内截止；`P3` 7 天以上或低权重。
""")
    out.append("\n## 2. 进行中 / 待办\n")
    rows = []
    for t in doc["items"]:
        rows.append(md_row(cell(t["id"]), cell(t["course"]), cell(t["task"]), cell(t["due"]), cell(t["estimate"]),
                           cell(t["nextStep"]), cell(t["priority"]), cell(t["status"]), cell(t["note"], "—")))
    if not rows:
        rows.append(md_row("—", "暂无", "—", "—", "—", "—", "—", "—", "—"))
    out.append(md_table(["ID", "课程", "任务", "截止（日期 时间）", "估计用时", "进度 / 下一步", "优先级", "状态", "备注"], rows))
    out.append("\n## 3. 已完成归档\n")
    rows = [md_row(cell(t["id"]), cell(t["course"]), cell(t["task"]), cell(t["finishDate"]), cell(t["result"]), cell(t["note"], "—"))
            for t in doc["archive"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—", "—")]
    out.append(md_table(["ID", "课程", "任务", "完成日期", "实际用时 / 结果", "备注"], rows))
    out.append("""
## 4. Agent 处理规则

- 新增/变更：写入或更新本表；若截止在 3 天内，立即在下一份简报的截止雷达中体现。
- 完成：普通作业只更新本表与日卡，不写入 `memory.md`。
- 逾期：不删除，标 `逾期` 并在 R3 说明原因、约定新时间；同一任务连续顺延 2 次后必须与用户确认拆分/降级/放弃。
- 截止日期或权重信息缺失：保留“待填写”，进入收件箱待确认，不编造提醒节点。
""")
    return "\n".join(out) + "\n"


def gen_exams(doc) -> str:
    out = [gen_note("02_学业 — 考试安排", "exams")]
    out.append(f"\n> 学年学期：{fmt(doc['term'])} ｜ 考试校区：{fmt(doc['campus'])} ｜ 最后更新：{fmt(doc['updatedAt'])}\n")
    out.append("## 1. 考试日历\n")
    rows = []
    for e in doc["items"]:
        rows.append(md_row(cell(e["id"]), cell(e["course"]), cell(e["code"]), cell(e["date"]), cell(e["weekday"]),
                           cell(e["start"]), cell(e["end"]), cell(e["location"]), cell(e["seat"]), cell(e["teacher"]),
                           f"{fmt(e['status'])}；{fmt(e['note'], '—')}"))
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—", "—", "—", "—", "—", "—", "—")]
    out.append(md_table(["ID", "课程 / 考试", "课程编号", "日期", "星期", "开始时间", "结束时间", "地点", "座位号", "授课教师", "状态 / 备注"], rows))
    out.append("""
## 2. 提醒节点（由 Agent 自动执行）

| 距离考试 | Agent 动作 |
|---|---|
| D-14 | 在复习计划中生成或确认该考试的复习项，排入每周 1-2 个复习块 |
| D-7 | 每日简报的“截止雷达”开始显示 |
| D-3 | 提高优先级；建议一次限时模拟或错题回顾（通用建议） |
| D-1 | 提醒时间、地点、证件与物品；不再安排高强度新内容 |

## 3. 考前物品清单（通用，按学校要求删减）

""")
    for item in doc["checklist"]:
        out.append(f"- [{'x' if item.get('done') else ' '}] {item['text']}")
    out.append("\n## 4. 考后复盘\n")
    rows = [md_row(cell(r["date"]), cell(r["ref"]), cell(r["good"]), cell(r["weak"]), cell(r["lesson"]), cell(r["saved"]))
            for r in doc["reviews"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—", "—", "—")]
    out.append(md_table(["日期", "对应 ID", "做得好的", "失分 / 卡点", "可复用的经验", "是否写入 memory / Skill"], rows))
    out.append("\n## 5. 待确认项\n")
    for q in doc["openQuestions"]:
        out.append(f"- [ ] {q}")
    return "\n".join(out) + "\n"


def gen_review(doc) -> str:
    out = [gen_note("02_学业 — 复习计划", "review")]
    out.append("\n> 最后更新：" + fmt(doc["updatedAt"]) + "\n")
    out.append("""
## 1. 复习原则

1. **主动回忆优先于重看**：合上书回忆、做题、讲给别人听。
2. **间隔重复**：按掌握度安排下次复习；参考间隔 1 天 / 3 天 / 7 天 / 14 天 / 30 天。
3. **考试导向**：D-14 内的考试优先；一次只盯最紧的 1-2 门，不同时铺开所有科目。

掌握度参考（1-5）：`1` 完全不会 → `3` 能独立做对基础题 → `5` 能限时做对并讲清楚。

## 2. 复习队列

""")
    rows = []
    for r in doc["items"]:
        mastery = r.get("mastery") or "待评估"
        link = f"{fmt(r['examRef'])}（{fmt(r['examDate'])} {fmt(r['examTime'])}，{fmt(r['location'])}）"
        nxt = f"待排（D-14：{fmt(r['d14'])} 起）" if not r.get("nextReview") else r["nextReview"]
        rows.append(md_row(cell(r["id"]), f"{cell(r['course'])} · {cell(r['topic'])}", link, cell(mastery),
                           cell(r.get("lastReview"), "无"), nxt, cell(r["method"]), cell(r["duration"]), cell(r["status"])))
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—", "—", "—", "—", "—")]
    out.append(md_table(["ID", "课程 / 主题", "关联考试 / 作业", "掌握度（1-5）", "上次复习", "下次复习", "方式", "单次时长", "状态"], rows))
    out.append("\n## 3. 疑难清单\n")
    rows = [md_row(cell(s["question"]), cell(s["course"]), cell(s["blocker"]), cell(s["next"]), cell(s["status"]))
            for s in doc["stuck"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—")]
    out.append(md_table(["问题", "课程", "卡在哪里", "下一步 / 问谁", "状态"], rows))
    out.append("\n## 4. 复习日志（只追加）\n")
    rows = [md_row(cell(l["date"]), cell(l["ref"]), cell(l["content"]), cell(l["result"]), cell(l["nextReview"]))
            for l in doc["logs"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—")]
    out.append(md_table(["日期", "对应 R ID", "复习内容", "结果 / 掌握度变化", "下次复习"], rows))
    out.append("\n> 结构化数据：`07_WebUI/store/review.json`。")
    return "\n".join(out) + "\n"


def gen_goals(doc) -> str:
    out = [gen_note("01_目标 — 学期目标", "goals")]
    out.append(f"\n> 当前学期：{fmt(doc['term'])} ｜ 起止日期：{fmt(doc['range'])} ｜ 最后更新：{now_str()}\n")
    out.append("\n## 1. 本学期关键词（1-3 个）\n")
    out.append("、".join(doc["keywords"]) if doc["keywords"] else "待填写")
    out.append("\n\n## 2. 核心目标（最多 3 个）\n")
    rows = [md_row(cell(g["id"]), cell(g["title"]), cell(g["metric"]), cell(g["deadline"]), cell(g["area"]), cell(g["status"]))
            for g in doc["core"]]
    out.append(md_table(["ID", "目标", "衡量标准（怎么算完成）", "截止", "关联领域", "状态"], rows))
    out.append("\n## 3. 习惯目标（最多 2 个）\n")
    rows = [md_row(cell(g["id"]), cell(g["title"]), cell(g["frequency"]), cell(g["minimal"]), cell(g["track"]), cell(g["status"]))
            for g in doc["habits"]]
    out.append(md_table(["ID", "习惯", "频率 / 触发", "最小版本（状态差时也做得到的版本）", "记录位置", "状态"], rows))
    out.append("\n## 4. 本学期底线（可选）\n\n")
    out.append("- " + fmt(doc["floor"]))
    out.append("\n\n## 5. 目标调整记录\n")
    rows = [md_row(cell(a["date"]), cell(a["content"]), cell(a["reason"]), cell(a["confirmed"]), cell(a["logged"]))
            for a in doc["adjustments"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—")]
    out.append(md_table(["日期", "调整内容", "原因", "用户确认", "同步变更日志"], rows))
    out.append("\n> 约束：Agent 不得自行新增、删除或修改目标；只能提出建议。用户在 WebUI 中的直接编辑视为用户确认。\n")
    return "\n".join(out)


def gen_progress(doc) -> str:
    out = [gen_note("01_目标 — 目标进度", "progress")]
    out.append("\n## 1. 当前进度看板\n")
    rows = []
    for b in doc["board"]:
        pct = "—" if b.get("percent") in (None, "") else f"{b['percent']}%"
        rows.append(md_row(cell(b["id"]), fmt(b["title"]), fmt(b["milestone"]), pct,
                           f"{fmt(b.get('evidence'), '待填写')}（{fmt(b.get('kind'), '目标')}）", fmt(b["updated"])))
    out.append(md_table(["ID", "目标", "本月里程碑", "进度（%）", "证据 / 下一步", "更新日期"], rows))
    out.append("\n## 2. 周度进度流水（只追加）\n")
    rows = [md_row(cell(w["week"]), cell(w["step"]), cell(w["effort"]), cell(w["next"]), cell(w["source"]))
            for w in doc["weekly"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—")]
    out.append(md_table(["周起始（周一）", "本周推进了哪一步（按 G/H 编号写）", "本周投入（估计）", "下周最小下一步", "来源"], rows))
    out.append("\n## 3. 里程碑 / 证据记录（只追加）\n")
    rows = [md_row(cell(m["date"]), cell(m["ref"]), cell(m["content"]), cell(m["note"], "—"))
            for m in doc["milestones"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—")]
    out.append(md_table(["日期", "对应 ID", "达成了什么 / 证据", "备注"], rows))
    return "\n".join(out) + "\n"


def gen_reading(doc) -> str:
    out = [gen_note("03_成长 — 阅读清单", "reading")]
    out.append("\n## 1. 书单\n")
    rows = []
    for b in doc["books"]:
        rows.append(md_row(cell(b["id"]), cell(b["title"]), cell(b["author"]), cell(b["type"]), cell(b["status"]),
                           cell(b["progress"]), cell(b["start"]), cell(b["finish"]), cell(b["rating"]), cell(b["takeaway"])))
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—", "—", "—", "—", "—", "—")]
    out.append(md_table(["ID", "书名 / 文章", "作者 / 来源", "类型", "状态", "进度", "开始日期", "完成日期", "评分（1-5）", "一句话收获 / 下一步"], rows))
    out.append("\n状态可选：`想读 / 在读 / 已读 / 搁置`。类型可选：`课程 / 兴趣 / 技能 / 其他`。\n")
    out.append("\n## 2. 阅读卡片\n")
    out.append("```markdown\n### 《书名》｜B01\n- 读完日期 / 评分：\n- 一句话概括：\n- 最有用的 1-3 个点：\n- 我准备用上的一个行动：\n- 关联目标 / 课程：\n- 值得重读或推荐给谁：\n```\n")
    for c in doc["cards"]:
        out.append(f"\n### 《{fmt(c['title'])}》｜{fmt(c['id'])}\n"
                   f"- 读完日期 / 评分：{fmt(c.get('finish'), '—')} / {fmt(c.get('rating'), '—')}\n"
                   f"- 一句话概括：{fmt(c.get('summary'))}\n"
                   f"- 最有用的 1-3 个点：{fmt(c.get('points'))}\n"
                   f"- 我准备用上的一个行动：{fmt(c.get('action'))}\n"
                   f"- 关联目标 / 课程：{fmt(c.get('link'))}\n"
                   f"- 值得重读或推荐给谁：{fmt(c.get('recommend'))}\n")
    return "\n".join(out) + "\n"


def gen_ideas(doc) -> str:
    out = [gen_note("03_成长 — 灵感库", "ideas")]
    out.append("\n## 1. 想试 / 尝试中\n")
    rows = [md_row(cell(i["id"]), cell(i["date"]), cell(i["type"]), cell(i["title"]), cell(i["why"]),
                   cell(i["firstStep"]), cell(i["status"]), cell(i["review"], "—")) for i in doc["items"]]
    if not rows:
        rows = [md_row("—", "—", "—", "暂无（等待第一条被采纳的灵感）", "—", "—", "—", "—")]
    out.append(md_table(["ID", "日期", "类型", "灵感", "为什么是现在", "最小第一步", "状态", "复盘"], rows))
    out.append("\n状态可选：`想试 / 尝试中 / 有效 / 一般 / 不适合 / 搁置`。类型：`学习 / 生活 / 恢复`。\n")
    out.append("\n## 2. 灵感复盘（只追加）\n")
    rows = [md_row(cell(r["date"]), cell(r["ref"]), cell(r["result"]), cell(r["decision"]), cell(r["saved"])) for r in doc["reviews"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—", "—")]
    out.append(md_table(["日期", "对应 ID", "结果", "保留 / 调整 / 放弃", "是否写入 memory"], rows))
    out.append("\n## 3. 我的灵感偏好\n")
    p = doc["preferences"]
    out.append(md_table(["项目", "内容"], [
        md_row("对我有效的类型", cell(p["effective"])),
        md_row("我不喜欢 / 不想被推荐的", cell(p["dislike"])),
        md_row("可以接受的花费上限（单次灵感）", cell(p["budget"])),
        md_row("低能量时希望被怎么支持", cell(p["lowEnergy"])),
    ]))
    out.append("\n> 只存被采纳或尝试过的灵感；每次最多 3 个，优先 1 个学习 + 1 个生活。\n")
    return "\n".join(out) + "\n"


def gen_sleep(doc) -> str:
    t = doc["target"]
    out = [gen_note("04_生活 — 作息", "sleep")]
    out.append(f"\n> 最后更新：{fmt(doc['updatedAt'])}\n")
    out.append("\n## 1. 目标作息\n")
    wake_text = "；".join(f"{s['label']}：**{s['time']}**（{s['detail']}）" for s in t["wakeScenarios"])
    out.append(md_table(["项目", "目标", "备注"], [
        md_row("起床时间", wake_text, "按当天上午最早课程分场景"),
        md_row("上床睡觉时间", f"周日-周四 {fmt(t['bedWeekday'])}；周五、周六 {fmt(t['bedWeekend'])}", "指上床时间，非实际入睡"),
        md_row("入睡时间", fmt(t["sleepTime"]), "实际入睡记在日卡"),
        md_row("午休", fmt(t["nap"]), "可选"),
        md_row("睡前 30 分钟", f"周日-周四 {fmt(t['preSleepWeekday'])} 起；周五、周六 {fmt(t['preSleepWeekend'])} 起", "离屏、洗漱、收尾；不排高强度新内容"),
        md_row("咖啡因截止", fmt(t["caffeine"]), "可选，仅作个人提醒"),
        md_row("最晚高强度学习结束", fmt(t["latestStudy"]), "保护睡眠窗口"),
    ]))
    out.append("\n### 起床时间映射（依据课程表）\n")
    rows = [md_row(cell(w["day"]), cell(w["wake"]), cell(w["course"]), cell(w["other"], "—")) for w in doc["wakeMap"]]
    out.append(md_table(["星期", "默认起床", "对应上午最早课程", "其余周次"], rows))
    out.append("\n## 2. 固定锚点（用于排程）\n")
    rows = [md_row(cell(a["name"]), cell(a["time"]), cell(a["daily"]), cell(a["note"], "—")) for a in doc["anchors"]]
    out.append(md_table(["锚点", "时间", "是否每天固定", "备注"], rows))
    out.append("\n## 3. 每周作息汇总\n")
    rows = [md_row(cell(w["week"]), cell(w["days"]), cell(w["wakeAvg"]), cell(w["sleepAvg"]),
                   cell(w["sleepHours"]), cell(w["energy"]), cell(w["note"], "—")) for w in doc["weekly"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—", "—", "—", "暂无数据")]
    out.append(md_table(["周起始（周一）", "记录天数", "平均起床", "平均入睡", "平均睡眠（小时）", "平均精力（1-5）", "备注"], rows))
    out.append("\n## 4. 作息调整记录\n")
    rows = [md_row(cell(a["date"]), cell(a["content"]), cell(a["reason"]), cell(a["confirmed"])) for a in doc["adjustments"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—")]
    out.append(md_table(["日期", "调整内容", "原因", "用户确认"], rows))
    out.append("\n> 口径：只按有记录的天数计算；缺失不算 0；睡眠时长以用户记录为准，不反推。\n")
    return "\n".join(out) + "\n"


def gen_exercise(doc) -> str:
    g = doc["goal"]
    out = [gen_note("04_生活 — 运动", "exercise")]
    out.append("\n## 1. 我的目标与限制\n")
    out.append(md_table(["项目", "内容"], [
        md_row("周目标", cell(g["weekly"])),
        md_row("喜欢的项目", cell(g["likes"])),
        md_row("不喜欢的项目", cell(g["dislikes"])),
        md_row("身体限制 / 注意事项", cell(g["limits"])),
        md_row("可用场地 / 器材", cell(g["places"])),
    ]))
    out.append("\n## 2. 运动日志\n")
    rows = [md_row(cell(l["date"]), cell(l["activity"]), cell(l["minutes"]), cell(l["intensity"]),
                   cell(l["feeling"]), cell(l["note"], "—")) for l in doc["logs"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—", "—")]
    out.append(md_table(["日期", "项目", "时长（分钟）", "强度（轻/中/高）", "感受 / 身体反馈", "备注"], rows))
    out.append("\n## 3. 每周汇总\n")
    rows = [md_row(cell(w["week"]), cell(w["count"]), cell(w["minutes"]), cell(w["mainType"]),
                   cell(w["compare"]), cell(w["note"], "—")) for w in doc["weekly"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—", "—", "暂无数据")]
    out.append(md_table(["周起始（周一）", "次数", "总时长（分钟）", "主要类型", "与周目标相比", "备注"], rows))
    out.append("\n## 4. 最小启动与备用方案\n")
    out.append(f"- 状态差时的最小版本：{fmt(doc['starter']['minimal'])}")
    out.append(f"- 下雨或没场地时：{fmt(doc['starter']['rainy'])}")
    out.append("- 原则：**完成比强度重要**；累了休息不算失败；身体不适立即停止。\n")
    return "\n".join(out) + "\n"


def gen_diet(doc) -> str:
    c = doc["conditions"]
    out = [gen_note("04_生活 — 饮食", "diet")]
    out.append("\n## 1. 原则与条件\n")
    out.append(md_table(["项目", "内容"], [
        md_row("我的饮食目标 / 原则", cell(c["principle"])),
        md_row("过敏 / 忌口 / 宗教或习惯限制", cell(c["allergies"]) + "（必须由用户确认；未填时 Agent 不推荐新食材）"),
        md_row("就餐条件", cell(c["dining"])),
        md_row("可用厨具 / 冰箱", cell(c["kitchen"])),
        md_row("单餐或每日预算参考", cell(c["budget"]) + "（见财务文件）"),
    ]))
    out.append("\n## 2. 饮食记录\n")
    rows = [md_row(cell(l["date"]), cell(l["breakfast"]), cell(l["lunch"]), cell(l["dinner"]),
                   cell(l["snack"]), cell(l["feeling"]), cell(l["note"], "—")) for l in doc["logs"]]
    if not rows:
        rows = [md_row("—", "暂无", "—", "—", "—", "—", "—")]
    out.append(md_table(["日期", "早餐", "午餐", "晚餐", "加餐 / 饮水", "感受（饱腹/精力/肠胃）", "备注"], rows))
    out.append("\n## 3. 每周汇总\n")
    rows = [md_row(cell(w["week"]), cell(w["days"]), cell(w["breakfastDays"]), cell(w["water"]),
                   cell(w["regularity"]), cell(w["note"], "—")) for w in doc["weekly"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—", "—", "暂无数据")]
    out.append(md_table(["周起始（周一）", "记录天数", "吃早餐天数", "饮水记录", "整体规律度（自评/观察）", "备注"], rows))
    out.append("\n## 4. 想尝试的饭 / 备餐点子\n")
    rows = [md_row(cell(i["idea"]), cell(i["shopping"]), cell(i["cost"]), cell(i["scene"]), cell(i["status"]))
            for i in doc["ideas"]]
    if not rows:
        rows = [md_row("—", "—", "—", "—", "—")]
    out.append(md_table(["想法", "需要买什么", "预计花费（¥）", "适合场景", "状态"], rows))
    out.append("\n> 花费记在财务，这里只记“吃了什么、感觉如何”；不做医疗营养治疗。\n")
    return "\n".join(out) + "\n"


def _fin_num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _fin_r2(v):
    return round(v + 1e-9, 2)


def _fin_money(v):
    return "—" if v is None else f"{_fin_r2(v):.2f}"


def _fin_add(s, n):
    d = parse_date(s)
    return (d + dt.timedelta(days=n)).isoformat() if d else ""


def _fin_diff(a, b):
    da, db = parse_date(a), parse_date(b)
    return (da - db).days if da and db else None


def _fin_date_or(*vals):
    for v in vals:
        if parse_date(v):
            return str(v).strip()[:10]
    return ""


def _fin_rec_days(t):
    d = _fin_num(t.get("amortDays"))
    return min(3650, int(d)) if d and int(d) > 1 else 1


def _fin_rec_start(t):
    return _fin_date_or(t.get("amortStart"), t.get("date"))


def _fin_rec_total(t):
    d = _fin_rec_days(t)
    if d == 1:
        return _fin_num(t.get("amount")) or 0.0
    a = _fin_num(t.get("amortTotal"))
    return a if a is not None else _fin_r2((_fin_num(t.get("amount")) or 0.0) * d)


def _fin_rec_amount(t, lo, hi):
    s = _fin_rec_start(t)
    if not s:
        return 0.0
    d = _fin_rec_days(t)
    e = _fin_add(s, d - 1) if d > 1 else s
    if s > hi or e < lo:
        return 0.0
    if d == 1:
        return _fin_num(t.get("amount")) or 0.0
    a, b = max(s, lo), min(e, hi)
    return _fin_r2((_fin_num(t.get("amount")) or 0.0) * ((_fin_diff(b, a) or 0) + 1))


def _fin_sum(tx, lo, hi, typ=None, cat=None):
    return _fin_r2(sum(_fin_rec_amount(t, lo, hi) for t in tx
                       if (typ is None or t.get("type") == typ)
                       and (cat is None or t.get("category") == cat)))


def _fin_periods(st, tx, today):
    mode = st.get("periodMode") or "natural"
    dates = [t.get("date") for t in tx if parse_date(t.get("date"))]
    earliest = min(dates) if dates else today
    periods = []
    if mode == "rolling":
        days = int(_fin_num(st.get("periodDays")) or 15)
        days = max(2, min(366, days))
        base = _fin_date_or(st.get("periodAnchor")) or earliest
        diff = _fin_diff(today, base) or 0
        back = (diff // days) * days if diff > 0 else 0
        start = _fin_add(base, -back)
        for _ in range(40):
            end = _fin_add(start, days - 1)
            periods.append((start, end))
            start = _fin_add(end, 1)
            if end >= today and len(periods) >= 3:
                break
        return [p for p in periods if p[1] >= earliest]
    ms = int(_fin_num(st.get("monthStart")) or 1)
    ms = max(1, min(28, ms))
    d = parse_date(today) or dt.date.today()
    for offset in range(-2, 3):
        y = d.year + ((d.month - 1 + offset) // 12)
        m = (d.month - 1 + offset) % 12 + 1
        s = f"{y:04d}-{m:02d}-{ms:02d}"
        y2 = y + (1 if m == 12 else 0)
        m2 = 1 if m == 12 else m + 1
        e = _fin_add(f"{y2:04d}-{m2:02d}-{ms:02d}", -1)
        periods.append((s, e))
    return periods


def gen_finance(doc) -> str:
    out = [gen_note("04_生活 — 财务", "finance")]
    tx = doc["transactions"]
    st = doc.get("settings") or {}
    today = dt.date.today().isoformat()
    periods = _fin_periods(st, tx, today)
    default_budget = _fin_num(st.get("budget"))
    daily_limit = _fin_num(st.get("dailyLimit"))
    warn = int(_fin_num(st.get("alertWarn")) or 80)
    over = int(_fin_num(st.get("alertOver")) or 100)
    on = default_budget is not None or any(
        _fin_num(m.get("budget")) is not None for m in doc["monthly"])

    def budget_of(start):
        if default_budget is not None:
            return default_budget
        ym = start[:7]
        for m in doc["monthly"]:
            if m.get("month") == ym and _fin_num(m.get("budget")) is not None:
                return _fin_num(m.get("budget"))
        return None

    out.append("""
> **怎么用**：每笔收支当天记一行，类别拿不准先记“其他”或丢收件箱。Agent 在用户说“记一笔/花了/收入/预算”、R4/R5 时读取。**只记金额、类别与说明，不记银行卡号、密码、账号、身份证号。**
> 周期预算按「发放 − 消费」结转/透支；分摊记录的金额是**每天金额**，按落在统计区间内的天数累计。可从 Budget-terminal 导出的 CSV 直接导入（仅保留日期、金额、类别、备注与分摊字段）。

## 1. 周期与额度
""")
    out.append(md_table(["项目", "值"], [
        md_row("周期模式", "按月周期" if (st.get("periodMode") or "natural") == "natural" else "滚动 N 天"),
        md_row("每月起始日 / 滚动天数", cell(st.get("monthStart") or 1) + " / " + cell(st.get("periodDays") or 15)),
        md_row("账本起点", cell(st.get("periodAnchor"), "未设置")),
        md_row("默认每期预算（¥）", _fin_money(default_budget)),
        md_row("每日可用额度（¥）", _fin_money(daily_limit)),
        md_row("预警 / 超支阈值", f"{warn}% / {over}%"),
    ]))
    out.append("\n## 2. 周期预算与结转\n")
    carry = 0.0
    p_rows = []
    cur = None
    for s, e in periods:
        b = budget_of(s)
        spent = _fin_sum(tx, s, e, "支出")
        left = _fin_r2(b - spent) if b is not None else None
        if on and left is not None:
            carry = _fin_r2(carry + left)
        if s <= today <= e:
            cur = (s, e, b, spent, carry)
        p_rows.append(md_row(s + " ~ " + e, _fin_money(b), _fin_money(spent),
                             _fin_money(left), _fin_money(carry) if on else "—"))
    out.append(md_table(["周期", "发放预算（¥）", "消费（¥）", "结余 / 透支（¥）", "累计可用（¥）"], p_rows))
    lo, hi = (cur[0], cur[1]) if cur else (periods[-1] if periods else ("", today))

    out.append("\n## 3. 分类余额（当前周期）\n")
    rows = []
    for c in doc["categories"]:
        b = _fin_num(c.get("budget"))
        e = _fin_sum(tx, lo, hi, "支出", c["name"]) if lo else _fin_sum(tx, "", "9999-12-31", "支出", c["name"])
        left = _fin_r2(b - e) if b is not None else None
        ratio = f"{int(e / b * 100 + 0.5)}%" if b else "—"
        rows.append(md_row(cell(c["name"]), _fin_money(b), _fin_money(e), _fin_money(left), ratio,
                           "是" if c.get("silent") else "否", cell(c.get("note"), "—")))
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "—", "—", "暂无分类"))
    out.append(md_table(["类别", "本期额度（¥）", "本期已支出（¥）", "剩余（¥）", "使用率", "静默", "备注"], rows))
    out.append("\n> 预算为空表示未设置；Agent 不自行填预算。调整预算、修改类别需用户确认。周复盘只做小计，月末做正式结算。\n")

    out.append("\n## 4. 收支明细\n")
    rows = []
    for t in tx:
        d = _fin_rec_days(t)
        amt_text = (f"{_fin_r2(_fin_num(t.get('amount')) or 0):.2f}/天" if d > 1
                    else cell(t.get("amount"), "—"))
        s = _fin_rec_start(t)
        amort = (f"分摊 {d} 天 · 总 {_fin_money(_fin_rec_total(t))} · {s} ~ {_fin_add(s, d - 1)}"
                 if d > 1 else "")
        rows.append(md_row(f"{fmt(t.get('date'), '—')} · {fmt(t.get('id'), '—')}", cell(t.get("type")),
                           amt_text, cell(t.get("category"), "—"), cell(t.get("note"), "—"),
                           amort, "约" if t.get("approx") else ""))
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "暂无记录", "", ""))
    out.append(md_table(["日期 / ID", "类型", "金额（¥）", "类别", "说明", "分摊", "估计"], rows))
    out.append("\n规则：类型写 `支出` 或 `收入`；金额只写数字（如 `15` 或 `15.5`）；分摊记录写每天金额 + 分摊天数；退款记为负数支出或备注“退款”，由用户说明为准。用户说“大概/左右”时按口述金额记，并标“约”。\n")

    out.append("\n## 5. 固定订阅 / 周期支出\n")
    rows = [md_row(cell(s["name"]), cell(s["amount"]), cell(s["cycle"]), cell(s.get("startDate"), "—"),
                   cell(s["nextDate"]), cell(s.get("duration"), "不限"),
                   "是" if s.get("split") else "否", cell(s.get("category"), "—"),
                   cell(s["renew"]), cell(s["note"], "—")) for s in doc["subscriptions"]]
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "—", "—", "—", "—", "—", "—"))
    out.append(md_table(["项目", "金额（¥）", "周期", "首次扣费", "下次扣费", "持续次数", "分摊", "类别", "是否续费", "备注"], rows))

    out.append("\n## 6. 月度总览与结算（Agent 在 R5 生成）\n")
    rows = []
    for m in doc["monthly"]:
        month = m.get("month") or ""
        b, sv = _fin_num(m.get("budget")), _fin_num(m.get("savings"))
        if month:
            y, mo = int(month[:4]), int(month[5:7])
            y2 = y + (1 if mo == 12 else 0)
            m2 = 1 if mo == 12 else mo + 1
            e = _fin_sum(tx, month + "-01", _fin_add(f"{y2:04d}-{m2:02d}-01", -1), "支出")
        else:
            e = _fin_sum(tx, "", "9999-12-31", "支出")
        left = _fin_r2(b - e) if b is not None else None
        rows.append(md_row(cell(month, "待填写"), _fin_money(b), _fin_money(e), _fin_money(left), _fin_money(sv), cell(m.get("note"), "—")))
    if not rows:
        rows.append(md_row("待填写", "—", "—", "—", "—", "预算未填时只统计实际支出，不假设额度"))
    out.append(md_table(["月份", "月可用预算（¥）", "已支出（¥）", "剩余（¥）", "储蓄 / 备用金目标（¥）", "备注"], rows))
    out.append("\n")
    rows = [md_row(cell(s["month"]), cell(s["income"]), cell(s["expense"]), cell(s["balance"]),
                   cell(s["topCategory"]), cell(s["nextSuggestion"]), cell(s["confirmed"]))
            for s in doc["settlements"]]
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "—", "—", "—"))
    out.append(md_table(["月份", "收入（¥）", "支出（¥）", "结余（¥）", "支出最多类别", "下月预算建议", "用户确认"], rows))
    out.append(f"""
## 7. Agent 处理规则

- 记账：追加一行；按周期与类别重算；同一类别达预算 {warn}% 提示一次，达 {over}%/超支提示一次，不每笔重复；静默类别不提示。
- 分摊与周期口径：分摊成本按每天金额 × 落在统计区间内的天数计；预算结余自动结转、透支自下期扣除。
- 算术必须核对；无法确定的金额或类别标“待确认”，不估算；口述“约”的金额标注。
- 不提供投资、借贷、分期建议；不评判消费；不因超支羞辱用户，只给一个可执行的下月调整选项。
- 预算与财务底线（如“每月至少留 200 元应急”）可写入 `memory.md` 供灵感过滤；财务明细本身不进入 memory。
""")
    return "\n".join(out)


def gen_social(doc) -> str:
    r = doc["rhythm"]
    out = [gen_note("04_生活 — 社交", "social")]
    out.append("""
> **怎么用**：可选记录，不必每次社交都写。重点是观察“什么让我充电、什么让我耗电”，而不是攒人脉。姓名可用代号/昵称。Agent 在用户提到社交、或周复盘可选回顾时读取；不主动催社交。

## 1. 我的社交节奏
""")
    out.append(md_table(["项目", "内容"], [
        md_row("我对社交能量的观察", cell(r["energy"])),
        md_row("想维持的关系或活动", cell(r["maintain"])),
        md_row("目前不太想参加的", cell(r["avoid"])),
        md_row("社交边界 / 不希望被建议的", cell(r["boundary"])),
    ]))
    out.append("\n## 2. 社交记录\n")
    rows = [md_row(cell(l["date"]), cell(l["who"]), cell(l["scene"]), cell(l["initiative"]),
                   cell(l["energy"]), cell(l["note"], "—")) for l in doc["logs"]]
    if not rows:
        rows.append(md_row("—", "暂无", "—", "—", "—", "—"))
    out.append(md_table(["日期", "对象 / 群体（可用代号）", "场景", "主动 / 被动", "能量变化", "备注"], rows))
    out.append("\n能量变化可写：`充电 / 中性 / 耗电`，或简单记 `+ / 0 / -`。只记录用户愿意说的内容，不追问细节。\n")
    out.append("\n## 3. 想联系的人（可选）\n")
    rows = [md_row(cell(c["who"]), cell(c["lastContact"]), cell(c["activity"]),
                   cell(c["nextStep"]), cell(c["status"])) for c in doc["contacts"]]
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "—"))
    out.append(md_table(["对象 / 群体", "上次联系", "想一起做的事", "下一步（何时 / 怎么联系）", "状态"], rows))
    out.append("""
> 只有用户明确写了“下一步”且愿意被提醒时，Agent 才把这件事放进可选日程；不自动催促联系，不擅自代发消息。

## 4. Agent 处理规则

- 用户提到社交事件：只记事实、感受与能量变化，不评价对方，不站队，不把社交细节写进周复盘（除非用户同意或只写“本周社交负荷”这类概括）。
- 社交建议只在用户主动问“怎么拒绝/怎么开口/周末和谁出去”时给，最多 1-2 个具体做法，不施加“应该多社交”的压力。
- 独处是合法选择；不把“朋友少/没参加活动”当问题。涉及冲突、霸凌、安全风险时，优先倾听并建议寻求可信任的师长或学校支持，不擅自介入。
- 不记录他人的敏感隐私；不替用户联系任何人。
""")
    return "\n".join(out)


def gen_chores(doc) -> str:
    out = [gen_note("04_生活 — 家务", "chores")]
    out.append("""
> **怎么用**：先填“频率”和“上次完成”，Agent 才能算下次到期；频率空着时不会自动排入日程。Agent 在 R1/R3 检查到期、用户说“做完了”时更新。

## 1. 周期家务
""")
    rows = [md_row(cell(c["id"]), cell(c["name"]), cell(c["frequency"]), cell(c["estimate"]),
                   cell(c["lastDone"]), cell(c["nextDue"]), cell(c["status"], "—"), cell(c["note"], "—"))
            for c in doc["recurring"]]
    if not rows:
        rows.append(md_row("—", "暂无", "—", "—", "—", "—", "—", "—"))
    out.append(md_table(["ID", "事项", "频率", "预计用时", "上次完成", "下次到期", "状态", "备注"], rows))
    out.append("\n## 2. 一次性 / 本周家务\n")
    rows = [md_row(cell(c["id"]), cell(c["name"]), cell(c["due"]), cell(c["estimate"]),
                   cell(c["status"]), cell(c["note"], "—")) for c in doc["oneoffs"]]
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "—", "暂无"))
    out.append(md_table(["ID", "事项", "截止", "预计用时", "状态", "备注"], rows))
    out.append("\n## 3. 每周汇总（Agent 在 R4 生成）\n")
    rows = [md_row(cell(w["week"]), cell(w["done"]), cell(w["overdue"]), cell(w["note"], "—"))
            for w in doc["weekly"]]
    if not rows:
        rows.append(md_row("—", "—", "—", "暂无数据"))
    out.append(md_table(["周起始（周一）", "完成项数", "顺延 / 逾期", "备注"], rows))
    out.append("""
## 4. Agent 处理规则

- “做完了某个家务” → 更新上次完成、按频率推下次到期（频率未填则只记录完成，不推算）。
- 到期日当天在简报提醒一次；逾期并入次日简报，不连发；5-15 分钟能做完的可建议放入“碎片时间/睡前收尾前”，但不挤占睡眠。
- 用户不想被提醒某个家务 → 该项频率改“暂停/不提醒”，不催促、不说教。
- 涉及宿舍公共家务：只做个人可控制的部分，不替用户协调室友；建议用“值日表/一句协商”这类通用方法，最多一条。
""")
    return "\n".join(out)


def gen_mood(doc) -> str:
    out = [gen_note("04_生活 — 情绪", "mood")]
    out.append("""
> **重要说明**：这里是自我觉察的记录本，**不是心理诊断或治疗**。如情绪持续困扰、明显影响吃饭/睡眠/学习，或出现伤害自己的想法，请联系你信任的人、学校心理中心或当地专业机构；紧急情况请直接联系当地急救/危机干预资源。
>
> **怎么用**：不用每天写，想记时记；情绪没有好坏。Agent 在用户主动谈起情绪、给恢复类灵感、周复盘做概括时读取；不主动翻看，不在其他领域引用。

## 1. 情绪打卡
""")
    rows = [md_row(cell(c["date"]), cell(c["emotion"]), cell(c["intensity"]), cell(c["energy"]),
                   cell(c["trigger"]), cell(c["need"]), cell(c["action"])) for c in doc["checkins"]]
    if not rows:
        rows.append(md_row("—", "暂无", "—", "—", "—", "—", "—"))
    out.append(md_table(["日期", "情绪词", "强度（1-5）", "精力（1-5）", "触发 / 事件", "我需要的", "小行动 / 下一步"], rows))
    out.append("\n情绪词示例（通用）：平静、开心、有动力、焦虑、烦躁、低落、疲惫、孤单、充实、麻木。强度 1=很轻，5=很强。\n")
    out.append("\n## 2. 对我有效的恢复方式\n")
    rows = [md_row(cell(r["method"]), cell(r["minutes"]), cell(r["state"]),
                   cell(r["effective"]), cell(r["note"], "—")) for r in doc["recovery"]]
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "待填写（如 散步、洗澡、听歌、整理桌面一角、给朋友发消息、早睡）"))
    out.append(md_table(["方式", "大约耗时", "适合什么状态", "试过有效吗", "备注"], rows))
    out.append("\n## 3. 支持偏好（告诉 Agent 怎么陪你）\n")
    rows = [md_row(cell(s["scene"]), cell(s["want"]), cell(s["dontWant"])) for s in doc["support"]]
    if not rows:
        rows.append(md_row("情绪低落 / 压力大", "待填写", "待填写"))
    out.append(md_table(["场景", "我希望", "我不希望"], rows))
    out.append("\n## 4. 每周情绪汇总（Agent 在 R4 生成，仅写概括）\n")
    rows = [md_row(cell(w["week"]), cell(w["days"]), cell(w["mainEmotion"]), cell(w["avgEnergy"]),
                   cell(w["triggers"]), cell(w["support"]), cell(w["note"], "—")) for w in doc["weekly"]]
    if not rows:
        rows.append(md_row("—", "—", "—", "—", "—", "—", "暂无数据"))
    out.append(md_table(["周起始（周一）", "记录天数", "主要情绪", "平均精力（1-5）", "常见触发（概括）", "有效的支持", "备注"], rows))
    out.append("""
## 5. Agent 处理规则

- 用户表达情绪时：先复述感受、确认需求（“想让我听一听，还是一起想个小办法？”），不急着解决，不评判，不说“别想太多”。
- 情绪差/强度 ≥4 或连续 3 天低落：先关心当下安全与基本需要（吃饭、喝水、休息），可建议联系可信任的人或学校心理中心；**不诊断、不擅自联系任何人、不把内容告诉第三方**。
- 出现自伤/伤人表达：优先确认当下安全，鼓励立即联系身边可信任的人与当地紧急资源，不用“明天再说”敷衍。
- 周复盘只写概括（如“本周后半段精力偏低，社交后耗电”），不逐条复述隐私细节；用户不愿写入复盘时尊重。
""")
    return "\n".join(out)


def gen_daily_files(doc) -> dict:
    groups = {}
    for day in sorted(doc["days"], key=lambda d: str(d.get("date", ""))):
        month = str(day.get("date", ""))[:7] or "未分月"
        groups.setdefault(month, []).append(day)
    files = {}
    for month, days in groups.items():
        out = [gen_note(f"{month} 每日记录", "daily")]
        for d in days:
            title = f"## {fmt(d['date'])} {fmt(d['weekday'], '')}".rstrip()
            out.append("\n" + title + "\n")
            out.append(f"> 状态：{fmt(d['status'], '进行中')} ｜ 今日关键词：{fmt(d['keyword'], '待填写')}\n")
            out.append("\n### 今日三件事\n")
            for i, t in enumerate(d["top3"], 1):
                extra = "".join(["｜预计 " + fmt(t["estimate"]) if t.get("estimate") else "",
                                 "｜来源：" + fmt(t["source"]) if t.get("source") else ""])
                out.append(f"- [{'x' if t.get('done') else ' '}] {i}. {fmt(t['text'])}{extra}")
            out.append("\n### 时间块与实际\n")
            rows = [md_row(cell(b["time"]), cell(b["plan"]), cell(b["actual"], "—"), cell(b["note"], "—"))
                    for b in d["blocks"]]
            if not rows:
                rows.append(md_row("—", "暂无", "—", "—"))
            out.append(md_table(["时间", "计划", "实际", "备注"], rows))
            out.append("\n### 生活摘要（明细在对应领域文件，这里只写摘要）\n")
            labels = [("sleep", "睡眠"), ("energy", "精力（1-5）｜情绪"),
                      ("exercise", "运动"), ("diet", "饮食"), ("expense", "支出"),
                      ("chores", "家务"), ("social", "社交")]
            for key, label in labels:
                if key == "energy":
                    out.append(f"- 精力（1-5）：{fmt(d['summary'].get('energy'), '未记录')} ｜ 情绪：{fmt(d['summary'].get('mood'), '未记录')}")
                else:
                    out.append(f"- {label}：{fmt(d['summary'].get(key), '未记录')}")
            out.append("\n### 收尾（3 分钟）\n")
            for key, label in [("done", "今天完成了"), ("blocked", "卡在哪 / 原因"),
                               ("tomorrow", "明天最重要的一件事"), ("feedback", "想对 Agent 说 / 需要调整")]:
                out.append(f"- {label}：{fmt(d['closing'].get(key), '')}")
        files[f"05_复盘/每日记录/{month}.md"] = "\n".join(out) + "\n"
    return files


def gen_weekly_files(doc) -> dict:
    files = {}
    for w in doc["items"]:
        key = str(w.get("weekStart", ""))[:10]
        if not key:
            continue
        out = [gen_note(f"周复盘 · {key}", "weekly")]
        out.append(f"\n# 周复盘 · {fmt(w['weekStart'])} 至 {fmt(w['weekEnd'])}\n")
        out.append(f"> 状态：{fmt(w['status'], 'Agent 草稿')} ｜ 数据完整度：{fmt(w['completeness'], '无数据')} ｜ 生成日期：{fmt(w['generatedAt'])}\n>\n"
                   f"> 本周一句话：{fmt(w['oneLine'])}\n")
        out.append("\n## 1. 目标进度\n")
        out.append(md_table(["ID", "目标", "本周推进 / 证据", "状态", "下周最小一步"],
                            [md_row(cell(g["id"]), cell(g["title"]), cell(g["progress"]),
                                    cell(g["status"]), cell(g["next"])) for g in w["goals"]] or
                            [md_row("—", "—", "—", "—", "—")]))
        out.append("\n## 2. 数据盘点\n")
        out.append(md_table(["维度", "本周数据", "与上周 / 目标相比", "备注"],
                            [md_row(cell(m["dimension"]), cell(m["value"]), cell(m["compare"]), cell(m["note"]))
                             for m in w["metrics"]] or [md_row("—", "—", "—", "—")]))
        out.append("\n## 3. Keep（本周做对了什么，≤3 条）\n")
        out.extend(["- " + fmt(k["text"]) for k in w["keep"]] or ["-"])
        out.append("\n## 4. Problem（本周关键卡点，1-2 个）\n")
        out.extend([f"- 事实（引用记录）：{fmt(p['fact'])}\n- 可能原因（推测，待验证）：{fmt(p['guess'])}" for p in w["problems"]] or ["- 无"])
        out.append("\n## 5. Try（下周 1-3 个实验）\n")
        out.append(md_table(["实验", "怎么做（何时 / 何地 / 第一步）", "怎么算成功", "关联目标"],
                            [md_row(str(i), cell(t["how"]), cell(t["success"]), cell(t["goal"]))
                             for i, t in enumerate(w["tries"], 1)] or
                            [md_row("—", "—", "—", "—")]))
        out.append("\n## 6. 下周草案\n")
        dr = w["draft"]
        for k, label in [("fixed", "固定事项（课程 / 考试 / 约定）"), ("top3", "三件大事"),
                         ("due", "截止雷达（D-7 内）"), ("buffer", "预留缓冲 / 休息")]:
            out.append(f"- {label}：{fmt(dr.get(k))}")
        out.append("\n## 7. 待沉淀（按 Agent.md 第 9 节判定）\n")
        di = w["distill"]
        for k, label in [("memory", "memory.md 候选"), ("agent", "Agent.md 候选（需确认）"),
                         ("skill", "Skill.md 候选（需确认）"), ("logged", "变更日志是否已记录")]:
            out.append(f"- {label}：{fmt(di.get(k))}")
        out.append("\n## 8. 用户确认\n")
        cf = w["confirm"]
        out.append(f"- [{'x' if cf.get('done') else ' '}] 已确认本复盘")
        out.append(f"- 调整意见：{fmt(cf.get('feedback'))}")
        out.append(f"- 确认后动作：{fmt(cf.get('actions'), '更新目标进度；目标/规则变更需再次确认并记日志。')}")
        files[f"05_复盘/周复盘/{key}.md"] = "\n".join(out) + "\n"
    return files


def gen_monthly_files(doc) -> dict:
    files = {}
    for m in doc["items"]:
        key = str(m.get("month", ""))[:7]
        if not key:
            continue
        out = [gen_note(f"月复盘 · {key}", "monthly")]
        out.append(f"\n# 月复盘 · {key}\n")
        out.append(f"> 状态：{fmt(m['status'], 'Agent 草稿')} ｜ 生成日期：{fmt(m['generatedAt'])} ｜ 数据完整度：{fmt(m['completeness'], '无数据')}\n>\n"
                   f"> 本月一句话：{fmt(m['oneLine'])}\n")
        out.append("\n## 1. 目标进度与调整\n")
        out.append(md_table(["ID", "月初目标 / 里程碑", "月末证据", "进度 / 状态", "下月调整建议（需确认）"],
                            [md_row(cell(g["id"]), cell(g["start"]), cell(g["evidence"]),
                                    cell(g["status"]), cell(g["adjust"])) for g in m["goals"]] or
                            [md_row("—", "—", "—", "—", "—")]))
        out.append("\n## 2. 数据总览\n")
        out.append(md_table(["维度", "本月数据", "备注"],
                            [md_row(cell(r["dimension"]), cell(r["value"]), cell(r["note"]))
                             for r in m["metrics"]] or [md_row("—", "—", "—")]))
        out.append("\n## 3. Keep（本月做对了什么，≤3 条）\n")
        out.extend(["- " + fmt(k["text"]) for k in m["keep"]] or ["-"])
        out.append("\n## 4. Problem（本月主要卡点，1-2 个）\n")
        out.extend([f"- 事实：{fmt(p['fact'])}\n- 推测 / 可能原因：{fmt(p['guess'])}" for p in m["problems"]] or ["- 无"])
        out.append("\n## 5. 下月重点与实验（Try，≤3 条）\n")
        out.append(md_table(["重点 / 实验", "最小第一步", "怎么算成功", "关联目标"],
                            [md_row(str(i), cell(t["firstStep"]), cell(t["success"]), cell(t["goal"]))
                             for i, t in enumerate(m["tries"], 1)] or
                            [md_row("—", "—", "—", "—")]))
        out.append("\n## 6. 下月预算草案（需用户确认）\n")
        out.append(md_table(["类别", "本月预算", "本月实际", "下月建议", "理由"],
                            [md_row(cell(b["category"]), cell(b["current"]), cell(b["actual"]),
                                    cell(b["suggest"]), cell(b["reason"])) for b in m["budget"]] or
                            [md_row("—", "—", "—", "—", "—")]))
        out.append("\n## 7. 系统维护（工作流本身）\n")
        sy = m["system"]
        for k, label in [("unused", "哪些文件 / 字段一直没填"), ("friction", "哪些规则不好用"),
                         ("proposal", "建议修改"), ("logged", "已登记变更日志")]:
            out.append(f"- {label}：{fmt(sy.get(k))}")
        out.append("\n## 8. 用户确认\n")
        cf = m["confirm"]
        out.append(f"- [{'x' if cf.get('done') else ' '}] 已确认本复盘")
        out.append(f"- 目标调整（逐条确认）：{fmt(cf.get('goals'))}")
        out.append(f"- 下月预算（确认）：{fmt(cf.get('budget'))}")
        out.append(f"- 系统改进（确认后执行并记日志）：{fmt(cf.get('system'))}")
        files[f"05_复盘/月复盘/{key}.md"] = "\n".join(out) + "\n"
    return files


GENERATORS = {
    "inbox": gen_inbox, "schedule": gen_schedule, "homework": gen_homework, "exams": gen_exams,
    "review": gen_review, "goals": gen_goals, "progress": gen_progress, "reading": gen_reading,
    "ideas": gen_ideas, "sleep": gen_sleep, "exercise": gen_exercise, "diet": gen_diet,
    "finance": gen_finance, "social": gen_social, "chores": gen_chores, "mood": gen_mood,
}

DYNAMIC_GENERATORS = {"daily": gen_daily_files, "weekly": gen_weekly_files, "monthly": gen_monthly_files}
MD_DYNAMIC_DIR = {"daily": "05_复盘/每日记录", "weekly": "05_复盘/周复盘", "monthly": "05_复盘/月复盘"}


# --------------------------------------------------------------------------
# data.js / agent-context.json 生成
# --------------------------------------------------------------------------
def exam_dday(date_str, base_date):
    d = parse_date(date_str)
    return (d - base_date).days if d else None


def build_due(meta, docs, base_date):
    due = []
    exams = sorted(docs["exams"]["items"], key=lambda e: e.get("date", ""))
    upcoming = []
    for e in exams:
        d = exam_dday(e["date"], base_date)
        if d is not None and d >= 0:
            upcoming.append((d, e))
    if upcoming:
        d, e = upcoming[0]
        level = "high" if d <= 3 else ("mid" if d <= 14 else "low")
        d14 = (parse_date(e["date"]) - dt.timedelta(days=14)).strftime("%m-%d")
        due.append({"level": level, "label": "考试",
                    "text": f"{e['id']} {e['course']} · {e['date']} {e['start']} {e['location']}（D-{d}；{d14} 进入 D-14）"})
    # 作业：未完成任务，按截止日可解析时取 7 天内
    active = [t for t in docs["homework"]["items"] if t.get("status") not in ("已完成", "已取消")]
    hw_lines = []
    for t in active:
        d = exam_dday(t.get("due", ""), base_date) if t.get("due") else None
        if d is not None and d <= 7:
            level = "high" if d <= 1 else ("mid" if d <= 3 else "low")
            hw_lines.append({"level": level, "label": "作业",
                             "text": f"{t['id']} {t['course']} · {t['task']}（{t['due']}，D-{d}）"})
    due.extend(hw_lines[:3])
    if not hw_lines:
        due.append({"level": "none", "label": "作业", "text": "暂无作业条目" if not active else "近期没有 7 天内截止的作业"})
    pending = len(docs["inbox"]["items"])
    if pending:
        due.append({"level": "mid", "label": "收件箱", "text": f"{pending} 条待分拣"})
    due_chores = []
    for c in docs["chores"]["recurring"]:
        d = exam_dday(c.get("nextDue", ""), base_date)
        if d is not None and d <= 7 and c.get("status") not in ("暂停", "不提醒", "已完成"):
            level = "high" if d <= 0 else ("mid" if d <= 3 else "low")
            due_chores.append({"level": level, "label": "家务",
                               "text": f"{c['name']} · 下次到期 {c['nextDue']}（{'今天到期' if d == 0 else ('已逾期 ' + str(-d) + ' 天' if d < 0 else 'D-' + str(d))}）"})
    due.extend(due_chores[:2])
    if not due_chores:
        due.append({"level": "none", "label": "家务", "text": "频率未设置，不会自动排程"})
    return due


def domain_meta(domain, docs, base_date):
    d = docs[domain]
    if domain == "inbox":
        return f"待分拣 {len(d['items'])}"
    if domain == "schedule":
        return f"{len(d['courses'])} 条 · {len(d['noteCourses'])} 条备注课程"
    if domain == "homework":
        active = [t for t in d["items"] if t.get("status") not in ("已完成", "已取消")]
        return f"{len(active)} 项"
    if domain == "exams":
        ups = [(exam_dday(e["date"], base_date), e) for e in d["items"]]
        ups = sorted([x for x in ups if x[0] is not None and x[0] >= 0], key=lambda x: x[0])
        if ups:
            return f"{len(d['items'])} 场 · 最近 D-{ups[0][0]}"
        return f"{len(d['items'])} 场"
    if domain == "review":
        waiting = sum(1 for r in d["items"] if r.get("status") == "待启动")
        return f"{len(d['items'])} 项 · 待启动 {waiting}" if waiting else f"{len(d['items'])} 项"
    if domain == "goals":
        filled = sum(1 for g in d["core"] if str(g.get("title", "")).strip())
        return "待填写" if filled == 0 else f"{filled} / 3 核心已填"
    if domain == "progress":
        filled = sum(1 for b in d["board"] if str(b.get("evidence", "")).strip() or b.get("percent") not in (None, ""))
        return "待更新" if filled == 0 else f"已更新 {filled} / {len(d['board'])}"
    if domain == "reading":
        return f"{len(d['books'])} 本"
    if domain == "ideas":
        return f"{len(d['items'])} 条"
    if domain == "sleep":
        times = " / ".join(s["time"] for s in d["target"]["wakeScenarios"])
        return f"起床 {times}"
    if domain == "exercise":
        return f"{len(d['logs'])} 条"
    if domain == "diet":
        return f"{len(d['logs'])} 条"
    if domain == "finance":
        budget_set = any(x.get("budget") not in (None, "") for x in d["monthly"]) or any(
            x.get("budget") not in (None, "") for x in d["categories"])
        return f"{len(d['transactions'])} 笔 · {'预算已设' if budget_set else '未设预算'}"
    if domain == "social":
        return f"{len(d['logs'])} 条"
    if domain == "chores":
        due = sum(1 for c in d["recurring"] if c.get("nextDue"))
        return f"{len(d['recurring'])} 项 · 已排期 {due}"
    if domain == "mood":
        return f"{len(d['checkins'])} 次打卡"
    if domain == "daily":
        return f"{len(d['days'])} 天"
    if domain == "weekly":
        return f"{len(d['items'])} 份"
    if domain == "monthly":
        return f"{len(d['items'])} 份"
    return ""


WEEKDAY_CN = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]


def effective_today(meta, docs):
    """以真实系统日期为准：优先匹配 daily.days 中当天的日卡；否则仅当 meta.date 恰好是今天时才回退到 meta.today。"""
    d = dt.date.today()
    ds = d.strftime("%Y-%m-%d")
    wd = WEEKDAY_CN[d.weekday()]
    for day in docs.get("daily", {}).get("days", []):
        if day.get("date") == ds:
            blocks = [{"time": b.get("time", ""), "title": b.get("plan", b.get("title", "")),
                       "note": b.get("note", ""), "actual": b.get("actual", "")}
                      for b in day.get("blocks", [])]
            return {"date": ds, "weekday": wd, "dayState": day.get("status") or "进行中",
                    "keyword": day.get("keyword", ""), "status": day.get("status") or "已排程",
                    "top3": day.get("top3", []), "blocks": blocks, "note": day.get("note", "")}
    if meta.get("date") == ds:
        t = meta.get("today", {}) or {}
        return {"date": ds, "weekday": wd, "dayState": meta.get("dayState", ""),
                "keyword": meta.get("keyword", ""), "status": t.get("status") or "待规划",
                "top3": t.get("top3", []), "blocks": t.get("blocks", []), "note": t.get("note", "")}
    return {"date": ds, "weekday": wd, "dayState": "待规划", "keyword": "", "status": "待规划",
            "top3": [], "blocks": [], "note": "今日日卡尚未生成"}


def build_data_js(meta, docs):
    base_date = dt.date.today()
    ti = effective_today(meta, docs)
    cat = meta.get("domainCatalog", [])
    domains_out = []
    for item in cat:
        row = {"group": item["group"], "char": item["char"], "title": item["title"], "desc": item["desc"],
               "href": item["href"], "tone": item["tone"], "id": item["id"]}
        if item.get("kind") == "page":
            row["meta"] = domain_meta(item["id"], docs, base_date)
        else:
            row["meta"] = item.get("meta", "")
        domains_out.append(row)

    upcoming = sorted([(exam_dday(e["date"], base_date), e) for e in docs["exams"]["items"]
                       if exam_dday(e["date"], base_date) is not None and exam_dday(e["date"], base_date) >= 0],
                      key=lambda x: x[0])
    next_exam_stat = {"label": "最近考试", "value": "暂无", "sub": "暂无未来考试"}
    if upcoming:
        d, e = upcoming[0]
        next_exam_stat = {"label": "最近考试", "value": f"D-{d}", "sub": f"{e['date']} {e['course']} {e['start']} {e['location']}"}

    rem_cfg = meta.get("reminderConfig") or {}
    rem_on = bool(meta.get("reminderEnabled"))
    if rem_on and rem_cfg:
        rem_sub = " · ".join(x for x in (rem_cfg.get("channel", ""),
                                         f"每 {rem_cfg.get('intervalHours', 6)} 小时",
                                         rem_cfg.get("timezone", "")) if x)
    else:
        rem_sub = "未启用定时任务" if not rem_on else "已启用"
    stats = [
        {"label": "今日三件事", "value": ti["status"],
         "sub": "课表与作息已入，等学期目标" if not meta.get("baseline", {}).get("goals") else "课表、作息、目标已入"},
        next_exam_stat,
        {"label": "定时提醒", "value": "已启用" if rem_on else "未启用", "sub": rem_sub},
        {"label": "最小基线", "value": f"{sum(1 for k in ('schedule', 'sleep', 'goals') if meta.get('baseline', {}).get(k))} / 3",
         "sub": "课表 · 作息 已填；目标待填" if not meta.get("baseline", {}).get("goals") else "课表 · 作息 · 目标 已填"}
    ]

    today_out = {"status": ti["status"], "top3": ti["top3"], "blocks": ti["blocks"],
                 "due": build_due(meta, docs, base_date), "note": ti["note"]}

    data = {
        "meta": {"version": meta.get("version", "v0.1.0"), "generatedAt": now_str(), "date": ti["date"],
                 "weekday": ti["weekday"], "dayState": ti["dayState"], "keyword": ti["keyword"],
                 "reminderEnabled": bool(meta.get("reminderEnabled")),
                 "designReference": meta.get("designReference", "")},
        "source": "07_WebUI/store/*.json",
        "hero": meta.get("hero", {}),
        "onboarding": meta.get("onboarding", []),
        "stats": stats,
        "today": today_out,
        "domains": domains_out,
        "reminders": meta.get("reminders", []),
        "prompts": meta.get("prompts", []),
        "rules": meta.get("rules", []),
        "links": meta.get("links", []),
        "records": docs
    }
    body = json.dumps(data, ensure_ascii=False, indent=2)
    return ("// 个人工作流 WebUI 快照（由 07_WebUI/server.py 自动生成，请勿手改）\n"
            "// 结构化事实源：07_WebUI/store/*.json；离线打开页面时用作只读数据。\n"
            "window.WORKFLOW_DATA = " + body + ";\n")


def build_agent_context(meta, docs):
    base_date = dt.date.today()
    ti = effective_today(meta, docs)
    upcoming = sorted([(exam_dday(e["date"], base_date), e) for e in docs["exams"]["items"]
                       if exam_dday(e["date"], base_date) is not None and exam_dday(e["date"], base_date) >= 0],
                      key=lambda x: x[0])
    next_exam = None
    if upcoming:
        d, e = upcoming[0]
        next_exam = {"id": e["id"], "course": e["course"], "date": e["date"], "start": e["start"],
                     "location": e["location"], "seat": e["seat"], "dday": d}
    active_hw = [t for t in docs["homework"]["items"] if t.get("status") not in ("已完成", "已取消")]
    ctx = {
        "generatedAt": now_str(),
        "snapshotDate": ti["date"],
        "purpose": "供 AI 直接读取的精简结构化摘要；完整字段见 07_WebUI/store/*.json",
        "sourceOfTruth": "07_WebUI/store/<domain>.json（用户在 WebUI 的编辑已直接写入并视为用户确认）",
        "runtime": {
            "reminderEnabled": bool(meta.get("reminderEnabled")),
            "reminderConfig": meta.get("reminderConfig") or {},
        },
        "files": {"meta": "07_WebUI/store/meta.json",
                  **{d: f"07_WebUI/store/{d}.json" for d in DOMAIN_ORDER}},
        "summary": {
            "inboxPending": docs["inbox"]["items"],
            "homeworkActive": active_hw,
            "nextExam": next_exam,
            "exams": docs["exams"]["items"],
            "reviewQueue": docs["review"]["items"],
            "goalsCore": docs["goals"]["core"],
            "goalsHabits": docs["goals"]["habits"],
            "readingCount": len(docs["reading"]["books"]),
            "ideasCount": len(docs["ideas"]["items"]),
            "sleepTarget": docs["sleep"]["target"],
            "exerciseLogCount": len(docs["exercise"]["logs"]),
            "dietLogCount": len(docs["diet"]["logs"]),
            "financeTransactionCount": len(docs["finance"]["transactions"]),
            "socialLogCount": len(docs["social"]["logs"]),
            "choresRecurringCount": len(docs["chores"]["recurring"]),
            "moodCheckinCount": len(docs["mood"]["checkins"]),
            "dailyDays": len(docs["daily"]["days"]),
            "weeklyReviews": len(docs["weekly"]["items"]),
            "monthlyReviews": len(docs["monthly"]["items"]),
        },
        "counts": {
            "inboxPending": len(docs["inbox"]["items"]),
            "scheduleCourses": len(docs["schedule"]["courses"]),
            "homeworkActive": len(active_hw),
            "exams": len(docs["exams"]["items"]),
            "reviewItems": len(docs["review"]["items"]),
            "readingBooks": len(docs["reading"]["books"]),
            "ideas": len(docs["ideas"]["items"]),
            "exerciseLogs": len(docs["exercise"]["logs"]),
            "dietLogs": len(docs["diet"]["logs"]),
            "financeTransactions": len(docs["finance"]["transactions"]),
            "socialLogs": len(docs["social"]["logs"]),
            "choresRecurring": len(docs["chores"]["recurring"]),
            "moodCheckins": len(docs["mood"]["checkins"]),
            "dailyDays": len(docs["daily"]["days"]),
            "weeklyReviews": len(docs["weekly"]["items"]),
            "monthlyReviews": len(docs["monthly"]["items"]),
        },
        "privacy": "财务金额、社交与情绪明细仅保留计数，不进入 AI 摘要；需要细节时按最小必要原则单独读取对应 store/<domain>.json。"
    }
    return ctx


def regenerate_all() -> list:
    """从 store 重新生成 Markdown 镜像、data.js、agent-context.json。返回已写文件列表。"""
    meta = load_meta()
    docs = load_all()
    written = []
    for domain, target_rel in MD_TARGETS.items():
        md = GENERATORS[domain](docs[domain])
        target = ROOT / target_rel
        write_text_atomic(target, md)
        written.append(target_rel)
    for domain, fn in DYNAMIC_GENERATORS.items():
        files = fn(docs[domain])
        folder = ROOT / MD_DYNAMIC_DIR[domain]
        folder.mkdir(parents=True, exist_ok=True)
        marker = f"07_WebUI/store/{domain}.json"
        current_names = {Path(rel).name for rel in files}
        # 只清理由本服务生成且当前事实源中已不存在的镜像，绝不动 _模板.md 或手工文件
        for old in folder.glob("*.md"):
            if old.name.startswith("_"):
                continue
            try:
                if marker in old.read_text(encoding="utf-8") and old.name not in current_names:
                    old.unlink()
            except Exception:
                continue
        for rel, text in files.items():
            write_text_atomic(ROOT / rel, text)
            written.append(rel)
    write_text_atomic(BASE / "data.js", build_data_js(meta, docs))
    written.append("07_WebUI/data.js")
    write_json(AGENT_CONTEXT, build_agent_context(meta, docs))
    written.append("07_WebUI/store/agent-context.json")
    return written


# --------------------------------------------------------------------------
# HTTP 服务
# --------------------------------------------------------------------------
MIME = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".md": "text/markdown; charset=utf-8",
}


class Handler(BaseHTTPRequestHandler):
    server_version = "PersonalWorkflow/" + SERVER_VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt_str, *args):
        sys.stdout.write("[%s] %s\n" % (dt.datetime.now().strftime("%H:%M:%S"), fmt_str % args))
        sys.stdout.flush()

    # ---- helpers ----
    def _send(self, status: int, body: bytes, ctype: str, cache: str = "no-store"):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionAbortedError):
            pass

    def _json(self, status: int, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self._send(status, body, "application/json; charset=utf-8")

    def _read_body(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            raise ValueError("请求体为空")
        if length > MAX_BODY:
            raise ValueError("请求体过大")
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception as exc:
            raise ValueError("JSON 解析失败：" + str(exc))

    def _serve_static(self, path: str):
        path = urllib.parse.unquote(path)
        if path == "/":
            path = "/index.html"
        rel = path.lstrip("/")
        parts = [p for p in rel.split("/") if p]
        if not parts or any(p in ("..", ".") or "\\" in p for p in parts):
            return self._send(404, b"Not Found", "text/plain; charset=utf-8")
        # 仅允许首页、只读快照 data.js 与 domains/、assets/ 下的静态资源
        allowed = ("index.html", "data.js") if len(parts) == 1 else (
            ("domains", "assets") if parts[0] in ("domains", "assets") else ())
        if parts[0] not in allowed:
            return self._send(404, b"Not Found", "text/plain; charset=utf-8")
        target = (BASE / rel).resolve()
        try:
            target.relative_to(BASE.resolve())
        except ValueError:
            return self._send(404, b"Not Found", "text/plain; charset=utf-8")
        if not target.is_file():
            return self._send(404, b"Not Found", "text/plain; charset=utf-8")
        ext = target.suffix.lower()
        if ext not in (".html", ".css", ".js", ".svg", ".png", ".ico"):
            return self._send(404, b"Not Found", "text/plain; charset=utf-8")
        data = target.read_bytes()
        cache = "no-cache" if ext == ".html" else "no-store"
        return self._send(200, data, MIME.get(ext, "application/octet-stream"), cache)

    # ---- GET ----
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path.startswith("/api/"):
            return self._api_get(path)
        return self._serve_static(path)

    def _api_get(self, path: str):
        if path == "/api/health":
            return self._json(200, {"ok": True, "version": SERVER_VERSION, "generatedAt": now_str(),
                                    "store": str(STORE)})
        if path == "/api/state":
            meta = load_meta()
            docs = load_all()
            revs = {d: file_rev(STORE / f"{d}.json") for d in DOMAIN_ORDER}
            return self._json(200, {"ok": True, "generatedAt": now_str(), "meta": meta, "domains": docs, "revisions": revs})
        if path == "/api/context":
            if not AGENT_CONTEXT.exists():
                regenerate_all()
            return self._json(200, read_json(AGENT_CONTEXT))
        if path.startswith("/api/mirror/"):
            parsed = urllib.parse.urlparse(self.path)
            key = path.split("/")[-1]
            if key == "readme":
                target = BASE / "README.md"
            elif key in MD_TARGETS:
                target = ROOT / MD_TARGETS[key]
            elif key in MD_DYNAMIC:
                folder = ROOT / MD_DYNAMIC_DIR[key]
                query_file = urllib.parse.parse_qs(parsed.query).get("file", [""])[0]
                if query_file:
                    name = query_file if query_file.endswith(".md") else query_file + ".md"
                    if "/" in name or "\\" in name or ".." in name:
                        return self._send(400, b"Bad Request", "text/plain; charset=utf-8")
                    target = folder / name
                    if not target.is_file():
                        return self._send(404, b"Not Found", "text/plain; charset=utf-8")
                else:
                    cands = sorted(p for p in folder.glob("*.md") if not p.name.startswith("_"))
                    target = cands[-1] if cands else None
                    if not target:
                        label = {"daily": "每日记录", "weekly": "周复盘", "monthly": "月复盘"}[key]
                        hint = ("# " + label + "镜像\n\n"
                                "> 尚无已生成的" + label + "文件。在页面新增并保存后，会按日期/月份自动生成 Markdown 镜像；"
                                "模板见 `_模板.md`。\n").encode("utf-8")
                        return self._send(200, hint, "text/markdown; charset=utf-8", "no-store")
            else:
                return self._send(404, b"Not Found", "text/plain; charset=utf-8")
            if not target.is_file():
                return self._send(404, b"Not Found", "text/plain; charset=utf-8")
            return self._send(200, target.read_bytes(), "text/markdown; charset=utf-8", "no-store")
        if path.startswith("/api/domains/"):
            domain = path.split("/")[-1]
            if domain not in SCHEMA:
                return self._json(404, {"ok": False, "error": "未知领域"})
            return self._json(200, {"ok": True, "domain": domain, "data": load_domain(domain),
                                    "rev": file_rev(STORE / f"{domain}.json"), "generatedAt": now_str()})
        return self._json(404, {"ok": False, "error": "未知接口"})

    # ---- PUT ----
    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if not path.startswith("/api/domains/"):
            return self._json(404, {"ok": False, "error": "未知接口"})
        domain = path.split("/")[-1]
        if domain not in SCHEMA:
            return self._json(404, {"ok": False, "error": "未知领域"})
        try:
            payload = self._read_body()
            doc = payload.get("data") if isinstance(payload, dict) and "data" in payload else payload
            base_rev = payload.get("baseRev") if isinstance(payload, dict) else None
            with LOCK:
                validate_doc(domain, doc)
                store_path = STORE / f"{domain}.json"
                cur_rev = file_rev(store_path)
                if base_rev and cur_rev and str(base_rev) != cur_rev:
                    return self._json(409, {"ok": False, "conflict": True, "rev": cur_rev,
                                            "error": "数据已被其他来源（Agent 或另一页面）更新，已拒绝覆盖；请重新加载后再编辑。"})
                backup = backup_domain(domain)
                write_json(store_path, doc)
                append_change(domain, "save", f"backup={backup.name}")
                written = regenerate_all()
                new_rev = file_rev(store_path)
            return self._json(200, {"ok": True, "domain": domain, "data": doc, "rev": new_rev, "generatedAt": now_str(),
                                    "backup": backup.name, "generated": written})
        except ValueError as exc:
            return self._json(400, {"ok": False, "error": str(exc)})
        except Exception as exc:
            traceback.print_exc()
            return self._json(500, {"ok": False, "error": "服务器内部错误：" + str(exc)})

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/regenerate":
            try:
                with LOCK:
                    written = regenerate_all()
                return self._json(200, {"ok": True, "generated": written, "generatedAt": now_str()})
            except Exception as exc:
                return self._json(500, {"ok": False, "error": str(exc)})
        return self._json(404, {"ok": False, "error": "未知接口"})


def main():
    parser = argparse.ArgumentParser(description="个人工作流 WebUI 本地服务")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    ensure_store()
    with LOCK:
        regenerate_all()
    url = f"http://127.0.0.1:{args.port}/"
    print("=" * 56)
    print("个人工作流 WebUI 本地服务已启动")
    print("  地址：" + url)
    print("  数据：" + str(STORE))
    print("  仅监听 127.0.0.1；按 Ctrl+C 停止")
    print("=" * 56)
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError as exc:
        print(f"端口 {args.port} 启动失败：{exc}\n可改用：python server.py --port 8766")
        sys.exit(1)
    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
