/* 个人工作流 · 领域视图（生活后半 / 日周月复盘）
   依赖 views.js 暴露的 WF.H 与 WF.VIEWS；由 app.js 统一驱动。 */
(function () {
  "use strict";
  var WF = window.WF;
  var VIEWS = WF.VIEWS;
  var H = WF.H;
  var esc = H.esc;
  var f = function (v, d) { var s = v == null ? "" : String(v).trim(); return s || (d === undefined ? "待填写" : d); };
  var isEmpty = H.isEmpty;
  var pill = function (t, c) { return '<span class="pill ' + (c || "") + '">' + esc(t) + '</span>'; };
  var dday = H.dday;
  var nextId = H.nextId;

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
  function fieldsBtn(ctx, group, label) {
    if (!ctx.live) return "";
    return '<button class="ebtn is-solid" type="button" data-act="edit-fields" data-fields="' + esc(group) + '">编辑' + esc(label) + '</button>';
  }
  function customBtn(ctx, name, label, cls, dataset, rawLabel) {
    if (!ctx.live) return "";
    var extra = "";
    if (dataset) Object.keys(dataset).forEach(function (k) { extra += ' data-' + k + '="' + esc(dataset[k]) + '"'; });
    return '<button class="btn ' + (cls || "btn-soft") + ' btn-sm" type="button" data-act="custom" data-custom="' + esc(name) + '"' + extra + '>' + (rawLabel ? label : esc(label)) + '</button>';
  }
  function subAddBtn(ctx, subKey, idx, label) {
    if (!ctx.live) return "";
    return '<button class="ebtn" type="button" data-act="sub-add" data-sub="' + esc(subKey) + '" data-idx="' + idx + '">＋ ' + esc(label || "新增") + '</button>';
  }
  function subActs(ctx, subKey, idx, sidx) {
    if (!ctx.live) return "";
    return '<span class="edit-actions">' +
      '<button class="ebtn" type="button" data-act="sub-edit" data-sub="' + esc(subKey) + '" data-idx="' + idx + '" data-sidx="' + sidx + '">编辑</button>' +
      '<button class="ebtn is-danger" type="button" data-act="sub-del" data-sub="' + esc(subKey) + '" data-idx="' + idx + '" data-sidx="' + sidx + '">删除</button></span>';
  }
  function emptyBox(icon, title, text, extra, compact) {
    var IC = {
      doc: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 3.5v4h4M9 12h6M9 16h4"/>',
      check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
      pulse: '<path d="M4 12h4l2.5-6 3 12 2.5-6h4"/>',
      coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 10h5M9.5 14h5"/>',
      people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 6.2a3 3 0 0 1 0 5.6M17 14.5a5 5 0 0 1 3.5 4.5"/>',
      home: '<path d="M4 11 12 4l8 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-8Z"/><path d="M9.5 20.5v-6h5v6"/>',
      heart: '<path d="M12 20s-7.5-4.7-8.5-9.4A4.7 4.7 0 0 1 12 7.6a4.7 4.7 0 0 1 8.5 3C20 15.3 12 20 12 20Z"/>'
    };
    return '<div class="empty"' + (compact ? ' style="padding: 22px 16px 24px;"' : '') + '>' +
      '<span class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24">' + (IC[icon] || IC.doc) + '</svg></span>' +
      '<p class="empty-title">' + esc(title) + '</p><p class="empty-text">' + esc(text) + '</p>' + (extra || "") + '</div>';
  }
  function copyBtn(text, label) {
    return '<button class="btn btn-soft btn-sm" type="button" data-copy="' + esc(text) + '" data-copy-label="' + esc(label || ("已复制：" + text)) + '">复制「' + esc(text) + '」</button>';
  }
  function num(v) {
    if (v === null || v === undefined || v === "") return 0;
    var n = Number(v);
    return isNaN(n) ? 0 : n;
  }
  function money(v) { return "¥" + num(v).toFixed(2).replace(/\.00$/, ""); }
  function monthOf(s) { return String(s || "").slice(0, 7); }
  function statusPill(s) {
    return pill(f(s, "Agent 草稿"), s === "已确认" ? "pill-ok" : (s === "待用户确认" ? "pill-alt" : "pill-accent"));
  }
  function ruleList(items) {
    return '<ol class="rule-list">' + items.map(function (r, i) {
      return '<li><span class="rule-no">' + String(i + 1).padStart(2, "0") + '</span><div><strong>' + esc(r[0]) + '</strong><p>' + esc(r[1]) + '</p></div></li>';
    }).join("") + '</ol>';
  }
  async function editPanel(title, fields, obj, api) {
    var vals = await api.openForm({ title: title, sub: "保存后立即写入 store 并重新生成 Markdown 镜像。", fields: fields, values: obj, submitLabel: "保存修改" });
    if (!vals) return false;
    Object.assign(obj, vals);
    return true;
  }

  var ENERGY = ["充电", "中性", "耗电"];
  var INITIATIVE = ["主动", "被动", "被邀约"];

  /* ============================================================
     13. 社交（财务视图由 assets/finance.js 独立提供）
     ============================================================ */
  VIEWS.social = {
    heroStat: function (doc) {
      var logs = doc.logs || [];
      return { label: "社交记录", value: logs.length + " 条", sub: "可选记录 · 姓名可用代号" };
    },
    fieldGroups: {
      socialRhythm: {
        label: "社交节奏", path: "rhythm",
        fields: [
          fld("energy", "我对社交能量的观察", "textarea", { wide: true, rows: 2 }),
          fld("maintain", "想维持的关系或活动", "text", { wide: true }),
          fld("avoid", "目前不太想参加的", "text", { wide: true }),
          fld("boundary", "社交边界 / 不希望被建议的", "textarea", { wide: true, rows: 2 })
        ]
      }
    },
    collections: {
      logs: {
        label: "社交记录",
        fields: [fld("date", "日期", "date", { required: true }), fld("who", "对象 / 群体（可用代号）", "text", { required: true }),
          fld("scene", "场景", "text"), sel("initiative", "主动 / 被动", INITIATIVE, { optional: true }),
          sel("energy", "能量变化", ENERGY, { optional: true }), fld("note", "备注", "textarea", { wide: true, rows: 2 })],
        newItem: function (doc, today) { return { date: today || "", who: "", scene: "", initiative: "", energy: "", note: "" }; }
      },
      contacts: {
        label: "想联系的人",
        fields: [fld("who", "对象 / 群体", "text", { required: true }), fld("lastContact", "上次联系", "date"),
          fld("activity", "想一起做的事", "text", { wide: true }), fld("nextStep", "下一步（何时 / 怎么联系）", "textarea", { wide: true, rows: 2 }),
          sel("status", "状态", ["想联系", "已约", "暂缓", "已完成"], { optional: true })],
        newItem: function () { return { who: "", lastContact: "", activity: "", nextStep: "", status: "想联系" }; }
      }
    },
    actions: {},
    render: function (doc, ctx) {
      var r = doc.rhythm || {}, logs = doc.logs || [], contacts = doc.contacts || [];
      var charge = logs.filter(function (l) { return l.energy === "充电"; }).length;
      var drain = logs.filter(function (l) { return l.energy === "耗电"; }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="社交概览">' +
        '<div class="metric"><div class="metric-label">社交记录</div><div class="metric-value">' + logs.length + ' <em>条</em></div><div class="metric-sub">不主动催社交</div></div>' +
        '<div class="metric"><div class="metric-label">充电</div><div class="metric-value">' + charge + ' <em>次</em></div><div class="metric-sub">观察什么让你恢复</div></div>' +
        '<div class="metric"><div class="metric-label">耗电</div><div class="metric-value">' + drain + ' <em>次</em></div><div class="metric-sub">只记事实，不评价对方</div></div>' +
        '<div class="metric"><div class="metric-label">想联系的人</div><div class="metric-value">' + contacts.length + ' <em>位</em></div><div class="metric-sub">仅在你愿意被提醒时排入可选日程</div></div></section>');
      h.push('<section class="section" aria-labelledby="soc-rhythm"><div class="section-head with-aside"><div><p class="kicker">01 / Rhythm · 我的社交节奏</p>' +
        '<h2 id="soc-rhythm">重点是能量，不是攒人脉。</h2></div>' + fieldsBtn(ctx, "socialRhythm", "社交节奏") + '</div><div class="panel"><dl class="kv">' +
        [["我对社交能量的观察", "energy"], ["想维持的关系或活动", "maintain"], ["目前不太想参加的", "avoid"], ["社交边界 / 不希望被建议的", "boundary"]].map(function (p) {
          return '<div class="kv-row"><dt>' + p[0] + '</dt><dd' + (isEmpty(r[p[1]]) ? ' class="is-empty"' : '') + '>' + esc(f(r[p[1]])) + '</dd></div>';
        }).join("") + '</dl></div></section>');
      var logHtml = logs.length ? '<div class="item-list">' + logs.map(function (l, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(l.who) + '</strong><p>' + esc(f(l.date, "—")) + ' · ' + esc(f(l.scene, "场景未填")) +
          ' · ' + esc(f(l.initiative, "—")) + (isEmpty(l.note) ? "" : ' · ' + esc(l.note)) + '</p></div><div class="item-side">' +
          pill(f(l.energy, "未记录"), l.energy === "充电" ? "pill-ok" : (l.energy === "耗电" ? "pill-accent" : "pill-muted")) + acts(ctx, "logs", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("people", "暂无社交记录", "不必每次都写；想记时记一行：日期、对象代号、场景与能量变化。", addBtn(ctx, "logs", "新增记录", "btn-primary"));
      h.push('<section class="section" aria-labelledby="soc-log"><div class="section-head with-aside"><div><p class="kicker">02 / Log · 社交记录</p><h2 id="soc-log">什么让我充电，什么让我耗电。</h2>' +
        '<p class="sec-desc">能量变化：`充电 / 中性 / 耗电`，或 `+ / 0 / -`。只记录你愿意说的内容，不追问细节，不记录他人隐私。</p></div>' +
        '<div class="row-actions">' + pill(logs.length + " 条", "pill-muted") + addBtn(ctx, "logs", "新增记录") + '</div></div><div class="panel">' + logHtml + '</div></section>');
      var ctHtml = contacts.length ? '<div class="item-list">' + contacts.map(function (c, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(c.who) + '</strong><p>上次联系 ' + esc(f(c.lastContact, "待填写")) +
          ' · 想一起做：' + esc(f(c.activity, "待填写")) + ' · 下一步：' + esc(f(c.nextStep, "待填写")) + '</p></div><div class="item-side">' +
          pill(f(c.status, "想联系"), "pill-muted") + acts(ctx, "contacts", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("people", "暂无想联系的人", "可选。只有你明确写了“下一步”且愿意被提醒时，Agent 才把它放进可选日程；不擅自代发消息。", "", true);
      h.push('<section class="section"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">03 / Contacts · 想联系的人</p><h2>可选，不催促</h2></div>' + addBtn(ctx, "contacts", "新增") + '</div><div class="panel">' + ctHtml + '</div></div><div>' +
        '<div class="section-head"><p class="kicker">04 / Rules · Agent 处理规则</p><h2>独处是合法选择。</h2></div><div class="panel">' + ruleList([
          ["只记事实与能量", "不评价对方，不站队；社交细节不写进周复盘（除非你同意或只写“本周社交负荷”这类概括）。"],
          ["建议限于主动询问", "只在用户主动问“怎么拒绝/怎么开口/周末和谁出去”时给，最多 1-2 个具体做法，不施加社交压力。"],
          ["不催促、不代发", "独处不算问题；涉及冲突、霸凌或安全风险时，优先倾听并建议可信任的师长或学校支持。"],
          ["隐私", "不记他人敏感隐私；不替用户联系任何人。"]
        ]) + '</div></div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     15. 家务
     ============================================================ */
  VIEWS.chores = {
    heroStat: function (doc, ctx) {
      var soon = (doc.recurring || []).filter(function (c) { var d = dday(c.nextDue, ctx && ctx.today); return d !== null && d <= 7; }).length;
      return { label: "周期家务", value: (doc.recurring || []).length + " 项", sub: soon ? "7 天内到期 " + soon + " 项" : "频率未设时不自动排程" };
    },
    collections: {
      recurring: {
        label: "周期家务",
        fields: [fld("id", "ID", "text", { placeholder: "CH07" }), fld("name", "事项", "text", { required: true, wide: true }),
          fld("frequency", "频率", "text", { placeholder: "如 每天 / 每周 1 次 / 暂停" }), fld("estimate", "预计用时", "text", { placeholder: "如 5 分钟" }),
          fld("lastDone", "上次完成", "date"), fld("nextDue", "下次到期", "date"),
          sel("status", "状态", ["", "进行中", "已完成", "暂停", "不提醒"], { optional: true, placeholder: "不指定" }),
          fld("note", "备注", "textarea", { wide: true, rows: 2 })],
        newItem: function (doc) { return { id: nextId("CH", doc.recurring, 2), name: "", frequency: "", estimate: "", lastDone: "", nextDue: "", status: "", note: "" }; }
      },
      oneoffs: {
        label: "一次性家务",
        fields: [fld("id", "ID", "text", { placeholder: "CO01" }), fld("name", "事项", "text", { required: true, wide: true }),
          fld("due", "截止", "date"), fld("estimate", "预计用时", "text"),
          sel("status", "状态", ["未开始", "进行中", "已完成", "搁置"], { optional: true }), fld("note", "备注", "text", { wide: true })],
        newItem: function (doc) { return { id: nextId("CO", doc.oneoffs, 2), name: "", due: "", estimate: "", status: "未开始", note: "" }; }
      },
      weekly: {
        label: "每周汇总",
        fields: [fld("week", "周起始（周一）", "date"), fld("done", "完成项数", "text"), fld("overdue", "顺延 / 逾期", "text"), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { week: "", done: "", overdue: "", note: "" }; }
      }
    },
    actions: {
      "chore-done": async function (doc, el, api) {
        var i = Number(el.dataset.idx), c = doc.recurring[i];
        if (!c) return false;
        var today = api.today || "";
        var vals = await api.openForm({
          title: "完成「" + c.name + "」",
          sub: "更新上次完成；下次到期可留空（频率未填或无法推算时由你决定）。",
          fields: [fld("lastDone", "上次完成", "date"), fld("nextDue", "下次到期（可留空）", "date"), fld("note", "备注", "text", { wide: true })],
          values: { lastDone: today, nextDue: c.nextDue || "", note: c.note || "" },
          submitLabel: "标记完成并保存"
        });
        if (!vals) return false;
        c.lastDone = vals.lastDone || today;
        c.nextDue = vals.nextDue || "";
        if (vals.note !== undefined) c.note = vals.note;
        api.toast("已更新完成记录");
        return true;
      }
    },
    render: function (doc, ctx) {
      var rec = doc.recurring || [], one = doc.oneoffs || [], wk = doc.weekly || [];
      var withFreq = rec.filter(function (c) { return !isEmpty(c.frequency) && c.status !== "暂停" && c.status !== "不提醒"; }).length;
      var soon = rec.filter(function (c) { var d = dday(c.nextDue, ctx.today); return d !== null && d <= 7; }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="家务概览">' +
        '<div class="metric"><div class="metric-label">周期家务</div><div class="metric-value">' + rec.length + ' <em>项</em></div><div class="metric-sub">可按宿舍 / 住家实际改写</div></div>' +
        '<div class="metric"><div class="metric-label">已设频率</div><div class="metric-value">' + withFreq + ' <em>项</em></div><div class="metric-sub">频率空着时不会自动排程</div></div>' +
        '<div class="metric"><div class="metric-label">7 天内到期</div><div class="metric-value">' + soon + ' <em>项</em></div><div class="metric-sub">到期当天提醒一次，逾期并入次日简报</div></div>' +
        '<div class="metric"><div class="metric-label">一次性家务</div><div class="metric-value">' + one.length + ' <em>项</em></div><div class="metric-sub">本周临时任务</div></div></section>');

      var recRows = rec.map(function (c, i) {
        var d = dday(c.nextDue, ctx.today);
        var duePill = d === null ? pill(f(c.nextDue, "未排期"), "pill-muted")
          : pill(f(c.nextDue) + (d < 0 ? " · 逾期 " + Math.abs(d) + " 天" : (d === 0 ? " · 今天" : " · D-" + d)),
            d <= 0 ? "pill-accent" : (d <= 3 ? "pill-alt" : "pill-muted"));
        return '<tr><td class="id-cell">' + esc(f(c.id, "—")) + '</td><td class="strong">' + esc(c.name) + '</td>' +
          '<td>' + esc(f(c.frequency, "待填写")) + '</td><td>' + esc(f(c.estimate, "—")) + '</td>' +
          '<td class="mono nowrap">' + esc(f(c.lastDone, "—")) + '</td><td>' + duePill + '</td>' +
          '<td>' + esc(f(c.note, "—")) + '</td><td>' + acts(ctx, "recurring", i, { extra: customBtn(ctx, "chore-done", "完成", "btn-soft btn-sm", { idx: i }) }) + '</td></tr>';
      }).join("");
      h.push('<section class="section" aria-labelledby="chore-title"><div class="section-head with-aside"><div><p class="kicker">01 / Recurring · 周期家务</p>' +
        '<h2 id="chore-title">先填频率与上次完成。</h2><p class="sec-desc">点“完成”只更新上次完成与下次到期（频率未填时不推算）；不想被提醒就填“暂停 / 不提醒”。</p></div>' +
        '<div class="row-actions">' + pill(rec.length + " 项", "pill-muted") + addBtn(ctx, "recurring", "新增家务") + '</div></div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width: 980px;"><thead><tr><th>ID</th><th>事项</th><th>频率</th><th>预计用时</th><th>上次完成</th><th>下次到期</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (recRows || '<tr class="is-placeholder"><td>—</td><td>暂无</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>') + '</tbody></table></div></div></section>');

      var oneHtml = one.length ? '<div class="item-list">' + one.map(function (c, i) {
        var d = dday(c.due, ctx.today);
        return '<div class="item-row"><div class="item-main"><strong>' + esc(c.name) + '</strong><p>截止 ' + esc(f(c.due, "待填写")) +
          (d !== null ? "（" + (d < 0 ? "逾期 " + Math.abs(d) + " 天" : "D-" + d) + "）" : "") + ' · 预计 ' + esc(f(c.estimate, "—")) +
          (isEmpty(c.note) ? "" : ' · ' + esc(c.note)) + '</p></div><div class="item-side">' + pill(f(c.status, "未开始"), c.status === "已完成" ? "pill-ok" : "pill-muted") + acts(ctx, "oneoffs", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("home", "暂无一次性家务", "本周临时要做的家务可以加在这里，不强制。", "", true);
      var wkRows = wk.map(function (w, i) {
        return '<tr><td class="mono nowrap">' + esc(f(w.week, "—")) + '</td><td>' + esc(f(w.done, "—")) + '</td><td>' + esc(f(w.overdue, "—")) +
          '</td><td>' + esc(f(w.note, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "weekly", i) + '</td>' : '') + '</tr>';
      }).join("");
      h.push('<section class="section"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">02 / One-offs · 一次性 / 本周</p><h2>临时家务</h2></div>' + addBtn(ctx, "oneoffs", "新增") + '</div><div class="panel">' + oneHtml + '</div></div><div>' +
        '<div class="section-head with-aside"><div><p class="kicker">03 / Weekly · 每周汇总</p><h2>周复盘时生成</h2></div>' + addBtn(ctx, "weekly", "新增汇总") + '</div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width: 520px;"><thead><tr><th>周起始</th><th>完成项数</th><th>顺延 / 逾期</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (wkRows || '<tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>暂无数据</td></tr>') + '</tbody></table></div></div></div></div></section>');
      h.push('<section class="section"><div class="section-head"><p class="kicker">04 / Rules · Agent 处理规则</p><h2>到期提醒一次，不说教。</h2></div><div class="panel">' + ruleList([
        ["完成与推算", "说“做完了某个家务”→ 更新上次完成、按频率推下次到期；频率未填则只记录完成，不推算。"],
        ["提醒节律", "到期日当天在简报提醒一次；逾期并入次日简报，不连发；5-15 分钟可建议放碎片时间，但不挤占睡眠。"],
        ["暂停权", "不想被提醒的家务把频率改“暂停 / 不提醒”，不催促、不说教。"],
        ["宿舍边界", "只做个人可控制的部分，不替你协调室友；最多给一条“值日表 / 一句协商”这类通用方法。"]
      ]) + '</div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     16. 情绪
     ============================================================ */
  VIEWS.mood = {
    heroStat: function (doc) {
      var cs = doc.checkins || [];
      var e = cs.filter(function (c) { return c.energy !== null && c.energy !== "" && c.energy !== undefined; }).map(function (c) { return num(c.energy); });
      var avg = e.length ? (e.reduce(function (a, b) { return a + b; }, 0) / e.length).toFixed(1) : "—";
      return { label: "情绪打卡", value: cs.length + " 次", sub: "平均精力 " + avg + " / 5 · 情绪没有好坏" };
    },
    collections: {
      checkins: {
        label: "情绪打卡",
        fields: [fld("date", "日期", "date", { required: true }), fld("emotion", "情绪词", "text", { required: true, placeholder: "平静 / 焦虑 / 疲惫…" }),
          fld("intensity", "强度（1-5）", "number", { min: 1, max: 5 }), fld("energy", "精力（1-5）", "number", { min: 1, max: 5 }),
          fld("trigger", "触发 / 事件", "text", { wide: true }), fld("need", "我需要的", "text", { wide: true }),
          fld("action", "小行动 / 下一步", "textarea", { wide: true, rows: 2 })],
        newItem: function (doc, today) { return { date: today || "", emotion: "", intensity: null, energy: null, trigger: "", need: "", action: "" }; }
      },
      recovery: {
        label: "恢复方式",
        fields: [fld("method", "方式", "text", { required: true }), fld("minutes", "大约耗时", "text", { placeholder: "10 分钟" }),
          fld("state", "适合什么状态", "text", { wide: true }), fld("effective", "试过有效吗", "text"), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { method: "", minutes: "", state: "", effective: "", note: "" }; }
      },
      support: {
        label: "支持偏好",
        fields: [fld("scene", "场景", "text", { required: true, wide: true }), fld("want", "我希望", "textarea", { wide: true, rows: 2 }),
          fld("dontWant", "我不希望", "textarea", { wide: true, rows: 2 })],
        newItem: function () { return { scene: "", want: "", dontWant: "" }; }
      },
      weekly: {
        label: "每周情绪汇总",
        fields: [fld("week", "周起始（周一）", "date"), fld("days", "记录天数", "text"), fld("mainEmotion", "主要情绪", "text"),
          fld("avgEnergy", "平均精力（1-5）", "text"), fld("triggers", "常见触发（概括）", "text", { wide: true }),
          fld("support", "有效的支持", "text", { wide: true }), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { week: "", days: "", mainEmotion: "", avgEnergy: "", triggers: "", support: "", note: "" }; }
      }
    },
    fieldGroups: {},
    actions: {},
    render: function (doc, ctx) {
      var cs = doc.checkins || [], rec = doc.recovery || [], sup = doc.support || [], wk = doc.weekly || [];
      var energies = cs.filter(function (c) { return c.energy !== null && c.energy !== "" && c.energy !== undefined; }).map(function (c) { return num(c.energy); });
      var intensities = cs.filter(function (c) { return c.intensity !== null && c.intensity !== "" && c.intensity !== undefined; }).map(function (c) { return num(c.intensity); });
      var avgE = energies.length ? (energies.reduce(function (a, b) { return a + b; }, 0) / energies.length).toFixed(1) : "—";
      var avgI = intensities.length ? (intensities.reduce(function (a, b) { return a + b; }, 0) / intensities.length).toFixed(1) : "—";
      var h = [];
      h.push('<div class="callout callout-accent" style="margin-top:18px;"><strong>不是心理诊断或治疗。</strong>这里只是自我觉察的记录本。如情绪持续困扰、明显影响吃饭 / 睡眠 / 学习，或出现伤害自己的想法，请联系你信任的人、学校心理中心或当地专业机构；紧急情况请直接联系当地急救 / 危机干预资源。</div>');
      h.push('<section class="metric-row section" aria-label="情绪概览">' +
        '<div class="metric"><div class="metric-label">情绪打卡</div><div class="metric-value">' + cs.length + ' <em>次</em></div><div class="metric-sub">不用每天写，想记时记</div></div>' +
        '<div class="metric"><div class="metric-label">平均强度</div><div class="metric-value">' + avgI + ' <em>/5</em></div><div class="metric-sub">1=很轻，5=很强</div></div>' +
        '<div class="metric"><div class="metric-label">平均精力</div><div class="metric-value">' + avgE + ' <em>/5</em></div><div class="metric-sub">只按有记录次数计算</div></div>' +
        '<div class="metric"><div class="metric-label">恢复方式</div><div class="metric-value">' + rec.length + ' <em>种</em></div><div class="metric-sub">试过有效再入库</div></div></section>');

      var cRows = cs.map(function (c, i) {
        var dots = function (n) {
          var s = "";
          for (var k = 1; k <= 5; k++) s += '<i' + (k <= num(n) ? ' class="is-on"' : '') + '></i>';
          return '<span class="mastery" aria-hidden="true">' + s + '</span>';
        };
        return '<tr><td class="mono nowrap">' + esc(f(c.date, "—")) + '</td><td class="strong">' + esc(c.emotion) + '</td>' +
          '<td>' + (c.intensity === null || c.intensity === "" ? "—" : dots(c.intensity) + ' <span class="mono">' + esc(c.intensity) + '</span>') + '</td>' +
          '<td>' + (c.energy === null || c.energy === "" ? "—" : dots(c.energy) + ' <span class="mono">' + esc(c.energy) + '</span>') + '</td>' +
          '<td>' + esc(f(c.trigger, "—")) + '</td><td>' + esc(f(c.need, "—")) + '</td><td>' + esc(f(c.action, "—")) + '</td>' +
          (ctx.live ? '<td>' + acts(ctx, "checkins", i) + '</td>' : '') + '</tr>';
      }).join("");
      h.push('<section class="section" aria-labelledby="mood-title"><div class="section-head with-aside"><div><p class="kicker">01 / Check-in · 情绪打卡</p><h2 id="mood-title">情绪没有好坏，只记录。</h2>' +
        '<p class="sec-desc">示例情绪词（通用）：平静、开心、有动力、焦虑、烦躁、低落、疲惫、孤单、充实、麻木。</p></div>' +
        '<div class="row-actions">' + pill(cs.length + " 次", "pill-muted") + addBtn(ctx, "checkins", "新增打卡") + '</div></div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width: 1000px;"><thead><tr><th>日期</th><th>情绪词</th><th>强度（1-5）</th><th>精力（1-5）</th><th>触发 / 事件</th><th>我需要的</th><th>小行动 / 下一步</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (cRows || '<tr class="is-placeholder"><td>—</td><td>暂无</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>') + '</tbody></table></div></div></section>');

      var recHtml = rec.length ? '<div class="item-list">' + rec.map(function (r, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(r.method) + '</strong><p>约 ' + esc(f(r.minutes, "—")) + ' · 适合：' + esc(f(r.state, "—")) +
          ' · 有效：' + esc(f(r.effective, "待观察")) + (isEmpty(r.note) ? "" : ' · ' + esc(r.note)) + '</p></div><div class="item-side">' + acts(ctx, "recovery", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("heart", "暂无恢复方式", "散步、洗澡、听歌、整理桌面一角、给朋友发消息、早睡……试过有效再记进来。", "", true);
      var supHtml = sup.length ? '<div class="item-list">' + sup.map(function (s, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(s.scene) + '</strong><p>我希望：' + esc(f(s.want)) + ' ｜ 我不希望：' + esc(f(s.dontWant)) + '</p></div>' +
          '<div class="item-side">' + acts(ctx, "support", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("heart", "暂无支持偏好", "告诉 Agent 怎么陪你：先听我说，还是给一个小选项，或者先别给建议。", "", true);
      h.push('<section class="section"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">02 / Recovery · 对我有效的恢复方式</p><h2>先恢复，再谈解决</h2></div>' + addBtn(ctx, "recovery", "新增方式") + '</div><div class="panel">' + recHtml + '</div></div><div>' +
        '<div class="section-head with-aside"><div><p class="kicker">03 / Support · 支持偏好</p><h2>你希望被怎么陪</h2></div>' + addBtn(ctx, "support", "新增场景") + '</div><div class="panel">' + supHtml + '</div></div></div></section>');

      var wkRows = wk.map(function (w, i) {
        return '<tr><td class="mono nowrap">' + esc(f(w.week, "—")) + '</td><td>' + esc(f(w.days, "—")) + '</td><td>' + esc(f(w.mainEmotion, "—")) +
          '</td><td>' + esc(f(w.avgEnergy, "—")) + '</td><td>' + esc(f(w.triggers, "—")) + '</td><td>' + esc(f(w.support, "—")) +
          '</td><td>' + esc(f(w.note, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "weekly", i) + '</td>' : '') + '</tr>';
      }).join("");
      h.push('<section class="section" aria-labelledby="mood-week"><div class="section-head with-aside"><div><p class="kicker">04 / Weekly · 每周情绪汇总</p><h2 id="mood-week">只写概括，不复述隐私细节。</h2></div>' + addBtn(ctx, "weekly", "新增汇总") + '</div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width: 900px;"><thead><tr><th>周起始</th><th>记录天数</th><th>主要情绪</th><th>平均精力</th><th>常见触发（概括）</th><th>有效的支持</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' +
        (wkRows || '<tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>暂无数据</td></tr>') + '</tbody></table></div></div></section>');
      h.push('<section class="section"><div class="section-head"><p class="kicker">05 / Rules · Agent 处理规则</p><h2>先确认安全与需求，不评判。</h2></div><div class="panel">' + ruleList([
        ["表达情绪时", "先复述感受、确认需求（“想让我听一听，还是一起想个小办法？”），不急着解决，不说“别想太多”。"],
        ["强度 ≥4 或连续 3 天低落", "先关心当下安全与基本需要（吃饭、喝水、休息），可建议联系可信任的人或学校心理中心；不诊断、不擅自联系任何人。"],
        ["出现自伤 / 伤人表达", "优先确认当下安全，鼓励立即联系身边可信任的人与当地紧急资源，不用“明天再说”敷衍。"],
        ["周复盘", "只写概括，不逐条复述隐私细节；你不愿写入复盘时尊重。"]
      ]) + '</div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     17. 每日记录
     ============================================================ */
  var DAY_META_FIELDS = [
    fld("date", "日期", "date", { required: true }), fld("weekday", "星期", "text", { placeholder: "周五" }),
    sel("status", "状态", ["进行中", "已收尾", "预排", "待补充"]), fld("keyword", "今日关键词", "text", { wide: true })
  ];
  var DAY_SUMMARY_FIELDS = [
    fld("sleep", "睡眠", "text", { wide: true }), fld("energy", "精力（1-5）", "text"), fld("mood", "情绪", "text"),
    fld("exercise", "运动", "text"), fld("diet", "饮食", "text"), fld("expense", "支出", "text"),
    fld("chores", "家务", "text"), fld("social", "社交", "text")
  ];
  var DAY_CLOSING_FIELDS = [
    fld("done", "今天完成了", "textarea", { wide: true, rows: 2 }),
    fld("blocked", "卡在哪 / 原因", "textarea", { wide: true, rows: 2 }),
    fld("tomorrow", "明天最重要的一件事", "textarea", { wide: true, rows: 2 }),
    fld("feedback", "想对 Agent 说 / 需要调整", "textarea", { wide: true, rows: 2 })
  ];
  var TOP3_FIELDS = [
    fld("text", "事项", "textarea", { wide: true, rows: 2, required: true }), fld("tag", "标签", "text", { placeholder: "P1 · 作业" }),
    fld("estimate", "预计用时", "text"), fld("done", "已完成", "checkbox"), fld("source", "来源", "text", { wide: true })
  ];
  var BLOCK_FIELDS = [
    fld("time", "时间", "text", { required: true, placeholder: "19:00-19:45" }),
    fld("plan", "计划", "text", { required: true, wide: true }),
    fld("actual", "实际", "text"), fld("note", "备注", "text", { wide: true })
  ];

  VIEWS.daily = {
    heroStat: function (doc) {
      var days = doc.days || [];
      var blocks = days.reduce(function (a, d) { return a + (d.blocks || []).length; }, 0);
      var done = days.filter(function (d) { return d.status === "已收尾"; }).length;
      return { label: "每日记录", value: days.length + " 天", sub: blocks + " 个时间块 · 已收尾 " + done + " 天" };
    },
    fieldGroups: {},
    collections: {},
    subCollections: {
      "days.top3": {
        parent: "days", key: "top3", label: "今日三件事", fields: TOP3_FIELDS,
        newItem: function () { return { text: "", tag: "", estimate: "", done: false, source: "" }; }
      },
      "days.blocks": {
        parent: "days", key: "blocks", label: "时间块", fields: BLOCK_FIELDS,
        newItem: function () { return { time: "", plan: "", actual: "", note: "" }; }
      }
    },
    actions: {
      "daily-add": async function (doc, el, api) {
        var vals = await api.openForm({
          title: "新增日卡", sub: "三件事最多 3 条，时间块与摘要稍后补；空白字段不会编造。",
          fields: DAY_META_FIELDS, values: { date: api.today || "", weekday: "", status: "进行中", keyword: "" },
          submitLabel: "创建并保存"
        });
        if (!vals) return false;
        doc.days.push({
          date: vals.date, weekday: vals.weekday || "", status: vals.status || "进行中", keyword: vals.keyword || "",
          top3: [], blocks: [],
          summary: { sleep: "", energy: "", mood: "", exercise: "", diet: "", expense: "", chores: "", social: "" },
          closing: { done: "", blocked: "", tomorrow: "", feedback: "" }
        });
        doc.days.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
        return true;
      },
      "daily-edit-meta": function (doc, el, api) {
        return editPanel("编辑日卡信息", DAY_META_FIELDS, doc.days[Number(el.dataset.idx)], api);
      },
      "daily-edit-summary": function (doc, el, api) {
        return editPanel("编辑生活摘要", DAY_SUMMARY_FIELDS, doc.days[Number(el.dataset.idx)].summary, api);
      },
      "daily-edit-closing": function (doc, el, api) {
        return editPanel("编辑日末收尾", DAY_CLOSING_FIELDS, doc.days[Number(el.dataset.idx)].closing, api);
      },
      "daily-del": async function (doc, el, api) {
        var i = Number(el.dataset.idx), d = doc.days[i];
        if (!d) return false;
        var ok = await api.confirmDialog({
          title: "删除 " + d.date + " 的日卡？",
          html: "将删除该日卡及其三件事、时间块、生活摘要与收尾。保存前会自动备份，并重新生成对应月份的 Markdown 镜像。",
          okLabel: "删除并保存"
        });
        if (!ok) return false;
        doc.days.splice(i, 1);
        return true;
      }
    },
    render: function (doc, ctx) {
      var days = (doc.days || []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      var blocks = days.reduce(function (a, d) { return a + (d.blocks || []).length; }, 0);
      var done = days.filter(function (d) { return d.status === "已收尾"; }).length;
      var pre = days.filter(function (d) { return d.status === "预排"; }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="每日记录概览">' +
        '<div class="metric"><div class="metric-label">日卡</div><div class="metric-value">' + days.length + ' <em>天</em></div><div class="metric-sub">按月生成 05_复盘/每日记录/YYYY-MM.md</div></div>' +
        '<div class="metric"><div class="metric-label">时间块</div><div class="metric-value">' + blocks + ' <em>块</em></div><div class="metric-sub">计划 / 实际 / 备注逐行记录</div></div>' +
        '<div class="metric"><div class="metric-label">已收尾</div><div class="metric-value">' + done + ' <em>天</em></div><div class="metric-sub">完成什么 / 卡在哪 / 明天第一件事</div></div>' +
        '<div class="metric"><div class="metric-label">预排</div><div class="metric-value">' + pre + ' <em>天</em></div><div class="metric-sub">预排不等于已完成</div></div></section>');

      var cards = days.map(function (d) {
        var origIdx = (doc.days || []).indexOf(d);
        var top3Html = (d.top3 || []).map(function (t, k) {
          return '<li class="item-row"><div class="item-main"><strong>' + (t.done ? "✓ " : "") + esc(f(t.text)) + '</strong>' +
            '<p>' + [t.tag, t.estimate ? "预计 " + t.estimate : "", t.source ? "来源：" + t.source : ""].filter(Boolean).map(esc).join(" · ") + '</p></div>' +
            '<div class="item-side">' + subActs(ctx, "days.top3", origIdx, k) + '</div></li>';
        }).join("");
        var blockRows = (d.blocks || []).map(function (b, k) {
          return '<tr><td class="mono nowrap">' + esc(f(b.time, "—")) + '</td><td>' + esc(f(b.plan, "—")) + '</td>' +
            '<td>' + esc(f(b.actual, "—")) + '</td><td>' + esc(f(b.note, "—")) + '</td>' +
            (ctx.live ? '<td>' + subActs(ctx, "days.blocks", origIdx, k) + '</td>' : '') + '</tr>';
        }).join("");
        var sumPairs = [["睡眠", "sleep"], ["精力（1-5）", "energy"], ["情绪", "mood"], ["运动", "exercise"],
          ["饮食", "diet"], ["支出", "expense"], ["家务", "chores"], ["社交", "social"]];
        var closePairs = [["今天完成了", "done"], ["卡在哪 / 原因", "blocked"], ["明天最重要的一件事", "tomorrow"], ["想对 Agent 说 / 需要调整", "feedback"]];
        return '<article class="panel review-doc" style="margin-bottom:14px;">' +
          '<header class="card-head"><div class="card-title-row"><span class="mini-tile tone-accent" aria-hidden="true">日</span><div>' +
          '<h3>' + esc(f(d.date)) + ' ' + esc(d.weekday || "") + '</h3>' +
          '<p class="card-sub">状态：' + esc(f(d.status, "进行中")) + ' ｜ 关键词：' + esc(f(d.keyword, "待填写")) + '</p></div></div>' +
          '<div class="row-actions">' + customBtn(ctx, "daily-edit-meta", "编辑信息", "btn-secondary btn-sm", { idx: origIdx }) +
          customBtn(ctx, "daily-edit-summary", "编辑生活摘要", "btn-secondary btn-sm", { idx: origIdx }) +
          customBtn(ctx, "daily-edit-closing", "编辑收尾", "btn-secondary btn-sm", { idx: origIdx }) +
          customBtn(ctx, "daily-del", "删除日卡", "btn-secondary btn-sm", { idx: origIdx }) + '</div></header>' +
          '<div class="review-body"><div class="review-sub">' +
          '<div class="row" style="justify-content:space-between;margin-bottom:8px;"><span class="sec-label">今日三件事（最多 3 条）</span>' + subAddBtn(ctx, "days.top3", origIdx, "三件事") + '</div>' +
          (top3Html ? '<ul class="item-list">' + top3Html + '</ul>' : '<p class="footnote">暂无三件事</p>') +
          '</div><div class="review-sub">' +
          '<div class="row" style="justify-content:space-between;margin-bottom:8px;"><span class="sec-label">时间块与实际</span>' + subAddBtn(ctx, "days.blocks", origIdx, "时间块") + '</div>' +
          (blockRows ? '<div class="table-wrap"><table class="data-table data-table-min" style="min-width:560px;"><thead><tr><th>时间</th><th>计划</th><th>实际</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + blockRows + '</tbody></table></div>' : '<p class="footnote">暂无时间块</p>') +
          '</div></div><div class="grid grid-2" style="margin-top:14px;"><div><span class="sec-label">生活摘要（明细在对应领域，这里只写摘要）</span><dl class="kv">' +
          sumPairs.map(function (p) { return '<div class="kv-row"><dt>' + p[0] + '</dt><dd' + (isEmpty(d.summary[p[1]]) ? ' class="is-empty"' : '') + '>' + esc(f(d.summary[p[1]], "未记录")) + '</dd></div>'; }).join("") +
          '</dl></div><div><span class="sec-label">收尾（3 分钟）</span><dl class="kv">' +
          closePairs.map(function (p) { return '<div class="kv-row"><dt>' + p[0] + '</dt><dd' + (isEmpty(d.closing[p[1]]) ? ' class="is-empty"' : '') + '>' + esc(f(d.closing[p[1]], "—")) + '</dd></div>'; }).join("") +
          '</dl></div></div></article>';
      }).join("");
      h.push('<section class="section" aria-labelledby="daily-title"><div class="section-head with-aside"><div><p class="kicker">01 / Daily · 每日记录</p>' +
        '<h2 id="daily-title">把今天缩成三件事。</h2><p class="sec-desc">日卡是当天过程视图；明细冲突时以领域文件为准并修正日卡摘要。没有记录就写“未记录”，不补 0、不编造。</p></div>' +
        '<div class="row-actions">' + pill(days.length + " 天", "pill-muted") + customBtn(ctx, "daily-add", "新增日卡", "btn-primary", null) + '</div></div>' +
        (cards || '<div class="panel">' + emptyBox("doc", "还没有日卡", "点“新增日卡”开始，或让 Agent 在每日启动时创建当日小节。", customBtn(ctx, "daily-add", "新增日卡", "btn-primary", null)) + '</div>') + '</section>');
      h.push('<section class="section"><div class="section-head"><p class="kicker">02 / Rules · 填写要点</p><h2>少而准，不追求完美。</h2></div><div class="panel">' + ruleList([
        ["三件事最多 3 条", "写不下的一律进“待排”，不要塞满；未做的标原因，由 Agent 安排顺延。"],
        ["摘要只写摘要", "睡眠、精力、支出、家务等明细在对应领域文件；日卡只写一行摘要，冲突时以领域明细为准。"],
        ["收尾 3 分钟", "只回答三件事：完成了什么、卡在哪、明天最重要的一件事；没记录写“未记录”，不补 0。"],
        ["镜像按月", "保存后按日期自动写入 05_复盘/每日记录/YYYY-MM.md，_模板.md 与手工文件不会被覆盖。"]
      ]) + '</div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     18. 周复盘
     ============================================================ */
  var WEEK_META_FIELDS = [
    fld("weekStart", "周起始（周一）", "date", { required: true }), fld("weekEnd", "周结束（周日）", "date"),
    sel("status", "状态", ["Agent 草稿", "待用户确认", "已确认"]), fld("generatedAt", "生成日期", "text"),
    fld("completeness", "数据完整度", "text", { placeholder: "日卡 __/7 天" }),
    fld("oneLine", "本周一句话", "textarea", { wide: true, rows: 2 })
  ];
  var WEEK_DRAFT_FIELDS = [
    fld("fixed", "固定事项（课程 / 考试 / 约定）", "textarea", { wide: true, rows: 2 }),
    fld("top3", "三件大事", "textarea", { wide: true, rows: 2 }),
    fld("due", "截止雷达（D-7 内）", "textarea", { wide: true, rows: 2 }),
    fld("buffer", "预留缓冲 / 休息", "textarea", { wide: true, rows: 2 })
  ];
  var WEEK_DISTILL_FIELDS = [
    fld("memory", "memory.md 候选", "text", { wide: true }), fld("agent", "Agent.md 候选（需确认）", "text", { wide: true }),
    fld("skill", "Skill.md 候选（需确认）", "text", { wide: true }), fld("logged", "变更日志是否已记录", "text")
  ];
  var WEEK_CONFIRM_FIELDS = [
    fld("done", "已确认本复盘", "checkbox"), fld("feedback", "调整意见", "textarea", { wide: true, rows: 2 }),
    fld("actions", "确认后动作", "textarea", { wide: true, rows: 2 })
  ];
  function addWeek(api) {
    return api.openForm({
      title: "新增周复盘", sub: "状态默认为 Agent 草稿；确认前不改目标或规则。",
      fields: WEEK_META_FIELDS,
      values: { weekStart: "", weekEnd: "", status: "Agent 草稿", generatedAt: api.today || "", completeness: "", oneLine: "" },
      submitLabel: "创建并保存"
    });
  }
  function emptyWeek(meta) {
    return Object.assign({
      goals: [], metrics: [], keep: [], problems: [], tries: [],
      draft: { fixed: "", top3: "", due: "", buffer: "" },
      distill: { memory: "", agent: "", skill: "", logged: "" },
      confirm: { done: false, feedback: "", actions: "" }
    }, meta);
  }

  VIEWS.weekly = {
    heroStat: function (doc) {
      var items = doc.items || [];
      var confirmed = items.filter(function (w) { return w.status === "已确认"; }).length;
      return { label: "周复盘", value: items.length + " 份", sub: confirmed ? "已确认 " + confirmed + " 份" : "草稿待确认" };
    },
    fieldGroups: {},
    collections: {},
    subCollections: {
      "items.goals": {
        parent: "items", key: "goals", label: "目标进度",
        fields: [fld("id", "ID", "text", { placeholder: "G01" }), fld("title", "目标", "text", { wide: true }),
          fld("progress", "本周推进 / 证据", "textarea", { wide: true, rows: 2 }), fld("status", "状态", "text"),
          fld("next", "下周最小一步", "text", { wide: true })],
        newItem: function () { return { id: "", title: "", progress: "", status: "", next: "" }; }
      },
      "items.metrics": {
        parent: "items", key: "metrics", label: "数据盘点",
        fields: [fld("dimension", "维度", "text", { required: true, placeholder: "作业 / 睡眠 / 财务…" }),
          fld("value", "本周数据", "text", { wide: true }), fld("compare", "与上周 / 目标相比", "text"), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { dimension: "", value: "", compare: "", note: "" }; }
      },
      "items.keep": {
        parent: "items", key: "keep", label: "Keep",
        fields: [fld("text", "本周做对了什么（≤3 条）", "textarea", { wide: true, rows: 2, required: true })],
        newItem: function () { return { text: "" }; }
      },
      "items.problems": {
        parent: "items", key: "problems", label: "Problem",
        fields: [fld("fact", "事实（引用记录）", "textarea", { wide: true, rows: 2, required: true }),
          fld("guess", "可能原因（推测，待验证）", "textarea", { wide: true, rows: 2 })],
        newItem: function () { return { fact: "", guess: "" }; }
      },
      "items.tries": {
        parent: "items", key: "tries", label: "Try",
        fields: [fld("how", "怎么做（何时 / 何地 / 第一步）", "textarea", { wide: true, rows: 2, required: true }),
          fld("success", "怎么算成功", "text", { wide: true }), fld("goal", "关联目标", "text")],
        newItem: function () { return { how: "", success: "", goal: "" }; }
      }
    },
    actions: {
      "weekly-add": async function (doc, el, api) {
        var meta = await addWeek(api);
        if (!meta) return false;
        doc.items.push(emptyWeek(meta));
        doc.items.sort(function (a, b) { return String(a.weekStart).localeCompare(String(b.weekStart)); });
        return true;
      },
      "weekly-edit-meta": function (doc, el, api) { return editPanel("编辑周复盘信息", WEEK_META_FIELDS, doc.items[Number(el.dataset.idx)], api); },
      "weekly-edit-draft": function (doc, el, api) { return editPanel("编辑下周草案", WEEK_DRAFT_FIELDS, doc.items[Number(el.dataset.idx)].draft, api); },
      "weekly-edit-distill": function (doc, el, api) { return editPanel("编辑待沉淀", WEEK_DISTILL_FIELDS, doc.items[Number(el.dataset.idx)].distill, api); },
      "weekly-edit-confirm": function (doc, el, api) { return editPanel("用户确认", WEEK_CONFIRM_FIELDS, doc.items[Number(el.dataset.idx)].confirm, api); },
      "weekly-del": async function (doc, el, api) {
        var i = Number(el.dataset.idx);
        if (!doc.items[i]) return false;
        var ok = await api.confirmDialog({
          title: "删除这份周复盘？",
          html: "将删除 <strong>" + esc(f(doc.items[i].weekStart)) + "</strong> 起的一周复盘及下属条目。保存前会自动备份，并重新生成对应 Markdown 镜像。",
          okLabel: "删除并保存"
        });
        if (!ok) return false;
        doc.items.splice(i, 1);
        return true;
      }
    },
    render: function (doc, ctx) {
      var items = (doc.items || []).slice().sort(function (a, b) { return String(b.weekStart).localeCompare(String(a.weekStart)); });
      var confirmed = items.filter(function (w) { return w.status === "已确认"; }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="周复盘概览">' +
        '<div class="metric"><div class="metric-label">周复盘</div><div class="metric-value">' + items.length + ' <em>份</em></div><div class="metric-sub">按当周周一日期命名</div></div>' +
        '<div class="metric"><div class="metric-label">已确认</div><div class="metric-value">' + confirmed + ' <em>份</em></div><div class="metric-sub">确认后才改目标 / 规则</div></div>' +
        '<div class="metric"><div class="metric-label">本周一句话</div><div class="metric-value" style="font-size:16px;">' + esc(items.length ? f(items[0].oneLine, "待填写") : "待填写") + '</div><div class="metric-sub">最新一份周复盘</div></div>' +
        '<div class="metric"><div class="metric-label">建议上限</div><div class="metric-value">3 <em>条</em></div><div class="metric-sub">Keeps 与 Try，须有证据，不空谈自律</div></div></section>');

      var cards = items.map(function (w) {
        var i = (doc.items || []).indexOf(w);
        var subTable = function (subKey, headers, rows, label) {
          return '<div class="review-sub"><div class="row" style="justify-content:space-between;margin-bottom:8px;"><span class="sec-label">' + esc(label) + '</span>' + subAddBtn(ctx, subKey, i, "新增") + '</div>' +
            (rows ? '<div class="table-wrap"><table class="data-table data-table-min"><thead><tr>' + headers.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join("") +
              (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="footnote">暂无条目</p>') + '</div>';
        };
        var goalRows = (w.goals || []).map(function (g, k) {
          return '<tr><td class="id-cell">' + esc(f(g.id, "—")) + '</td><td>' + esc(f(g.title, "—")) + '</td><td>' + esc(f(g.progress, "—")) +
            '</td><td>' + esc(f(g.status, "—")) + '</td><td>' + esc(f(g.next, "—")) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.goals", i, k) + '</td>' : '') + '</tr>';
        }).join("");
        var metRows = (w.metrics || []).map(function (m, k) {
          return '<tr><td class="strong">' + esc(f(m.dimension)) + '</td><td>' + esc(f(m.value, "—")) + '</td><td>' + esc(f(m.compare, "—")) +
            '</td><td>' + esc(f(m.note, "—")) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.metrics", i, k) + '</td>' : '') + '</tr>';
        }).join("");
        var keepRows = (w.keep || []).map(function (k, j) {
          return '<tr><td>' + esc(f(k.text)) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.keep", i, j) + '</td>' : '') + '</tr>';
        }).join("");
        var probRows = (w.problems || []).map(function (p, j) {
          return '<tr><td>' + esc(f(p.fact)) + '</td><td>' + esc(f(p.guess, "—")) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.problems", i, j) + '</td>' : '') + '</tr>';
        }).join("");
        var tryRows = (w.tries || []).map(function (t, j) {
          return '<tr><td>' + (j + 1) + '</td><td>' + esc(f(t.how)) + '</td><td>' + esc(f(t.success, "—")) + '</td><td>' + esc(f(t.goal, "—")) +
            '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.tries", i, j) + '</td>' : '') + '</tr>';
        }).join("");
        var dr = w.draft || {}, di = w.distill || {}, cf = w.confirm || {};
        return '<article class="panel review-doc" style="margin-bottom:14px;">' +
          '<header class="card-head"><div class="card-title-row"><span class="mini-tile tone-accent" aria-hidden="true">周</span><div>' +
          '<h3>周复盘 · ' + esc(f(w.weekStart)) + ' 至 ' + esc(f(w.weekEnd, "—")) + '</h3>' +
          '<p class="card-sub">数据完整度：' + esc(f(w.completeness, "无数据")) + ' ｜ 生成日期：' + esc(f(w.generatedAt, "—")) + '</p></div></div>' +
          '<div class="row-actions">' + statusPill(w.status) +
          customBtn(ctx, "weekly-edit-meta", "编辑信息", "btn-secondary btn-sm", { idx: i }) +
          customBtn(ctx, "weekly-edit-draft", "下周草案", "btn-secondary btn-sm", { idx: i }) +
          customBtn(ctx, "weekly-edit-distill", "待沉淀", "btn-secondary btn-sm", { idx: i }) +
          customBtn(ctx, "weekly-edit-confirm", "用户确认", "btn-secondary btn-sm", { idx: i }) +
          customBtn(ctx, "weekly-del", "删除", "btn-secondary btn-sm", { idx: i }) + '</div></header>' +
          '<div class="callout" style="margin-top:0;margin-bottom:16px;"><strong>本周一句话：</strong>' + esc(f(w.oneLine)) + '</div>' +
          '<div class="review-body">' + subTable("items.goals", ["ID", "目标", "本周推进 / 证据", "状态", "下周最小一步"], goalRows, "1. 目标进度") +
          subTable("items.metrics", ["维度", "本周数据", "与上周 / 目标相比", "备注"], metRows, "2. 数据盘点") + '</div>' +
          '<div class="grid grid-2" style="margin-top:14px;">' +
          subTable("items.keep", ["Keep · 本周做对了什么（≤3 条）"], keepRows, "3. Keep") +
          subTable("items.problems", ["事实（引用记录）", "可能原因（推测）"], probRows, "4. Problem") + '</div>' +
          '<div style="margin-top:14px;">' + subTable("items.tries", ["#", "怎么做（何时 / 何地 / 第一步）", "怎么算成功", "关联目标"], tryRows, "5. Try · 下周 1-3 个实验") + '</div>' +
          '<div class="grid grid-2" style="margin-top:14px;"><div><span class="sec-label">6. 下周草案</span><dl class="kv">' +
          [["固定事项", "fixed"], ["三件大事", "top3"], ["截止雷达（D-7 内）", "due"], ["预留缓冲 / 休息", "buffer"]].map(function (p) {
            return '<div class="kv-row"><dt>' + p[0] + '</dt><dd' + (isEmpty(dr[p[1]]) ? ' class="is-empty"' : '') + '>' + esc(f(dr[p[1]], "—")) + '</dd></div>';
          }).join("") + '</dl></div><div><span class="sec-label">7. 待沉淀 · 8. 用户确认</span><dl class="kv">' +
          [["memory 候选", "memory"], ["Agent.md 候选（需确认）", "agent"], ["Skill.md 候选（需确认）", "skill"], ["变更日志", "logged"]].map(function (p) {
            return '<div class="kv-row"><dt>' + p[0] + '</dt><dd>' + esc(f(di[p[1]], "—")) + '</dd></div>';
          }).join("") +
          '<div class="kv-row"><dt>已确认本复盘</dt><dd>' + (cf.done ? "是" : "否（草稿）") + '</dd></div>' +
          '<div class="kv-row"><dt>调整意见</dt><dd>' + esc(f(cf.feedback, "—")) + '</dd></div>' +
          '<div class="kv-row"><dt>确认后动作</dt><dd>' + esc(f(cf.actions, "—")) + '</dd></div></dl></div></div></article>';
      }).join("");
      h.push('<section class="section" aria-labelledby="weekly-title"><div class="section-head with-aside"><div><p class="kicker">01 / Weekly · 周复盘</p>' +
        '<h2 id="weekly-title">看数据，抓一个杠杆。</h2><p class="sec-desc">按周一日期命名；状态只能是 Agent 草稿 / 待用户确认 / 已确认。建议至多 3 条、必须引用证据，且至少 1 条“继续保持”、1 条“减少 / 停止”（给出 ≥2 条时）。</p></div>' +
        '<div class="row-actions">' + pill(items.length + " 份", "pill-muted") + customBtn(ctx, "weekly-add", "新增周复盘", "btn-primary", null) + '</div></div>' +
        (cards || '<div class="panel">' + emptyBox("doc", "还没有周复盘", "点“新增周复盘”起草，或让 Agent 在周日 20:00 生成草稿（定时任务尚未启用）。", customBtn(ctx, "weekly-add", "新增周复盘", "btn-primary", null)) + '</div>') + '</section>');
      h.push('<section class="section"><div class="section-head"><p class="kicker">02 / Rules · 生成口径</p><h2>数据不足就如实说。</h2></div><div class="panel">' + ruleList([
        ["统计窗口", "只统计本周（周一至周日）；缺失数据写“无数据”，不估算、不补 0；睡眠均值按有记录天数计算。"],
        ["支出口径", "支出合计只算本周“支出”行；月末预算执行以财务月度结算为准。"],
        ["建议限制", "至多 3 条且必须有证据；禁止“更自律 / 更努力 / 别拖延”等空话，落到环境或流程。"],
        ["隐私与确认", "社交 / 情绪只写概括，不引用敏感细节；用户未确认的建议只作草稿，不改目标或规则。"]
      ]) + '</div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     19. 月复盘
     ============================================================ */
  var MONTH_META_FIELDS = [
    fld("month", "月份", "text", { required: true, placeholder: "2026-12" }),
    sel("status", "状态", ["Agent 草稿", "待用户确认", "已确认"]),
    fld("generatedAt", "生成日期", "text"), fld("completeness", "数据完整度", "text", { placeholder: "周复盘 __/__ 份；日卡 __/__ 天" }),
    fld("oneLine", "本月一句话", "textarea", { wide: true, rows: 2 })
  ];
  var MONTH_SYSTEM_FIELDS = [
    fld("unused", "哪些文件 / 字段一直没填", "textarea", { wide: true, rows: 2 }),
    fld("friction", "哪些规则不好用", "textarea", { wide: true, rows: 2 }),
    fld("proposal", "建议修改（均需确认）", "textarea", { wide: true, rows: 2 }),
    fld("logged", "已登记变更日志", "text", { placeholder: "是 / 否 / 无需" })
  ];
  var MONTH_CONFIRM_FIELDS = [
    fld("done", "已确认本复盘", "checkbox"),
    fld("goals", "目标调整（逐条确认）", "textarea", { wide: true, rows: 2 }),
    fld("budget", "下月预算（确认）", "textarea", { wide: true, rows: 2 }),
    fld("system", "系统改进（确认后执行并记日志）", "textarea", { wide: true, rows: 2 })
  ];
  function emptyMonth(meta) {
    return Object.assign({
      goals: [], metrics: [], keep: [], problems: [], tries: [], budget: [],
      system: { unused: "", friction: "", proposal: "", logged: "" },
      confirm: { done: false, goals: "", budget: "", system: "" }
    }, meta);
  }

  VIEWS.monthly = {
    heroStat: function (doc) {
      var items = doc.items || [];
      var confirmed = items.filter(function (m) { return m.status === "已确认"; }).length;
      return { label: "月复盘", value: items.length + " 份", sub: confirmed ? "已确认 " + confirmed + " 份" : "草稿待确认" };
    },
    fieldGroups: {},
    collections: {},
    subCollections: {
      "items.goals": {
        parent: "items", key: "goals", label: "目标进度",
        fields: [fld("id", "ID", "text", { placeholder: "G01" }), fld("start", "月初目标 / 里程碑", "text", { wide: true }),
          fld("evidence", "月末证据", "textarea", { wide: true, rows: 2 }), fld("status", "进度 / 状态", "text"),
          fld("adjust", "下月调整建议（需确认）", "text", { wide: true })],
        newItem: function () { return { id: "", start: "", evidence: "", status: "", adjust: "" }; }
      },
      "items.metrics": {
        parent: "items", key: "metrics", label: "数据总览",
        fields: [fld("dimension", "维度", "text", { required: true }), fld("value", "本月数据", "text", { wide: true }), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { dimension: "", value: "", note: "" }; }
      },
      "items.keep": {
        parent: "items", key: "keep", label: "Keep",
        fields: [fld("text", "本月做对了什么（≤3 条）", "textarea", { wide: true, rows: 2, required: true })],
        newItem: function () { return { text: "" }; }
      },
      "items.problems": {
        parent: "items", key: "problems", label: "Problem",
        fields: [fld("fact", "事实", "textarea", { wide: true, rows: 2, required: true }),
          fld("guess", "推测 / 可能原因", "textarea", { wide: true, rows: 2 })],
        newItem: function () { return { fact: "", guess: "" }; }
      },
      "items.tries": {
        parent: "items", key: "tries", label: "下月重点与实验",
        fields: [fld("firstStep", "最小第一步", "textarea", { wide: true, rows: 2, required: true }),
          fld("success", "怎么算成功", "text", { wide: true }), fld("goal", "关联目标", "text")],
        newItem: function () { return { firstStep: "", success: "", goal: "" }; }
      },
      "items.budget": {
        parent: "items", key: "budget", label: "下月预算草案",
        fields: [fld("category", "类别", "text", { required: true }), fld("current", "本月预算", "text"),
          fld("actual", "本月实际", "text"), fld("suggest", "下月建议", "text"), fld("reason", "理由", "text", { wide: true })],
        newItem: function () { return { category: "", current: "", actual: "", suggest: "", reason: "" }; }
      }
    },
    actions: {
      "monthly-add": async function (doc, el, api) {
        var vals = await api.openForm({
          title: "新增月复盘", sub: "状态默认为 Agent 草稿；目标与预算调整须经你确认。",
          fields: MONTH_META_FIELDS,
          values: { month: monthOf(api.today), status: "Agent 草稿", generatedAt: api.today || "", completeness: "", oneLine: "" },
          submitLabel: "创建并保存"
        });
        if (!vals) return false;
        doc.items.push(emptyMonth(vals));
        doc.items.sort(function (a, b) { return String(a.month).localeCompare(String(b.month)); });
        return true;
      },
      "monthly-edit-meta": function (doc, el, api) { return editPanel("编辑月复盘信息", MONTH_META_FIELDS, doc.items[Number(el.dataset.idx)], api); },
      "monthly-edit-system": function (doc, el, api) { return editPanel("系统维护", MONTH_SYSTEM_FIELDS, doc.items[Number(el.dataset.idx)].system, api); },
      "monthly-edit-confirm": function (doc, el, api) { return editPanel("用户确认", MONTH_CONFIRM_FIELDS, doc.items[Number(el.dataset.idx)].confirm, api); },
      "monthly-del": async function (doc, el, api) {
        var i = Number(el.dataset.idx);
        if (!doc.items[i]) return false;
        var ok = await api.confirmDialog({
          title: "删除 " + f(doc.items[i].month) + " 的月复盘？",
          html: "将删除该月复盘及下属条目。保存前会自动备份，并重新生成对应 Markdown 镜像。",
          okLabel: "删除并保存"
        });
        if (!ok) return false;
        doc.items.splice(i, 1);
        return true;
      }
    },
    render: function (doc, ctx) {
      var items = (doc.items || []).slice().sort(function (a, b) { return String(b.month).localeCompare(String(a.month)); });
      var confirmed = items.filter(function (m) { return m.status === "已确认"; }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="月复盘概览">' +
        '<div class="metric"><div class="metric-label">月复盘</div><div class="metric-value">' + items.length + ' <em>份</em></div><div class="metric-sub">命名为 YYYY-MM.md</div></div>' +
        '<div class="metric"><div class="metric-label">已确认</div><div class="metric-value">' + confirmed + ' <em>份</em></div><div class="metric-sub">目标与预算调整逐条确认</div></div>' +
        '<div class="metric"><div class="metric-label">本月一句话</div><div class="metric-value" style="font-size:16px;">' + esc(items.length ? f(items[0].oneLine, "待填写") : "待填写") + '</div><div class="metric-sub">最新一份月复盘</div></div>' +
        '<div class="metric"><div class="metric-label">阅读预算</div><div class="metric-value">≤30 <em>分钟</em></div><div class="metric-sub">只看趋势、证据与下月决策</div></div></section>');

      var cards = items.map(function (m) {
        var i = (doc.items || []).indexOf(m);
        var subTable = function (subKey, headers, rows, label) {
          return '<div class="review-sub"><div class="row" style="justify-content:space-between;margin-bottom:8px;"><span class="sec-label">' + esc(label) + '</span>' + subAddBtn(ctx, subKey, i, "新增") + '</div>' +
            (rows ? '<div class="table-wrap"><table class="data-table data-table-min"><thead><tr>' + headers.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join("") +
              (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="footnote">暂无条目</p>') + '</div>';
        };
        var goalRows = (m.goals || []).map(function (g, k) {
          return '<tr><td class="id-cell">' + esc(f(g.id, "—")) + '</td><td>' + esc(f(g.start, "—")) + '</td><td>' + esc(f(g.evidence, "—")) +
            '</td><td>' + esc(f(g.status, "—")) + '</td><td>' + esc(f(g.adjust, "—")) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.goals", i, k) + '</td>' : '') + '</tr>';
        }).join("");
        var metRows = (m.metrics || []).map(function (r, k) {
          return '<tr><td class="strong">' + esc(f(r.dimension)) + '</td><td>' + esc(f(r.value, "—")) + '</td><td>' + esc(f(r.note, "—")) +
            '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.metrics", i, k) + '</td>' : '') + '</tr>';
        }).join("");
        var keepRows = (m.keep || []).map(function (k, j) {
          return '<tr><td>' + esc(f(k.text)) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.keep", i, j) + '</td>' : '') + '</tr>';
        }).join("");
        var probRows = (m.problems || []).map(function (p, j) {
          return '<tr><td>' + esc(f(p.fact)) + '</td><td>' + esc(f(p.guess, "—")) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.problems", i, j) + '</td>' : '') + '</tr>';
        }).join("");
        var tryRows = (m.tries || []).map(function (t, j) {
          return '<tr><td>' + (j + 1) + '</td><td>' + esc(f(t.firstStep)) + '</td><td>' + esc(f(t.success, "—")) + '</td><td>' + esc(f(t.goal, "—")) +
            '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.tries", i, j) + '</td>' : '') + '</tr>';
        }).join("");
        var budRows = (m.budget || []).map(function (b, j) {
          return '<tr><td class="strong">' + esc(f(b.category)) + '</td><td>' + esc(f(b.current, "—")) + '</td><td>' + esc(f(b.actual, "—")) +
            '</td><td>' + esc(f(b.suggest, "—")) + '</td><td>' + esc(f(b.reason, "—")) + '</td>' + (ctx.live ? '<td>' + subActs(ctx, "items.budget", i, j) + '</td>' : '') + '</tr>';
        }).join("");
        var sy = m.system || {}, cf = m.confirm || {};
        return '<article class="panel review-doc" style="margin-bottom:14px;">' +
          '<header class="card-head"><div class="card-title-row"><span class="mini-tile tone-accent" aria-hidden="true">月</span><div>' +
          '<h3>月复盘 · ' + esc(f(m.month)) + '</h3><p class="card-sub">数据完整度：' + esc(f(m.completeness, "无数据")) + ' ｜ 生成日期：' + esc(f(m.generatedAt, "—")) + '</p></div></div>' +
          '<div class="row-actions">' + statusPill(m.status) +
          customBtn(ctx, "monthly-edit-meta", "编辑信息", "btn-secondary btn-sm", { idx: i }) +
          customBtn(ctx, "monthly-edit-system", "系统维护", "btn-secondary btn-sm", { idx: i }) +
          customBtn(ctx, "monthly-edit-confirm", "用户确认", "btn-secondary btn-sm", { idx: i }) +
          customBtn(ctx, "monthly-del", "删除", "btn-secondary btn-sm", { idx: i }) + '</div></header>' +
          '<div class="callout" style="margin-top:0;margin-bottom:16px;"><strong>本月一句话：</strong>' + esc(f(m.oneLine)) + '</div>' +
          '<div class="review-body">' + subTable("items.goals", ["ID", "月初目标 / 里程碑", "月末证据", "进度 / 状态", "下月调整建议"], goalRows, "1. 目标进度与调整") +
          subTable("items.metrics", ["维度", "本月数据", "备注"], metRows, "2. 数据总览") + '</div>' +
          '<div class="grid grid-2" style="margin-top:14px;">' +
          subTable("items.keep", ["Keep · 本月做对了什么（≤3 条）"], keepRows, "3. Keep") +
          subTable("items.problems", ["事实", "推测 / 可能原因"], probRows, "4. Problem") + '</div>' +
          '<div class="grid grid-2" style="margin-top:14px;">' +
          subTable("items.tries", ["#", "最小第一步", "怎么算成功", "关联目标"], tryRows, "5. 下月重点与实验（≤3 条）") +
          subTable("items.budget", ["类别", "本月预算", "本月实际", "下月建议", "理由"], budRows, "6. 下月预算草案（需确认）") + '</div>' +
          '<div class="grid grid-2" style="margin-top:14px;"><div><span class="sec-label">7. 系统维护（工作流本身）</span><dl class="kv">' +
          [["哪些文件 / 字段一直没填", "unused"], ["哪些规则不好用", "friction"], ["建议修改", "proposal"], ["已登记变更日志", "logged"]].map(function (p) {
            return '<div class="kv-row"><dt>' + p[0] + '</dt><dd' + (isEmpty(sy[p[1]]) ? ' class="is-empty"' : '') + '>' + esc(f(sy[p[1]], "—")) + '</dd></div>';
          }).join("") + '</dl></div><div><span class="sec-label">8. 用户确认</span><dl class="kv">' +
          '<div class="kv-row"><dt>已确认本复盘</dt><dd>' + (cf.done ? "是" : "否（草稿）") + '</dd></div>' +
          '<div class="kv-row"><dt>目标调整</dt><dd>' + esc(f(cf.goals, "—")) + '</dd></div>' +
          '<div class="kv-row"><dt>下月预算</dt><dd>' + esc(f(cf.budget, "—")) + '</dd></div>' +
          '<div class="kv-row"><dt>系统改进</dt><dd>' + esc(f(cf.system, "—")) + '</dd></div></dl></div></div></article>';
      }).join("");
      h.push('<section class="section" aria-labelledby="monthly-title"><div class="section-head with-aside"><div><p class="kicker">01 / Monthly · 月复盘</p>' +
        '<h2 id="monthly-title">看趋势与决策，不复制周复盘。</h2><p class="sec-desc">以本月周复盘 + 领域明细为准；系统维护必答：至少检查一次有没有一直空着的字段，但删减或改结构必须你确认。</p></div>' +
        '<div class="row-actions">' + pill(items.length + " 份", "pill-muted") + customBtn(ctx, "monthly-add", "新增月复盘", "btn-primary", null) + '</div></div>' +
        (cards || '<div class="panel">' + emptyBox("doc", "还没有月复盘", "点“新增月复盘”起草，或让 Agent 在月末 20:30 生成草稿（定时任务尚未启用）。", customBtn(ctx, "monthly-add", "新增月复盘", "btn-primary", null)) + '</div>') + '</section>');
      h.push('<section class="section"><div class="section-head"><p class="kicker">02 / Rules · 生成口径</p><h2>数据不足就标数据不足。</h2></div><div class="panel">' + ruleList([
        ["数据依据", "以本月周复盘 + 领域文件明细为准；月复盘不是把周复盘复制一遍，只写趋势、证据与下月决策。"],
        ["数据不足", "有效日卡 < 3 天或周复盘缺失时明确标“数据不足”，最多给 1-2 个观察，不强行总结。"],
        ["系统维护必答", "至少检查一次“有没有一直空着 / 用不上的字段”，提出删减或简化建议；删除或改结构须用户确认。"],
        ["隐私边界", "情绪 / 社交仅作概括，不引用敏感细节；不做医疗、投资、心理诊断；财务以财务文件月度结算为准。"]
      ]) + '</div></section>');
      return h.join("");
    }
  };

})();
