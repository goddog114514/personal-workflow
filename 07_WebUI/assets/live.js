/* 个人工作流 · 实时时钟、课程时段与派生计算（无依赖；桌面应用 / WebUI / 离线快照共用）
   - 挂载 window.WF.live；纯读取，不写任何数据。
   - 课程匹配：以真实系统时间为准；用 schedule.printWeek + updatedAt 锚定校历周次，
     解析每门课的 weeks 字段判断本周是否开课，再按 start/end 判定 已结束 / 进行中 / 下一节。
   - 同时导出截止雷达 buildDue 与领域摘要 domainMeta（与 server.py / Rust 引擎同口径），
     供首页按真实日期重算。 */
(function () {
  "use strict";
  var WF = window.WF = window.WF || {};
  var DAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* ---------------- 日期与时间工具（本地时区，日期串 YYYY-MM-DD） ---------------- */
  function fmtDate(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseDate(v) {
    var m = String(v == null ? "" : v).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }
  function addDays(v, n) {
    var d = typeof v === "string" ? parseDate(v) : v;
    if (!d) return null;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }
  function dayIndex(d) { return (d.getDay() + 6) % 7; }          // 0 = 周一 … 6 = 周日
  function weekday(d) { return DAYS[dayIndex(d)]; }
  function dayDiff(aStr, bStr) {                                  // a − b，按自然日
    var a = parseDate(aStr), b = parseDate(bStr);
    if (!a || !b) return null;
    return Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
  }
  function parseHM(v) {
    var m = String(v == null ? "" : v).trim().match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function hmText(mins) { mins = Math.round(mins); return pad(Math.floor(mins / 60) % 24) + ":" + pad(mins % 60); }
  function mmdd(s) { var m = String(s || "").match(/^\d{4}-(\d{2})-(\d{2})/); return m ? m[1] + "-" + m[2] : ""; }
  function durText(mins) {
    mins = Math.max(0, Math.round(mins));
    if (mins < 1) return "不到 1 分钟";
    if (mins < 60) return mins + " 分钟";
    var h = Math.floor(mins / 60), m = mins % 60;
    return h + " 小时" + (m ? " " + m + " 分" : "");
  }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : (typeof v === "string" ? v : String(v)); }
  function truthy(v) { return !(v == null || v === false || v === "" || v === 0 || (typeof v === "number" && isNaN(v))); }
  function notIn(v, list) { return list.indexOf(v) === -1; }

  /* ---------------- 实时时钟 ---------------- */
  var override = null;                                            // 调试 / 测试用假时钟（setNow）
  function clockDate() {
    if (override) { try { var d = override(); if (d) return d; } catch (e) { /* 回退真实时间 */ } }
    return new Date();
  }
  function now() {
    var d = clockDate();
    var hh = d.getHours(), mm = d.getMinutes(), ss = d.getSeconds();
    return {
      date: fmtDate(d), weekday: weekday(d), dayIndex: dayIndex(d),
      year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
      minutes: hh * 60 + mm + ss / 60,             // 当天已过分钟（含秒的小数）
      hm: pad(hh) + ":" + pad(mm), hms: pad(hh) + ":" + pad(mm) + ":" + pad(ss)
    };
  }

  /* ---------------- 校历周次 ---------------- */
  /* 校历周次：优先使用稳定的 weekAnchor（课表打印日期所在周 = printWeek），
     其次才回退到 updatedAt，避免编辑/保存导致锚点漂移。周次按自然周（周一至周日）递增。 */
  function weekNumber(schedule, snap) {
    schedule = schedule || {};
    var m = String(schedule.printWeek || "").match(/\d+/);
    var anchor = parseDate(schedule.weekAnchor) || parseDate(schedule.updatedAt);
    if (!m || !anchor) return null;
    var anchorMon = addDays(anchor, -dayIndex(anchor));
    var curMon = addDays(parseDate(snap.date), -snap.dayIndex);
    if (!anchorMon || !curMon) return null;
    var offset = Math.round((curMon - anchorMon) / (7 * 86400000));
    return Number(m[0]) + offset;
  }
  /* 解析周次原文："0-3, 7-17 周" → [[0,3],[7,17]]；无法解析（空 / 单双周 / 其他写法）返回 null。 */
  function parseWeeks(text) {
    var s = String(text == null ? "" : text).trim();
    if (!s) return null;
    s = s.replace(/[（(][^）)]*[）)]/g, "").replace(/周/g, "").replace(/\s+/g, "").replace(/[，、;；]/g, ",").replace(/[–—~～至]/g, "-");
    if (!s || /[单双]/.test(s)) return null;
    var parts = s.split(","), out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      var m = p.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) return null;
      var a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2]);
      if (b < a) { var t = a; a = b; b = t; }
      out.push([a, b]);
    }
    return out.length ? out : null;
  }
  function weekIncludes(weeksText, week) {
    if (week == null) return true;                                 // 周次未知：不排除任何课
    var ranges = parseWeeks(weeksText);
    if (!ranges) return true;                                      // 原文无法解析：按全周显示
    for (var i = 0; i < ranges.length; i++) if (week >= ranges[i][0] && week <= ranges[i][1]) return true;
    return false;
  }
  function relDay(daysAhead) { return daysAhead === 1 ? "明天" : daysAhead === 2 ? "后天" : ""; }

  /* ---------------- 课程表时段引擎 ---------------- */
  function timetable(schedule, snap) {
    snap = snap || now();
    schedule = schedule || {};
    var courses = arr(schedule.courses);
    var sections = arr(schedule.sections).slice().sort(function (a, b) { return (Number(a.no) || 0) - (Number(b.no) || 0); });
    var week = weekNumber(schedule, snap);
    var m = snap.minutes;

    var secs = sections.map(function (s) {
      var st = parseHM(s.start), en = parseHM(s.end);
      var state = st == null || en == null ? "future" : (m >= en ? "past" : (m >= st ? "now" : "future"));
      return { no: s.no, name: s.name, periods: s.periods || "", start: st, end: en, state: state };
    });

    /* 每门课（按原始下标）的时间与本周是否开课 */
    var list = courses.map(function (c, idx) {
      var st = parseHM(c.start), en = parseHM(c.end);
      if (st == null || en == null) {
        var slot = Number(c.slot) || 1, span = Number(c.span) || 1;
        var first = null, last = null;
        for (var i = 0; i < sections.length; i++) {
          if (Number(sections[i].no) === slot) first = sections[i];
          if (Number(sections[i].no) === slot + span - 1) last = sections[i];
        }
        if (first && st == null) st = parseHM(first.start);
        if (last && en == null) en = parseHM(last.end);
      }
      if (st != null && en != null && en <= st) en += 1440;        // 跨午夜（如 23:10–00:30）
      return { idx: idx, c: c, id: str(c.id), day: c.day, start: st, end: en, active: weekIncludes(c.weeks, week) };
    });

    /* 今天实际要上的课：本周开课 + 星期匹配；同一 ID 多行（不同周次换教师）只保留本周生效的一行 */
    var seen = {}, todayAll = [];
    list.forEach(function (x) {
      if (x.day !== snap.weekday || !x.active) return;
      if (x.id) { if (seen[x.id]) return; seen[x.id] = true; }
      todayAll.push(x);
    });
    todayAll.sort(function (a, b) { return (a.start == null ? 99999 : a.start) - (b.start == null ? 99999 : b.start) || a.idx - b.idx; });

    var current = null, next = null;
    todayAll.forEach(function (x) {
      x.course = x.c;
      x.hmStart = x.start == null ? "" : hmText(x.start);
      x.hmEnd = x.end == null ? "" : hmText(x.end % 1440);
      if (x.start == null || x.end == null) { x.status = "later"; return; }
      if (m >= x.end) x.status = "done";
      else if (m >= x.start) { x.status = "now"; if (!current) current = x; }
      else { x.status = "later"; if (!next) next = x; }
    });
    if (next) next.status = "next";

    function info(x, extra) {
      var o = { idx: x.idx, id: x.id, course: x.c, start: x.start, end: x.end, status: x.status, hmStart: x.hmStart, hmEnd: x.hmEnd };
      if (extra) for (var k in extra) o[k] = extra[k];
      return o;
    }
    var currentInfo = null;
    if (current) {
      var spanLen = Math.max(1, current.end - current.start);
      currentInfo = info(current, {
        remain: current.end - m, elapsed: m - current.start,
        ratio: Math.max(0, Math.min(1, (m - current.start) / spanLen))
      });
    }
    var nextInfo = next ? info(next, { wait: next.start - m, startsAt: next.hmStart }) : null;

    /* 未来 7 天内的下一节课（今天没有或已上完时展示） */
    var nextUpcoming = null;
    for (var off = 1; off <= 7 && !nextUpcoming; off++) {
      var d = addDays(parseDate(snap.date), off);
      if (!d) break;
      var dayName = weekday(d);
      var wk = weekNumber(schedule, { date: fmtDate(d), dayIndex: dayIndex(d) });
      var seenId = {}, pick = null;
      for (var i = 0; i < list.length; i++) {
        var x = list[i];
        if (x.day !== dayName || x.start == null || x.end == null) continue;
        if (!weekIncludes(x.c.weeks, wk)) continue;
        if (x.id) { if (seenId[x.id]) continue; seenId[x.id] = true; }
        if (!pick || x.start < pick.start) pick = x;
      }
      if (pick) {
        nextUpcoming = {
          idx: pick.idx, id: pick.id, course: pick.c, day: dayName, date: fmtDate(d), daysAhead: off,
          start: pick.start, end: pick.end, hmStart: hmText(pick.start), hmEnd: hmText(pick.end % 1440),
          wait: off * 1440 + pick.start - m
        };
      }
    }

    return {
      now: snap, week: week, weekLabel: week == null ? "校历周次未锚定" : ("第 " + week + " 周"), todayDay: snap.weekday,
      sections: secs, todayAll: todayAll, current: currentInfo, next: nextInfo, nextUpcoming: nextUpcoming,
      changes: arr(schedule.changes).filter(function (c) { return c && c.date === snap.date; })
    };
  }

  /* ---------------- 每日日卡（首页“今日三件事 / 时间块”数据源） ---------------- */
  function dailyFor(daily, snap) {
    var date = typeof snap === "string" ? snap : (snap && snap.date);
    if (!date) return null;
    var days = arr(daily && daily.days);
    for (var i = 0; i < days.length; i++) if (str(days[i] && days[i].date) === date) return days[i];
    return null;
  }
  /* 时间块实时状态：past / now / later（支持 "HH:MM"、"HH:MM-HH:MM" 与跨午夜） */
  function blockState(timeText, snap) {
    snap = snap || now();
    var parts = str(timeText).split(/[-–—~～至]/);
    var st = parseHM(parts[0]);
    var en = parts.length > 1 ? parseHM(parts[1]) : st;
    if (st == null) return "";
    if (parts.length > 1 && en != null && en <= st) en += 1440;
    var m = snap.minutes;
    if (m >= (en == null ? st + 1 : en)) return "past";
    if (m >= st) return "now";
    return "later";
  }

  /* ---------------- 截止雷达（与 Rust build_due / server.py 同口径） ---------------- */
  function dueItem(level, label, text) { return { level: level, label: label, text: text }; }
  function buildDue(docs, todayStr) {
    docs = docs || {};
    var out = [];
    /* 考试：最早一场未来考试 */
    var exams = arr((docs.exams || {}).items).slice().sort(function (a, b) {
      var x = str(a.date), y = str(b.date);
      return x < y ? -1 : (x > y ? 1 : 0);
    });
    for (var i = 0; i < exams.length; i++) {
      var e = exams[i], d = dayDiff(e.date, todayStr);
      if (d != null && d >= 0) {
        var lvl = d <= 3 ? "high" : d <= 14 ? "mid" : "low";
        var ed = parseDate(e.date);
        var d14 = ed ? mmdd(fmtDate(addDays(ed, -14))) : "";
        out.push(dueItem(lvl, "考试", str(e.id) + " " + str(e.course) + " · " + str(e.date) + " " + str(e.start) + " " + str(e.location) + "（D-" + d + "；" + d14 + " 进入 D-14）"));
        break;
      }
    }
    /* 作业：未完成、7 天内截止，最多 3 条 */
    var hw = arr((docs.homework || {}).items).filter(function (t) { return notIn(t.status, ["已完成", "已取消"]); });
    var lines = [];
    hw.forEach(function (t) {
      var d = truthy(t.due) ? dayDiff(t.due, todayStr) : null;
      if (d != null && d <= 7) {
        var lvl = d <= 1 ? "high" : d <= 3 ? "mid" : "low";
        lines.push(dueItem(lvl, "作业", str(t.id) + " " + str(t.course) + " · " + str(t.task) + "（" + str(t.due) + "，D-" + d + "）"));
      }
    });
    lines.slice(0, 3).forEach(function (x) { out.push(x); });
    if (!lines.length) out.push(dueItem("none", "作业", hw.length ? "近期没有 7 天内截止的作业" : "暂无作业条目"));
    /* 收件箱 */
    var pending = arr((docs.inbox || {}).items).length;
    if (pending > 0) out.push(dueItem("mid", "收件箱", pending + " 条待分拣"));
    /* 家务：7 天内到期，最多 2 条 */
    var chores = [];
    arr((docs.chores || {}).recurring).forEach(function (c) {
      var d = dayDiff(c.nextDue, todayStr);
      if (d != null && d <= 7 && notIn(c.status, ["暂停", "不提醒", "已完成"])) {
        var lvl = d <= 0 ? "high" : d <= 3 ? "mid" : "low";
        var suffix = d === 0 ? "今天到期" : (d < 0 ? ("已逾期 " + (-d) + " 天") : ("D-" + d));
        chores.push(dueItem(lvl, "家务", str(c.name) + " · 下次到期 " + str(c.nextDue) + "（" + suffix + "）"));
      }
    });
    chores.slice(0, 2).forEach(function (x) { out.push(x); });
    if (!chores.length) out.push(dueItem("none", "家务", "频率未设置，不会自动排程"));
    return out;
  }

  /* ---------------- 领域卡片摘要（与 Rust domain_meta / server.py 同口径，按真实日期重算） ---------------- */
  function domainMeta(id, docs, todayStr) {
    var d = (docs || {})[id] || {};
    switch (id) {
      case "inbox": return "待分拣 " + arr(d.items).length;
      case "schedule": return arr(d.courses).length + " 条 · " + arr(d.noteCourses).length + " 条备注课程";
      case "homework": return arr(d.items).filter(function (t) { return notIn(t.status, ["已完成", "已取消"]); }).length + " 项";
      case "exams": {
        var ups = arr(d.items).map(function (e) { return dayDiff(e.date, todayStr); }).filter(function (x) { return x != null && x >= 0; }).sort(function (a, b) { return a - b; });
        return ups.length ? arr(d.items).length + " 场 · 最近 D-" + ups[0] : arr(d.items).length + " 场";
      }
      case "review": {
        var waiting = arr(d.items).filter(function (r) { return r.status === "待启动"; }).length;
        return waiting > 0 ? arr(d.items).length + " 项 · 待启动 " + waiting : arr(d.items).length + " 项";
      }
      case "goals": {
        var filled = arr(d.core).filter(function (g) { return str(g.title).trim() !== ""; }).length;
        return filled === 0 ? "待填写" : filled + " / 3 核心已填";
      }
      case "progress": {
        var board = arr(d.board);
        var marked = board.filter(function (b) { return str(b.evidence).trim() !== "" || !(b.percent == null || b.percent === ""); }).length;
        return marked === 0 ? "待更新" : "已更新 " + marked + " / " + board.length;
      }
      case "reading": return arr(d.books).length + " 本";
      case "ideas": return arr(d.items).length + " 条";
      case "sleep": return "起床 " + arr((d.target || {}).wakeScenarios).map(function (x) { return str(x.time); }).join(" / ");
      case "exercise": return arr(d.logs).length + " 条";
      case "diet": return arr(d.logs).length + " 条";
      case "finance": {
        var st = d.settings || {};
        var set = !(st.budget == null || st.budget === "") || arr(d.monthly).some(function (x) { return !(x.budget == null || x.budget === ""); });
        return arr(d.transactions).length + " 笔 · " + (set ? (st.periodMode === "rolling" ? "滚动 " + (st.periodDays || 15) + " 天" : "按月周期") : "仅记账");
      }
      case "social": return arr(d.logs).length + " 条";
      case "chores": {
        var due = arr(d.recurring).filter(function (c) { return truthy(c.nextDue); }).length;
        return arr(d.recurring).length + " 项 · 已排期 " + due;
      }
      case "mood": return arr(d.checkins).length + " 次打卡";
      case "daily": return arr(d.days).length + " 天";
      case "weekly": return arr(d.items).length + " 份";
      case "monthly": return arr(d.items).length + " 份";
      default: return "";
    }
  }

  /* ---------------- 订阅、时钟渲染与节拍 ---------------- */
  var listeners = [], lastKey = "", lastDate = "";
  function paintClocks(snap) {
    snap = snap || now();
    var els = document.querySelectorAll("[data-live-clock]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i], mode = el.getAttribute("data-live-clock") || "hms";
      el.textContent = mode === "hms" ? snap.hms
        : mode === "hm" ? snap.hm
        : mode === "date" ? (snap.date + " " + snap.weekday)
        : (snap.date + " " + snap.weekday + " " + snap.hms);
    }
  }
  function emit(reason, snap) {
    snap = snap || now();
    listeners.slice().forEach(function (fn) {
      try { fn({ reason: reason, now: snap }); } catch (e) { if (window.console) window.console.error(e); }
    });
  }
  /* 每秒调用：刷新所有 [data-live-clock]；跨分钟 / 跨日时通知订阅者。force=true 时无条件通知。 */
  function tick(force) {
    var snap = now();
    paintClocks(snap);
    var key = snap.date + " " + snap.hm;
    if (key === lastKey && !force) return;
    var prev = lastDate;
    lastKey = key; lastDate = snap.date;
    emit(prev && prev !== snap.date ? "day" : "minute", snap);
  }
  function start() {
    var s = now();
    lastKey = s.date + " " + s.hm; lastDate = s.date;              // 初始节拍不触发重绘
    window.setInterval(function () { tick(false); }, 1000);
    function wake() {
      var cur = now(); paintClocks(cur);
      var key = cur.date + " " + cur.hm;
      if (key !== lastKey) { var prev = lastDate; lastKey = key; lastDate = cur.date; emit(prev && prev !== cur.date ? "day" : "minute", cur); }
      emit("visible", cur);
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) wake(); });
    window.addEventListener("focus", wake);
  }

  WF.live = {
    DAYS: DAYS,
    now: now, tick: tick, paintClocks: paintClocks,
    on: function (fn) { if (typeof fn === "function") listeners.push(fn); },
    setNow: function (fn) { override = typeof fn === "function" ? fn : null; lastKey = ""; lastDate = ""; }, // 调试：注入假时钟；传 null 恢复真实时间
    fmtDate: fmtDate, parseDate: parseDate, addDays: addDays, dayIndex: dayIndex, weekday: weekday,
    dayDiff: dayDiff, parseHM: parseHM, hmText: hmText, mmdd: mmdd, durText: durText, relDay: relDay,
    weekNumber: weekNumber, parseWeeks: parseWeeks, weekIncludes: weekIncludes, timetable: timetable,
    dailyFor: dailyFor, blockState: blockState,
    buildDue: buildDue, domainMeta: domainMeta
  };
  start();
})();
