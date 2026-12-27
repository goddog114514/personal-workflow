/* 个人工作流 · 领域视图（成长 / 生活） */
(function () {
  "use strict";
  var WF = window.WF;
  var VIEWS = WF.VIEWS;
  var H = WF.H;
  var esc = H.esc;
  var f = function (v, d) { var s = v == null ? "" : String(v).trim(); return s || (d === undefined ? "待填写" : d); };
  var isEmpty = H.isEmpty;
  var pill = function (t, c) { return '<span class="pill ' + (c || "") + '">' + esc(t) + '</span>'; };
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
  function fieldsBtn(ctx, group, label, cls) {
    if (!ctx.live) return "";
    return '<button class="ebtn ' + (cls || "is-solid") + '" type="button" data-act="edit-fields" data-fields="' + esc(group) + '">编辑' + esc(label) + '</button>';
  }
  var IC = {
    doc: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 3.5v4h4M9 12h6M9 16h4"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 19a2.5 2.5 0 0 1 2.5-2.5H20"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5.9 1.2.9 2V16h5.2v-.1c0-.8.3-1.5.9-2A6 6 0 0 0 12 3Z"/>',
    pulse: '<path d="M4 12h4l2.5-6 3 12 2.5-6h4"/>',
    top: '<path d="M8 3.5h8v4.2a4 4 0 0 1-8 0V3.5Z"/><path d="M8 5H5.2a1.7 1.7 0 0 0 0 3.4H8M16 5h2.8a1.7 1.7 0 0 1 0 3.4H16M12 11.7V15M8.5 20.5h7M10 15h4l.7 5.5h-5.4L10 15Z"/>',
    bowl: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5V13a7 7 0 0 1-14 0V4.5Z"/><path d="M5 9h14M9 16.5c.8.9 1.8 1.3 3 1.3s2.2-.4 3-1.3"/>',
    gym: '<path d="M6.5 9v6M17.5 9v6M3.5 10.5v3M20.5 10.5v3M6.5 12h11"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 2M12 16.8h.01"/>',
    archive: '<path d="M4 7.5h16v11A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5v-11Z"/><path d="M3 4.5h18v3H3zM9.5 12h5"/>'
  };
  function emptyBox(icon, title, text, extra, compact) {
    return '<div class="empty"' + (compact ? ' style="padding: 22px 16px 24px;"' : '') + '>' +
      '<span class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24">' + (IC[icon] || IC.doc) + '</svg></span>' +
      '<p class="empty-title">' + esc(title) + '</p><p class="empty-text">' + esc(text) + '</p>' + (extra || "") + '</div>';
  }
  function copyBtn(text, label) {
    return '<button class="btn btn-soft btn-sm" type="button" data-copy="' + esc(text) + '" data-copy-label="' + esc(label || ("已复制：" + text)) + '">复制「' + esc(text) + '」</button>';
  }

  /* ============================================================
     7. 目标进度
     ============================================================ */
  VIEWS.progress = {
    heroStat: function (doc) {
      var filled = (doc.board || []).filter(function (b) { return !isEmpty(b.evidence) || (b.percent !== null && b.percent !== "" && b.percent !== undefined); }).length;
      return { label: "进度看板", value: filled ? "已更新 " + filled : "待更新", sub: (doc.board || []).length + " 个目标位 · 尚无证据时保持空白" };
    },
    collections: {
      board: {
        label: "目标进度",
        noAdd: true,
        fields: [
          fld("id", "ID", "text"),
          sel("kind", "类型", ["核心目标", "习惯目标"]),
          fld("title", "目标", "text"),
          fld("milestone", "本月里程碑", "text"),
          fld("percent", "进度（%，留空为 —）", "number", { min: 0, max: 100 }),
          fld("evidence", "证据 / 下一步", "textarea", { wide: true, rows: 2 }),
          fld("updated", "更新日期", "text", { placeholder: "2026-12-25" })
        ],
        newItem: function () { return { id: "G", kind: "核心目标", title: "", milestone: "", percent: null, evidence: "", updated: "" }; }
      },
      weekly: {
        label: "周度进度流水",
        fields: [
          fld("week", "周起始（周一）", "date", { required: true }),
          fld("step", "本周推进了哪一步（按 G/H 编号）", "textarea", { wide: true, rows: 2 }),
          fld("effort", "本周投入（估计）", "text"),
          fld("next", "下周最小下一步", "textarea", { wide: true, rows: 2 }),
          fld("source", "来源", "text")
        ],
        newItem: function () { return { week: "", step: "", effort: "", next: "", source: "" }; }
      },
      milestones: {
        label: "里程碑 / 证据",
        fields: [
          fld("date", "日期", "date"),
          fld("ref", "对应 ID", "text", { placeholder: "G01" }),
          fld("content", "达成了什么 / 证据", "textarea", { wide: true, rows: 2, required: true }),
          fld("note", "备注", "text")
        ],
        newItem: function (doc, today) { return { date: today || "", ref: "", content: "", note: "" }; }
      }
    },
    objects: {},
    fieldGroups: {},
    actions: {},
    render: function (doc, ctx) {
      var board = doc.board || [], weekly = doc.weekly || [], milestones = doc.milestones || [];
      var filled = board.filter(function (b) { return !isEmpty(b.evidence) || (b.percent !== null && b.percent !== "" && b.percent !== undefined); }).length;
      var coreN = board.filter(function (b) { return b.kind === "核心目标"; }).length;
      var habitN = board.filter(function (b) { return b.kind === "习惯目标"; }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="进度概览">' +
        '<div class="metric"><div class="metric-label">核心目标</div><div class="metric-value">' + coreN + ' <em>位</em></div><div class="metric-sub">G01–G03 · ' + (coreN && board.some(function (b) { return b.kind === "核心目标" && !isEmpty(b.title); }) ? "已填写" : "均待填写") + '</div></div>' +
        '<div class="metric"><div class="metric-label">习惯目标</div><div class="metric-value">' + habitN + ' <em>位</em></div><div class="metric-sub">H01–H02 · ' + (habitN && board.some(function (b) { return b.kind === "习惯目标" && !isEmpty(b.title); }) ? "已填写" : "均待填写") + '</div></div>' +
        '<div class="metric"><div class="metric-label">已填进度</div><div class="metric-value">' + filled + ' <em>项</em></div><div class="metric-sub">没有证据时不估算百分比</div></div>' +
        '<div class="metric"><div class="metric-label">周度流水</div><div class="metric-value">' + weekly.length + ' <em>条</em></div><div class="metric-sub">每周复盘后追加一行</div></div></section>');

      var rows = board.map(function (b, i) {
        var pct = b.percent;
        var hasPct = pct !== null && pct !== "" && pct !== undefined && !isNaN(Number(pct));
        var num = hasPct ? Math.max(0, Math.min(100, Number(pct))) : 0;
        return '<article class="board-row"><div class="ring" style="--p:' + num + '" role="img" aria-label="' + esc(b.id) + ' 进度' + (hasPct ? num + '%' : '未评估') + '"><span>' + (hasPct ? num + '%' : '—') + '</span></div>' +
          '<div class="board-main"><div class="row"><span class="goal-id">' + esc(b.id) + '</span>' + pill(f(b.kind, "目标"), "pill-muted") + acts(ctx, "board", i, { noDel: true }) + '</div>' +
          '<h3 style="' + (isEmpty(b.title) ? '' : 'color:var(--ink);') + '">' + esc(f(b.title)) + '</h3>' +
          '<p>本月里程碑：<b>' + esc(f(b.milestone)) + '</b> · 证据 / 下一步：<b>' + esc(f(b.evidence)) + '</b></p></div>' +
          '<div class="board-side"><small>更新日期</small><strong>' + esc(f(b.updated)) + '</strong></div></article>';
      }).join("");
      h.push('<section class="section" aria-labelledby="board-title"><div class="section-head with-aside"><div><p class="kicker">01 / Board · 当前进度看板</p><h2 id="board-title">五个目标位，等待证据。</h2></div><span class="pill pill-muted">' + (filled ? "已更新 " + filled + " / " + board.length : "待更新") + '</span></div>' +
        '<div class="panel"><div class="board">' + rows + '</div><p class="footnote" style="margin-top: 14px;">进度百分比没有证据时写“—”，不估算；习惯目标可写“本周 2/3 次”。点“编辑”可更新里程碑、百分比与证据。</p></div></section>');

      var weekHtml = weekly.length ? '<div class="item-list">' + weekly.map(function (w, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(f(w.step, "本周推进")) + '</strong><p>周起始 ' + esc(f(w.week, "—")) + ' · 投入 ' + esc(f(w.effort, "待填写")) + ' · 下周最小下一步：' + esc(f(w.next, "待填写")) + '</p>' + (isEmpty(w.source) ? "" : '<div class="item-meta">来源 · ' + esc(w.source) + '</div>') + '</div><div class="item-side">' + acts(ctx, "weekly", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("pulse", "还没有周度记录", "每个周一回看：本周推进了哪一步、投入多少、下周最小下一步是什么。", "", true);
      var mileHtml = milestones.length ? '<div class="item-list">' + milestones.map(function (m, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(m.content) + '</strong><p>' + esc(f(m.date, "—")) + ' · ' + esc(f(m.ref, "—")) + (isEmpty(m.note) ? "" : ' · ' + esc(m.note)) + '</p></div><div class="item-side">' + acts(ctx, "milestones", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("top", "暂无里程碑", "达成什么、对应哪个 ID、有什么证据——只追加，不覆盖。", "", true);
      h.push('<section class="section" aria-labelledby="log-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">02 / Weekly · 周度进度流水</p><h2 id="log-title">每周只推进一小步</h2></div><div class="row-actions">' + pill(weekly.length + " 条", "pill-muted") + addBtn(ctx, "weekly", "新增周度记录") + '</div></div><div class="panel">' + weekHtml + '</div></div>' +
        '<div><div class="section-head with-aside"><div><p class="kicker">03 / Evidence · 里程碑 / 证据</p><h2>做过的事，留下证据</h2></div><div class="row-actions">' + pill(milestones.length + " 条", "pill-muted") + addBtn(ctx, "milestones", "新增里程碑") + '</div></div><div class="panel">' + mileHtml + '</div></div></div>' +
        '<div class="callout" style="margin-top: 14px;">月度复盘时汇总本月进展、卡点与下月里程碑建议；涉及目标本身变更，回到 <a href="goals.html" style="color:var(--accent-text);font-weight:600;text-decoration:underline;text-underline-offset:3px;">学期目标</a> 并取得你的确认。</div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     8. 阅读清单
     ============================================================ */
  VIEWS.reading = {
    heroStat: function (doc) {
      var n = (doc.books || []).length;
      return { label: "书单", value: n + " 本", sub: n ? "想读、在读与已读都在这里" : "还没有想读、在读或已读的书" };
    },
    collections: {
      books: {
        label: "书单",
        fields: [
          fld("id", "书单 ID", "text", { placeholder: "B01" }),
          fld("title", "书名 / 文章", "text", { required: true, wide: true }),
          fld("author", "作者 / 来源", "text"),
          sel("type", "类型", ["课程", "兴趣", "技能", "其他"], { optional: true }),
          sel("status", "状态", ["想读", "在读", "已读", "搁置"]),
          fld("progress", "进度", "text", { placeholder: "如 1/3、第 4 章" }),
          fld("start", "开始日期", "date"),
          fld("finish", "完成日期", "date"),
          fld("rating", "评分（1-5）", "number", { min: 1, max: 5 }),
          fld("takeaway", "一句话收获 / 下一步", "textarea", { wide: true, rows: 2 })
        ],
        newItem: function (doc) {
          return { id: nextId("B", doc.books, 2), title: "", author: "", type: "兴趣", status: "想读", progress: "", start: "", finish: "", rating: "", takeaway: "" };
        }
      },
      cards: {
        label: "阅读卡片",
        fields: [
          fld("id", "对应书单 ID", "text", { placeholder: "B01" }),
          fld("title", "书名", "text", { required: true }),
          fld("finish", "读完日期", "text", { placeholder: "如 2027-01-10" }),
          fld("rating", "评分", "text", { placeholder: "1-5" }),
          fld("summary", "一句话概括", "textarea", { wide: true, rows: 2 }),
          fld("points", "最有用的 1-3 个点", "textarea", { wide: true, rows: 3 }),
          fld("action", "我准备用上的一个行动", "textarea", { wide: true, rows: 2 }),
          fld("link", "关联目标 / 课程", "text"),
          fld("recommend", "值得重读或推荐给谁", "text")
        ],
        newItem: function (doc) {
          return { id: nextId("B", doc.books, 2), title: "", finish: "", rating: "", summary: "", points: "", action: "", link: "", recommend: "" };
        }
      }
    },
    objects: {},
    fieldGroups: {},
    actions: {},
    render: function (doc, ctx) {
      var books = doc.books || [], cards = doc.cards || [];
      var by = function (s) { return books.filter(function (b) { return b.status === s; }).length; };
      var h = [];
      h.push('<section class="metric-row section" aria-label="阅读状态统计">' +
        '<div class="metric"><div class="metric-label">想读</div><div class="metric-value">' + by("想读") + ' <em>本</em></div><div class="metric-sub">先放进来，不必马上读</div></div>' +
        '<div class="metric"><div class="metric-label">在读</div><div class="metric-value">' + by("在读") + ' <em>本</em></div><div class="metric-sub">进度按你的记录更新</div></div>' +
        '<div class="metric"><div class="metric-label">已读</div><div class="metric-value">' + by("已读") + ' <em>本</em></div><div class="metric-sub">读完追问：一句收获 + 一个行动</div></div>' +
        '<div class="metric"><div class="metric-label">搁置</div><div class="metric-value">' + by("搁置") + ' <em>本</em></div><div class="metric-sub">允许搁置，不算失败</div></div></section>');

      var shelfBody = books.length ? '<div class="item-list">' + books.map(function (b, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(b.title) + '</strong><p>' + esc(f(b.author, "作者待填写")) + ' · ' + esc(f(b.type, "未分类")) + ' · 进度 ' + esc(f(b.progress, "待填写")) + (isEmpty(b.rating) ? "" : " · 评分 " + esc(b.rating) + " / 5") + (isEmpty(b.takeaway) ? "" : " · " + esc(b.takeaway)) + '</p><div class="item-meta">' + esc(f(b.id, "—")) + (isEmpty(b.start) ? "" : " · 开始 " + esc(b.start)) + (isEmpty(b.finish) ? "" : " · 完成 " + esc(b.finish)) + '</div></div>' +
          '<div class="item-side">' + pill(f(b.status, "想读"), b.status === "已读" ? "pill-ok" : (b.status === "在读" ? "pill-alt" : "pill-muted")) + acts(ctx, "books", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("book", "还没有书或文章", "想读一本、开始读或读完一本时，点“新增书单”，或告诉 Agent“我想读 / 我开始读 / 我读完了《书名》”。", addBtn(ctx, "books", "新增书单", "btn-primary") + (ctx.live ? "" : copyBtn("我想读：")));
      h.push('<section class="section" aria-labelledby="shelf-title"><div class="section-head with-aside"><div><p class="kicker">01 / Shelf · 我的书单</p><h2 id="shelf-title">' + (books.length ? "书架上的书。" : "书架还空着。") + '</h2></div><div class="row-actions">' + pill(books.length + " 本", "pill-alt") + addBtn(ctx, "books", "新增书单") + '</div></div>' +
        '<div class="panel"><div class="shelf-tabs" aria-hidden="true"><span class="shelf-tab is-on">全部 <b>' + books.length + '</b></span><span class="shelf-tab">想读 <b>' + by("想读") + '</b></span><span class="shelf-tab">在读 <b>' + by("在读") + '</b></span><span class="shelf-tab">已读 <b>' + by("已读") + '</b></span><span class="shelf-tab">搁置 <b>' + by("搁置") + '</b></span></div>' + shelfBody + '</div></section>');

      /* 阅读卡片 */
      var cardsHtml = cards.map(function (c, i) {
        return '<article class="read-card"><div class="row" style="justify-content:space-between;align-items:flex-start;"><h3>《' + esc(c.title) + '》<span>｜' + esc(f(c.id, "B")) + '</span></h3>' + acts(ctx, "cards", i) + '</div>' +
          '<dl class="read-fields">' +
          '<div class="read-field"><dt>读完日期 / 评分</dt><dd>' + esc(f(c.finish, "待填写")) + ' / ' + esc(f(c.rating, "待填写")) + '</dd></div>' +
          '<div class="read-field"><dt>一句话概括</dt><dd>' + esc(f(c.summary)) + '</dd></div>' +
          '<div class="read-field"><dt>最有用的 1-3 个点</dt><dd>' + esc(f(c.points)) + '</dd></div>' +
          '<div class="read-field"><dt>我准备用上的一个行动</dt><dd>' + esc(f(c.action)) + '</dd></div>' +
          '<div class="read-field"><dt>关联目标 / 课程</dt><dd>' + esc(f(c.link)) + '</dd></div>' +
          '<div class="read-field"><dt>值得重读或推荐给谁</dt><dd>' + esc(f(c.recommend)) + '</dd></div></dl></article>';
      }).join("");
      var templateCard = '<article class="read-card"><div class="row" style="justify-content:space-between;"><h3>《书名》<span>｜B01</span></h3><span class="pill pill-muted">模板示意</span></div>' +
        '<dl class="read-fields"><div class="read-field"><dt>读完日期 / 评分</dt><dd>待填写</dd></div><div class="read-field"><dt>一句话概括</dt><dd>待填写</dd></div><div class="read-field"><dt>最有用的 1-3 个点</dt><dd>待填写</dd></div><div class="read-field"><dt>我准备用上的一个行动</dt><dd>待填写</dd></div><div class="read-field"><dt>关联目标 / 课程</dt><dd>待填写</dd></div><div class="read-field"><dt>值得重读或推荐给谁</dt><dd>待填写</dd></div></dl></article>';

      h.push('<section class="section" aria-labelledby="template-title"><div class="section-head with-aside"><div><p class="kicker">02 / Cards · 读完一本填一节</p><h2 id="template-title">阅读卡片</h2><p class="sec-desc">不用写长笔记，但尽量回答“一句话收获 + 一个行动”；学期末回看行动是否真的发生。</p></div><div class="row-actions">' + pill(cards.length ? cards.length + " 张" : "模板预览", "pill-muted") + addBtn(ctx, "cards", "新增阅读卡片") + '</div></div>' +
        '<div class="grid grid-2" style="align-items: start;">' + (cards.length ? cardsHtml : templateCard) +
        '<div class="stack"><div class="panel"><header class="card-head"><div class="card-title-row"><span class="mini-tile tone-alt" aria-hidden="true">单</span><div><h3>书单字段</h3><p class="card-sub">当前 ' + books.length + ' 条记录</p></div></div></header>' +
        '<div class="chips" style="margin-bottom: 12px;"><span class="chip">ID（B01）</span><span class="chip">书名 / 文章</span><span class="chip">作者 / 来源</span><span class="chip">类型：课程 / 兴趣 / 技能 / 其他</span><span class="chip">状态：想读 / 在读 / 已读 / 搁置</span><span class="chip">进度</span><span class="chip">开始 / 完成日期</span><span class="chip">评分 1-5</span><span class="chip">一句话收获 / 下一步</span></div>' +
        '<div class="row" style="gap: 8px;"><span class="book-slot">B01</span><span class="book-slot">B02</span><span class="faint" style="font-size: 12.5px;">ID 由系统自动续号；也可以手动填写。</span></div></div>' +
        '<div class="panel"><header class="card-head"><div class="card-title-row"><span class="mini-tile tone-alt" aria-hidden="true">规</span><h3>记录规则</h3></div></header><ol class="rule-list">' +
        '<li><span class="rule-no">01</span><div><strong>只记自己的话</strong><p>简短摘录即可，不粘贴整本书或大段原文。</p></div></li>' +
        '<li><span class="rule-no">02</span><div><strong>读完只追问两件事</strong><p>一句收获、一个行动；有长期价值的阅读偏好才写入 memory.md。</p></div></li>' +
        '<li><span class="rule-no">03</span><div><strong>不联网荐书</strong><p>阅读灵感来自本清单或通用方法（读 10 页、听 10 分钟有声书）；不替代课程教材要求。</p></div></li></ol></div></div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     9. 灵感库
     ============================================================ */
  VIEWS.ideas = {
    heroStat: function (doc) {
      var n = (doc.items || []).length;
      return { label: "已收录", value: n + " 条", sub: n ? "被采纳或尝试过的灵感" : "等待第一条被采纳的灵感" };
    },
    collections: {
      items: {
        label: "灵感",
        fields: [
          fld("id", "灵感 ID", "text", { placeholder: "I01" }),
          fld("date", "日期", "date"),
          sel("type", "类型", ["学习", "生活", "恢复"]),
          fld("title", "做什么", "textarea", { wide: true, rows: 2, required: true }),
          fld("why", "为什么是现在", "textarea", { wide: true, rows: 2 }),
          fld("firstStep", "最小第一步", "textarea", { wide: true, rows: 2 }),
          sel("status", "状态", ["想试", "尝试中", "有效", "一般", "不适合", "搁置"]),
          fld("review", "复盘", "textarea", { wide: true, rows: 2 })
        ],
        newItem: function (doc, today) {
          return { id: nextId("I", doc.items, 2), date: today || "", type: "学习", title: "", why: "", firstStep: "", status: "想试", review: "" };
        }
      },
      reviews: {
        label: "灵感复盘",
        fields: [
          fld("date", "日期", "date"),
          fld("ref", "对应 ID", "text", { placeholder: "I01" }),
          fld("result", "结果", "text"),
          sel("decision", "保留 / 调整 / 放弃", ["保留", "调整", "放弃"], { optional: true }),
          fld("saved", "是否写入 memory", "text")
        ],
        newItem: function (doc, today) { return { date: today || "", ref: "", result: "", decision: "", saved: "" }; }
      }
    },
    objects: {},
    fieldGroups: {
      preferences: {
        label: "灵感偏好",
        path: "preferences",
        fields: [
          fld("effective", "对我有效的类型", "text"),
          fld("dislike", "我不喜欢 / 不想被推荐的", "text", { wide: true }),
          fld("budget", "可接受的花费上限（单次灵感）", "text"),
          fld("lowEnergy", "低能量时希望被怎么支持", "textarea", { wide: true, rows: 2 })
        ]
      }
    },
    actions: {},
    render: function (doc, ctx) {
      var items = doc.items || [], reviews = doc.reviews || [], pref = doc.preferences || {};
      var count = function (s) { return items.filter(function (i) { return i.status === s; }).length; };
      var h = [];
      h.push('<section class="metric-row section" aria-label="灵感概览">' +
        '<div class="metric"><div class="metric-label">已收录</div><div class="metric-value">' + items.length + ' <em>条</em></div><div class="metric-sub">只记被采纳或尝试过的</div></div>' +
        '<div class="metric"><div class="metric-label">尝试中</div><div class="metric-value">' + count("尝试中") + ' <em>条</em></div><div class="metric-sub">正在试的想法</div></div>' +
        '<div class="metric"><div class="metric-label">有效</div><div class="metric-value">' + count("有效") + ' <em>条</em></div><div class="metric-sub">复盘后确认有效</div></div>' +
        '<div class="metric"><div class="metric-label">灵感复盘</div><div class="metric-value">' + reviews.length + ' <em>条</em></div><div class="metric-sub">周复盘回看一次</div></div></section>');

      var pool = items.length ? '<div class="item-list">' + items.map(function (it, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(it.title) + '</strong><p>' + esc(f(it.why, "—")) + ' · 第一步：' + esc(f(it.firstStep, "待填写")) + (isEmpty(it.review) ? "" : " · 复盘：" + esc(it.review)) + '</p><div class="item-meta">' + esc(f(it.id, "—")) + ' · ' + esc(f(it.type, "未分类")) + ' · ' + esc(f(it.date, "—")) + '</div></div>' +
          '<div class="item-side">' + pill(f(it.status, "想试"), it.status === "有效" ? "pill-ok" : (it.status === "不适合" ? "pill-accent" : "pill-alt")) + acts(ctx, "items", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("bulb", "灵感库是空的", "状态差、学不进去或不知道下一步做什么时，可以直接向 Agent 要一个低门槛选项；采纳后再记进来。", copyBtn("我有点学不进去，来个灵感"));
      h.push('<section class="section" aria-labelledby="pool-title"><div class="section-head with-aside"><div><p class="kicker">01 / Pool · 想试 / 尝试中</p><h2 id="pool-title">' + (items.length ? "被采纳的灵感。" : "还没有被采纳的灵感。") + '</h2><p class="sec-desc">当你说“我有点学不进去，来个灵感”，Agent 每次最多给 3 个；你采纳后在这里记下，或自己新增。</p></div><div class="row-actions">' + pill(items.length + " 条", "pill-alt") + addBtn(ctx, "items", "新增灵感") + '</div></div><div class="panel">' + pool + '</div></section>');

      h.push('<section class="section" aria-labelledby="shape-title"><div class="section-head with-aside"><div><p class="kicker">02 / Shape · 一条灵感的四个字段</p><h2 id="shape-title">可执行，才入库。</h2></div><span class="pill pill-muted">模板示意</span></div><div class="idea-template">' +
        '<article class="idea-field"><span class="if-no">01</span><h3>做什么</h3><p>具体到一件可以立刻开始的小事，而不是一句口号。</p></article>' +
        '<article class="idea-field"><span class="if-no">02</span><h3>耗时</h3><p>写清预计分钟数，不超出当日弹性预算。</p></article>' +
        '<article class="idea-field"><span class="if-no">03</span><h3>为什么是现在</h3><p>结合当前时间空档、精力与截止压力来判断。</p></article>' +
        '<article class="idea-field"><span class="if-no">04</span><h3>第一步</h3><p>低门槛到不需要意志力：打开书翻到第 1 页。</p></article></div>' +
        '<div class="panel" style="margin-top: 14px;"><div class="row" style="gap: 8px 16px;"><span class="sec-label">类型</span><span class="chip">学习</span><span class="chip">生活</span><span class="chip">恢复</span><span class="sec-label" style="margin-left: 8px;">状态</span><span class="chip">想试</span><span class="chip">尝试中</span><span class="chip">有效</span><span class="chip">一般</span><span class="chip">不适合</span><span class="chip">搁置</span></div>' +
        '<p class="footnote" style="margin-top: 12px;">不推荐超出当日预算、需要额外社交压力或你已拒绝过的类型；不联网查活动。情绪差、精力低时先给恢复选项，不推销学习任务，也不做任何诊断。</p></div></section>');

      var prefHtml = '<dl class="kv">' +
        '<div class="kv-row"><dt>对我有效的类型</dt><dd>' + esc(f(pref.effective, "待观察")) + '</dd></div>' +
        '<div class="kv-row"><dt>不喜欢 / 不想被推荐的</dt><dd>' + esc(f(pref.dislike)) + '</dd></div>' +
        '<div class="kv-row"><dt>单次灵感花费上限</dt><dd>' + esc(f(pref.budget)) + '</dd></div>' +
        '<div class="kv-row"><dt>低能量时希望被怎么支持</dt><dd>' + esc(f(pref.lowEnergy, "待观察")) + '</dd></div></dl>';
      var revHtml = reviews.length ? '<div class="item-list">' + reviews.map(function (r, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(f(r.result, "复盘结果")) + '</strong><p>' + esc(f(r.date, "—")) + ' · ' + esc(f(r.ref, "—")) + ' · ' + esc(f(r.decision, "—")) + ' · 写入 memory：' + esc(f(r.saved, "否")) + '</p></div><div class="item-side">' + acts(ctx, "reviews", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("pulse", "暂无复盘", "周复盘回看一次：有效的保留，无效的标“不适合”，避免重复推销；只有写入 memory 的结论才长期生效。", "", true);
      h.push('<section class="section" aria-labelledby="pref-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">03 / Preferences · 我的灵感偏好</p><h2 id="pref-title">你希望被怎样支持</h2></div>' + fieldsBtn(ctx, "preferences", "偏好") + '</div><div class="panel">' + prefHtml + '</div></div>' +
        '<div><div class="section-head with-aside"><div><p class="kicker">04 / Review · 灵感复盘</p><h2>试过之后，留一条结论</h2></div><div class="row-actions">' + pill(reviews.length + " 条", "pill-muted") + addBtn(ctx, "reviews", "新增复盘") + '</div></div><div class="panel">' + revHtml + '</div></div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     10. 作息
     ============================================================ */
  VIEWS.sleep = {
    heroStat: function (doc) {
      var t = doc.target || {};
      return { label: "目标上床 · 周日-周四", value: f(t.bedWeekday, "待填写"), sub: "周五、周六 " + f(t.bedWeekend, "待填写") + " · 睡前 30 分钟提醒待确认" };
    },
    collections: {
      "target.wakeScenarios": {
        label: "起床场景",
        fields: [fld("label", "场景", "text", { required: true, placeholder: "有早八" }), fld("time", "起床时间", "time", { required: true }), fld("detail", "说明", "text", { placeholder: "08:00 第一大节" })],
        newItem: function () { return { key: "custom", label: "", time: "", detail: "" }; }
      },
      wakeMap: {
        label: "起床映射",
        noAdd: true,
        fields: [sel("day", "星期", ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]), fld("wake", "默认起床", "time"), fld("course", "对应上午最早课程", "textarea", { wide: true, rows: 2 }), fld("other", "其余周次", "textarea", { wide: true, rows: 2 })],
        newItem: function () { return { day: "周一", wake: "", course: "", other: "" }; }
      },
      anchors: {
        label: "固定锚点",
        fields: [fld("name", "锚点", "text", { required: true, placeholder: "早餐" }), fld("time", "时间", "text", { placeholder: "07:30" }), fld("daily", "是否每天固定", "text", { placeholder: "是 / 否" }), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { name: "", time: "", daily: "", note: "" }; }
      },
      weekly: {
        label: "每周作息汇总",
        fields: [fld("week", "周起始（周一）", "date"), fld("days", "记录天数", "text"), fld("wakeAvg", "平均起床", "text"), fld("sleepAvg", "平均入睡", "text"), fld("sleepHours", "平均睡眠（小时）", "text"), fld("energy", "平均精力（1-5）", "text"), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { week: "", days: "", wakeAvg: "", sleepAvg: "", sleepHours: "", energy: "", note: "" }; }
      },
      adjustments: {
        label: "作息调整记录",
        fields: [fld("date", "日期", "date"), fld("content", "调整内容", "textarea", { wide: true, rows: 2, required: true }), fld("reason", "原因", "text", { wide: true }), fld("confirmed", "用户确认", "checkbox")],
        newItem: function (doc, today) { return { date: today || "", content: "", reason: "", confirmed: true }; }
      }
    },
    objects: {},
    fieldGroups: {
      sleepTarget: {
        label: "目标作息",
        path: "target",
        fields: [
          fld("bedWeekday", "上床 · 周日-周四", "text", { placeholder: "23:00" }),
          fld("bedWeekend", "上床 · 周五、周六", "text", { placeholder: "00:30" }),
          fld("preSleepWeekday", "睡前 30 分钟 · 周日-周四", "text", { placeholder: "23:10" }),
          fld("preSleepWeekend", "睡前 30 分钟 · 周五、周六", "text", { placeholder: "00:00" }),
          fld("sleepTime", "入睡时间", "text", { hint: "可写“待填写”" }),
          fld("nap", "午休", "text"),
          fld("caffeine", "咖啡因截止", "text"),
          fld("latestStudy", "最晚高强度学习结束", "text")
        ]
      }
    },
    actions: {},
    render: function (doc, ctx) {
      var t = doc.target || {}, scenarios = t.wakeScenarios || [], wakeMap = doc.wakeMap || [], anchors = doc.anchors || [], weekly = doc.weekly || [], adj = doc.adjustments || [];
      var h = [];
      var left = '<div class="panel time-card"><header class="card-head"><div class="card-title-row"><span class="mini-tile tone-neutral" aria-hidden="true">夜</span><div><h3>上床睡觉时间</h3><p class="card-sub">期望值，指“上床”，不是实际入睡时间</p></div></div>' + fieldsBtn(ctx, "sleepTarget", "") + '</header>' +
        '<div class="time-block"><div class="time-label">周日 – 周四</div><div class="time-big">' + esc(f(t.bedWeekday, "--:--")) + ' <em>上床</em></div><p class="time-note">睡前 30 分钟起：<b class="mono">' + esc(f(t.preSleepWeekday, "--:--")) + '</b> · 离屏、洗漱、收尾，不排高强度新内容</p></div>' +
        '<div class="time-block"><div class="time-label">周五、周六</div><div class="time-big">' + esc(f(t.bedWeekend, "--:--")) + ' <em>上床</em></div><p class="time-note">睡前 30 分钟起：<b class="mono">' + esc(f(t.preSleepWeekend, "--:--")) + '</b> · 按上床时间推算，是否作为收尾提醒待确认</p></div>' +
        '<div class="time-foot"><p class="footnote">由你于 2026-12-25 明确设定；定时提醒尚未启用，需先确认时区与可用渠道。</p></div></div>';
      var right = '<div class="panel time-card"><header class="card-head"><div class="card-title-row"><span class="mini-tile tone-neutral" aria-hidden="true">晨</span><div><h3>起床时间</h3><p class="card-sub">按当天上午最早课程分场景</p></div></div>' + addBtn(ctx, "target.wakeScenarios", "场景") + '</header>' +
        scenarios.map(function (s, i) {
          return '<div class="scene"><span class="scene-time">' + esc(f(s.time, "--:--")) + '</span><span class="scene-desc"><b>' + esc(f(s.label)) + '</b>' + esc(f(s.detail, "")) + '</span>' +
            (ctx.live ? acts(ctx, "target.wakeScenarios", i) : '') + '</div>';
        }).join("") +
        '<div class="time-foot"><p class="footnote">由你于 2026-12-25 设定；周次沿用课表导出原文（含 0），不推断 0 对应的实际周次。</p></div></div>';
      h.push('<section class="section" aria-labelledby="target-title"><div class="section-head with-aside"><div><p class="kicker">01 / Target · 目标作息</p><h2 id="target-title">晚上按时上床，早上按课起床。</h2></div><span class="pill pill-ok">已设定</span></div><div class="sleep-grid">' + left + right + '</div></section>');

      var wk = wakeMap.map(function (w, i) {
        var weekend = w.day === "周六" || w.day === "周日";
        var attr = ctx.live ? ' data-act="edit" data-coll="wakeMap" data-idx="' + i + '" title="点击编辑 ' + esc(w.day) + '" style="cursor:pointer"' : '';
        return '<div class="wk-day' + (weekend ? " is-weekend" : "") + '"' + attr + '><span class="wk-name">' + esc(w.day) + '</span><span class="wk-time">' + esc(f(w.wake, "--:--")) + '</span><span class="wk-course">' + esc(f(w.course, "待填写")).replace(/\n/g, "<br>") + '</span>' + (isEmpty(w.other) ? '' : '<span class="wk-other">' + esc(w.other) + '</span>') + '</div>';
      }).join("");
      h.push('<section class="section" aria-labelledby="map-title"><div class="section-head with-aside"><div><p class="kicker">02 / Wake Map · 起床时间映射</p><h2 id="map-title">这一周，每天几点起。</h2><p class="sec-desc">依据课程表；调课、停课或周次 0 换算确认后，按当天实际最早课程重算。' + (ctx.live ? '点击某一天可编辑。' : '') + '</p></div><span class="pill pill-muted">依据 store/schedule.json</span></div><div class="wk-grid">' + wk + '</div></section>');

      var otherRows = [["入睡时间", "sleepTime"], ["午休", "nap"], ["咖啡因截止", "caffeine"], ["最晚高强度学习", "latestStudy"]].map(function (pair) {
        var val = t[pair[1]];
        return '<div class="kv-row"><dt>' + pair[0] + '</dt><dd' + (isEmpty(val) ? ' class="is-empty"' : '') + '>' + esc(f(val)) + '</dd></div>';
      }).join("");
      h.push('<section class="section" aria-labelledby="other-title"><div class="grid grid-2"><div><div class="section-head"><p class="kicker">03 / Rest · 其余目标</p><h2 id="other-title">还没定的几项</h2></div><div class="panel"><dl class="kv">' + otherRows + '</dl></div></div>' +
        '<div><div class="section-head with-aside"><div><p class="kicker">04 / Anchors · 固定锚点</p><h2>排程用的时间锚</h2></div><div class="row-actions"><span class="pill pill-muted">用于排程 · 不是死板规定</span>' + addBtn(ctx, "anchors", "新增锚点") + '</div></div>' +
        '<div class="panel">' + (anchors.length ? '<div class="item-list">' + anchors.map(function (a, i) {
          return '<div class="item-row"><div class="item-main"><strong>' + esc(a.name) + '</strong><p>' + esc(f(a.time, "时间待填写")) + ' · 每天固定：' + esc(f(a.daily, "待填写")) + (isEmpty(a.note) ? '' : ' · ' + esc(a.note)) + '</p></div><div class="item-side">' + acts(ctx, "anchors", i) + '</div></div>';
        }).join("") + '</div>' : emptyBox("pulse", "暂无固定锚点", "早餐、午晚餐、运动等可用于排程的时间锚点。", addBtn(ctx, "anchors", "新增锚点"), true)) + '</div></div></div></section>');

      var weekRows = weekly.length ? weekly.map(function (w, i) {
        return '<tr><td class="mono nowrap">' + esc(f(w.week, "—")) + '</td><td>' + esc(f(w.days, "—")) + '</td><td>' + esc(f(w.wakeAvg, "—")) + '</td><td>' + esc(f(w.sleepAvg, "—")) + '</td><td>' + esc(f(w.sleepHours, "—")) + '</td><td>' + esc(f(w.energy, "—")) + '</td><td>' + esc(f(w.note, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "weekly", i) + '</td>' : '') + '</tr>';
      }).join("") : '<tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>暂无数据</td></tr>';
      h.push('<section class="section" aria-labelledby="weekly-title"><div class="section-head with-aside"><div><p class="kicker">05 / Weekly · 每周作息汇总</p><h2 id="weekly-title">每周复盘时从日卡汇总。</h2></div><div class="row-actions">' + pill(weekly.length ? weekly.length + " 条" : "暂无数据", "pill-muted") + addBtn(ctx, "weekly", "新增周汇总") + '</div></div>' +
        '<div class="panel panel-flush"><div class="table-wrap"><table class="data-table" style="min-width: 880px;"><thead><tr><th>周起始（周一）</th><th>记录天数</th><th>平均起床</th><th>平均入睡</th><th>平均睡眠（小时）</th><th>平均精力（1-5）</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + weekRows + '</tbody></table></div>' +
        '<p class="footnote" style="padding: 13px 18px 16px; border-top: 1px solid var(--line-soft);">口径：只按有记录的天数计算；缺失不算 0；睡眠时长以你的记录为准，不反推。</p></div></section>');

      var adjHtml = adj.length ? '<div class="item-list">' + adj.map(function (a, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(a.content) + '</strong><p>' + esc(f(a.date, "—")) + ' · 原因：' + esc(f(a.reason, "—")) + ' · 用户确认：' + (a.confirmed ? "是" : "否") + '</p></div><div class="item-side">' + acts(ctx, "adjustments", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("pulse", "暂无调整记录", "作息目标变更时在这里留一行。", "", true);
      h.push('<section class="section" aria-labelledby="change-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">06 / Changes · 作息调整记录</p><h2 id="change-title">改过什么，都有记录</h2></div><div class="row-actions">' + pill(adj.length + " 条", "pill-muted") + addBtn(ctx, "adjustments", "新增调整") + '</div></div><div class="panel">' + adjHtml + '</div></div>' +
        '<div><div class="section-head"><p class="kicker">07 / Rules · Agent 处理规则</p><h2>不评价，只记录</h2></div><div class="panel"><ol class="rule-list">' +
        '<li><span class="rule-no">01</span><div><strong>每日收尾只补记</strong><p>不评价“早睡 / 晚睡”；周复盘再看趋势和与精力的关系。</p></div></li>' +
        '<li><span class="rule-no">02</span><div><strong>明显不足时次日减负</strong><p>睡眠低于目标 1.5 小时以上，或精力 ≤ 2/5：取消可选项，只保留硬截止与最小启动。</p></div></li>' +
        '<li><span class="rule-no">03</span><div><strong>不把熬夜当默认方案</strong><p>不用“自律”羞辱你；不提供睡眠 / 医疗诊断。</p></div></li></ol></div></div></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     11. 运动
     ============================================================ */
  VIEWS.exercise = {
    heroStat: function (doc) {
      var n = (doc.logs || []).length;
      return { label: "运动日志", value: n + " 条", sub: n ? "最近记录见下方日志" : "目标与限制尚待填写" };
    },
    collections: {
      logs: {
        label: "运动日志",
        fields: [
          fld("date", "日期", "date", { required: true }),
          fld("activity", "项目", "text", { required: true, placeholder: "散步 / 跑步 / 体育课" }),
          fld("minutes", "时长（分钟）", "number", { min: 0 }),
          sel("intensity", "强度", ["轻", "中", "高"], { optional: true }),
          fld("feeling", "感受 / 身体反馈", "text", { wide: true }),
          fld("note", "备注", "text", { wide: true })
        ],
        newItem: function (doc, today) { return { date: today || "", activity: "", minutes: "", intensity: "轻", feeling: "", note: "" }; }
      },
      weekly: {
        label: "每周汇总",
        fields: [fld("week", "周起始（周一）", "date"), fld("count", "次数", "text"), fld("minutes", "总时长（分钟）", "text"), fld("mainType", "主要类型", "text"), fld("compare", "与周目标相比", "text"), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { week: "", count: "", minutes: "", mainType: "", compare: "", note: "" }; }
      }
    },
    objects: {},
    fieldGroups: {
      goal: { label: "目标与限制", path: "goal", fields: [fld("weekly", "周目标", "textarea", { wide: true, rows: 2 }), fld("likes", "喜欢的项目", "text"), fld("dislikes", "不喜欢的项目", "text"), fld("limits", "身体限制 / 注意事项", "textarea", { wide: true, rows: 2 }), fld("places", "可用场地 / 器材", "text", { wide: true })] },
      starter: { label: "最小启动", path: "starter", fields: [fld("minimal", "状态差时的最小版本", "textarea", { wide: true, rows: 2 }), fld("rainy", "下雨或没场地时", "textarea", { wide: true, rows: 2 })] }
    },
    actions: {},
    render: function (doc, ctx) {
      var g = doc.goal || {}, logs = doc.logs || [], weekly = doc.weekly || [], st = doc.starter || {};
      var h = [];
      var goalHtml = [["周目标", "weekly"], ["喜欢的项目", "likes"], ["不喜欢的项目", "dislikes"], ["身体限制 / 注意事项", "limits"], ["可用场地 / 器材", "places"]].map(function (p) {
        return '<div class="kv-row"><dt>' + p[0] + '</dt><dd' + (isEmpty(g[p[1]]) ? ' class="is-empty"' : '') + '>' + esc(f(g[p[1]])) + '</dd></div>';
      }).join("");
      h.push('<section class="section" aria-labelledby="goal-title"><div class="section-head with-aside"><div><p class="kicker">01 / Goal & Limits · 我的目标与限制</p><h2 id="goal-title">先写清喜欢什么、要避开什么。</h2></div><div class="row-actions"><span class="pill pill-muted">' + (isEmpty(g.weekly) ? "均待填写" : "已有目标") + '</span>' + fieldsBtn(ctx, "goal", "目标与限制") + '</div></div><div class="panel"><dl class="kv">' + goalHtml + '</dl></div></section>');

      var logHtml = logs.length ? '<div class="item-list">' + logs.map(function (l, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(l.activity) + '</strong><p>' + esc(f(l.date, "—")) + ' · ' + esc(f(l.minutes, "—")) + ' 分钟 · 强度 ' + esc(f(l.intensity, "待填写")) + (isEmpty(l.feeling) ? "" : " · " + esc(l.feeling)) + '</p>' + (isEmpty(l.note) ? "" : '<div class="item-meta">' + esc(l.note) + '</div>') + '</div><div class="item-side">' + acts(ctx, "logs", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("gym", "还没有运动记录", "点“新增运动”记一行，或对 Agent 说“我今天运动了：跑步 30 分钟”！只记录你给出的信息，散步、拉伸、体育课都算。", addBtn(ctx, "logs", "新增运动", "btn-primary") + (ctx.live ? "" : copyBtn("我今天运动了：")));
      var weekHtml = weekly.length ? '<div class="table-wrap"><table class="data-table" style="min-width: 620px;"><thead><tr><th>周起始</th><th>次数</th><th>总时长</th><th>主要类型</th><th>与周目标相比</th><th>备注</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + weekly.map(function (w, i) {
        return '<tr><td class="mono nowrap">' + esc(f(w.week, "—")) + '</td><td>' + esc(f(w.count, "—")) + '</td><td>' + esc(f(w.minutes, "—")) + '</td><td>' + esc(f(w.mainType, "—")) + '</td><td>' + esc(f(w.compare, "—")) + '</td><td>' + esc(f(w.note, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "weekly", i) + '</td>' : '') + '</tr>';
      }).join("") + '</tbody></table></div>' : '<div class="table-wrap"><table class="data-table" style="min-width: 560px;"><thead><tr><th>周起始（周一）</th><th>次数</th><th>总时长</th><th>主要类型</th><th>与周目标相比</th><th>备注</th></tr></thead><tbody><tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>暂无数据</td></tr></tbody></table></div>';
      h.push('<section class="section" aria-labelledby="log-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">02 / Log · 运动日志</p><h2 id="log-title">记一行就好</h2></div><div class="row-actions">' + pill(logs.length + " 条", "pill-muted") + addBtn(ctx, "logs", "新增运动") + '</div></div><div class="panel">' + logHtml + '</div></div>' +
        '<div><div class="section-head with-aside"><div><p class="kicker">03 / Weekly · 每周汇总</p><h2>周复盘时生成</h2></div><div class="row-actions">' + pill(weekly.length ? "已记录" : "暂无数据", "pill-muted") + addBtn(ctx, "weekly", "新增周汇总") + '</div></div><div class="panel panel-flush">' + weekHtml + '<p class="footnote" style="padding: 13px 18px 16px; border-top: 1px solid var(--line-soft);">周复盘只报次数、时长与趋势，不做体重 / 身材评价，不给医疗或康复处方。</p></div></div></div></section>');

      h.push('<section class="section" aria-labelledby="starter-title"><div class="section-head with-aside"><div><p class="kicker">04 / Minimum Starter · 最小启动与备用方案</p><h2 id="starter-title">状态差、下雨，也有一套退路。</h2></div>' + fieldsBtn(ctx, "starter", "最小启动") + '</div><div class="grid grid-3">' +
        '<article class="slot-card"><span class="pill pill-muted slot-tag">状态差时</span><h3>最小版本</h3><p>' + esc(f(st.minimal)) + '</p></article>' +
        '<article class="slot-card"><span class="pill pill-muted slot-tag">下雨或没场地</span><h3>备用方案</h3><p>' + esc(f(st.rainy)) + '</p></article>' +
        '<article class="principle-card"><h3>三条原则</h3><p>完成比强度重要；累了休息不算失败；身体不适立即停止。连续 2 周没有记录也不会被催促，只在灵感里给一个 5-20 分钟低门槛选项。</p></article></div></section>');

      h.push('<section class="section" aria-labelledby="rules-title"><div class="section-head"><p class="kicker">05 / Rules · Agent 处理规则</p><h2 id="rules-title">只记你给的信息。</h2></div><div class="panel"><ol class="rule-list">' +
        '<li><span class="rule-no">01</span><div><strong>不猜强度或消耗</strong><p>“跑了 30 分钟 / 散步了 / 体育课”即记一行，只记录你给出的信息。</p></div></li>' +
        '<li><span class="rule-no">02</span><div><strong>避开限制与不喜欢的项目</strong><p>推荐运动必须先避开你填写的限制；限制未填时只给“散步 / 拉伸”等低风险通用选项。</p></div></li>' +
        '<li><span class="rule-no">03</span><div><strong>不评价身体</strong><p>不做体重、身材评价，不提供医疗或康复处方。</p></div></li></ol></div></section>');
      return h.join("");
    }
  };

  /* ============================================================
     12. 饮食
     ============================================================ */
  VIEWS.diet = {
    heroStat: function (doc) {
      var n = (doc.logs || []).length, c = doc.conditions || {};
      return { label: "饮食记录", value: n + " 条", sub: isEmpty(c.allergies) ? "过敏 / 忌口尚未填写" : "过敏 / 忌口已填写" };
    },
    collections: {
      logs: {
        label: "饮食记录",
        fields: [
          fld("date", "日期", "date", { required: true }),
          fld("breakfast", "早餐", "text"),
          fld("lunch", "午餐", "text"),
          fld("dinner", "晚餐", "text"),
          fld("snack", "加餐 / 饮水", "text"),
          fld("feeling", "感受（饱腹/精力/肠胃）", "text", { wide: true }),
          fld("note", "备注", "text", { wide: true })
        ],
        newItem: function (doc, today) { return { date: today || "", breakfast: "", lunch: "", dinner: "", snack: "", feeling: "", note: "" }; }
      },
      weekly: {
        label: "每周汇总",
        fields: [fld("week", "周起始（周一）", "date"), fld("days", "记录天数", "text"), fld("breakfastDays", "吃早餐天数", "text"), fld("water", "饮水记录", "text"), fld("regularity", "整体规律度", "text"), fld("note", "备注", "text", { wide: true })],
        newItem: function () { return { week: "", days: "", breakfastDays: "", water: "", regularity: "", note: "" }; }
      },
      ideas: {
        label: "备餐点子",
        fields: [fld("idea", "想法", "text", { required: true, wide: true }), fld("shopping", "需要买什么", "text"), fld("cost", "预计花费（¥）", "text"), fld("scene", "适合场景", "text"), sel("status", "状态", ["想试", "常做", "搁置", "放弃"], { optional: true })],
        newItem: function () { return { idea: "", shopping: "", cost: "", scene: "", status: "想试" }; }
      }
    },
    objects: {},
    fieldGroups: {
      conditions: {
        label: "原则与条件",
        path: "conditions",
        fields: [
          fld("principle", "饮食目标 / 原则", "textarea", { wide: true, rows: 2 }),
          fld("allergies", "过敏 / 忌口 / 限制", "textarea", { wide: true, rows: 2, hint: "必须由你确认；未填时 Agent 不推荐新食材" }),
          fld("dining", "就餐条件", "text", { placeholder: "食堂 / 外卖 / 自己做 / 家里" }),
          fld("kitchen", "可用厨具 / 冰箱", "text"),
          fld("budget", "单餐或每日预算参考", "text")
        ]
      }
    },
    actions: {},
    render: function (doc, ctx) {
      var c = doc.conditions || {}, logs = doc.logs || [], weekly = doc.weekly || [], ideas = doc.ideas || [];
      var bfDays = logs.filter(function (l) { return !isEmpty(l.breakfast); }).length;
      var h = [];
      h.push('<section class="metric-row section" aria-label="饮食概览">' +
        '<div class="metric"><div class="metric-label">本周记录天数</div><div class="metric-value">' + logs.length + ' <em>天</em></div><div class="metric-sub">漏记不催促</div></div>' +
        '<div class="metric"><div class="metric-label">吃早餐天数</div><div class="metric-value">' + bfDays + ' <em>天</em></div><div class="metric-sub">每周复盘时汇总</div></div>' +
        '<div class="metric"><div class="metric-label">备餐点子</div><div class="metric-value">' + ideas.length + ' <em>条</em></div><div class="metric-sub">想尝试的饭 / 备餐灵感</div></div>' +
        '<div class="metric"><div class="metric-label">饮食限制</div><div class="metric-value">' + (isEmpty(c.allergies) ? "待填写" : "已填写") + '</div><div class="metric-sub" style="' + (isEmpty(c.allergies) ? 'color:var(--accent-text);' : '') + '">' + (isEmpty(c.allergies) ? "未填时 Agent 不推荐新食材" : esc(c.allergies)) + '</div></div></section>');

      var condHtml = [["饮食目标 / 原则", "principle", ""], ["过敏 / 忌口 / 限制", "allergies", "warn"], ["就餐条件", "dining", ""], ["可用厨具 / 冰箱", "kitchen", ""]].map(function (p) {
        var val = c[p[1]];
        return '<div class="kv-row' + (p[2] === "warn" ? " warn-row" : "") + '"><dt>' + p[0] + '</dt><dd' + (isEmpty(val) ? ' class="is-empty"' : '') + '>' + (p[2] === "warn" && isEmpty(val) ? '待填写（<strong style="color:var(--accent-text);">必须由你确认；未填时 Agent 不推荐新食材</strong>）' : esc(f(val))) + '</dd></div>';
      }).join("");
      h.push('<section class="section" aria-labelledby="cond-title"><div class="section-head with-aside"><div><p class="kicker">01 / Conditions · 原则与条件</p><h2 id="cond-title">先写清限制，再谈建议。</h2></div><div class="row-actions">' + fieldsBtn(ctx, "conditions", "原则与条件") + '</div></div><div class="panel"><dl class="kv">' + condHtml +
        '<div class="kv-row"><dt>预算参考</dt><dd class="is-empty">单餐或每日预算：' + esc(f(c.budget)) + '；花费明细见财务文件</dd></div></dl>' +
        '<div class="callout callout-accent" style="margin-top: 14px;">过敏与忌口信息未填时，只给“在食堂选一个熟悉的蛋白质 + 蔬菜”这类通用方向，不主动推荐具体新食物。</div></div></section>');

      var latest = logs.length ? logs[0] : null;
      var meal = function (label, val, span) {
        return '<div class="meal-slot"><b>' + label + '</b><span>' + (isEmpty(val) ? "待记录" : esc(val)) + '</span></div>';
      };
      var mealHtml = '<div class="meal-grid" aria-hidden="true">' + meal("早餐", latest ? latest.breakfast : "") + meal("午餐", latest ? latest.lunch : "") + meal("晚餐", latest ? latest.dinner : "") + meal("加餐 / 饮水", latest ? latest.snack : "") + meal("感受", latest ? latest.feeling : "") + '</div>';
      var logHtml = logs.length ? '<div class="item-list">' + logs.map(function (l, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(f(l.date, "—")) + '</strong><p>早：' + esc(f(l.breakfast, "—")) + ' · 午：' + esc(f(l.lunch, "—")) + ' · 晚：' + esc(f(l.dinner, "—")) + ' · 加餐/饮水：' + esc(f(l.snack, "—")) + ' · 感受：' + esc(f(l.feeling, "—")) + '</p>' + (isEmpty(l.note) ? "" : '<div class="item-meta">' + esc(l.note) + '</div>') + '</div><div class="item-side">' + acts(ctx, "logs", i) + '</div></div>';
      }).join("") + '</div>' : '<div class="empty" style="padding: 20px 16px 22px;"><p class="empty-title">还没有饮食记录</p><p class="empty-text">可以只记一餐或只记一句感受。点“新增饮食记录”，或对 Agent 说“今天早餐吃了……”。</p>' + addBtn(ctx, "logs", "新增饮食记录", "btn-primary") + '</div>';
      h.push('<section class="section" aria-labelledby="log-title"><div class="section-head with-aside"><div><p class="kicker">02 / Records · 饮食记录</p><h2 id="log-title">今天吃了什么，感觉如何。</h2></div><div class="row-actions">' + pill(logs.length + " 条", "pill-muted") + addBtn(ctx, "logs", "新增饮食记录") + '</div></div><div class="panel">' + mealHtml + '<div style="margin-top: 8px;">' + logHtml + '</div></div></section>');

      var weekHtml = weekly.length ? '<div class="table-wrap"><table class="data-table" style="min-width: 560px;"><thead><tr><th>周起始</th><th>记录天数</th><th>吃早餐天数</th><th>饮水记录</th><th>整体规律度</th>' + (ctx.live ? '<th>操作</th>' : '') + '</tr></thead><tbody>' + weekly.map(function (w, i) {
        return '<tr><td class="mono nowrap">' + esc(f(w.week, "—")) + '</td><td>' + esc(f(w.days, "—")) + '</td><td>' + esc(f(w.breakfastDays, "—")) + '</td><td>' + esc(f(w.water, "—")) + '</td><td>' + esc(f(w.regularity, "—")) + '</td>' + (ctx.live ? '<td>' + acts(ctx, "weekly", i) + '</td>' : '') + '</tr>';
      }).join("") + '</tbody></table></div>' : '<div class="table-wrap"><table class="data-table" style="min-width: 520px;"><thead><tr><th>周起始</th><th>记录天数</th><th>吃早餐天数</th><th>饮水记录</th><th>整体规律度</th></tr></thead><tbody><tr class="is-placeholder"><td>—</td><td>—</td><td>—</td><td>—</td><td>暂无数据</td></tr></tbody></table></div>';
      var ideasHtml = ideas.length ? '<div class="item-list">' + ideas.map(function (it, i) {
        return '<div class="item-row"><div class="item-main"><strong>' + esc(it.idea) + '</strong><p>需买：' + esc(f(it.shopping, "—")) + ' · 花费 ¥' + esc(f(it.cost, "—")) + ' · 场景：' + esc(f(it.scene, "—")) + '</p></div><div class="item-side">' + pill(f(it.status, "想试"), "pill-muted") + acts(ctx, "ideas", i) + '</div></div>';
      }).join("") + '</div>' : emptyBox("bowl", "暂无备餐点子", "记账时顺手记下“想法、需要买什么、预计花费、适合场景”，不强制执行。", "", true);
      h.push('<section class="section" aria-labelledby="weekly-title"><div class="grid grid-2"><div><div class="section-head with-aside"><div><p class="kicker">03 / Weekly · 每周汇总</p><h2 id="weekly-title">只看规律，不评判</h2></div><div class="row-actions">' + pill(weekly.length ? "已记录" : "暂无数据", "pill-muted") + addBtn(ctx, "weekly", "新增周汇总") + '</div></div><div class="panel panel-flush">' + weekHtml + '</div></div>' +
        '<div><div class="section-head with-aside"><div><p class="kicker">04 / Ideas · 想尝试的饭 / 备餐点子</p><h2>想到了就放进来</h2></div><div class="row-actions">' + pill(ideas.length + " 条", "pill-muted") + addBtn(ctx, "ideas", "新增点子") + '</div></div><div class="panel">' + ideasHtml + '</div></div></div></section>');

      h.push('<section class="section" aria-labelledby="rules-title"><div class="section-head"><p class="kicker">05 / Rules · Agent 处理规则</p><h2 id="rules-title">不制造食物罪恶感。</h2></div><div class="panel"><ol class="rule-list">' +
        '<li><span class="rule-no">01</span><div><strong>只记事实，不催促</strong><p>提到“今天吃了什么 / 没吃早饭 / 想少吃点外卖”时追加记录或摘要，不因漏记而催促。</p></div></li>' +
        '<li><span class="rule-no">02</span><div><strong>建议基于你填写的条件</strong><p>只依据限制、就餐条件、预算与可用时间；不做医疗营养治疗，不评价体重与身材。</p></div></li>' +
        '<li><span class="rule-no">03</span><div><strong>灵感只给可执行的小改动</strong><p>如“先买好明天的早餐”“饭后走 10 分钟”，不列复杂食谱；明显身体不适或极端节食时建议咨询校医院 / 专业营养人员。</p></div></li></ol></div></section>');
      return h.join("");
    }
  };

})();
