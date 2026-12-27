/* 个人工作流 · 财务页核心预算引擎与 CSV 转换器
   参考 Budget-terminal 的周期/结转/信封/分摊/筛选/图表逻辑；
   界面与配色完全沿用工作流 5 套主题变量与卡片语言，不含钱包与投资换算。
   依赖 views.js 暴露的 WF.H 与 app.js 暴露的 WF.ui；无外部依赖。 */
(function () {
  "use strict";
  var WF = window.WF = window.WF || {};
  var VIEWS = WF.VIEWS = window.WF.VIEWS = window.WF.VIEWS || {};
  var H = WF.H || {};
  var esc = H.esc || function (v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  };
  var f = function (v, d) { var s = v == null ? "" : String(v).trim(); return s || (d === undefined ? "待填写" : d); };
  var dash = function (v) { return f(v, "—"); };
  var isEmpty = function (v) { return !String(v == null ? "" : v).trim(); };
  var pill = function (t, c) { return '<span class="pill ' + (c || "") + '">' + esc(t) + '</span>'; };
  var FIN_CATS = ["餐饮", "交通", "学习 / 书籍", "日用", "社交娱乐", "运动健康", "其他"];
  var SERIES = ["var(--accent)", "var(--alt)", "var(--success)", "var(--danger)", "var(--ink-2)", "var(--accent-text)", "var(--alt-text)", "var(--faint)"];

  /* ============================================================
     1. 基础工具
     ============================================================ */
  function num(v) {
    if (v === null || v === undefined || v === "") return 0;
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function money(v) {
    var n = num(v);
    return "¥" + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  }
  function money2(v) { return "¥" + (Math.round(num(v) * 100) / 100).toFixed(2); }
  function parseDate(s) {
    if (!s) return null;
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
    return d;
  }
  function fmtDate(d) {
    if (!d) return "";
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(s, n) {
    var d = parseDate(s);
    if (!d) return "";
    d.setDate(d.getDate() + n);
    return fmtDate(d);
  }
  function dayDiff(a, b) {
    var x = parseDate(a), y = parseDate(b);
    if (!x || !y) return null;
    return Math.round((x - y) / 86400000);
  }
  function isoDate(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return "";
    var m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/) || s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (!m) return "";
    var iso = m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
    return parseDate(iso) ? iso : "";
  }
  function monthOf(s) { return String(s || "").slice(0, 7); }
  function parseAmount(raw) {
    var s = String(raw == null ? "" : raw).replace(/[¥￥,\s]/g, "");
    if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function r2(n) { return Math.round(num(n) * 100) / 100; }
  function nextId(prefix, arr, pad) {
    var max = 0;
    (arr || []).forEach(function (it) {
      var m = String(it.id || "").match(new RegExp("^" + prefix + "(\\d+)$"));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + String(max + 1).padStart(pad || 3, "0");
  }
  function fld(key, label, type, extra) {
    var o = { key: key, label: label, type: type || "text" };
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }
  function sel(key, label, options, extra) {
    var o = { key: key, label: label, type: "select", options: options };
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }
  function acts(ctx, coll, idx, opts) {
    if (!ctx.live) return "";
    opts = opts || {};
    return '<span class="edit-actions">' + (opts.extra || "") +
      '<button class="ebtn" type="button" data-act="edit" data-coll="' + esc(coll) + '" data-idx="' + idx + '">编辑</button>' +
      (opts.noDel ? "" : '<button class="ebtn is-danger" type="button" data-act="del" data-coll="' + esc(coll) + '" data-idx="' + idx + '">删除</button>') +
      '</span>';
  }
  function addBtn(ctx, coll, label, cls) {
    if (!ctx.live) return "";
    return '<button class="btn ' + (cls || "btn-soft") + ' btn-sm" type="button" data-act="add" data-coll="' + esc(coll) + '">＋ ' + esc(label) + '</button>';
  }
  function customBtn(ctx, name, label, cls, dataset) {
    if (!ctx.live) return "";
    var extra = "";
    if (dataset) Object.keys(dataset).forEach(function (k) { extra += ' data-' + k + '="' + esc(dataset[k]) + '"'; });
    return '<button class="btn ' + (cls || "btn-soft") + ' btn-sm" type="button" data-act="custom" data-custom="' + esc(name) + '"' + extra + '>' + esc(label) + '</button>';
  }
  function emptyBox(icon, title, text, compact) {
    var IC = {
      coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 10h5M9.5 14h5"/>',
      doc: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 3.5v4h4M9 12h6M9 16h4"/>'
    };
    return '<div class="empty"' + (compact ? ' style="padding: 22px 16px 24px;"' : '') + '>' +
      '<span class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24">' + (IC[icon] || IC.doc) + '</svg></span>' +
      '<p class="empty-title">' + esc(title) + '</p><p class="empty-text">' + esc(text) + '</p></div>';
  }
  function ruleList(items) {
    return '<ol class="rule-list">' + items.map(function (r, i) {
      return '<li><span class="rule-no">' + String(i + 1).padStart(2, "0") + '</span><div><strong>' + esc(r[0]) + '</strong><p>' + esc(r[1]) + '</p></div></li>';
    }).join("") + '</ol>';
  }
  function segment(name, options, active) {
    return '<div class="seg" role="tablist">' + options.map(function (o) {
      return '<button type="button" role="tab" aria-selected="' + (o.value === active ? "true" : "false") +
        '" data-act="custom" data-custom="' + esc(name) + '" data-seg="' + esc(o.value) + '">' + esc(o.label) + '</button>';
    }).join("") + '</div>';
  }

  /* ============================================================
     2. 财务引擎（周期 / 消费口径 / 结转 / 信封 / 预警）
     ============================================================ */
  function settingsOf(doc) {
    var s = doc.settings || {};
    return {
      periodMode: s.periodMode === "rolling" ? "rolling" : "natural",
      monthStart: Math.min(28, Math.max(1, Math.round(num(s.monthStart) || 1))),
      periodDays: Math.min(366, Math.max(2, Math.round(num(s.periodDays) || 15))),
      periodAnchor: parseDate(s.periodAnchor) ? s.periodAnchor : "",
      budget: (s.budget === null || s.budget === undefined || s.budget === "") ? null : num(s.budget),
      dailyLimit: (s.dailyLimit === null || s.dailyLimit === undefined || s.dailyLimit === "") ? null : num(s.dailyLimit),
      alertWarn: Math.min(100, Math.max(1, num(s.alertWarn) || 80)),
      alertOver: Math.min(300, Math.max(2, num(s.alertOver) || 100))
    };
  }
  function monthStartDay(ym, day) {
    var p = String(ym).split("-");
    return fmtDate(new Date(Number(p[0]), Number(p[1]) - 1, Math.min(day, 28)));
  }
  function nextMonthStart(start, day) {
    var d = parseDate(start);
    if (!d) return "";
    return monthStartDay(fmtDate(new Date(d.getFullYear(), d.getMonth() + 1, 1)), day);
  }
  /* 生成周期网格：从 earliest 覆盖到 today 之后一期。period = {index,start,end} */
  function buildPeriods(st, today, earliest) {
    var periods = [], anchor = st.periodAnchor, start = "", i = 0;
    if (st.periodMode === "rolling") {
      if (!anchor) anchor = earliest && parseDate(earliest) ? earliest : today;
      var diff = dayDiff(anchor, today);
      var back = diff != null && diff > 0 ? Math.floor(diff / st.periodDays) * st.periodDays : 0;
      start = addDays(anchor, -back);
      for (i = 0; i < 40; i++) {
        var end = addDays(start, st.periodDays - 1);
        periods.push({ index: i + 1, start: start, end: end });
        start = addDays(end, 1);
        if (end >= today && periods.length >= 3) break;
      }
      // 索引按 anchor 起算，向前补的周期用负向序号
      var firstAnchorDiff = Math.round(dayDiff(anchor, periods[0].start) / st.periodDays);
      periods.forEach(function (p) { p.index = p.index + firstAnchorDiff; });
      periods = periods.filter(function (p) { return p.end >= (earliest || today); });
    } else {
      var t = parseDate(today) || new Date();
      var ym = fmtDate(new Date(t.getFullYear(), t.getMonth() - 2, 1)).slice(0, 7);
      var limit = fmtDate(new Date(t.getFullYear(), t.getMonth() + 2, 1)).slice(0, 7);
      while (ym <= limit && i < 60) {
        var s = monthStartDay(ym, st.monthStart);
        var e = addDays(nextMonthStart(s, st.monthStart), -1);
        periods.push({ index: i + 1, start: s, end: e });
        ym = nextMonthStart(s, st.monthStart).slice(0, 7);
        i++;
      }
    }
    return periods;
  }
  function currentOf(periods, today) {
    for (var i = 0; i < periods.length; i++) {
      if (periods[i].start <= today && periods[i].end >= today) return periods[i];
    }
    return periods[periods.length - 1] || null;
  }
  /* 分摊记录：金额 = 每天金额，生效区间 = [amortStart, amortStart + amortDays - 1] */
  function amortDaysOf(t) {
    var d = Math.round(num(t.amortDays));
    return d > 1 ? Math.min(d, 3650) : 1;
  }
  function amortStartOf(t) { return parseDate(t.amortStart) ? t.amortStart : t.date; }
  function amortTotalOf(t) {
    var d = amortDaysOf(t);
    if (d === 1) return num(t.amount);
    return t.amortTotal != null && t.amortTotal !== "" ? num(t.amortTotal) : r2(num(t.amount) * d);
  }
  function recInWindow(t, from, to) {
    if (!from || !to || from > to) return false;
    var d = amortDaysOf(t), s = amortStartOf(t);
    if (d === 1) return s >= from && s <= to;
    var e = addDays(s, d - 1);
    return s <= to && e >= from;
  }
  function recAmountInRange(t, from, to) {
    if (!recInWindow(t, from, to)) return 0;
    var d = amortDaysOf(t);
    if (d === 1) return num(t.amount);
    var s = amortStartOf(t), e = addDays(s, d - 1);
    var lo = s > from ? s : from, hi = e < to ? e : to;
    var days = dayDiff(hi, lo);
    return days == null ? 0 : r2(num(t.amount) * (days + 1));
  }
  function sumRange(tx, from, to, opt) {
    opt = opt || {};
    var total = 0;
    tx.forEach(function (t) {
      if (opt.type && t.type !== opt.type) return;
      if (opt.category && t.category !== opt.category) return;
      total += recAmountInRange(t, from, to);
    });
    return r2(total);
  }
  function budgetOf(doc, period) {
    var st = settingsOf(doc);
    if (st.budget !== null) return st.budget;
    var monthly = doc.monthly || [];
    var ym = monthOf(period.start);
    for (var i = 0; i < monthly.length; i++) {
      if (monthly[i].month === ym && monthly[i].budget !== null && monthly[i].budget !== "" && monthly[i].budget !== undefined) {
        return num(monthly[i].budget);
      }
    }
    return null;
  }
  function ledgerOf(doc, today) {
    var st = settingsOf(doc), tx = doc.transactions || [];
    var earliest = tx.reduce(function (a, t) { return t.date && (!a || t.date < a) ? t.date : a; }, "");
    var periods = buildPeriods(st, today, earliest || today);
    var on = st.budget !== null || (doc.monthly || []).some(function (m) { return m.budget !== null && m.budget !== "" && m.budget !== undefined; });
    var carry = 0, rows = [];
    periods.forEach(function (p) {
      var b = budgetOf(doc, p), spent = sumRange(tx, p.start, p.end, { type: "支出" });
      var left = b === null ? null : r2(b - spent);
      if (on && left !== null) carry = r2(carry + left);
      rows.push({ index: p.index, start: p.start, end: p.end, budget: b, spent: spent, left: left, carry: on ? carry : null, current: p.start <= today && p.end >= today });
    });
    return { settings: st, on: on, periods: rows, current: currentOf(rows, today) || rows[rows.length - 1] || null };
  }
  function alertOf(used, limit, st) {
    if (limit === null || limit === undefined || limit <= 0) return { cls: "pill-muted", dot: "dot-off", text: "未设置额度", pct: 0 };
    var pct = Math.round(used / limit * 100);
    if (pct >= st.alertOver) return { cls: "pill-accent", dot: "dot-over", text: "已超额 " + pct + "%", pct: pct };
    if (pct >= st.alertWarn) return { cls: "pill-alt", dot: "dot-warn", text: "接近上限 " + pct + "%", pct: pct };
    return { cls: "pill-ok", dot: "dot-ok", text: "剩余 " + (100 - pct) + "%", pct: pct };
  }
  function dotHtml(a, label) {
    return '<span class="fin-dot ' + a.dot + '" aria-hidden="true"></span>' + esc(label || "") +
      (label ? ' ' : '') + '<span class="' + a.cls + '">' + esc(a.text) + '</span>';
  }
  function barHtml(ratio, cls) {
    var p = Math.max(0, Math.min(100, ratio || 0));
    return '<div class="fin-bar"><span class="fin-bar-fill ' + (cls || "") + '" style="width:' + p + '%"></span>' +
      '<i class="fin-bar-mark" style="left:' + 80 + '%" title="80% 预警"></i></div>';
  }

  /* UI 状态（纯界面，不落盘） */
  var ui = { range: "period", type: "", category: "", query: "", amount: "", chart: "bar", chartWindow: "period", showAllPeriods: false };
  function rangeBounds(ctx, led) {
    var today = ctx.today || "";
    var cur = led.current;
    if (ui.range === "today") return { from: today, to: today };
    if (ui.range === "week") {
      var d = parseDate(today);
      var off = (d.getDay() + 6) % 7;
      var from = addDays(today, -off);
      return { from: from, to: addDays(from, 6) };
    }
    if (ui.range === "month") return { from: monthOf(today) + "-01", to: addDays(nextMonthStart(monthOf(today) + "-01", 1), -1) };
    if (ui.range === "period" && cur) return { from: cur.start, to: cur.end };
    return { from: "", to: "" };
  }
  function matchQuery(t, q) {
    if (!q) return true;
    var s = q.trim().toLowerCase();
    if (!s) return true;
    if (s.charAt(0) === "#") return String(t.id || "").toLowerCase() === s.slice(1);
    return [t.id, t.date, t.category, t.note, t.amortTotal].join(" ").toLowerCase().indexOf(s) !== -1;
  }
  function matchAmount(t, expr) {
    if (!expr) return true;
    var e = expr.trim(), a = num(t.amortDays) > 1 ? num(t.amortTotal || num(t.amount) * num(t.amortDays)) : num(t.amount);
    var m = e.match(/^(>=|<=|>|<)?\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
    if (m) { var lo = Number(m[2]), hi = Number(m[3]); return a >= Math.min(lo, hi) && a <= Math.max(lo, hi); }
    m = e.match(/^(>=|<=|>|<)?\s*(\d+(?:\.\d+)?)$/);
    if (!m) return true;
    var v = Number(m[2]), op = m[1] || "=";
    return op === ">=" ? a >= v : op === "<=" ? a <= v : op === ">" ? a > v : op === "<" ? a < v : Math.abs(a - v) < 0.005;
  }
  function filteredTx(doc, ctx, led) {
    var b = rangeBounds(ctx, led);
    return (doc.transactions || []).filter(function (t) {
      if (b.from && !recInWindow(t, b.from, b.to)) return false;
      if (ui.type && t.type !== ui.type) return false;
      if (ui.category && t.category !== ui.category) return false;
      if (!matchQuery(t, ui.query)) return false;
      if (!matchAmount(t, ui.amount)) return false;
      return true;
    }).sort(function (a, b2) { return String(b2.date || "").localeCompare(String(a.date || "")); });
  }

  /* ============================================================
     3. SVG 图表（全部读 CSS 变量，5 套主题自适应）
     ============================================================ */
  function chartBar(tx, ctx, led) {
    var b = rangeBounds(ctx, led), from = b.from || (ctx.today || ""), to = b.to || (ctx.today || "");
    var buckets = [], cur = from;
    if (!parseDate(from) || !parseDate(to)) return '<div class="empty"><p class="empty-text">暂无可统计日期</p></div>';
    var days = dayDiff(to, from) + 1;
    if (days <= 0) return '<div class="empty"><p class="empty-text">暂无可统计日期</p></div>';
    var step = days > 12 ? Math.ceil(days / 12) : 1;
    while (cur <= to) {
      var end = addDays(cur, step - 1);
      if (end > to) end = to;
      buckets.push({ label: cur.slice(5), from: cur, to: end, value: sumRange(tx, cur, end, { type: "支出" }) });
      cur = addDays(end, 1);
    }
    var max = Math.max.apply(null, buckets.map(function (x) { return x.value; }).concat([1]));
    var W = 720, H = 210, padL = 48, padB = 34, padT = 18, padR = 14;
    var bw = (W - padL - padR) / buckets.length;
    var bars = buckets.map(function (x, i) {
      var h = Math.max(x.value > 0 ? 3 : 0, (x.value / max) * (H - padT - padB));
      var bx = padL + i * bw + bw * 0.18, by = H - padB - h;
      return '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + (bw * 0.64).toFixed(1) + '" height="' + h.toFixed(1) +
        '" rx="4" fill="var(--accent)" opacity="' + (x.value ? "0.88" : "0.12") + '"><title>' + esc(x.from + (x.to !== x.from ? " ~ " + x.to : "") + "：" + money2(x.value)) + '</title></rect>' +
        '<text x="' + (bx + bw * 0.32).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" fill="var(--faint)">' + esc(x.label) + '</text>' +
        (x.value ? '<text x="' + (bx + bw * 0.32).toFixed(1) + '" y="' + (by - 5).toFixed(1) + '" text-anchor="middle" font-size="10" fill="var(--muted)">' + esc(money(x.value)) + '</text>' : "");
    }).join("");
    var grid = [0, 0.5, 1].map(function (r) {
      var y = H - padB - r * (H - padT - padB);
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--line-soft)"/>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--faint)">' + esc(money(max * r)) + '</text>';
    }).join("");
    return '<svg class="fin-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="支出柱状图">' + grid + bars + '</svg>';
  }
  function chartPie(tx, ctx, led) {
    var b = rangeBounds(ctx, led);
    var map = {};
    tx.forEach(function (t) {
      if (t.type !== "支出") return;
      var c = t.category || "未分类";
      map[c] = r2((map[c] || 0) + recAmountInRange(t, b.from, b.to));
    });
    var items = Object.keys(map).map(function (k) { return { label: k, value: map[k] }; }).filter(function (x) { return x.value > 0; })
      .sort(function (a, b2) { return b2.value - a.value; });
    var total = items.reduce(function (a, x) { return a + x.value; }, 0);
    if (!total) return '<div class="empty"><p class="empty-text">当前范围没有支出记录</p></div>';
    var cx = 110, cy = 110, r = 82, start = -Math.PI / 2, arcs = "";
    items.forEach(function (x, i) {
      var sweep = x.value / total * Math.PI * 2, end = start + sweep;
      var x1 = cx + r * Math.cos(start), y1 = cy + r * Math.sin(start);
      var x2 = cx + r * Math.cos(end), y2 = cy + r * Math.sin(end);
      var large = sweep > Math.PI ? 1 : 0;
      arcs += '<path d="M ' + cx + ' ' + cy + ' L ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
        ' A ' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x2.toFixed(2) + ' ' + y2.toFixed(2) + ' Z" fill="' + SERIES[i % SERIES.length] +
        '" opacity="0.88"><title>' + esc(x.label + "：" + money2(x.value) + " (" + Math.round(x.value / total * 100) + "%)") + '</title></path>';
      start = end;
    });
    var legend = items.map(function (x, i) {
      return '<div class="fin-legend-row"><span class="fin-legend-swatch" style="background:' + SERIES[i % SERIES.length] + '"></span>' +
        '<span class="fin-legend-label">' + esc(x.label) + '</span><span class="mono">' + esc(money(x.value)) + '</span>' +
        '<span class="faint mono">' + Math.round(x.value / total * 100) + '%</span></div>';
    }).join("");
    return '<div class="fin-pie"><svg viewBox="0 0 220 220" role="img" aria-label="类别占比图">' + arcs +
      '<circle cx="' + cx + '" cy="' + cy + '" r="46" fill="var(--surface)"/>' +
      '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="11" fill="var(--faint)">合计</text>' +
      '<text x="' + cx + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="14" font-weight="650" fill="var(--ink)">' + esc(money(total)) + '</text></svg>' +
      '<div class="fin-legend">' + legend + '</div></div>';
  }
  function chartTrend(tx, ctx, led) {
    var b = rangeBounds(ctx, led), from = b.from, to = b.to;
    if (!parseDate(from) || !parseDate(to) || dayDiff(to, from) < 1) return '<div class="empty"><p class="empty-text">至少需要 2 天才能画累计趋势</p></div>';
    var days = dayDiff(to, from) + 1, step = Math.max(1, Math.ceil(days / 20));
    var points = [], cur = from, cum = 0;
    while (cur <= to) {
      var end = addDays(cur, step - 1); if (end > to) end = to;
      cum = r2(cum + sumRange(tx, cur, end, { type: "支出" }));
      points.push({ date: cur, value: cum });
      cur = addDays(end, 1);
    }
    var budget = led.current ? led.current.budget : null;
    var refEnd = budget !== null ? budget * (days / Math.max(1, (led.settings.periodMode === "rolling" ? led.settings.periodDays : 30))) : null;
    var max = Math.max.apply(null, points.map(function (x) { return x.value; }).concat(refEnd ? [refEnd] : [1]));
    var W = 720, H = 210, padL = 48, padB = 30, padT = 16, padR = 14;
    var xy = function (i, v) {
      return { x: padL + (points.length === 1 ? 0 : i / (points.length - 1) * (W - padL - padR)),
        y: H - padB - (v / max) * (H - padT - padB) };
    };
    var line = points.map(function (p, i) { var q = xy(i, p.value); return (i ? "L " : "M ") + q.x.toFixed(1) + " " + q.y.toFixed(1); }).join(" ");
    var area = line + " L " + (W - padR) + " " + (H - padB) + " L " + padL + " " + (H - padB) + " Z";
    var dots = points.map(function (p, i) {
      var q = xy(i, p.value);
      return '<circle cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="3" fill="var(--accent)"><title>' + esc(p.date + " 累计 " + money2(p.value)) + '</title></circle>';
    }).join("");
    var ref = refEnd ? '<line x1="' + padL + '" y1="' + (H - padB - refEnd / max * (H - padT - padB)).toFixed(1) +
      '" x2="' + (W - padR) + '" y2="' + (H - padB - refEnd / max * (H - padT - padB)).toFixed(1) +
      '" stroke="var(--alt)" stroke-dasharray="5 4" stroke-width="1.4"/>' : "";
    var grid = [0, 0.5, 1].map(function (r) {
      var y = H - padB - r * (H - padT - padB);
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--line-soft)"/>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--faint)">' + esc(money(max * r)) + '</text>';
    }).join("");
    return '<svg class="fin-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="累计消费趋势">' + grid + ref +
      '<path d="' + area + '" fill="var(--accent)" opacity="0.10"/><path d="' + line + '" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round"/>' + dots +
      '<text x="' + (W - padR) + '" y="12" text-anchor="end" font-size="10" fill="var(--faint)">' + esc(from.slice(5) + " ~ " + to.slice(5) + " · 累计口径") + '</text></svg>';
  }

  /* ============================================================
     4. CSV 解析器与 Budget-Terminal 转换器
     ============================================================ */
  function detectDelim(text) {
    var head = text.split(/\r?\n/)[0] || "";
    var counts = { ",": 0, "\t": 0, ";": 0 };
    Object.keys(counts).forEach(function (d) { counts[d] = head.split(d).length - 1; });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
  }
  function parseCsv(text) {
    text = String(text || "").replace(/^\uFEFF/, "");
    var delim = detectDelim(text), rows = [], row = [], cell = "", quoted = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (quoted) {
        if (ch === '"' && text.charAt(i + 1) === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delim) { row.push(cell.trim()); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text.charAt(i + 1) === "\n") i++;
        row.push(cell.trim());
        if (row.some(function (c) { return c !== ""; })) rows.push(row);
        row = []; cell = "";
      } else cell += ch;
    }
    row.push(cell.trim());
    if (row.some(function (c) { return c !== ""; })) rows.push(row);
    return rows;
  }
  var HEADER_MAP = {
    "id": "id", "date": "date", "日期": "date", "category": "category", "类别": "category",
    "amount": "amount", "金额": "amount", "amortdays": "amortDays", "分摊天数": "amortDays",
    "amorttotal": "amortTotal", "总价": "amortTotal", "note": "note", "备注": "note",
    "说明": "note", "place": "place", "地点": "place", "wallet": "wallet", "created": "created",
    "type": "type", "类型": "type", "amortstart": "amortStart", "起始日期": "amortStart"
  };
  var POSITIONAL = ["id", "date", "category", "amount", "amortDays", "amortTotal", "note", "place", "wallet", "mm", "idx", "moneyInv", "indexInv", "created"];
  function convertBtCsv(text, today) {
    var rows = parseCsv(text), ok = [], errors = [];
    if (!rows.length) return { ok: ok, errors: ["没有可解析的数据"], header: false };
    var first = rows[0].map(function (c) { return String(c).toLowerCase().replace(/[\s_-]/g, ""); });
    var hasHeader = first.some(function (c) { return c === "date" || c === "日期" || c === "amount" || c === "金额"; }) &&
      first.some(function (c) { return c === "amount" || c === "金额"; });
    var keys;
    if (hasHeader) keys = first.map(function (c) { return HEADER_MAP[c] || ""; });
    else keys = POSITIONAL;
    var start = hasHeader ? 1 : 0;
    for (var i = start; i < rows.length; i++) {
      var raw = rows[i], obj = {};
      keys.forEach(function (k, j) { if (k && raw[j] !== undefined) obj[k] = raw[j]; });
      var date = isoDate(obj.date);
      var amount = parseAmount(obj.amount);
      if (!date) { errors.push("第 " + (i + 1) + " 行：日期无法识别（" + dash(obj.date) + "）"); continue; }
      if (amount === null || amount <= 0) { errors.push("第 " + (i + 1) + " 行：金额需为正数（" + dash(obj.amount) + "）"); continue; }
      var days = Math.round(num(obj.amortDays));
      var isAmort = days > 1;
      if (isAmort && days > 3650) { errors.push("第 " + (i + 1) + " 行：分摊天数超过 3650"); continue; }
      var total = isAmort ? (parseAmount(obj.amortTotal) || r2(amount * days)) : r2(amount);
      var note = String(obj.note || "").trim();
      if (obj.place) note += (note ? " · " : "") + "[" + obj.place + "]";
      var type = (obj.type === "收入" || String(obj.type).toLowerCase() === "income") ? "收入" : "支出";
      ok.push({
        id: "", date: date, type: type, amount: r2(amount),
        category: f(obj.category, "其他"), note: note, approx: false,
        amortDays: isAmort ? days : null,
        amortTotal: isAmort ? r2(total) : null,
        amortStart: isAmort ? date : "",
        created: isoDate(obj.created) || today || date,
        _srcId: obj.id || ""
      });
    }
    return { ok: ok, errors: errors, header: hasHeader };
  }
  function toCsv(rows) {
    var cell = function (v) {
      var s = v == null ? "" : String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return "\uFEFF" + rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n";
  }
  function downloadCsv(doc, led) {
    var head = ["id", "date", "type", "amount", "category", "note", "approx", "amortDays", "amortTotal", "amortStart", "created"];
    var rows = [head].concat((doc.transactions || []).map(function (t) {
      return [t.id, t.date, t.type, t.amount, t.category, t.note, t.approx ? "约" : "", t.amortDays || "", t.amortTotal || "", t.amortStart || "", t.created || ""];
    }));
    var blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "财务明细_" + (led.current ? led.current.start : "") + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  /* ============================================================
     5. 视图定义
     ============================================================ */
  VIEWS.finance = {
    heroStat: function (doc, ctx) {
      var led = ledgerOf(doc, (ctx && ctx.today) || "");
      var cur = led.current, spent = cur ? cur.spent : 0;
      return { label: cur ? "本期支出" : "累计支出", value: money(spent), sub: (doc.transactions || []).length + " 笔记录 · 金额仅存本地" };
    },
    fieldGroups: {
      financeMeta: { label: "财务信息", path: "", fields: [fld("updatedAt", "最后更新", "text")] }
    },
    collections: {
      monthly: {
        label: "月度总览",
        fields: [fld("month", "月份", "text", { placeholder: "2026-12" }), fld("budget", "月可用预算（¥）", "number", { min: 0 }),
          fld("savings", "储蓄 / 备用金目标（¥）", "number", { min: 0 }), fld("note", "备注", "textarea", { wide: true, rows: 2 })],
        newItem: function () { return { month: "", budget: null, savings: null, note: "" }; }
      },
      categories: {
        label: "分类预算",
        fields: [fld("name", "类别", "text", { required: true }), fld("budget", "本期额度（¥）", "number", { min: 0 }),
          fld("silent", "静默（不提示超额）", "checkbox"), fld("note", "备注", "textarea", { wide: true, rows: 2 })],
        newItem: function () { return { name: "", budget: null, silent: false, note: "" }; }
      },
      transactions: {
        label: "收支",
        fields: [fld("id", "记录 ID", "text", { placeholder: "F001" }), fld("date", "记账日期", "date", { required: true }),
          sel("type", "类型", ["支出", "收入"]), fld("amount", "金额（¥）", "number", { required: true, min: 0 }),
          sel("category", "类别", FIN_CATS, { optional: true, placeholder: "不指定" }),
          fld("amortDays", "分摊天数（>1 则金额为每天金额）", "number", { min: 0, hint: "填 2 以上即按天摊到生效区间；留空为单笔" }),
          fld("amortTotal", "分摊总价（¥，选填）", "number", { min: 0, hint: "留空 = 每天金额 × 天数" }),
          fld("amortStart", "分摊起始日（默认记账日期）", "date"),
          fld("note", "说明", "text", { wide: true, placeholder: "只记金额、类别与说明，不记卡号或账号" }),
          fld("approx", "口述为“大概 / 左右”", "checkbox"),
          fld("created", "录入日", "date")],
        newItem: function (doc, today) {
          return { id: nextId("F", doc.transactions, 3), date: today || "", type: "支出", amount: null,
            category: "", amortDays: null, amortTotal: null, amortStart: "", note: "", approx: false, created: today || "" };
        }
      },
      subscriptions: {
        label: "固定订阅",
        fields: [fld("name", "项目", "text", { required: true }), fld("amount", "金额（¥）", "number", { min: 0 }),
          sel("cycle", "周期", ["每月", "每周", "每日", "每年"]), fld("startDate", "首次扣费日", "date"),
          fld("nextDate", "下次扣费", "date"), fld("duration", "持续次数（留空=不限）", "number", { min: 1 }),
          fld("category", "类别", FIN_CATS, { optional: true, placeholder: "不指定" }),
          fld("split", "展开为 1 笔分摊成本", "checkbox"),
          sel("renew", "是否续费", ["是", "否", "待确认"], { optional: true }), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { name: "", amount: null, cycle: "每月", startDate: "", nextDate: "", duration: null,
          category: "", split: false, renew: "待确认", note: "" }; }
      },
      settlements: {
        label: "月度结算",
        fields: [fld("month", "月份", "text", { required: true, placeholder: "2026-12" }),
          fld("income", "收入（¥）", "number"), fld("expense", "支出（¥）", "number"), fld("balance", "结余（¥）", "number"),
          fld("topCategory", "支出最多类别", "text"), fld("nextSuggestion", "下月预算建议", "textarea", { wide: true, rows: 2 }),
          sel("confirmed", "用户确认", ["是", "否", "待确认"], { optional: true })],
        newItem: function (doc, today) { return { month: monthOf(today), income: null, expense: null, balance: null,
          topCategory: "", nextSuggestion: "", confirmed: "待确认" }; }
      }
    },
    actions: {},
    render: function (doc, ctx) {
      var today = ctx.today || "";
      var led = ledgerOf(doc, today);
      var st = led.settings, cur = led.current;
      var tx = doc.transactions || [], cats = doc.categories || [], monthly = doc.monthly || [];
      var subs = doc.subscriptions || [], sets = doc.settlements || [];
      var curSpent = cur ? cur.spent : sumRange(tx, "", "");
      var todaySpent = today ? sumRange(tx, today, today, { type: "支出" }) : 0;
      var carry = cur ? cur.carry : null;
      var bAlert = alertOf(curSpent, cur ? cur.budget : null, st);
      var dAlert = alertOf(todaySpent, st.dailyLimit, st);
      var h = [];

      /* 概览指标 */
      h.push('<section class="metric-row section" aria-label="财务概览">' +
        '<div class="metric"><div class="metric-label">本期支出</div><div class="metric-value">' + money(curSpent) + '</div><div class="metric-sub">' + (cur ? cur.start + " ~ " + cur.end : "未确定周期") + ' · 分摊按天计入</div></div>' +
        '<div class="metric"><div class="metric-label">本期预算</div><div class="metric-value">' + (cur && cur.budget !== null ? money(cur.budget) : "未设") + '</div><div class="metric-sub">' + (led.on ? "周期结余自动结转 / 透支递减" : "仅记账模式，不计算额度") + '</div></div>' +
        '<div class="metric"><div class="metric-label">累计可用（含结转）</div><div class="metric-value">' + (carry !== null ? money(carry) : "—") + '</div><div class="metric-sub">' + (carry !== null ? (carry < 0 ? "透支将在下期扣除" : "可结转至下期") : "预算为空时不计算") + '</div></div>' +
        '<div class="metric"><div class="metric-label">今日消费</div><div class="metric-value">' + money(todaySpent) + '</div><div class="metric-sub">' + (st.dailyLimit !== null ? "每日额度 " + money(st.dailyLimit) : "未设置每日额度") + '</div></div></section>');

      /* 01 周期预算与预警 */
      var dots = [];
      cats.forEach(function (c) {
        if (c.silent || c.budget === null || c.budget === "" || c.budget === undefined) return;
        var used = cur ? sumRange(tx, cur.start, cur.end, { type: "支出", category: c.name }) : 0;
        var a = alertOf(used, num(c.budget), st);
        if (a.pct >= st.alertWarn) dots.push('<span class="fin-dot-pill">' + esc(c.name) + ' ' + dotHtml(a) + '</span>');
      });
      var recent = led.showAllPeriods ? led.periods.slice().reverse() : led.periods.slice(-6).reverse();
      var pRows = recent.map(function (p) {
        var left = p.left === null ? "—" : money(p.left);
        var leftCls = p.left !== null && p.left < 0 ? "fin-neg" : "";
        return '<tr' + (p.current ? ' class="is-current"' : '') + '><td class="mono nowrap">' + esc(p.start + " ~ " + p.end) +
          (p.current ? ' ' + pill("进行中", "pill-accent") : '') + '</td><td class="mono">' + (p.budget === null ? "—" : money(p.budget)) +
          '</td><td class="mono">' + money(p.spent) + '</td><td class="mono ' + leftCls + '">' + left +
          '</td><td class="mono ' + (p.carry !== null && p.carry < 0 ? "fin-neg" : "") + '">' + (p.carry === null ? "—" : money(p.carry)) + '</td></tr>';
      }).join("");
      var burn = "";
      if (cur && cur.budget !== null && st.periodMode === "rolling") {
        var totalDays = Math.max(1, dayDiff(cur.end, cur.start) + 1);
        var passed = Math.max(1, Math.min(totalDays, (dayDiff(today, cur.start) || 0) + 1));
        var leftDays = Math.max(1, totalDays - passed + 1);
        var daily = cur.budget / totalDays;
        burn = '按日均 ' + money(daily) + ' 估算，剩余 ' + leftDays + ' 天约可花 ' + money(Math.max(0, cur.budget - curSpent) / leftDays) + ' / 天。';
      }
      h.push('<section class="section" aria-labelledby="fin-cycle-title"><div class="section-head with-aside"><div><p class="kicker">01 / Cycle · 周期预算与结转</p>' +
        '<h2 id="fin-cycle-title">按周期看还能花多少。</h2><p class="sec-desc">消费 ÷ 预算 = 使用率；剩余自动结转下期，透支自下期扣除。预算为空时只统计实际支出。</p></div>' +
        '<div class="row-actions">' + (ctx.live ? customBtn(ctx, "fin-settings", "周期与额度", "btn-soft") : "") +
        (led.periods.length > 6 ? customBtn(ctx, "fin-periods", led.showAllPeriods ? "只看近 6 期" : "全部周期", "btn-soft") : "") + '</div></div>' +
        '<div class="panel"><div class="fin-status-row"><div><span class="fin-status-label">周期预算</span>' + dotHtml(bAlert) + '</div>' +
        '<div><span class="fin-status-label">今日额度</span>' + dotHtml(dAlert) + '</div>' +
        (dots.length ? '<div class="fin-dot-list">' + dots.join("") + '</div>' : '') + '</div>' +
        barHtml(cur && cur.budget !== null ? curSpent / cur.budget * 100 : 0, bAlert.dot === "dot-over" ? "is-over" : (bAlert.dot === "dot-warn" ? "is-warn" : "")) +
        '<p class="footnote" style="margin-top:10px;">' + (cur ? "当前周期 " + esc(cur.start + " ~ " + cur.end) + " · " : "") +
        (cur && cur.budget !== null ? "已用 " + money(curSpent) + " / " + money(cur.budget) + "（" + bAlert.pct + "%）" + (burn ? " · " + burn : "") : "未设置周期预算，仅记账模式") +
        ' · 阈值 ' + st.alertWarn + '% / ' + st.alertOver + '%</p></div>' +
        '<div class="panel panel-flush" style="margin-top:14px;"><div class="table-wrap"><table class="data-table" style="min-width:680px;"><thead><tr><th>周期</th><th>发放预算</th><th>消费</th><th>结余 / 透支</th><th>累计可用</th></tr></thead><tbody>' +
        (pRows || '<tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>') + '</tbody></table></div></div></section>');

      /* 02 类别信封 */
      var catBudget = cur ? cur.budget : null;
      var configured = cats.reduce(function (a, c) { return a + num(c.budget); }, 0);
      var cRows = cats.map(function (c, i) {
        var b = (c.budget === null || c.budget === "" || c.budget === undefined) ? null : num(c.budget);
        var used = cur ? sumRange(tx, cur.start, cur.end, { type: "支出", category: c.name }) : sumRange(tx, "", "", { type: "支出", category: c.name });
        var a = alertOf(used, b, st);
        var cls = !b ? "" : (a.dot === "dot-over" ? " is-over" : (a.dot === "dot-warn" ? " is-warn" : ""));
        return '<tr><td class="strong">' + esc(c.name) + (c.silent ? ' <span class="faint">· 静默</span>' : '') + '</td>' +
          '<td class="mono">' + (b === null ? "—" : money(b)) + '</td><td class="mono">' + money(used) + '</td>' +
          '<td class="mono">' + (b === null ? "—" : money(b - used)) + '</td>' +
          '<td style="min-width:150px;">' + (b === null ? '<span class="faint">—</span>' : '<div class="fin-cell-bar">' + barHtml(used / b * 100, cls) + '</div>') + '</td>' +
          '<td>' + (b === null ? '<span class="faint">—</span>' : '<span class="pill ' + (c.silent ? "pill-muted" : a.cls) + '">' + a.pct + '%</span>') + '</td>' +
          '<td>' + esc(f(c.note, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "categories", i) + '</td>' : '') + '</tr>';
      }).join("");
      h.push('<section class="section" aria-labelledby="fin-env-title"><div class="section-head with-aside"><div><p class="kicker">02 / Envelopes · 类别余额</p>' +
        '<h2 id="fin-env-title">钱准备做什么。</h2><p class="sec-desc">给类别分配额度不是转账，不改总预算与结转口径；达到 ' + st.alertWarn + '% / ' + st.alertOver + '% 提示一次，静默类别不提示。</p></div>' +
        '<div class="row-actions">' + pill("已配置 " + money(configured) + (catBudget !== null ? " / " + money(catBudget) : ""), "pill-muted") + addBtn(ctx, "categories", "类别") + '</div></div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width:860px;"><thead><tr><th>类别</th><th>本期额度（¥）</th><th>本期已支出（¥）</th><th>剩余（¥）</th><th>使用率</th><th>占比</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (cRows || '<tr class="is-placeholder"><td>暂无分类</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>') + '</tbody></table></div></div></section>');

      /* 03 收支明细 + 筛选 */
      var b = rangeBounds(ctx, led), shown = filteredTx(doc, ctx, led);
      var shownSum = shown.reduce(function (a, t) { return r2(a + recAmountInRange(t, b.from, b.to)); }, 0);
      var rangeOpts = [["period", "本期"], ["today", "今日"], ["week", "本周"], ["month", "本月"], ["all", "全部"]];
      var filterHtml = '<div class="fin-filter"><div class="fin-filter-seg">' + rangeOpts.map(function (o) {
        return '<button type="button" data-act="custom" data-custom="fin-filter" data-key="range" data-val="' + o[0] + '" class="' + (ui.range === o[0] ? "is-active" : "") + '">' + o[1] + '</button>';
      }).join("") + '</div><div class="fin-filter-inputs">' +
        '<input type="text" data-filter-key="query" value="' + esc(ui.query) + '" placeholder="搜索类别 / 备注 / 编号">' +
        '<select data-filter-key="category"><option value="">全部类别</option>' +
        cats.map(function (c) { return '<option value="' + esc(c.name) + '"' + (ui.category === c.name ? " selected" : "") + '>' + esc(c.name) + '</option>'; }).join("") + '</select>' +
        '<select data-filter-key="type"><option value="">全部类型</option>' +
        ["支出", "收入"].map(function (t) { return '<option value="' + t + '"' + (ui.type === t ? " selected" : "") + '>' + t + '</option>'; }).join("") + '</select>' +
        '<input type="text" data-filter-key="amount" value="' + esc(ui.amount) + '" placeholder="金额 如 >50 / 20-100">' +
        (ui.range !== "period" || ui.type || ui.category || ui.query || ui.amount ? customBtn(ctx, "fin-reset", "重置筛选", "btn-soft") : "") +
        '</div></div>';
      var tRows = shown.map(function (t, i) {
        var idx = tx.indexOf(t);
        var d = amortDaysOf(t);
        var amtRange = recAmountInRange(t, b.from, b.to);
        var amortInfo = d > 1 ? '<div class="fin-amort">分摊 ' + d + ' 天 · 总 ' + money(amortTotalOf(t)) + ' · 本范围 ' + money(amtRange) + '</div>' : "";
        return '<tr><td class="id-cell">' + esc(f(t.id, "—")) + '</td><td class="mono nowrap">' + esc(f(t.date, "—")) + '</td>' +
          '<td>' + pill(f(t.type), t.type === "收入" ? "pill-ok" : "") + '</td><td class="mono">' + money(t.amount) + (d > 1 ? ' <span class="faint">/天</span>' : '') + (t.approx ? ' <span class="faint">约</span>' : '') + '</td>' +
          '<td>' + esc(f(t.category, "—")) + '</td><td>' + esc(f(t.note, "—")) + amortInfo + '</td>' +
          '<td class="faint mono">' + esc(dash(t.created)) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "transactions", idx) + '</td>' : '') + '</tr>';
      }).join("");
      h.push('<section class="section" aria-labelledby="tx-title"><div class="section-head with-aside"><div><p class="kicker">03 / Ledger · 收支明细</p><h2 id="tx-title">' +
        (tx.length ? "每一笔，都有据可查。" : "还没有记过一笔。") + '</h2><p class="sec-desc">分摊记录填「每天金额 + 分摊天数」，各周期按落入天数自动计入；退款按你的说明记为负数支出或备注“退款”。</p></div>' +
        '<div class="row-actions">' + pill(shown.length + " 笔 · " + money(shownSum), "pill-muted") +
        (ctx.live ? customBtn(ctx, "fin-import", "导入 BT CSV") + customBtn(ctx, "fin-export", "导出 CSV") : "") +
        addBtn(ctx, "transactions", "记一笔", "btn-primary") + '</div></div>' +
        '<div class="panel panel-flush">' + filterHtml +
        '<div class="table-wrap"><table class="data-table" style="min-width:920px;"><thead><tr><th>ID</th><th>日期</th><th>类型</th><th>金额（¥）</th><th>类别</th><th>说明 / 分摊</th><th>录入日</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (tRows || '<tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>暂无匹配记录</td><td>可对 Agent 说“记一笔：午饭 15 元”，或从 Budget-terminal 导出 CSV 导入</td><td>—</td></tr>') + '</tbody></table></div>' +
        '<p class="footnote" style="padding: 13px 18px 16px; border-top: 1px solid var(--line-soft);">不记银行卡号、密码、账号、身份证号；合计以数字为准，金额只存本地。导入 Budget-terminal CSV 时仅保留日期、金额、类别、备注与分摊字段，钱包与投资列会被忽略。</p></div></section>');

      /* 04 固定订阅与分摊 */
      var subHtml = subs.length ? '<div class="item-list">' + subs.map(function (s, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(s.name) + '</strong><p>' + esc(f(s.amount, "—")) + ' 元 · ' +
          esc(f(s.cycle, "周期待填写")) + ' · 下次 ' + esc(f(s.nextDate, "待填写")) + ' · 续费 ' + esc(f(s.renew, "待确认")) +
          (s.split ? ' · 分摊' : '') + (s.duration ? ' · 共 ' + esc(s.duration) + ' 次' : '') +
          (isEmpty(s.note) ? "" : ' · ' + esc(s.note)) + '</p></div>' +
          '<div class="item-side">' + (ctx.live ? customBtn(ctx, "fin-expand-sub", "展开", "btn-soft", { "data-idx": i }) : "") + acts(ctx, "subscriptions", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("coin", "暂无固定订阅", "房租、会员、话费等周期支出可以记在这里，点「展开」生成独立账目。", true);
      var amortRows = tx.filter(function (t) { return amortDaysOf(t) > 1; }).map(function (t) {
        var s = amortStartOf(t), e = addDays(s, amortDaysOf(t) - 1);
        return '<tr><td class="id-cell">' + esc(f(t.id, "—")) + '</td><td>' + esc(f(t.category, "—")) + '</td><td class="mono">' + money(t.amount) + ' / 天</td>' +
          '<td class="mono">' + money(amortTotalOf(t)) + '</td><td class="mono">' + amortDaysOf(t) + ' 天</td>' +
          '<td class="mono nowrap">' + esc(s + " ~ " + e) + '</td><td>' + esc(f(t.note, "—")) + '</td></tr>';
      }).join("");
      h.push('<section class="section" aria-labelledby="sub-title"><div class="section-head with-aside"><div><p class="kicker">04 / Recurring · 固定订阅与分摊</p>' +
        '<h2 id="sub-title">一次支付，按天摊开。</h2></div><div class="row-actions">' + addBtn(ctx, "subscriptions", "新增订阅") + '</div></div>' +
        '<div class="grid grid-2"><div><div class="panel">' + subHtml + '</div></div><div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width:480px;"><thead><tr><th>ID</th><th>类别</th><th>每天</th><th>总价</th><th>天数</th><th>生效区间</th><th>说明</th></tr></thead><tbody>' +
        (amortRows || '<tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>暂无分摊成本</td><td>记一笔时填分摊天数即可</td></tr>') + '</tbody></table></div></div></div></div></section>');

      /* 05 图表与分析 */
      var chartBody = ui.chart === "pie" ? chartPie(tx, ctx, led) : (ui.chart === "trend" ? chartTrend(tx, ctx, led) : chartBar(tx, ctx, led));
      var catTotals = {}, from = b.from || "", to = b.to || "";
      tx.forEach(function (t) { if (t.type === "支出") catTotals[t.category || "未分类"] = r2((catTotals[t.category || "未分类"] || 0) + recAmountInRange(t, from, to)); });
      var top = Object.keys(catTotals).sort(function (x, y) { return catTotals[y] - catTotals[x]; })[0];
      var daysCount = from && to ? Math.max(1, (dayDiff(to, from) || 0) + 1) : 0;
      var insight = '<p class="footnote">' + (top ? '本范围以「' + esc(top) + '」占比最高（' + money(catTotals[top]) + '，约 ' + Math.round(catTotals[top] / Math.max(1, shownSum) * 100) + '%）；' : '') +
        (daysCount ? '日均 ' + money(shownSum / daysCount) + '。' : '') +
        (cur && cur.budget !== null && curSpent > cur.budget ? '本期已超预算 ' + money(curSpent - cur.budget) + '，下月可调低高占比类别额度或调整周期预算。' : '保持当前记录节奏，月末以结算为准。') +
        ' 只给可执行的调整选项，不评判消费。</p>';
      h.push('<section class="section" aria-labelledby="fin-chart-title"><div class="section-head with-aside"><div><p class="kicker">05 / Insights · 图表与复盘</p>' +
        '<h2 id="fin-chart-title">数字先看趋势。</h2><p class="sec-desc">图形只是可视化，数字仍可在明细与 Markdown 镜像里复制核对。</p></div>' +
        '<div class="row-actions">' + segment("fin-chart", [{ value: "bar", label: "柱状" }, { value: "pie", label: "类别占比" }, { value: "trend", label: "累计趋势" }], ui.chart) + '</div></div>' +
        '<div class="panel">' + chartBody + insight + '</div></section>');

      /* 06 月度总览与结算（保留工作流原有口径） */
      var mRows = monthly.map(function (m, i) {
        var out = tx.filter(function (t) { return t.type === "支出" && (!m.month || monthOf(t.date) === m.month); })
          .reduce(function (a, t) { return a + num(t.amount); }, 0);
        var left = (m.budget === null || m.budget === "" || m.budget === undefined) ? "—" : money(num(m.budget) - out);
        return '<tr><td class="mono nowrap">' + esc(f(m.month, "待填写")) + '</td><td class="mono">' + esc(m.budget === null || m.budget === "" ? "—" : money(m.budget)) + '</td>' +
          '<td class="mono">' + money(out) + '</td><td class="mono">' + left + '</td><td class="mono">' + esc(m.savings === null || m.savings === "" ? "—" : money(m.savings)) + '</td>' +
          '<td>' + esc(f(m.note, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "monthly", i) + '</td>' : '') + '</tr>';
      }).join("");
      var setRows = sets.map(function (s, i) {
        return '<tr><td class="mono nowrap">' + esc(f(s.month, "—")) + '</td><td class="mono">' + esc(f(s.income, "—")) + '</td><td class="mono">' + esc(f(s.expense, "—")) +
          '</td><td class="mono">' + esc(f(s.balance, "—")) + '</td><td>' + esc(f(s.topCategory, "—")) + '</td><td>' + esc(f(s.nextSuggestion, "—")) +
          '</td><td>' + esc(f(s.confirmed, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "settlements", i) + '</td>' : '') + '</tr>';
      }).join("");
      h.push('<section class="section" aria-labelledby="fin-month-title"><div class="section-head with-aside"><div><p class="kicker">06 / Monthly · 月度总览与结算</p>' +
        '<h2 id="fin-month-title">月末以结算为准。</h2><p class="sec-desc">这里的月预算作为「未设默认周期预算」时的按月来源；月末结算由 Agent 在 R5 生成草稿，经你确认。</p></div>' +
        '<div class="row-actions">' + addBtn(ctx, "monthly", "月份预算") + addBtn(ctx, "settlements", "新增结算") + '</div></div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width:780px;"><thead><tr><th>月份</th><th>月可用预算（¥）</th><th>已支出（¥）</th><th>剩余（¥）</th><th>储蓄目标（¥）</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (mRows || '<tr class="is-placeholder"><td>待填写</td><td>待填写</td><td>—</td><td>—</td><td>待填写</td><td>预算未填时只统计实际支出</td></tr>') + '</tbody></table></div></div>' +
        '<div class="panel panel-flush" style="margin-top:14px;"><div class="table-wrap"><table class="data-table" style="min-width:760px;"><thead><tr><th>月份</th><th>收入</th><th>支出</th><th>结余</th><th>最多类别</th><th>下月建议</th><th>确认</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (setRows || '<tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>暂无结算</td></tr>') + '</tbody></table></div></div></section>');

      /* 07 规则 */
      h.push('<section class="section"><div class="section-head"><p class="kicker">07 / Rules · Agent 处理规则</p><h2>记账，但不评判。</h2></div><div class="panel">' + ruleList([
        ["记账与时提示", "追加明细并按周期与类别重算；同一类别达 " + st.alertWarn + "% 提示一次，达 " + st.alertOver + "%/超支提示一次，不每笔重复；静默类别不提示。"],
        ["分摊与周期口径", "分摊成本按每天金额 × 落在统计窗口内的天数计；预算结余自动结转、透支自下期扣除；分摊总价只在明细与生效区间展示。"],
        ["算术与口径", "金额与合计必须核对；无法确定的金额或类别标“待确认”，不估算；口述“约”的金额标注。"],
        ["不越界", "不提供投资、借贷、分期建议；不评判消费；不因超支羞辱你，只给一个可执行的下月调整选项。"],
        ["隐私", "财务明细只存本地 store，AI 摘要只保留计数；预算与底线经你确认才写入 memory。CSV 导入全程在本机浏览器完成，不联网。"]
      ]) + '</div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     6. 交互动作
     ============================================================ */
  function uiApi() { return WF.ui || {}; }
  function rerender() { if (uiApi().render) uiApi().render(); }

  VIEWS.finance.actions = {
    "fin-filter": function (doc, el) {
      var key = el.getAttribute("data-key"), val = el.getAttribute("data-val");
      if (!key) return false;
      if (key === "range") ui.range = val || "period";
      else ui[key] = (el.value === undefined ? val : el.value) || "";
      rerender();
      return false;
    },
    "fin-reset": function () {
      ui.range = "period"; ui.type = ""; ui.category = ""; ui.query = ""; ui.amount = "";
      rerender();
      return false;
    },
    "fin-chart": function (doc, el) {
      var target = el.getAttribute("data-seg");
      if (target) { ui.chart = target; rerender(); }
      return false;
    },
    "fin-periods": function () { ui.showAllPeriods = !ui.showAllPeriods; rerender(); return false; },
    "fin-export": function (doc) {
      downloadCsv(doc, ledgerOf(doc, uiApi().today ? uiApi().today() : ""));
      if (uiApi().toast) uiApi().toast("已导出 CSV 明细");
      return false;
    },
    "fin-settings": async function (doc, el, api) {
      var st = settingsOf(doc);
      var fields = [
        sel("periodMode", "周期模式", [{ value: "natural", label: "按月周期" }, { value: "rolling", label: "滚动 N 天" }]),
        fld("monthStart", "每月起始日（1-28，按月模式）", "number", { min: 1, max: 28 }),
        fld("periodDays", "周期天数（2-366，滚动模式）", "number", { min: 2, max: 366 }),
        fld("periodAnchor", "滚动起点 / 账本起点（YYYY-MM-DD）", "date"),
        fld("budget", "默认每期预算（¥，留空 = 按月总览来源）", "number", { min: 0 }),
        fld("dailyLimit", "每日可用额度（¥，选填）", "number", { min: 0 }),
        fld("alertWarn", "预警阈值（%）", "number", { min: 1, max: 100 }),
        fld("alertOver", "超支阈值（%）", "number", { min: 2, max: 300 })
      ];
      var vals = await api.openForm({ title: "周期与额度设置", sub: "按周期自动计算结余结转、透支递减与预警状态。", fields: fields, values: st, submitLabel: "保存设置" });
      if (!vals) return false;
      doc.settings = Object.assign({}, doc.settings, {
        periodMode: vals.periodMode,
        monthStart: vals.monthStart == null ? 1 : Math.min(28, Math.max(1, Math.round(vals.monthStart))),
        periodDays: vals.periodDays == null ? 15 : Math.min(366, Math.max(2, Math.round(vals.periodDays))),
        periodAnchor: vals.periodAnchor || "",
        budget: vals.budget == null ? null : vals.budget,
        dailyLimit: vals.dailyLimit == null ? null : vals.dailyLimit,
        alertWarn: Math.min(100, Math.max(1, vals.alertWarn == null ? 80 : vals.alertWarn)),
        alertOver: Math.min(300, Math.max(2, vals.alertOver == null ? 100 : vals.alertOver))
      });
      return true;
    },
    "fin-expand-sub": async function (doc, el, api) {
      var idx = Number(el.getAttribute("data-idx"));
      var s = (doc.subscriptions || [])[idx];
      if (!s || !s.amount || num(s.amount) <= 0) { api.toast("请先填写有效金额"); return false; }
      var start = isoDate(s.startDate) || isoDate(s.nextDate) || api.today;
      if (!start) { api.toast("请填写首次扣费日"); return false; }
      var step = function (d, n) {
        var x = parseDate(d);
        if (!x) return "";
        if (s.cycle === "每日") return addDays(d, n);
        if (s.cycle === "每周") return addDays(d, n * 7);
        if (s.cycle === "每年") return fmtDate(new Date(x.getFullYear() + n, x.getMonth(), x.getDate()));
        var day = Math.min(x.getDate(), 28);
        return monthStartDay(fmtDate(new Date(x.getFullYear(), x.getMonth() + n, 1)), day);
      };
      var limit = Math.min(500, Math.max(1, Math.round(num(s.duration) || 12)));
      var dates = [];
      for (var i = 0; i < limit; i++) { var d = step(start, i); if (d) dates.push(d); }
      if (!dates.length) return false;
      var tx = doc.transactions = doc.transactions || [];
      var tag = "[订阅:" + s.name + "]";
      var exist = {};
      tx.forEach(function (t) { if (String(t.note || "").indexOf(tag) !== -1) exist[t.date] = true; });
      var added = 0;
      if (s.split) {
        var total = r2(num(s.amount) * dates.length);
        var days = Math.max(2, dayDiff(dates[dates.length - 1], dates[0]) + 1);
        if (!exist[dates[0]]) {
          tx.push({ id: nextId("F", tx, 3), date: dates[0], type: "支出", amount: r2(total / days),
            category: s.category || "其他", amortDays: days, amortTotal: total, amortStart: dates[0],
            note: (s.note ? s.note + " · " : "") + tag, approx: false, created: api.today });
          added = 1;
        }
      } else {
        dates.forEach(function (d) {
          if (exist[d]) return;
          tx.push({ id: nextId("F", tx, 3), date: d, type: "支出", amount: r2(num(s.amount)),
            category: s.category || "其他", note: (s.note ? s.note + " · " : "") + tag, approx: false, created: api.today });
          added++;
        });
      }
      if (!added) { api.toast("该订阅已展开过，未重复生成"); return false; }
      api.toast("已展开 " + added + " 笔到账目（重复展开会自动跳过）");
      return true;
    },
    "fin-import": async function (doc, el, api) {
      return await openImportDialog(doc, api);
    }
  };

  /* ---------------- CSV 导入弹窗（纯本地） ---------------- */
  async function openImportDialog(doc, api) {
    return new Promise(function (resolve) {
      var overlay = document.createElement("div");
      overlay.className = "wf-modal";
      overlay.innerHTML = '<div class="wf-dialog fin-import-dialog" role="dialog" aria-modal="true" aria-label="导入 Budget-terminal CSV">' +
        '<div class="wf-dialog-head"><h3>导入 Budget-terminal CSV</h3><p>仅在本机浏览器解析；日期、金额、类别、备注与分摊字段会写入 store/finance.json，钱包与投资列忽略。</p></div>' +
        '<div class="wf-form">' +
        '<div class="wf-field"><label>选择 CSV 文件</label><input type="file" accept=".csv,text/csv,text/plain" data-imp="file"><span class="wf-hint">对应 Budget-terminal「导出 ▾ → 导出 .csv（明细）」</span></div>' +
        '<div class="wf-field"><label>或粘贴 CSV 内容</label><textarea data-imp="text" rows="7" placeholder="id,date,category,amount,amortDays,amortTotal,note,place,wallet,mm,idx,moneyInv,indexInv,created"></textarea></div>' +
        '<div class="fin-import-preview" data-imp="preview">等待选择文件或粘贴内容…</div>' +
        '<div class="wf-error" role="alert"></div></div>' +
        '<div class="wf-dialog-foot"><button type="button" class="btn btn-secondary" data-imp="cancel">取消</button>' +
        '<button type="button" class="btn btn-soft" data-imp="parse">预览解析</button>' +
        '<button type="button" class="btn btn-primary" data-imp="ok" disabled>确认追加</button></div></div>';
      document.body.appendChild(overlay);
      var parsed = null;
      var textEl = overlay.querySelector('[data-imp="text"]');
      var fileEl = overlay.querySelector('[data-imp="file"]');
      var prevEl = overlay.querySelector('[data-imp="preview"]');
      var okBtn = overlay.querySelector('[data-imp="ok"]');
      var errEl = overlay.querySelector(".wf-error");

      function close(val) {
        document.removeEventListener("keydown", onKey);
        overlay.remove();
        resolve(val);
      }
      function onKey(e) { if (e.key === "Escape") { e.preventDefault(); close(false); } }
      document.addEventListener("keydown", onKey);
      overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) close(false); });
      overlay.querySelector('[data-imp="cancel"]').addEventListener("click", function () { close(false); });
      overlay.querySelector('[data-imp="parse"]').addEventListener("click", doParse);
      okBtn.addEventListener("click", function () {
        if (!parsed || !parsed.ok.length) return;
        var tx = doc.transactions = doc.transactions || [];
        var cats = doc.categories = doc.categories || [];
        var names = {};
        cats.forEach(function (c) { names[c.name] = true; });
        parsed.ok.forEach(function (r) {
          r.id = nextId("F", tx, 3);
          delete r._srcId;
          tx.push(r);
          if (r.category && !names[r.category]) { names[r.category] = true; cats.push({ name: r.category, budget: null, silent: false, note: "CSV 导入自动补充" }); }
        });
        close(true);
      });
      fileEl.addEventListener("change", function () {
        var file = fileEl.files && fileEl.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          textEl.value = String(reader.result || "");
          doParse();
        };
        reader.readAsText(file, "utf-8");
      });
      function doParse() {
        var result = convertBtCsv(textEl.value, api.today);
        parsed = result;
        var dates = result.ok.map(function (r) { return r.date; }).sort();
        var amort = result.ok.filter(function (r) { return r.amortDays; }).length;
        var cats = {}; result.ok.forEach(function (r) { cats[r.category] = true; });
        var errText = result.errors.length
          ? '<div class="fin-import-errs"><strong>跳过 ' + result.errors.length + ' 行</strong><ul>' +
            result.errors.slice(0, 5).map(function (e) { return '<li>' + esc(e) + '</li>'; }).join("") +
            (result.errors.length > 5 ? '<li>…其余 ' + (result.errors.length - 5) + ' 行略</li>' : '') + '</ul></div>' : "";
        prevEl.innerHTML = '<div class="fin-import-stats"><span>有效 <strong>' + result.ok.length + '</strong> 行</span>' +
          '<span>分摊 <strong>' + amort + '</strong> 笔</span><span>类别 <strong>' + Object.keys(cats).length + '</strong> 个</span>' +
          '<span>日期 ' + esc(dates.length ? dates[0] + " ~ " + dates[dates.length - 1] : "—") + '</span></div>' + errText;
        okBtn.disabled = !result.ok.length;
        errEl.textContent = "";
      }
    });
  }

  /* 筛选输入：失焦 / 回车 / 选择后生效，避免输入过程中重绘丢焦点 */
  document.addEventListener("change", function (e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var key = el.getAttribute("data-filter-key");
    if (!key) return;
    ui[key] = el.value || "";
    rerender();
  });
})();
