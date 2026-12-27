/* 个人工作流 · 领域视图（入口 / 学业 / 目标）
   所有页面由 07_WebUI/store/*.json 渲染；本文件只负责展示与可编辑元数据。 */
(function () {
  "use strict";
  var WF = window.WF = window.WF || {};
  var VIEWS = WF.VIEWS = WF.VIEWS || {};

  /* ---------------- 基础工具 ---------------- */
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }
  function f(v, d) {
    var s = v == null ? "" : String(v).trim();
    return s || (d === undefined ? "待填写" : d);
  }
  function isEmpty(v) { return !String(v == null ? "" : v).trim(); }
  function dash(v) { return f(v, "—"); }
  function pill(text, cls) { return '<span class="pill ' + (cls || "") + '">' + esc(text) + '</span>'; }
  function parseDate(s) {
    if (!s) return null;
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  function addDays(s, n) {
    var d = parseDate(s);
    if (!d) return "";
    d.setDate(d.getDate() + n);
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var dd = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + mm + "-" + dd;
  }
  function dday(dateStr, todayStr) {
    var a = parseDate(dateStr), b = parseDate(todayStr);
    if (!a || !b) return null;
    return Math.round((a - b) / 86400000);
  }
  function mmdd(s) { var m = String(s || "").match(/^\d{4}-(\d{2})-(\d{2})/); return m ? m[1] + "-" + m[2] : "待定"; }
  function weekdayOf(dateStr) {
    var d = parseDate(dateStr);
    if (!d) return "";
    return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
  }
  function cnNum(n) {
    n = Number(n);
    if (!isFinite(n) || n < 0) return String(n);
    if (n <= 10) return ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"][n];
    if (n < 20) return "十" + (n % 10 ? ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"][n % 10] : "");
    if (n < 100) return ["", "", "二", "三", "四", "五", "六", "七", "八", "九"][Math.floor(n / 10)] + "十" + (n % 10 ? ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"][n % 10] : "");
    return String(n);
  }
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

  /* ---------------- 编辑按钮组件 ---------------- */
  function acts(ctx, coll, idx, opts) {
    if (!ctx.live) return "";
    opts = opts || {};
    return '<span class="edit-actions">' +
      (opts.extra || "") +
      '<button class="ebtn" type="button" data-act="edit" data-coll="' + esc(coll) + '" data-idx="' + idx + '">编辑</button>' +
      (opts.noDel ? "" : '<button class="ebtn is-danger" type="button" data-act="del" data-coll="' + esc(coll) + '" data-idx="' + idx + '">删除</button>') +
      '</span>';
  }
  function addBtn(ctx, coll, label, cls) {
    if (!ctx.live) return "";
    return '<button class="btn ' + (cls || "btn-soft") + ' btn-sm" type="button" data-act="add" data-coll="' + esc(coll) + '">＋ ' + esc(label) + '</button>';
  }
  function fieldsBtn(ctx, group, label, cls) {
    if (!ctx.live) return "";
    return '<button class="ebtn ' + (cls || "is-solid") + '" type="button" data-act="edit-fields" data-fields="' + esc(group) + '">编辑' + esc(label) + '</button>';
  }
  function customBtn(ctx, name, label, cls, dataset) {
    if (!ctx.live) return "";
    var extra = "";
    if (dataset) Object.keys(dataset).forEach(function (k) { extra += ' data-' + k + '="' + esc(dataset[k]) + '"'; });
    return '<button class="btn ' + (cls || "btn-soft") + ' btn-sm" type="button" data-act="custom" data-custom="' + esc(name) + '"' + extra + '>' + label + '</button>';
  }

  /* ---------------- 空状态图标 ---------------- */
  var ICONS = {
    inbox: '<path d="M4 13.5 6.2 5.6A2 2 0 0 1 8.1 4h7.8a2 2 0 0 1 1.9 1.6L20 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4.5Z"/><path d="M4 13.5h4.2l1 2h5.6l1-2H20"/>',
    doc: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 3.5v4h4M9 12h6M9 16h4"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 19a2.5 2.5 0 0 1 2.5-2.5H20"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5.9 1.2.9 2V16h5.2v-.1c0-.8.3-1.5.9-2A6 6 0 0 0 12 3Z"/>',
    pulse: '<path d="M4 12h4l2.5-6 3 12 2.5-6h4"/>',
    top: '<path d="M8 3.5h8v4.2a4 4 0 0 1-8 0V3.5Z"/><path d="M8 5H5.2a1.7 1.7 0 0 0 0 3.4H8M16 5h2.8a1.7 1.7 0 0 1 0 3.4H16M12 11.7V15M8.5 20.5h7M10 15h4l.7 5.5h-5.4L10 15Z"/>',
    bowl: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5V13a7 7 0 0 1-14 0V4.5Z"/><path d="M5 9h14M9 16.5c.8.9 1.8 1.3 3 1.3s2.2-.4 3-1.3"/>',
    gym: '<path d="M6.5 9v6M17.5 9v6M3.5 10.5v3M20.5 10.5v3M6.5 12h11"/>',
    archive: '<path d="M4 7.5h16v11A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5v-11Z"/><path d="M3 4.5h18v3H3zM9.5 12h5"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 2M12 16.8h.01"/>'
  };
  function emptyBox(icon, title, text, extra, compact) {
    return '<div class="empty"' + (compact ? ' style="padding: 22px 16px 24px;"' : '') + '>' +
      '<span class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24">' + (ICONS[icon] || ICONS.doc) + '</svg></span>' +
      '<p class="empty-title">' + esc(title) + '</p>' +
      '<p class="empty-text">' + esc(text) + '</p>' + (extra || "") + '</div>';
  }
  function copyBtn(text, label) {
    return '<button class="btn btn-soft btn-sm" type="button" data-copy="' + esc(text) + '" data-copy-label="' + esc(label || ("已复制：" + text)) + '">复制「' + esc(text) + '」</button>';
  }

  WF.H = { esc: esc, f: f, pill: pill, parseDate: parseDate, addDays: addDays, dday: dday, mmdd: mmdd, weekdayOf: weekdayOf, nextId: nextId, isEmpty: isEmpty };

  var TYPES15 = ["课程", "作业", "考试", "复习", "阅读", "目标", "作息", "运动", "饮食", "财务", "社交", "家务", "情绪", "灵感", "其他"];
  var DAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  var HW_STATUS = ["未开始", "进行中", "待提交", "已完成", "已取消", "搁置", "逾期"];
  var REVIEW_STATUS = ["待启动", "待复习", "复习中", "已掌握", "暂停"];

  /* ============================================================
     1. 收件箱
     ============================================================ */
  VIEWS.inbox = {
    heroStat: function (doc) {
      var n = doc.items.length;
      return { label: "待分拣", value: String(n), sub: n ? "等待分拣或确认去向" : "收件箱当前为空" };
    },
    collections: {
      items: {
        label: "待分拣记录",
        fields: [
          fld("date", "日期", "date"),
          sel("type", "类型（可空）", TYPES15, { optional: true, placeholder: "不指定，交给 Agent 判断" }),
          fld("text", "记录内容", "textarea", { wide: true, required: true, rows: 3 }),
          fld("suggested", "建议去向", "text", { placeholder: "如 作业清单 / 财务，可留空" }),
          sel("status", "状态", ["待分拣", "待确认"])
        ],
        newItem: function (doc, today) {
          return { id: nextId("I", doc.items), date: today || "", text: "", type: "", suggested: "", status: "待分拣" };
        }
      },
      archived: {
        label: "已处理记录",
        fields: [
          fld("processedDate", "处理日期", "date"),
          fld("text", "原记录", "textarea", { wide: true, required: true, rows: 2 }),
          fld("target", "去向", "text"),
          fld("result", "处理结果", "text")
        ],
        newItem: function (doc, today) {
          return { id: nextId("I", (doc.items || []).concat(doc.archived || [])), processedDate: today || "", text: "", target: "", result: "已处理" };
        }
      }
    },
    objects: {},
    fieldGroups: {},
    actions: {
      "inbox-add": function (doc, el, api) {
        var root = document.getElementById("page-root");
        var ta = root.querySelector("#capture-input");
        var selEl = root.querySelector("#capture-type");
        var text = ta ? ta.value.replace(/\s+/g, " ").trim() : "";
        if (!text) { api.toast("先写点什么再写入收件箱"); if (ta) ta.focus(); return false; }
        doc.items.push({ id: nextId("I", doc.items), date: api.today || "", text: text, type: selEl ? selEl.value : "", suggested: "", status: "待分拣" });
        return true;
      },
      "inbox-archive": function (doc, el, api) {
        var i = Number(el.dataset.idx);
        var it = doc.items[i];
        if (!it) return false;
        doc.archived.unshift({ id: it.id, processedDate: api.today || "", text: it.text, target: it.suggested || "待确认", result: "已处理" });
        doc.items.splice(i, 1);
        return true;
      }
    },
    render: function (doc, ctx) {
      var items = doc.items || [], archived = doc.archived || [];
      var h = [];
      h.push('<section class="metric-row section" aria-label="收件箱状态">' +
        '<div class="metric"><div class="metric-label">待分拣</div><div class="metric-value">' + items.length + ' <em>条</em></div><div class="metric-sub">等 Agent 分拣到对应领域文件</div></div>' +
        '<div class="metric"><div class="metric-label">最近已处理</div><div class="metric-value">' + archived.length + ' <em>条</em></div><div class="metric-sub">保留 ' + f(doc.retentionDays, 14) + ' 天后经确认清理</div></div>' +
        '<div class="metric"><div class="metric-label">可用类型</div><div class="metric-value">' + TYPES15.length + ' <em>类</em></div><div class="metric-sub">课程 / 作业 / 财务 / 情绪 …</div></div>' +
        '<div class="metric"><div class="metric-label">写入方式</div><div class="metric-value">' + (ctx.live ? "页面直写" : "只读") + '</div><div class="metric-sub">' + (ctx.live ? '保存即写入 store/inbox.json' : '启动本地服务后可编辑') + '</div></div>' +
        '</section>');

      /* 快速记录 */
      var captureOps = ctx.live
        ? '<span class="spacer"></span><button class="btn btn-primary" type="button" data-act="custom" data-custom="inbox-add"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>写入收件箱</button>'
        : '<span class="spacer"></span><button class="btn btn-secondary" type="button" disabled>只读模式</button>';
      h.push('<section class="section" aria-labelledby="capture-title"><div class="section-head with-aside"><div><p class="kicker">01 / Capture · 快速记录</p><h2 id="capture-title">先写下来，分类交给 Agent。</h2></div>' +
        '<span class="pill ' + (ctx.live ? "pill-ok" : "pill-muted") + '">' + (ctx.live ? "直接写入 · 即时保存" : "离线只读") + '</span></div>' +
        '<div class="panel capture"><div class="capture-box"><label class="sec-label" for="capture-input" style="display:block;margin-bottom:6px;">记什么</label>' +
        '<textarea id="capture-input" placeholder="例如：周四 18:00 交高数作业 / 午饭 15 元 / 今天跑步 30 分钟 / 有点学不进去……"></textarea></div>' +
        '<div class="capture-foot"><label class="sec-label" for="capture-type" style="letter-spacing:0.04em;">类型（可空）</label>' +
        '<select class="type-select" id="capture-type" aria-label="选择记录类型（可空）"><option value="">不指定，交给 Agent 判断</option>' +
        TYPES15.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join("") + '</select>' + captureOps + '</div>' +
        '<p class="footnote">' + (ctx.live ? '点“写入收件箱”直接保存到 <code>store/inbox.json</code>，并自动重新生成 <code>00_收件箱.md</code>、<code>data.js</code> 与 <code>agent-context.json</code>。' : '离线打开为只读快照；运行 <code>start.cmd</code> 启动本地服务后可在页面直接编辑。') + '</p></div></section>');

      /* 待分拣 */
      var pending;
      if (!items.length) {
        pending = '<div class="panel">' + emptyBox("inbox", "收件箱已经清空", "可以在上方写一条直接写入，或对 Agent 说“记一下：……”。不确定类型就留空，分拣时再判断。", ctx.live ? "" : copyBtn("记一下：")) + '</div>';
      } else {
        pending = '<div class="panel"><div class="item-list">' + items.map(function (it, i) {
          return '<div class="item-row"><div class="item-main"><strong>' + esc(it.text) + '</strong>' +
            '<p>' + esc(it.type || "未指定类型") + ' · ' + esc(it.suggested ? "建议去向：" + it.suggested : "去向待判断") + '</p>' +
            '<div class="item-meta">' + esc(it.id) + ' · ' + esc(dash(it.date)) + '</div></div>' +
            '<div class="item-side">' + pill(it.status || "待分拣", (it.status === "待确认") ? "pill-accent" : "") +
            customBtn(ctx, "inbox-archive", "移到已处理", "btn-secondary btn-sm", { idx: i }) +
            acts(ctx, "items", i) + '</div></div>';
        }).join("") + '</div></div>';
      }
      h.push('<section class="section" aria-labelledby="pending-title"><div class="section-head with-aside"><div><p class="kicker">02 / Pending · 待分拣</p><h2 id="pending-title">' + (items.length ? '这些记录等一个去处。' : '还没有等待分拣的记录。') + '</h2></div>' +
        '<div class="row-actions">' + pill(items.length + " 条", "pill-muted") + addBtn(ctx, "items", "新增记录") + '</div></div>' + pending + '</section>');

      /* 已处理 + 约定 */
      var processed = archived.length
        ? '<div class="panel"><div class="item-list">' + archived.map(function (it, i) {
          return '<div class="item-row"><div class="item-main"><strong>' + esc(it.text) + '</strong><p>去向：' + esc(dash(it.target)) + ' · ' + esc(dash(it.result)) + '</p><div class="item-meta">' + esc(it.id) + ' · ' + esc(dash(it.processedDate)) + '</div></div><div class="item-side">' + acts(ctx, "archived", i) + '</div></div>';
        }).join("") + '</div></div>'
        : '<div class="panel">' + emptyBox("check", "暂无已处理记录", "已处理的条目会保留 14 天；月末复盘时经你确认后再清理。", "", true) + '</div>';

      h.push('<section class="section" aria-labelledby="processed-title"><div class="grid grid-2"><div>' +
        '<div class="section-head with-aside"><div><p class="kicker">03 / Processed · 已处理</p><h2 id="processed-title">最近已处理</h2></div>' +
        '<div class="row-actions">' + pill("保留 " + f(doc.retentionDays, 14) + " 天", "pill-muted") + addBtn(ctx, "archived", "补记") + '</div></div>' + processed + '</div><div>' +
        '<div class="section-head"><p class="kicker">04 / Rules · 使用约定</p><h2>怎么用这条入口</h2></div><div class="panel"><ol class="rule-list">' +
        '<li><span class="rule-no">01</span><div><strong>一条记录只说一件事</strong><p>不确定类型就留空，Agent 分拣时再判断。</p></div></li>' +
        '<li><span class="rule-no">02</span><div><strong>同一天不强行合并</strong><p>同一天内重复记录不合并，除非明显是同一件事的补充。</p></div></li>' +
        '<li><span class="rule-no">03</span><div><strong>无法判断去向就标“待确认”</strong><p>保留在待分拣区并向你确认，不擅自归入财务、情绪等私密文件。</p></div></li>' +
        '<li><span class="rule-no">04</span><div><strong>不写敏感信息</strong><p>不在收件箱写密码、验证码、证件号、银行卡号。</p></div></li></ol>' +
        '<div class="type-chips"><span class="sec-label" style="display:block;margin-bottom:8px;">类型可选</span><div class="chips">' +
        TYPES15.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join("") + '</div></div></div></div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     2. 课程表
     ============================================================ */
  var TONE_OPTIONS = [{ value: "a", label: "accent · 数学 / 实验" }, { value: "b", label: "alt · 化学" }, { value: "c", label: "neutral · 其他" }];

  /* ---------------- 课程表 · 实时状态（live.js 提供时钟与时段引擎） ---------------- */
  function ttLive() { return (window.WF && WF.live) ? WF.live : null; }
  function ttWhere(c) {
    var loc = c.location || c.short || "", tea = c.teacherShort || c.teacher || "";
    return [loc, tea].filter(function (x) { return !isEmpty(x); }).join(" · ");
  }
  /* 实时状态横幅：当前时刻 / 正在上课 / 下一节 / 今日已结束 / 今日无课 + 今日课程条 */
  function liveBanner(doc, tt) {
    var L = ttLive();
    if (!tt || !L) return "";
    var now = tt.now, cur = tt.current, nxt = tt.next, up = tt.nextUpcoming;
    var state = cur ? "now" : (nxt ? "next" : (tt.todayAll.length ? "done" : "empty"));
    var label = state === "now" ? "正在上课" : state === "next" ? "下一节" : state === "done" ? "今日课程已结束" : "今日无课";
    var weekTxt = tt.week == null ? "周次未锚定" : tt.weekLabel;
    var h = [];
    h.push('<div class="tt-live is-' + state + '" role="region" aria-label="实时课程状态">');
    h.push('<div class="tt-live-top">' +
      '<span class="tt-state is-' + state + '"><i aria-hidden="true"></i>' + esc(label) + '</span>' +
      '<span class="tt-live-clock"><strong data-live-clock="hms">' + esc(now.hms) + '</strong>' +
      '<span>' + esc(now.date) + ' ' + esc(now.weekday) + ' · ' + esc(weekTxt) + '</span></span></div>');
    if (state === "now") {
      var c = cur.course;
      h.push('<div class="tt-live-main"><div class="tt-live-info"><h3>' + esc(c.name) + '</h3>' +
        '<p>' + esc(ttWhere(c) || "地点待填写") + ' · ' + esc(cur.hmStart) + '–' + esc(cur.hmEnd) + '</p></div>' +
        '<div class="tt-live-count"><span>距离下课</span><strong>剩余 ' + esc(L.durText(cur.remain)) + '</strong><em>' + esc(cur.hmEnd) + ' 下课</em></div></div>' +
        '<div class="tt-live-bar" aria-hidden="true"><i style="width:' + (Math.round(cur.ratio * 1000) / 10) + '%"></i></div>');
    } else if (state === "next") {
      var nc = nxt.course;
      h.push('<div class="tt-live-main"><div class="tt-live-info"><h3>' + esc(nc.name) + '</h3>' +
        '<p>' + esc(ttWhere(nc) || "地点待填写") + ' · ' + esc(nxt.hmStart) + '–' + esc(nxt.hmEnd) + '</p></div>' +
        '<div class="tt-live-count"><span>距离上课</span><strong>还有 ' + esc(L.durText(nxt.wait)) + '</strong><em>' + esc(nxt.hmStart) + ' 上课</em></div></div>');
    } else {
      var headTxt = state === "done" ? ("今日 " + tt.todayAll.length + " 节课已结束") : (now.weekday + "没有课");
      if (up) {
        var uc = up.course;
        var rel = L.relDay(up.daysAhead);
        var when = rel ? (rel + "（" + up.day + "）") : (up.day + " " + up.date.slice(5));
        h.push('<div class="tt-live-main"><div class="tt-live-info"><h3>' + esc(headTxt) + '</h3>' +
          '<p>下一节：' + esc(when) + ' ' + esc(up.hmStart) + ' ' + esc(uc.name) + ' · ' + esc(ttWhere(uc) || "地点待填写") + '</p></div>' +
          '<div class="tt-live-count"><span>距离下节课</span><strong>还有 ' + esc(L.durText(up.wait)) + '</strong><em>' + esc(when) + ' ' + esc(up.hmStart) + '</em></div></div>');
      } else {
        h.push('<div class="tt-live-main"><div class="tt-live-info"><h3>' + esc(headTxt) + '</h3>' +
          '<p>未来 7 天内没有排课（可能已进入假期，或课表周次未覆盖本周）。</p></div></div>');
      }
    }
    var foot = [];
    if (tt.todayAll.length) {
      foot.push('<span class="sec-label">今日课程</span><span class="tt-chips">' + tt.todayAll.map(function (x) {
        var cls = x.status === "now" ? " is-now" : x.status === "next" ? " is-next" : x.status === "done" ? " is-done" : "";
        var pre = x.status === "done" ? "✓ " : x.status === "now" ? "进行中 · " : x.status === "next" ? "下一节 · " : "";
        return '<span class="tt-chip' + cls + '">' + esc(pre + x.hmStart + " " + x.course.name) + '</span>';
      }).join("") + '</span>');
    }
    (tt.changes || []).forEach(function (ch) {
      foot.push('<span class="tt-chip is-change">今日变更 · ' + esc(ch.name) + '：' + esc(dash(ch.before)) + ' → ' + esc(dash(ch.after)) + '</span>');
    });
    if (foot.length) h.push('<div class="tt-live-foot">' + foot.join("") + '</div>');
    h.push('</div>');
    return h.join("");
  }

  VIEWS.schedule = {
    live: true,                       /* 每分钟按真实时间重绘（今日列 / 当前大节 / 进行中课程） */
    heroStat: function (doc) {
      return { label: "授课记录", value: doc.courses.length + " 条", sub: "C01–C13 · 另有 " + doc.noteCourses.length + " 条备注课程" };
    },
    collections: {
      courses: {
        label: "课程",
        fields: [
          fld("id", "课程 ID", "text", { placeholder: "C14" }),
          fld("name", "课程名称", "text", { required: true }),
          fld("teacher", "教师 / 答疑", "text", { placeholder: "示例教师 副教授" }),
          fld("teacherShort", "教师简称", "text", { placeholder: "示例教师" }),
          sel("day", "星期", DAYS),
          sel("slot", "大节", [{ value: 1, label: "第一大节" }, { value: 2, label: "第二大节" }, { value: 3, label: "第三大节" }, { value: 4, label: "第四大节" }, { value: 5, label: "第五大节" }], { numeric: true }),
          sel("span", "跨节", [{ value: 1, label: "单节" }, { value: 2, label: "跨两节" }], { numeric: true }),
          fld("start", "开始时间", "time"),
          fld("end", "结束时间", "time"),
          fld("weeks", "周次（导出原文）", "text", { placeholder: "0-3, 7-17 周" }),
          fld("location", "地点全称", "text", { placeholder: "综合楼（综310）" }),
          fld("short", "地点简称", "text", { placeholder: "综310" }),
          sel("tone", "配色语义", TONE_OPTIONS),
          fld("note", "备注", "textarea", { wide: true, rows: 2 })
        ],
        newItem: function (doc) {
          return { id: nextId("C", doc.courses, 2), name: "", teacher: "", teacherShort: "", day: "周一", slot: 1, span: 1, start: "08:00", end: "09:40", weeks: "", location: "", short: "", note: "", tone: "c" };
        }
      },
      noteCourses: {
        label: "备注课程",
        fields: [
          fld("name", "课程", "text", { required: true }),
          fld("teacher", "教师", "text"),
          fld("weeks", "周次", "text"),
          fld("location", "地点 / 时间", "text"),
          fld("source", "来源", "text"),
          fld("highlight", "高亮（已更正）", "checkbox")
        ],
        newItem: function () { return { name: "", teacher: "", weeks: "", location: "", source: "", highlight: false }; }
      },
      fixedEvents: {
        label: "固定日程",
        fields: [
          fld("name", "事项", "text", { required: true }),
          fld("day", "星期 / 日期", "text"),
          fld("time", "时间", "text"),
          fld("frequency", "频率", "text"),
          fld("location", "地点", "text"),
          fld("note", "备注", "textarea", { wide: true, rows: 2 })
        ],
        newItem: function () { return { name: "", day: "", time: "", frequency: "", location: "", note: "" }; }
      },
      changes: {
        label: "临时变更",
        fields: [
          fld("date", "日期", "date"),
          fld("name", "课程 / 事项", "text", { required: true }),
          fld("before", "原安排", "text"),
          fld("after", "变更后", "text"),
          fld("source", "来源", "text"),
          sel("synced", "是否已同步日卡", ["是", "否"], { optional: true })
        ],
        newItem: function () { return { date: "", name: "", before: "", after: "", source: "", synced: "否" }; }
      }
    },
    objects: {},
    fieldGroups: {},
    actions: {},
    render: function (doc, ctx) {
      var courses = doc.courses || [], days = DAYS;
      var L = ttLive();
      var tt = (L && ctx && ctx.now) ? L.timetable(doc, ctx.now) : null;
      var statusByIdx = {};
      if (tt) tt.todayAll.forEach(function (x) { statusByIdx[x.idx] = x.status; });
      var h = [];
      h.push('<section class="section" aria-labelledby="grid-title"><div class="section-head with-aside"><div><p class="kicker">01 / Timetable · 周视图</p><h2 id="grid-title">一周五天有小节，周日有实验。</h2></div>' +
        '<div class="row-actions"><div class="seg" role="tablist" aria-label="课程表视图">' +
        '<button type="button" role="tab" aria-selected="true" data-act="switch-tab" data-tab="week">周视图</button>' +
        '<button type="button" role="tab" aria-selected="false" data-act="switch-tab" data-tab="list">课程列表</button></div>' +
        addBtn(ctx, "courses", "新增课程") + '</div></div>');

      /* --- 实时状态横幅：按真实日期、周次与当前时段匹配 --- */
      if (tt) h.push(liveBanner(doc, tt));

      /* --- 周视图 --- */
      var head = '<div class="tt-corner">节次</div>' + days.map(function (d) {
        var today = tt ? d === tt.todayDay : d === doc.todayDay;
        return '<div class="tt-day' + (today ? " is-today" : "") + '"><strong>' + d + '</strong>' + (today ? '<span>今天</span>' : (d === "周六" && !courses.some(function (c) { return c.day === "周六"; }) ? '<span>无课</span>' : "")) + '</div>';
      }).join("");
      var times = tt
        ? tt.sections.map(function (s) {
            return '<div class="tt-time' + (s.state === "now" ? " is-now" : s.state === "past" ? " is-past" : "") + '"><strong>' + esc(s.name) + '</strong><span>' + esc(s.periods) + '</span><span>' + esc(L.hmText(s.start)) + '–' + esc(L.hmText(s.end)) + '</span></div>';
          }).join("")
        : (doc.sections || []).map(function (s) {
            return '<div class="tt-time"><strong>' + esc(s.name) + '</strong><span>' + esc(s.periods) + '</span><span>' + esc(s.start) + '–' + esc(s.end) + '</span></div>';
          }).join("");
      var cols = days.map(function (day) {
        var cells = "";
        var slot = 1;
        while (slot <= 5) {
          var cands = [];
          for (var i = 0; i < courses.length; i++) {
            if (courses[i].day === day && Number(courses[i].slot) === slot) cands.push(i);
          }
          var idx = -1;
          if (cands.length) {
            idx = cands[0];
            if (tt) {
              for (var k = 0; k < cands.length; k++) {
                if (L.weekIncludes(courses[cands[k]].weeks, tt.week)) { idx = cands[k]; break; }
              }
            }
          }
          if (idx >= 0) {
            var c = courses[idx];
            var span = Number(c.span) || 1;
            var st = statusByIdx[idx] || "";
            var liveCls = st === "now" ? " is-now" : st === "next" ? " is-next" : st === "done" ? " is-done" : "";
            var editAttr = ctx.live ? ' data-act="edit" data-coll="courses" data-idx="' + idx + '" title="点击编辑 ' + esc(c.id) + ' ' + esc(c.name) + '"' : "";
            var foot = st === "now"
              ? '<span class="course-live is-now"><i aria-hidden="true"></i>进行中</span>'
              : st === "next" ? '<span class="course-live is-next">下一节</span>'
              : '<span class="course-weeks">' + esc(dash(c.weeks)) + '</span>';
            cells += '<div class="tt-cell' + (span > 1 ? " is-span" : "") + '"><div class="course c-' + esc(c.tone || "c") + liveCls + (ctx.live ? " is-editable" : "") + '"' + editAttr + '>' +
              '<strong>' + esc(c.name) + '</strong>' +
              '<span class="course-where">' + esc(dash(c.short || c.location)) + ' · ' + esc(dash(c.teacherShort || c.teacher)) + '</span>' +
              (span > 1 ? '<span class="course-where">' + esc(c.start) + '–' + esc(c.end) + '</span>' : '') +
              foot + '</div></div>';
            slot += span;
          } else {
            cells += '<div class="tt-cell is-empty" aria-hidden="true"></div>';
            slot += 1;
          }
        }
        return '<div class="tt-col' + (tt && day === tt.todayDay ? " is-today" : "") + '">' + cells + '</div>';
      }).join("");
      var legendNote = tt
        ? ('实时匹配 ' + tt.now.date + ' ' + tt.now.weekday + ' · ' + (tt.week == null ? "周次未锚定" : tt.weekLabel) + '（每分钟更新）；' + (ctx.live ? '点击课程卡片可直接编辑。' : '离线只读快照。'))
        : (f(doc.printWeek, "") + '：以上课程均在校历周次内；' + (ctx.live ? '点击课程卡片可直接编辑。' : '离线只读快照。'));
      var weekPanel = '<div class="panel panel-flush" data-panel="week"><div class="tt-scroll" role="region" aria-label="周课程表" tabindex="0"><div class="tt">' +
        '<div class="tt-head">' + head + '</div><div class="tt-body"><div class="tt-times">' + times + '</div>' + cols + '</div></div></div>' +
        '<div style="padding: 0 20px 18px;"><div class="legend"><span><i class="lg-a"></i>数学 / 实验</span><span><i class="lg-b"></i>化学</span><span><i class="lg-c"></i>英语 / 思政 / 体育 / 计算机</span>' +
        '<span class="faint">' + esc(legendNote) + '</span></div></div></div>';

      /* --- 列表 --- */
      var rows = courses.map(function (c, i) {
        return '<tr><td class="id-cell">' + esc(c.id) + '</td><td class="strong">' + esc(c.name) + '</td><td>' + esc(dash(c.teacher)) + '</td><td>' + esc(c.day) + '</td>' +
          '<td class="mono nowrap">' + esc(c.start) + '–' + esc(c.end) + '</td><td class="mono">' + esc(dash(c.weeks)) + '</td><td>' + esc(dash(c.location)) + '</td>' +
          '<td>' + (isEmpty(c.note) ? '<span class="faint">—</span>' : esc(c.note)) + '</td>' +
          (ctx.live ? '<td>' + acts(ctx, "courses", i) + '</td>' : '') + '</tr>';
      }).join("");
      var listPanel = '<div class="panel panel-flush" data-panel="list" hidden>' + (courses.length
        ? '<div class="table-wrap"><table class="data-table data-table-min" style="min-width: ' + (ctx.live ? "1040" : "940") + 'px;"><thead><tr><th>ID</th><th>课程</th><th>教师 / 答疑</th><th>星期</th><th>时间</th><th>周次（导出原文）</th><th>地点</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
        : emptyBox("doc", "还没有课程", "点“新增课程”添加第一条授课记录。", addBtn(ctx, "courses", "新增课程", "btn-primary"))) + '</div>';

      h.push('<div id="schedule-panels">' + weekPanel + listPanel + '</div></section>');

      /* 备注课程 */
      var notes = (doc.noteCourses || []).map(function (n, i) {
        return '<article class="panel note-card"><div class="row" style="justify-content:space-between;"><span class="pill ' + (n.highlight ? "pill-accent" : "pill-muted") + '">' + esc(dash(n.weeks)) + '</span>' + acts(ctx, "noteCourses", i) + '</div>' +
          '<h3 class="note-name">' + esc(n.name) + '</h3><p class="note-meta">教师：' + esc(dash(n.teacher)) + '<br>' + esc(dash(n.location)) + '</p><p class="note-foot">来源 · ' + esc(dash(n.source)) + '</p></article>';
      }).join("");
      h.push('<section class="section" aria-labelledby="notes-title"><div class="section-head with-aside"><div><p class="kicker">02 / Notes · 备注课程</p><h2 id="notes-title">没有固定时段的课，记在这里。</h2></div>' +
        '<div class="row-actions">' + pill("来源：课表备注行", "pill-muted") + addBtn(ctx, "noteCourses", "新增备注课程") + '</div></div>' +
        (notes ? '<div class="grid grid-3">' + notes + '</div>' : '<div class="panel">' + emptyBox("doc", "暂无备注课程", "没有固定时段的课程可以记在这里。", addBtn(ctx, "noteCourses", "新增备注课程")) + '</div>') + '</section>');

      /* 待确认 + 日程/变更 */
      var events = (doc.fixedEvents || []);
      var changes = (doc.changes || []);
      h.push('<section class="section" aria-labelledby="todo-title"><div class="grid grid-2"><div>' +
        '<div class="section-head with-aside"><div><p class="kicker">03 / Open Questions · 待确认</p><h2 id="todo-title">排程前需要确认的事</h2></div><span class="pill pill-muted">' + (doc.openQuestions || []).length + ' 项</span></div>' +
        '<div class="panel"><ol class="rule-list">' + (doc.openQuestions || []).map(function (q, i) {
          return '<li><span class="rule-no">' + String(i + 1).padStart(2, "0") + '</span><div><strong>' + esc(q.length > 28 ? q.slice(0, 28) + "…" : q) + '</strong><p>' + esc(q) + '</p></div></li>';
        }).join("") + '</ol></div></div><div>' +
        '<div class="section-head with-aside"><div><p class="kicker">04 / Anchors · 固定日程与变更</p><h2>课程之外的固定安排</h2></div><div class="row-actions">' + addBtn(ctx, "fixedEvents", "新增日程") + addBtn(ctx, "changes", "新增变更") + '</div></div>' +
        '<div class="panel">' +
        (events.length ? '<div class="item-list">' + events.map(function (e, i) {
          return '<div class="item-row"><div class="item-main"><strong>' + esc(e.name) + '</strong><p>' + esc([e.day, e.time, e.frequency, e.location].filter(function (x) { return !isEmpty(x); }).join(" · ") || "时间待填写") + (isEmpty(e.note) ? "" : " · " + esc(e.note)) + '</p></div><div class="item-side">' + acts(ctx, "fixedEvents", i) + '</div></div>';
        }).join("") + '</div>' : emptyBox("doc", "暂无固定日程", "课程之外的固定安排（社团例会、固定自习等）可以加在这里。", "", true)) +
        '<div style="margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line-soft);"><span class="sec-label" style="display:block;margin-bottom:8px;">调课 / 停课 / 临时变更</span>' +
        (changes.length ? '<div class="item-list">' + changes.map(function (c, i) {
          return '<div class="item-row"><div class="item-main"><strong>' + esc(c.name) + '</strong><p>' + esc(dash(c.before)) + ' → ' + esc(dash(c.after)) + ' · 同步日卡：' + esc(dash(c.synced)) + '</p><div class="item-meta">' + esc(dash(c.date)) + ' · ' + esc(dash(c.source)) + '</div></div><div class="item-side">' + acts(ctx, "changes", i) + '</div></div>';
        }).join("") + '</div>' : '<p class="footnote">暂无临时变更。固定课程 / 日程变更需你确认后修改；临时调课记在这里并提示，不直接删除原行。</p>') + '</div></div></div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     3. 作业清单
     ============================================================ */
  VIEWS.homework = {
    heroStat: function (doc) {
      var active = (doc.items || []).filter(function (t) { return t.status !== "已完成" && t.status !== "已取消"; });
      return { label: "进行中 / 待办", value: active.length + " 项", sub: active.length ? "当前待办与进行中" : "尚未录入任何作业" };
    },
    collections: {
      items: {
        label: "作业",
        fields: [
          fld("id", "任务 ID", "text", { placeholder: "T001" }),
          fld("course", "课程", "text"),
          fld("task", "任务", "text", { required: true }),
          fld("due", "截止（日期 时间）", "text", { placeholder: "2027-01-05 18:00" }),
          fld("estimate", "估计用时", "text", { placeholder: "90 分钟" }),
          fld("nextStep", "进度 / 下一步", "textarea", { wide: true, rows: 2, placeholder: "下一步要具体到可以立刻开始" }),
          sel("priority", "优先级", ["P1", "P2", "P3"], { optional: true }),
          sel("status", "状态", HW_STATUS),
          fld("note", "备注", "text", { wide: true })
        ],
        newItem: function (doc) {
          return { id: nextId("T", (doc.items || []).concat(doc.archive || [])), course: "", task: "", due: "", estimate: "", nextStep: "", priority: "P2", status: "未开始", note: "" };
        }
      },
      archive: {
        label: "已完成作业",
        fields: [
          fld("id", "任务 ID", "text"),
          fld("course", "课程", "text"),
          fld("task", "任务", "text", { required: true }),
          fld("finishDate", "完成日期", "date"),
          fld("result", "实际用时 / 结果", "text"),
          fld("note", "备注", "text")
        ],
        newItem: function (doc, today) {
          return { id: nextId("T", (doc.items || []).concat(doc.archive || [])), course: "", task: "", finishDate: today || "", result: "", note: "" };
        }
      }
    },
    objects: {},
    fieldGroups: {},
    actions: {
      "hw-complete": function (doc, el, api) {
        var i = Number(el.dataset.idx);
        var t = doc.items[i];
        if (!t) return false;
        doc.archive.unshift({ id: t.id, course: t.course, task: t.task, finishDate: api.today || "", result: "已完成", note: t.note || "" });
        doc.items.splice(i, 1);
        return true;
      },
      "hw-unarchive": function (doc, el, api) {
        var i = Number(el.dataset.idx);
        var t = doc.archive[i];
        if (!t) return false;
        var trace = [];
        if (t.finishDate) trace.push("原归档 " + t.finishDate);
        if (t.result) trace.push("原结果：" + t.result);
        trace.push(api.today ? "撤回于 " + api.today : "已撤回");
        var note = [t.note, trace.join(" · ")].filter(Boolean).join("｜");
        doc.items.unshift({
          id: t.id || nextId("T", (doc.items || []).concat(doc.archive || [])),
          course: t.course || "",
          task: t.task || "",
          due: "",
          estimate: "",
          nextStep: "",
          priority: "P2",
          status: "未开始",
          note: note
        });
        doc.archive.splice(i, 1);
        if (api.toast) api.toast("已撤回到进行中清单，请补齐截止与下一步");
        return true;
      }
    },
    render: function (doc, ctx) {
      var items = doc.items || [], archive = doc.archive || [];
      var active = items.filter(function (t) { return t.status !== "已完成" && t.status !== "已取消"; });
      var within3 = active.filter(function (t) { var d = dday(t.due, ctx.today); return d !== null && d >= 0 && d <= 3; }).length;
      var overdue = active.filter(function (t) { var d = dday(t.due, ctx.today); return t.status === "逾期" || (d !== null && d < 0); }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="作业状态统计">' +
        '<div class="metric"><div class="metric-label">未开始 / 进行中 / 待提交</div><div class="metric-value">' + active.length + ' <em>项</em></div><div class="metric-sub">' + (active.length ? '当前待办' : '当前没有待办') + '</div></div>' +
        '<div class="metric"><div class="metric-label">3 天内截止</div><div class="metric-value">' + within3 + ' <em>项</em></div><div class="metric-sub">D-3 内自动进入截止雷达</div></div>' +
        '<div class="metric"><div class="metric-label">已完成归档</div><div class="metric-value">' + archive.length + ' <em>项</em></div><div class="metric-sub">点“撤回到待办”可恢复</div></div>' +
        '<div class="metric"><div class="metric-label">逾期</div><div class="metric-value">' + overdue + ' <em>项</em></div><div class="metric-sub">不删除，标逾期并重约时间</div></div></section>');

      var listHtml;
      if (!items.length) {
        listHtml = '<div class="panel">' + emptyBox("doc", "还没有作业条目", "点“新增作业”录入第一条，或对 Agent 说“记一下：周四 18:00 交高数作业”。", addBtn(ctx, "items", "新增作业", "btn-primary") + (ctx.live ? "" : copyBtn("记一下：周四 18:00 交高数作业", "已复制示例；把时间与课程改成你的即可"))) + '</div>';
      } else {
        listHtml = '<div class="panel"><div class="item-list">' + items.map(function (t, i) {
          return '<div class="item-row"><div class="item-main"><strong>' + esc(t.task) + '</strong>' +
            '<p>' + esc(f(t.course, "课程待填写")) + ' · 截止 ' + esc(f(t.due, "待填写")) + ' · ' + esc(f(t.priority, "—")) + ' · 下一步：' + esc(f(t.nextStep, "待填写")) + '</p>' +
            '<div class="item-meta">' + esc(f(t.id, "—")) + ' · 估计 ' + esc(f(t.estimate, "待填写")) + (isEmpty(t.note) ? "" : " · " + esc(t.note)) + '</div></div>' +
            '<div class="item-side">' + pill(f(t.status, "未开始"), /完成/.test(t.status) ? "pill-ok" : (/逾期/.test(t.status) ? "pill-accent" : "")) +
            customBtn(ctx, "hw-complete", "完成并归档", "btn-secondary btn-sm", { idx: i }) + acts(ctx, "items", i) + '</div></div>';
        }).join("") + '</div></div>';
      }
      h.push('<section class="section" aria-labelledby="todo-title"><div class="section-head with-aside"><div><p class="kicker">01 / To-do · 进行中</p><h2 id="todo-title">' + (items.length ? '这些任务，按下一步推进。' : '这张表还是空的。') + '</h2>' +
        '<p class="sec-desc">有新作业时直接点“新增作业”，或对 Agent 说一句；截止日在 3 天内会立即进入简报的截止雷达。</p></div>' +
        '<div class="row-actions">' + pill(active.length + " 项待办", "pill-muted") + addBtn(ctx, "items", "新增作业") + '</div></div>' + listHtml);
      if (!items.length) {
        h.push('<div class="panel panel-flush" style="margin-top: 14px;"><div class="table-wrap"><table class="data-table" style="min-width: 960px;"><thead><tr><th>ID</th><th>课程</th><th>任务</th><th>截止</th><th>预计用时</th><th>进度 / 下一步</th><th>优先级</th><th>状态</th><th>备注</th></tr></thead><tbody>' +
          ['T001', 'T002', 'T003'].map(function (id) { return '<tr class="is-placeholder"><td class="id-cell">' + id + '</td><td>待填写</td><td>待填写</td><td>待填写</td><td>待填写</td><td>待填写</td><td>待填写</td><td>待填写</td><td>待填写</td></tr>'; }).join("") +
          '</tbody></table></div><p class="footnote" style="padding: 13px 18px 16px; border-top: 1px solid var(--line-soft);">“下一步”必须具体到可以立刻开始，例如“读完题目并列出已知条件”，不要写“写作业”。预计超过 90 分钟的大任务，拆成 ① ② ③ 写进下一步。</p></div>');
      }
      h.push('</section>');

      /* 方法与优先级 */
      h.push('<section class="section" aria-labelledby="rules-title"><div class="section-head"><p class="kicker">02 / Method · 状态与优先级</p><h2 id="rules-title">先定义清楚，再往里填。</h2></div><div class="grid grid-2">' +
        '<div class="panel"><header class="card-head"><div class="card-title-row"><span class="mini-tile tone-accent" aria-hidden="true">态</span><div><h3>状态流转</h3><p class="card-sub">不跳步；取消写“已取消”，暂缓写“搁置”</p></div></div></header>' +
        '<div class="pipeline"><span class="pipe-step is-first"><i></i>未开始</span><span class="pipe-arrow">→</span><span class="pipe-step"><i></i>进行中</span><span class="pipe-arrow">→</span><span class="pipe-step"><i></i>待提交</span><span class="pipe-arrow">→</span><span class="pipe-step"><i></i>已完成</span></div></div>' +
        '<div class="panel"><header class="card-head"><div class="card-title-row"><span class="mini-tile tone-accent" aria-hidden="true">级</span><div><h3>优先级</h3><p class="card-sub">由截止日与你的说明共同判断，不自行假设权重</p></div></div></header>' +
        '<div class="grid grid-3" style="gap:10px;"><div class="prio-card"><strong>P1</strong><span>今天 / 明天截止，或高权重</span></div><div class="prio-card"><strong>P2</strong><span>3-7 天内截止</span></div><div class="prio-card"><strong>P3</strong><span>7 天以上，或低权重</span></div></div></div></div></section>');

      /* 归档 + 规则 */
      var archiveHtml = archive.length
        ? '<div class="panel"><div class="item-list">' + archive.map(function (t, i) {
          return '<div class="item-row"><div class="item-main"><strong>' + esc(t.task) + '</strong><p>' + esc(f(t.course, "课程待填写")) + ' · ' + esc(dash(t.finishDate)) + ' · ' + esc(f(t.result, "已完成")) + '</p><div class="item-meta">' + esc(f(t.id, "—")) + (isEmpty(t.note) ? "" : ' · ' + esc(t.note)) + '</div></div><div class="item-side">' + customBtn(ctx, "hw-unarchive", "撤回到待办", "btn-secondary btn-sm", { idx: i }) + acts(ctx, "archive", i) + '</div></div>';
        }).join("") + '</div></div>'
        : '<div class="panel">' + emptyBox("archive", "暂无归档", "完成或因故暂缓的任务会在这里留一行；点“撤回到待办”可随时恢复。", "", true) + '</div>';
      h.push('<section class="section" aria-labelledby="archive-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">03 / Archive · 归档区</p><h2 id="archive-title">归档区</h2></div><div class="row-actions">' + pill("可撤回", "pill-muted") + addBtn(ctx, "archive", "补记归档") + '</div></div>' + archiveHtml + '</div><div>' +
        '<div class="section-head"><p class="kicker">04 / Rules · Agent 处理规则</p><h2>新增、完成、撤回与逾期</h2></div><div class="panel"><ol class="rule-list">' +
        '<li><span class="rule-no">01</span><div><strong>新增 / 变更</strong><p>写入或更新本表；若截止在 3 天内，立即在下一份简报的截止雷达中体现。</p></div></li>' +
        '<li><span class="rule-no">02</span><div><strong>完成</strong><p>普通作业只更新本表与日卡，不写入 memory.md；在页面点“完成并归档”即视为用户确认完成。</p></div></li>' +
        '<li><span class="rule-no">03</span><div><strong>逾期</strong><p>不删除，标“逾期”并说明原因、约定新时间；同一任务连续顺延 2 次后必须与你确认拆分 / 降级 / 放弃。</p></div></li>' +
        '<li><span class="rule-no">04</span><div><strong>信息缺失</strong><p>截止日期或权重缺失时保留“待填写”，进入收件箱待确认，不编造提醒节点。</p></div></li>' +
        '<li><span class="rule-no">05</span><div><strong>撤回</strong><p>点归档条目的“撤回到待办”，即可恢复为进行中任务；原归档日期与结果保留在备注中，撤回后请补齐截止日与下一步。</p></div></li></ol></div></div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     4. 考试安排
     ============================================================ */
  VIEWS.exams = {
    heroStat: function (doc, ctx) {
      var ups = (doc.items || []).map(function (e) { return { e: e, d: dday(e.date, ctx.today) }; })
        .filter(function (x) { return x.d !== null && x.d >= 0; }).sort(function (a, b) { return a.d - b.d; });
      if (!ups.length) return { label: "最近一场", value: "暂无", sub: "没有未来考试" };
      var e = ups[0].e;
      return { label: "最近一场", value: "D-" + ups[0].d, sub: e.id + " " + e.course + " · " + e.date + " " + e.start + " · " + e.location };
    },
    collections: {
      items: {
        label: "考试",
        fields: [
          fld("id", "考试 ID", "text", { placeholder: "E07" }),
          fld("course", "课程 / 考试", "text", { required: true }),
          fld("code", "课程编号", "text"),
          fld("date", "日期", "date", { required: true }),
          sel("weekday", "星期", DAYS, { optional: true }),
          fld("start", "开始时间", "time"),
          fld("end", "结束时间", "text", { placeholder: "待补充" }),
          fld("location", "地点", "text"),
          fld("seat", "座位号", "text"),
          fld("teacher", "授课教师", "text"),
          sel("status", "状态", ["未开始", "复习中", "待考", "已完成", "已取消"]),
          fld("note", "状态 / 备注", "textarea", { wide: true, rows: 2 })
        ],
        newItem: function (doc) {
          return { id: nextId("E", doc.items, 2), course: "", code: "", date: "", weekday: "", start: "09:00", end: "待补充", location: "", seat: "", teacher: "", status: "未开始", note: "" };
        }
      },
      checklist: {
        label: "考前物品",
        fields: [fld("text", "物品 / 事项", "textarea", { wide: true, rows: 2, required: true }), fld("done", "已准备", "checkbox")],
        newItem: function () { return { text: "", done: false }; }
      },
      reviews: {
        label: "考后复盘",
        fields: [
          fld("date", "日期", "date"),
          fld("ref", "对应 ID", "text", { placeholder: "E01" }),
          fld("good", "做得好的", "textarea", { wide: true, rows: 2 }),
          fld("weak", "失分 / 卡点", "textarea", { wide: true, rows: 2 }),
          fld("lesson", "可复用的经验", "textarea", { wide: true, rows: 2 }),
          fld("saved", "是否写入 memory / Skill", "text")
        ],
        newItem: function (doc, today) { return { date: today || "", ref: "", good: "", weak: "", lesson: "", saved: "" }; }
      }
    },
    objects: {},
    fieldGroups: {
      examInfo: { label: "考试信息", path: "", fields: [fld("term", "学年学期", "text"), fld("campus", "考试校区", "text")] }
    },
    actions: {},
    render: function (doc, ctx) {
      var items = (doc.items || []).map(function (e, i) { return { e: e, i: i, d: dday(e.date, ctx.today), _orig: i }; });
      var ups = items.filter(function (x) { return x.d !== null && x.d >= 0; }).sort(function (a, b) { return a.d - b.d; });
      var nearestIdx = ups.length ? ups[0]._orig : -1;
      var sorted = items.slice().sort(function (a, b) { return String(a.e.date).localeCompare(String(b.e.date)); });
      var dates = items.map(function (x) { return x.e.date; }).filter(Boolean).sort();
      var span = dates.length ? (dday(dates[dates.length - 1], dates[0]) + 1) : 0;
      var firstD = ups.length ? ups[0].d : null;
      var h = [];
      h.push('<section class="metric-row section" aria-label="考试概览">' +
        '<div class="metric"><div class="metric-label">考试场次</div><div class="metric-value">' + items.length + ' <em>场</em></div><div class="metric-sub">序号与教务系统截图一致</div></div>' +
        '<div class="metric"><div class="metric-label">考试周跨度</div><div class="metric-value">' + (span || "—") + ' <em>天</em></div><div class="metric-sub">' + (dates.length ? mmdd(dates[0]) + ' 至 ' + mmdd(dates[dates.length - 1]) : "暂无日期") + '</div></div>' +
        '<div class="metric"><div class="metric-label">首场倒计时</div><div class="metric-value">' + (firstD === null ? "—" : "D-" + firstD) + '</div><div class="metric-sub">' + (ups.length ? ups[0].e.id + " 于 " + mmdd(addDays(ups[0].e.date, -14)) + " 进入 D-14" : "暂无未来考试") + '</div></div>' +
        '<div class="metric"><div class="metric-label">待确认信息</div><div class="metric-value">' + (doc.openQuestions || []).length + ' <em>项</em></div><div class="metric-sub">结束时间 · 范围与形式 · 其他考核</div></div></section>');

      /* 日历卡片 */
      var cards = sorted.map(function (x) {
        var e = x.e, i = x._orig, isNext = i === nearestIdx;
        var dTxt = x.d === null ? "—" : (x.d >= 0 ? "D-" + x.d : "已过 " + Math.abs(x.d) + " 天");
        return '<article class="exam-card' + (isNext ? " is-next" : "") + '">' +
          '<div class="exam-date"><strong>' + esc(mmdd(e.date)) + '</strong><span>' + esc(f(e.weekday, weekdayOf(e.date))) + '</span></div>' +
          '<div class="exam-main"><div class="exam-top"><span class="exam-id">' + esc(e.id) + '</span>' + (isNext ? '<span class="pill pill-accent">最近一场</span>' : '') +
          '<span class="exam-time">' + esc(f(e.start, "时间待定")) + ' 开始</span><span style="margin-left:auto">' + acts(ctx, "items", i) + '</span></div>' +
          '<h3>' + esc(e.course) + '</h3><p><b>' + esc(f(e.location, "地点待定")) + '</b> · 座位 ' + esc(f(e.seat, "待填写")) + ' · ' + esc(f(e.teacher, "教师待填写")) + '<br>' + esc(f(e.code, "编号待填写")) + ' · 结束 ' + esc(f(e.end, "待补充")) + '</p></div>' +
          '<div class="exam-d"><strong>' + esc(dTxt) + '</strong><span>距 ' + esc(mmdd(ctx.today)) + '</span></div></article>';
      }).join("");
      var calTitle = !items.length ? "还没有考试记录。"
        : (span > 0 ? cnNum(span) + "天，" : "") + cnNum(items.length) + "场。";
      h.push('<section class="section" aria-labelledby="calendar-title"><div class="section-head with-aside"><div><p class="kicker">01 / Calendar · 考试日历</p><h2 id="calendar-title">' + esc(calTitle) + '</h2></div>' +
        '<div class="row-actions">' + pill("按考试时间排序", "pill-accent") + addBtn(ctx, "items", "新增考试") + '</div></div>' +
        (items.length ? '<div class="exam-grid">' + cards + '</div>' : '<div class="panel">' + emptyBox("doc", "还没有考试安排", "考试、测验公布后加进来，页面会自动计算 D-day 并生成周视图条带。", addBtn(ctx, "items", "新增考试", "btn-primary")) + '</div>') + '</section>');

      /* 考试周条带：从最早考试日开始 7 天 */
      var strip = "";
      if (dates.length) {
        var cells = [];
        for (var k = 0; k < 7; k++) {
          var ds = addDays(dates[0], k);
          var on = items.filter(function (x) { return x.e.date === ds; });
          var wd = weekdayOf(ds);
          if (on.length) {
            cells.push('<div class="ws-day is-exam" role="listitem"><span class="ws-d">' + esc(mmdd(ds)) + '</span><strong class="ws-w">' + wd + '</strong>' +
              on.map(function (x) { return '<span class="ws-course">' + esc(x.e.course) + '</span><span class="ws-tag">' + esc(x.e.id) + ' · ' + esc(f(x.e.start, "待定")) + '</span>'; }).join("") + '</div>');
          } else {
            cells.push('<div class="ws-day is-off" role="listitem"><span class="ws-d">' + esc(mmdd(ds)) + '</span><strong class="ws-w">' + wd + '</strong><span class="ws-course">无考试 · 复习缓冲</span><span class="ws-tag" style="color:var(--faint);">—</span></div>');
          }
        }
        strip = '<section class="section" aria-labelledby="week-title"><div class="section-head with-aside"><div><p class="kicker">02 / Exam Week · 考试周</p><h2 id="week-title">' + esc(dates[0]) + ' 起 7 天</h2></div>' +
          '<span class="pill pill-muted">考试校区：' + esc(f(doc.campus, "待填写")) + '</span></div><div class="panel"><div class="week-strip" role="list" aria-label="考试周日程">' + cells.join("") + '</div></div></section>';
      }
      h.push(strip);

      /* 提醒节点 */
      var first = ups.length ? ups[0].e : null;
      h.push('<section class="section" aria-labelledby="nodes-title"><div class="section-head"><p class="kicker">03 / Reminders · 提醒节点</p><h2 id="nodes-title">越接近考试，动作越具体。</h2>' +
        '<p class="sec-desc">以下为默认阈值，可在 Agent.md 统一调整。' + (first ? esc(first.id) + ' 于 ' + esc(addDays(first.date, -14)) + ' 进入 D-14，其余依次顺延。' : '') + '</p></div><div class="grid grid-4">' +
        '<article class="node"><span class="node-tag">D-14</span><h3>进入复习队列</h3><p>在复习计划中生成或确认该考试的复习项，排入每周 1-2 个复习块。</p></article>' +
        '<article class="node"><span class="node-tag">D-7</span><h3>进入截止雷达</h3><p>每日简报的“截止雷达”开始显示该考试。</p></article>' +
        '<article class="node"><span class="node-tag">D-3</span><h3>提高优先级</h3><p>建议一次限时模拟或错题回顾（通用建议）。</p></article>' +
        '<article class="node"><span class="node-tag">D-1</span><h3>物品与路线提醒</h3><p>提醒时间、地点、证件与物品；不再安排高强度新内容。</p></article></div></section>');

      /* 清单 + 待确认 */
      var checks = (doc.checklist || []).map(function (c, i) {
        return '<li style="display:flex;align-items:center;gap:8px;justify-content:space-between;padding:2px 0;">' +
          '<label class="wf-check" style="flex:1;border:0;background:transparent;padding:7px 6px;"><input type="checkbox" ' + (c.done ? "checked" : "") + (ctx.live ? ' data-act="toggle" data-coll="checklist" data-idx="' + i + '" data-field="done"' : ' disabled') + '><span class="check-text">' + esc(c.text) + '</span></label>' +
          acts(ctx, "checklist", i) + '</li>';
      }).join("");
      h.push('<section class="section" aria-labelledby="pack-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">04 / Checklist · 考前物品</p><h2 id="pack-title">出门前再对一遍</h2><p class="sec-desc">通用清单，按学校要求删减。勾选即保存。</p></div>' + addBtn(ctx, "checklist", "新增物品") + '</div>' +
        '<div class="panel">' + (checks ? '<ul style="display:grid;gap:2px;">' + checks + '</ul>' : emptyBox("check", "还没有物品条目", "添加考试要带的证件、文具与用品。", addBtn(ctx, "checklist", "新增物品"))) + '</div></div><div>' +
        '<div class="section-head"><p class="kicker">05 / Open Questions · 待确认</p><h2>还缺的三类信息</h2></div><div class="panel"><ol class="rule-list">' +
        (doc.openQuestions || []).map(function (q, i) { return '<li><span class="rule-no">' + String(i + 1).padStart(2, "0") + '</span><div><strong>' + esc(q.length > 24 ? q.slice(0, 24) + "…" : q) + '</strong><p>' + esc(q) + '</p></div></li>'; }).join("") +
        '</ol><div class="callout callout-accent" style="margin-top: 14px;">时间或地点变更需你确认后修改；信息缺失时保留“待填写”，不猜测。</div></div></div></div></section>');

      /* 考后复盘 */
      var revs = doc.reviews || [];
      var table = revs.length
        ? '<div class="table-wrap"><table class="data-table" style="min-width: 820px;"><thead><tr><th>日期</th><th>对应 ID</th><th>做得好的</th><th>失分 / 卡点</th><th>可复用的经验</th><th>是否写入 memory / Skill</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
          revs.map(function (r, i) {
            return '<tr><td class="mono nowrap">' + esc(dash(r.date)) + '</td><td>' + esc(dash(r.ref)) + '</td><td>' + esc(dash(r.good)) + '</td><td>' + esc(dash(r.weak)) + '</td><td>' + esc(dash(r.lesson)) + '</td><td>' + esc(dash(r.saved)) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "reviews", i) + '</td>' : '') + '</tr>';
          }).join("") + '</tbody></table></div>'
        : '<div class="table-wrap"><table class="data-table" style="min-width: 780px;"><thead><tr><th>日期</th><th>对应 ID</th><th>做得好的</th><th>失分 / 卡点</th><th>可复用的经验</th><th>是否写入 memory / Skill</th></tr></thead><tbody><tr class="is-placeholder"><td>—</td><td>暂无</td><td>—</td><td>—</td><td>—</td><td>—</td></tr></tbody></table></div>';
      h.push('<section class="section" aria-labelledby="review-title"><div class="section-head with-aside"><div><p class="kicker">06 / After · 考后复盘</p><h2 id="review-title">考完再填，不用现在想。</h2></div><div class="row-actions">' + pill(revs.length + " 条", "pill-muted") + addBtn(ctx, "reviews", "新增复盘") + '</div></div>' +
        '<div class="panel panel-flush">' + table + '<p class="footnote" style="padding: 13px 18px 16px; border-top: 1px solid var(--line-soft);">考试结束后状态改「已完成」，用 2 分钟写考后复盘；只有长期有价值的经验才沉淀到记忆文件。</p></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     5. 复习计划
     ============================================================ */
  VIEWS.review = {
    heroStat: function (doc) {
      var n = (doc.items || []).length;
      var waiting = (doc.items || []).filter(function (r) { return r.status === "待启动"; }).length;
      return { label: "复习队列", value: n + " 项", sub: waiting ? "待启动 " + waiting + " 项 · 掌握度待评估" : "章节与题型待补充" };
    },
    collections: {
      items: {
        label: "复习项",
        fields: [
          fld("id", "复习 ID", "text", { placeholder: "R07" }),
          fld("course", "课程", "text", { required: true }),
          fld("topic", "主题 / 章节题型", "text"),
          fld("examRef", "关联考试", "text", { placeholder: "E01" }),
          fld("examDate", "考试日期", "date"),
          fld("examTime", "考试时间", "time"),
          fld("location", "考场", "text"),
          fld("mastery", "掌握度（0-5）", "number", { min: 0, max: 5, hint: "0 表示待评估" }),
          fld("lastReview", "上次复习", "text", { placeholder: "留空为 无" }),
          fld("nextReview", "下次复习（直接填写）", "text", { placeholder: "留空则按 D-14 起始日显示" }),
          fld("d14", "D-14 起始日", "date"),
          fld("method", "复习方式", "text"),
          fld("duration", "单次时长", "text"),
          sel("status", "状态", REVIEW_STATUS)
        ],
        newItem: function (doc) {
          return { id: nextId("R", doc.items, 2), course: "", topic: "章节 / 题型待补充", examRef: "", examDate: "", examTime: "", location: "", mastery: 0, lastReview: "", nextReview: "", d14: "", method: "待定", duration: "", status: "待启动" };
        }
      },
      stuck: {
        label: "疑难条目",
        fields: [
          fld("question", "问题", "text", { required: true }),
          fld("course", "课程", "text"),
          fld("blocker", "卡在哪里", "textarea", { wide: true, rows: 2 }),
          fld("next", "下一步 / 问谁", "text", { wide: true }),
          sel("status", "状态", ["待解决", "答疑中", "已解决", "搁置"])
        ],
        newItem: function () { return { question: "", course: "", blocker: "", next: "", status: "待解决" }; }
      },
      logs: {
        label: "复习日志",
        fields: [
          fld("date", "日期", "date"),
          fld("ref", "对应 R ID", "text", { placeholder: "R01" }),
          fld("content", "复习内容", "textarea", { wide: true, rows: 2, required: true }),
          fld("result", "结果 / 掌握度变化", "text"),
          fld("nextReview", "下次复习", "date")
        ],
        newItem: function (doc, today) { return { date: today || "", ref: "", content: "", result: "", nextReview: "" }; }
      }
    },
    objects: {},
    fieldGroups: {},
    actions: {},
    render: function (doc, ctx) {
      var items = doc.items || [], stuck = doc.stuck || [], logs = doc.logs || [];
      var waiting = items.filter(function (r) { return r.status === "待启动"; }).length;
      var h = [];
      var queue = items.length ? '<div class="queue">' + items.map(function (r, i) {
        var m = Number(r.mastery) || 0;
        var dots = "";
        for (var k = 1; k <= 5; k++) dots += '<i' + (k <= m ? ' class="is-on"' : '') + '></i>';
        var nxt = r.nextReview ? r.nextReview : "待排（D-14：" + f(r.d14, "待确认") + " 起）";
        return '<article class="q-item"><span class="q-tile" aria-hidden="true">' + esc(f(r.id, "R")) + '</span>' +
          '<div class="q-body"><h3>' + esc(r.course) + ' <span>· ' + esc(f(r.topic)) + '</span></h3>' +
          '<p class="q-exam">关联 <b>' + esc(f(r.examRef, "—")) + '</b> · ' + esc(f(r.examDate, "日期待定")) + ' ' + esc(f(r.examTime, "时间待定")) + ' · ' + esc(f(r.location, "地点待定")) + '</p>' +
          '<div class="q-metrics"><span class="q-metric">掌握度 <span class="mastery" aria-hidden="true">' + dots + '</span> <b>' + (m ? m + " / 5" : "待评估") + '</b></span>' +
          '<span class="q-metric">上次复习 <b>' + esc(f(r.lastReview, "无")) + '</b></span>' +
          '<span class="q-metric">下次复习 <b>' + esc(nxt) + '</b></span>' +
          '<span class="q-metric">方式 <b>' + esc(f(r.method, "待定")) + '</b></span>' +
          '<span class="q-metric">单次时长 <b>' + esc(f(r.duration, "待填写")) + '</b></span></div></div>' +
          '<div class="q-side">' + pill(f(r.status, "待启动"), r.status === "已掌握" ? "pill-ok" : (r.status === "复习中" ? "pill-accent" : "pill-muted")) +
          '<small>D-14 起 · ' + esc(f(r.d14, "待定")) + '</small>' + acts(ctx, "items", i, { extra: "" }) + '</div></article>';
      }).join("") + '</div>' : '<div class="panel">' + emptyBox("doc", "复习队列是空的", "考试前 D-14 会自动生成复习项，也可以手动新增。", addBtn(ctx, "items", "新增复习项", "btn-primary")) + '</div>';

      h.push('<section class="section" aria-labelledby="queue-title"><div class="section-head with-aside"><div><p class="kicker">01 / Queue · 复习队列</p><h2 id="queue-title">按考试顺序排队，按掌握度复习。</h2><p class="sec-desc">考试周 7 天 6 场，按 E01 → E06 顺序优先推进；每个 D-14 生成对应复习项。点“编辑”可更新掌握度、下次复习与状态。</p></div>' +
        '<div class="row-actions">' + pill("待启动 " + waiting + " / " + items.length, "pill-muted") + addBtn(ctx, "items", "新增复习项") + '</div></div>' + queue +
        '<p class="footnote" style="margin-top: 12px;">章节 / 题型、考试范围与掌握度需你补充或在复习时评估，不臆造；掌握度 1-5：1 完全不会 → 3 能独立做对基础题 → 5 能限时做对并讲清楚。</p></section>');

      h.push('<section class="section" aria-labelledby="principles-title"><div class="section-head"><p class="kicker">02 / Principles · 复习原则</p><h2 id="principles-title">三条原则，少做无用功。</h2></div><div class="grid grid-3">' +
        '<article class="principle-card"><span class="p-no">01</span><h3>主动回忆优先于重看</h3><p>合上书回忆、做题、讲给别人听；把“看懂了”换成“能想起来”。</p></article>' +
        '<article class="principle-card"><span class="p-no">02</span><h3>间隔重复</h3><p>按掌握度安排下次复习；参考间隔 1 天 / 3 天 / 7 天 / 14 天 / 30 天。</p></article>' +
        '<article class="principle-card"><span class="p-no">03</span><h3>考试导向</h3><p>D-14 内的考试优先；一次只盯最紧的 1-2 门，不同时铺开所有科目。</p></article></div></section>');

      h.push('<section class="section" aria-labelledby="scale-title"><div class="panel"><header class="card-head"><div class="card-title-row"><span class="mini-tile tone-accent" aria-hidden="true">度</span><div><h3 id="scale-title">掌握度参考（1–5）</h3><p class="card-sub">每次复习后更新；没有证据时保持「待评估」，不估算</p></div></div></header>' +
        '<div class="scale"><div class="scale-step"><strong>1</strong><span>完全不会</span></div><span class="scale-arrow" aria-hidden="true">→</span><div class="scale-step"><strong>3</strong><span>能独立做对基础题</span></div><span class="scale-arrow" aria-hidden="true">→</span><div class="scale-step"><strong>5</strong><span>能限时做对并讲清楚</span></div></div>' +
        '<p class="footnote" style="margin-top: 12px;">方式示例（通用）：闭卷回忆、错题重做、间隔卡、限时模拟、给同学讲一遍。状态可选：待启动 / 待复习 / 复习中 / 已掌握 / 暂停。</p></div></section>');

      var stuckHtml = stuck.length ? '<div class="panel"><div class="item-list">' + stuck.map(function (s, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(s.question) + '</strong><p>' + esc(f(s.course, "课程待填写")) + ' · 卡在：' + esc(f(s.blocker, "待填写")) + ' · 下一步：' + esc(f(s.next, "待填写")) + '</p></div><div class="item-side">' + pill(f(s.status, "待解决"), "pill-muted") + acts(ctx, "stuck", i) + '</div></div>';
      }).join("") + '</div></div>' : '<div class="panel">' + emptyBox("help", "暂无疑难条目", "卡住超过 15 分钟仍无思路：先记入这里，标出具体卡点，再安排答疑或问同学。", "", true) + '</div>';
      var logHtml = logs.length ? '<div class="panel"><div class="item-list">' + logs.map(function (l, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(l.content) + '</strong><p>' + esc(dash(l.date)) + ' · ' + esc(dash(l.ref)) + ' · 结果：' + esc(f(l.result, "待填写")) + ' · 下次：' + esc(f(l.nextReview, "待排")) + '</p></div><div class="item-side">' + acts(ctx, "logs", i) + '</div></div>';
      }).join("") + '</div></div>' : '<div class="panel">' + emptyBox("doc", "还没有复习记录", "每完成一次复习，追加一行：日期、对应 R ID、内容、结果与掌握度变化、下次复习。", "", true) + '</div>';
      h.push('<section class="section" aria-labelledby="stuck-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">03 / Stuck · 疑难清单</p><h2 id="stuck-title">卡住超过 15 分钟先记下</h2></div><div class="row-actions">' + pill(stuck.length + " 条", "pill-muted") + addBtn(ctx, "stuck", "新增疑难") + '</div></div>' + stuckHtml + '</div><div><div class="section-head with-aside"><div><p class="kicker">04 / Log · 复习日志</p><h2>只追加，不覆盖</h2></div><div class="row-actions">' + pill(logs.length + " 条", "pill-muted") + addBtn(ctx, "logs", "新增日志") + '</div></div>' + logHtml + '</div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     6. 学期目标
     ============================================================ */
  VIEWS.goals = {
    heroStat: function (doc) {
      var filled = (doc.core || []).filter(function (g) { return !isEmpty(g.title); }).length;
      return { label: "填写状态", value: filled ? filled + " / 3" : "待填写", sub: "3 个核心目标 · 2 个习惯目标 · " + (filled ? "已填 " + filled + " 个核心目标" : "均未填写") };
    },
    collections: {
      core: {
        label: "核心目标",
        noAdd: true,
        fields: [
          fld("id", "目标 ID", "text"),
          fld("title", "目标", "textarea", { wide: true, rows: 2, placeholder: "可验证的表述，如：12 月前通过四级模拟 3 次达到 500 分" }),
          fld("metric", "衡量标准（怎么算完成）", "textarea", { wide: true, rows: 2 }),
          fld("deadline", "截止", "text"),
          fld("area", "关联领域", "text"),
          sel("status", "状态", ["未开始", "进行中", "已完成", "搁置", "待填写"], { optional: true })
        ],
        newItem: function () { return { id: "G", title: "", metric: "", deadline: "", area: "", status: "" }; }
      },
      habits: {
        label: "习惯目标",
        noAdd: true,
        fields: [
          fld("id", "习惯 ID", "text"),
          fld("title", "习惯", "text", { required: true }),
          fld("frequency", "频率 / 触发", "text"),
          fld("minimal", "最小版本（状态差时也做得到）", "textarea", { wide: true, rows: 2 }),
          fld("track", "记录位置", "text"),
          sel("status", "状态", ["未开始", "进行中", "已完成", "搁置", "待填写"], { optional: true })
        ],
        newItem: function () { return { id: "H", title: "", frequency: "", minimal: "", track: "", status: "" }; }
      },
      adjustments: {
        label: "目标调整记录",
        fields: [
          fld("date", "日期", "date"),
          fld("content", "调整内容", "textarea", { wide: true, rows: 2, required: true }),
          fld("reason", "原因", "text", { wide: true }),
          fld("confirmed", "用户确认", "checkbox"),
          fld("logged", "同步变更日志", "checkbox")
        ],
        newItem: function (doc, today) { return { date: today || "", content: "", reason: "", confirmed: true, logged: false }; }
      }
    },
    objects: {},
    fieldGroups: {
      goalsMeta: {
        label: "学期信息与关键词",
        path: "",
        fields: [
          fld("term", "当前学期", "text", { placeholder: "2026-2027-1" }),
          fld("range", "起止日期", "text", { placeholder: "如 2026-09-01 至 2027-01-20" }),
          fld("keywords", "本学期关键词（1-3 个）", "list", { wide: true, hint: "用顿号、逗号或换行分隔", placeholder: "如 作息、专注、英语" }),
          fld("floor", "本学期底线（可选）", "textarea", { wide: true, rows: 2, placeholder: "例如：不挂科、某时间后不排高强度任务、每周给家里打一次电话" })
        ]
      }
    },
    actions: {},
    render: function (doc, ctx) {
      var core = doc.core || [], habits = doc.habits || [];
      var filled = core.filter(function (g) { return !isEmpty(g.title); }).length;
      var h = [];
      /* 关键词 */
      var kws = (doc.keywords || []).slice(0, 3);
      var kwHtml = "";
      for (var i = 0; i < 3; i++) {
        kwHtml += '<span class="keyword-slot"><i>' + String(i + 1).padStart(2, "0") + '</i>' + (kws[i] ? esc(kws[i]) : "待填写") + '</span>';
      }
      h.push('<section class="section" aria-labelledby="keyword-title"><div class="section-head with-aside"><div><p class="kicker">01 / Keywords · 本学期关键词</p><h2 id="keyword-title">用一个词先定下基调。</h2></div>' +
        '<div class="row-actions">' + pill("1-3 个", "pill-alt") + fieldsBtn(ctx, "goalsMeta", "学期信息") + '</div></div>' +
        '<div class="panel"><div class="keyword-row">' + kwHtml + '</div>' +
        '<p class="footnote" style="margin-top: 14px;">当前学期：' + esc(f(doc.term)) + ' ｜ 起止：' + esc(f(doc.range)) + '。学期初填一次；每月复盘复核；重大调整先确认再改。</p></div></section>');

      /* 核心目标 */
      var coreCards = core.map(function (g, i) {
        return '<article class="goal-card"><div class="goal-head"><span class="goal-id">' + esc(g.id) + '</span><span class="row-actions">' + pill("核心目标 " + String(i + 1).padStart(2, "0"), "pill-muted") + acts(ctx, "core", i, { noDel: true }) + '</span></div>' +
          '<h3' + (isEmpty(g.title) ? ' style="color:var(--faint);"' : ' style="color:var(--ink);"') + '>' + esc(f(g.title)) + '</h3>' +
          '<dl class="goal-fields"><div class="goal-field"><dt>衡量标准</dt><dd>' + esc(f(g.metric)) + '</dd></div><div class="goal-field"><dt>截止</dt><dd>' + esc(f(g.deadline)) + '</dd></div>' +
          '<div class="goal-field"><dt>关联领域</dt><dd>' + esc(f(g.area)) + '</dd></div><div class="goal-field"><dt>状态</dt><dd>' + esc(f(g.status)) + '</dd></div></dl></article>';
      }).join("");
      h.push('<section class="section" aria-labelledby="core-title"><div class="section-head with-aside"><div><p class="kicker">02 / Core Goals · 核心目标</p><h2 id="core-title">最多三个，少而可验证。</h2><p class="sec-desc">没有目标就留空，不硬凑。每一条都要写明“怎么算完成”。</p></div><span class="pill pill-alt">' + filled + ' / 3 已填</span></div>' +
        '<div class="grid grid-3">' + coreCards + '</div></section>');

      /* 习惯目标 */
      var habitCards = habits.map(function (g, i) {
        return '<article class="goal-card"><div class="goal-head"><span class="goal-id">' + esc(g.id) + '</span><span class="row-actions">' + pill("习惯目标 " + String(i + 1).padStart(2, "0"), "pill-muted") + acts(ctx, "habits", i, { noDel: true }) + '</span></div>' +
          '<h3' + (isEmpty(g.title) ? ' style="color:var(--faint);"' : ' style="color:var(--ink);"') + '>' + esc(f(g.title)) + '</h3>' +
          '<dl class="goal-fields"><div class="goal-field"><dt>频率 / 触发</dt><dd>' + esc(f(g.frequency)) + '</dd></div><div class="goal-field"><dt>最小版本</dt><dd>' + esc(f(g.minimal, "待填写（状态差时也做得到的版本）")) + '</dd></div>' +
          '<div class="goal-field"><dt>记录位置</dt><dd>' + esc(f(g.track)) + '</dd></div><div class="goal-field"><dt>状态</dt><dd>' + esc(f(g.status)) + '</dd></div></dl></article>';
      }).join("");
      var habitFilled = habits.filter(function (g) { return !isEmpty(g.title); }).length;
      h.push('<section class="section" aria-labelledby="habit-title"><div class="section-head with-aside"><div><p class="kicker">03 / Habits · 习惯目标</p><h2 id="habit-title">最多两个，小到状态差也能做。</h2></div><span class="pill pill-alt">' + habitFilled + ' / 2 已填</span></div><div class="grid grid-2">' + habitCards + '</div></section>');

      /* 底线 + 调整记录 */
      var adj = doc.adjustments || [];
      var adjHtml = adj.length ? '<div class="item-list">' + adj.map(function (a, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(a.content) + '</strong><p>' + esc(dash(a.date)) + ' · 原因：' + esc(f(a.reason, "—")) + ' · 用户确认：' + (a.confirmed ? "是" : "否") + ' · 同步日志：' + (a.logged ? "是" : "否") + '</p></div><div class="item-side">' + acts(ctx, "adjustments", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("pulse", "还没有调整记录", "每次调整写清：日期、调整内容、原因、是否经你确认、是否同步变更日志。", "", true);
      h.push('<section class="section" aria-labelledby="floor-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">04 / Floor · 本学期底线</p><h2 id="floor-title">最低限度，守住就行。</h2></div>' + fieldsBtn(ctx, "goalsMeta", "底线", "") + '</div>' +
        '<div class="panel"><div class="callout">' + (isEmpty(doc.floor) ? '<strong>待填写</strong>（可选，例如：不挂科、某时间后不排高强度任务、每周给家里打一次电话）' : esc(doc.floor)) + '</div>' +
        '<p class="footnote" style="margin-top: 12px;">Agent 不得自行新增、删除或修改目标，只能提出建议；你在 WebUI 中的直接编辑视为用户确认，保存后会同步生成 Markdown 镜像。</p>' +
        (ctx.live ? '' : '<div style="margin-top: 10px;">' + copyBtn("帮我填学期目标") + '</div>') + '</div></div><div><div class="section-head with-aside"><div><p class="kicker">05 / Adjustments · 目标调整记录</p><h2>改过什么，留个痕</h2></div><div class="row-actions">' + pill(adj.length + " 条", "pill-muted") + addBtn(ctx, "adjustments", "新增调整") + '</div></div>' +
        '<div class="panel">' + adjHtml + (adj.length ? '' : '<div style="margin-top: 10px;">' + (ctx.live ? '' : copyBtn("帮我填学期目标")) + '</div>') + '</div></div></div></section>');
      return h.join("");
    }
  };

})();
