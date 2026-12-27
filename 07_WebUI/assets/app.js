/* 个人工作流 · 数据驱动与编辑层
   - 在线（http://127.0.0.1 本地服务）：从 /api/state 读取，保存走 PUT /api/domains/<id>。
   - 离线（file:// 直接打开）：使用 data.js 的 records 只读渲染，不显示编辑入口。
   本文件不引入任何外部依赖。 */
(function () {
  "use strict";
  var root = document.getElementById("page-root");
  if (!root) return;
  var domain = root.getAttribute("data-domain");
  var view = window.WF && window.WF.VIEWS ? window.WF.VIEWS[domain] : null;
  if (!view) { root.innerHTML = '<div class="panel"><div class="empty"><p class="empty-title">未找到页面视图</p><p class="empty-text">请确认 assets/views.js、assets/views2.js 与页面一起更新。</p></div></div>'; return; }

  var $ = function (sel, r) { return (r || document).querySelector(sel); };
  var $$ = function (sel, r) { return Array.prototype.slice.call((r || document).querySelectorAll(sel)); };
  var httpMode = location.protocol === "http:" || location.protocol === "https:";
  var live = false, doc = null, stateMeta = {}, stamp = "", busy = false, rev = "";
  var WLIVE = window.WF && window.WF.live ? window.WF.live : null;
  function nowSnap() { return WLIVE ? WLIVE.now() : null; }
  function todayStr() { var s = nowSnap(); return s ? s.date : (stateMeta.date || ""); }
  function fullClock(s) { return s ? s.date + " " + s.weekday + " " + s.hms : ""; }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function getPath(obj, path) {
    if (!path) return obj;
    return path.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  /* ---------------- 轻提示 ---------------- */
  var toastEl = document.getElementById("toast");
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove("is-visible"); }, 2800);
  }

  /* ---------------- 表单弹窗 ---------------- */
  var fieldByKey = {};
  function fieldHtml(f, value) {
    var wide = f.wide ? " is-wide" : "";
    var v = (value === undefined || value === null) ? "" : value;
    var keyAttr = ' data-fkey="' + esc(f.key) + '"';
    if (f.type === "checkbox") {
      return '<div class="wf-field' + wide + '"><span class="wf-label">' + esc(f.label) + '</span>' +
        '<label class="wf-check"><input type="checkbox"' + keyAttr + (v ? " checked" : "") + '><span>' + esc(f.hint || f.label) + '</span></label></div>';
    }
    var inner = "";
    if (f.type === "textarea") {
      inner = '<textarea' + keyAttr + ' rows="' + (f.rows || 3) + '"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : "") + '>' + esc(v) + '</textarea>';
    } else if (f.type === "select") {
      var opts = f.options || [];
      var html = "";
      if (f.optional) html += '<option value="">' + esc(f.placeholder || "不指定") + '</option>';
      else if (v === "" || v === null || v === undefined) html += '<option value="">请选择</option>';
      opts.forEach(function (o) {
        var val = (o && typeof o === "object") ? o.value : o;
        var lab = (o && typeof o === "object") ? o.label : String(o);
        html += '<option value="' + esc(val) + '"' + (String(val) === String(v) ? " selected" : "") + '>' + esc(lab) + '</option>';
      });
      inner = '<select' + keyAttr + '>' + html + '</select>';
    } else {
      var type = (f.type === "number" || f.type === "date" || f.type === "time") ? f.type : "text";
      var val = f.type === "list" ? (Array.isArray(value) ? value.join("、") : (value || "")) : v;
      inner = '<input type="' + type + '"' + keyAttr + ' value="' + esc(val) + '"' +
        (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : "") +
        (f.min !== undefined ? ' min="' + f.min + '"' : "") + (f.max !== undefined ? ' max="' + f.max + '"' : "") +
        (type === "number" ? ' step="any"' : "") + '>';
    }
    return '<div class="wf-field' + wide + '"><label>' + esc(f.label) + '</label>' + inner + (f.hint ? '<span class="wf-hint">' + esc(f.hint) + '</span>' : "") + '</div>';
  }

  function openForm(opts) {
    return new Promise(function (resolve) {
      var overlay = document.createElement("div");
      overlay.className = "wf-modal";
      var fields = opts.fields || [];
      fieldByKey = {};
      fields.forEach(function (f) { fieldByKey[f.key] = f; });
      overlay.innerHTML = '<div class="wf-dialog" role="dialog" aria-modal="true" aria-label="' + esc(opts.title) + '">' +
        '<div class="wf-dialog-head"><h3>' + esc(opts.title) + '</h3>' + (opts.sub ? '<p>' + esc(opts.sub) + '</p>' : '') + '</div>' +
        '<div class="wf-form">' + fields.map(function (f) { return fieldHtml(f, opts.values ? opts.values[f.key] : undefined); }).join("") + '<div class="wf-error" role="alert"></div></div>' +
        '<div class="wf-dialog-foot"><button type="button" class="btn btn-secondary" data-modal="cancel">取消</button>' +
        '<button type="button" class="btn btn-primary" data-modal="ok">' + esc(opts.submitLabel || "保存") + '</button></div></div>';
      document.body.appendChild(overlay);

      function close(val) {
        document.removeEventListener("keydown", onKey);
        overlay.remove();
        resolve(val);
      }
      function onKey(e) {
        if (e.key === "Escape") { e.preventDefault(); close(null); }
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); submit(); }
      }
      document.addEventListener("keydown", onKey);
      overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) close(null); });
      overlay.querySelector('[data-modal="cancel"]').addEventListener("click", function () { close(null); });
      overlay.querySelector('[data-modal="ok"]').addEventListener("click", submit);
      overlay.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "checkbox") { e.preventDefault(); submit(); }
      });
      var first = overlay.querySelector("input:not([type=checkbox]), textarea, select");
      if (first) window.setTimeout(function () { first.focus(); }, 30);

      function submit() {
        var errEl = overlay.querySelector(".wf-error");
        var out = {}, err = "", bad = null;
        $$("[data-fkey]", overlay).forEach(function (el) {
          var key = el.getAttribute("data-fkey");
          var f = fieldByKey[key];
          if (!f) return;
          var v;
          if (f.type === "checkbox") v = !!el.checked;
          else if (f.type === "number") {
            var raw = el.value.trim();
            if (raw === "") v = null;
            else { v = Number(raw); if (isNaN(v)) { err = err || ("「" + f.label + "」需要填写数字"); bad = bad || el; } }
          } else if (f.type === "list") {
            v = el.value.split(/[,，、\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
          } else if (f.type === "select" && f.numeric) {
            v = el.value === "" ? null : Number(el.value);
          } else {
            v = el.value.trim();
          }
          if (!err && f.required) {
            var empty = (v === "" || v === null || v === undefined || (Array.isArray(v) && !v.length));
            if (empty) { err = "请填写「" + f.label + "」"; bad = bad || el; }
          }
          out[key] = v;
        });
        if (err) {
          if (errEl) { errEl.textContent = err; errEl.classList.add("is-visible"); }
          if (bad) bad.focus();
          return;
        }
        close(out);
      }
    });
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var overlay = document.createElement("div");
      overlay.className = "wf-modal";
      overlay.innerHTML = '<div class="wf-dialog is-confirm" role="alertdialog" aria-modal="true">' +
        '<div class="wf-dialog-head"><h3>' + esc(opts.title) + '</h3></div>' +
        '<div class="wf-confirm-body">' + opts.html + '</div>' +
        '<div class="wf-dialog-foot"><button type="button" class="btn btn-secondary" data-modal="cancel">取消</button>' +
        '<button type="button" class="btn ' + (opts.danger ? "btn-primary" : "btn-primary") + '" data-modal="ok">' + esc(opts.okLabel || "确定") + '</button></div></div>';
      document.body.appendChild(overlay);
      function close(val) { document.removeEventListener("keydown", onKey); overlay.remove(); resolve(val); }
      function onKey(e) { if (e.key === "Escape") { e.preventDefault(); close(false); } if (e.key === "Enter") { e.preventDefault(); close(true); } }
      document.addEventListener("keydown", onKey);
      overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) close(false); });
      overlay.querySelector('[data-modal="cancel"]').addEventListener("click", function () { close(false); });
      overlay.querySelector('[data-modal="ok"]').addEventListener("click", function () { close(true); });
      var ok = overlay.querySelector('[data-modal="ok"]');
      if (ok) ok.focus();
    });
  }

  /* ---------------- 渲染 ---------------- */
  function barHtml() {
    var clock = '<b data-live-clock="full">' + esc(fullClock(nowSnap())) + '</b>';
    if (live) {
      return '<div class="wf-bar is-live"><span class="wf-dot"></span><span>本地数据已连接：修改会写入 <code>store/' + domain + '.json</code>，并自动重新生成全部 Markdown 镜像、<code>data.js</code> 与 <code>agent-context.json</code>。</span>' +
        '<span class="wf-saved">' + (stamp ? "上次保存 " + esc(stamp) + " · " : "") + '本地时间 ' + clock + '</span></div>';
    }
    return '<div class="wf-bar is-ro"><span class="wf-dot"></span><span>只读快照（离线打开）：运行 <code>start.cmd</code> 启动本地服务后，可在页面内直接编辑并持久化到 <code>store/' + domain + '.json</code>。</span>' +
      '<span class="wf-saved">本地时间 ' + clock + '</span></div>';
  }

  function syncHero() {
    var stat = null;
    try { stat = view.heroStat ? view.heroStat(doc, { today: todayStr(), now: nowSnap() }) : null; } catch (e) { stat = null; }
    if (!stat) return;
    $$("[data-stat]").forEach(function (el) {
      var k = el.getAttribute("data-stat");
      if (stat[k] !== undefined && stat[k] !== null) el.textContent = String(stat[k]);
    });
  }

  function updateModePill() {
    var el = document.getElementById("mode-pill");
    if (!el) return;
    el.textContent = live ? "本地数据 · 可编辑" : "只读快照 · 离线";
    el.classList.toggle("is-live", live);
  }

  /* 重绘前记录切换标签与横向滚动位置，重绘后恢复（每分钟自动刷新时不打断浏览） */
  function captureViewState() {
    var tabs = [], scroll = [];
    $$(".section", root).forEach(function (sec, i) {
      var btn = sec.querySelector('[data-act="switch-tab"][aria-selected="true"]');
      if (btn) tabs.push({ i: i, tab: btn.getAttribute("data-tab") });
    });
    $$(".tt-scroll", root).forEach(function (el) { scroll.push(el.scrollLeft); });
    return { tabs: tabs, scroll: scroll };
  }
  function restoreViewState(st) {
    if (!st) return;
    var secs = $$(".section", root);
    st.tabs.forEach(function (t) {
      var sec = secs[t.i];
      if (!sec) return;
      var btn = sec.querySelector('[data-act="switch-tab"][data-tab="' + t.tab + '"]');
      if (btn) switchTab(btn);
    });
    $$(".tt-scroll", root).forEach(function (el, i) { if (st.scroll[i] != null) el.scrollLeft = st.scroll[i]; });
  }

  function render() {
    var prev = doc ? captureViewState() : null;
    var snap = nowSnap();
    try {
      root.innerHTML = barHtml() + view.render(doc, { live: live, today: todayStr(), now: snap });
    } catch (err) {
      console.error(err);
      root.innerHTML = barHtml() + '<div class="panel"><div class="empty"><p class="empty-title">页面渲染出错</p><p class="empty-text">' + esc(err && err.message ? err.message : String(err)) + '</p></div></div>';
    }
    if (prev) restoreViewState(prev);
    syncHero();
    updateModePill();
    if (WLIVE) WLIVE.paintClocks(snap);
  }
  window.WF = window.WF || {};
  window.WF.ui = { render: render, toast: toast, openForm: openForm, confirmDialog: confirmDialog, esc: esc, today: todayStr, isLive: function () { return live; }, getDoc: function () { return doc; } };

  /* ---------------- 保存 ---------------- */
  async function save(msg) {
    if (busy) return;
    busy = true;
    try {
      var res = await fetch("/api/domains/" + domain, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: doc, baseRev: rev || undefined })
      });
      var j = null;
      try { j = await res.json(); } catch (e) { j = null; }
      if (res.status === 409 || (j && j.conflict)) {
        var latestRes = await fetch("/api/domains/" + domain, { cache: "no-store" });
        if (latestRes.ok) {
          var lj = await latestRes.json();
          if (lj && lj.data) { doc = lj.data; rev = lj.rev || ""; }
        }
        busy = false;
        render();
        toast("数据已被其他来源（Agent 或另一页面）更新，已拒绝覆盖并切换为最新版本；请确认后重新编辑本次修改。");
        return;
      }
      if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || ("HTTP " + res.status));
      doc = j.data;
      if (j.rev) rev = j.rev;
      stamp = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      busy = false;
      render();
      toast(msg || "已保存：Markdown / data.js / agent-context.json 已重新生成");
    } catch (err) {
      try {
        var rr = await fetch("/api/domains/" + domain, { cache: "no-store" });
        if (rr.ok) { var jj = await rr.json(); if (jj && jj.data) { doc = jj.data; rev = jj.rev || ""; } }
      } catch (e2) { /* ignore */ }
      busy = false;
      render();
      toast("保存失败：" + (err && err.message ? err.message : err));
    }
  }

  /* ---------------- 嵌套子集合编辑（日卡 / 周月复盘内列表） ---------------- */
  function subSchema(subKey) {
    return view.subCollections && view.subCollections[subKey] ? view.subCollections[subKey] : null;
  }
  function subArr(subKey, parentIdx) {
    var schema = subSchema(subKey);
    if (!schema) return null;
    var parent = getPath(doc, schema.parent);
    if (!Array.isArray(parent) || !parent[parentIdx]) return null;
    var arr = parent[parentIdx][schema.key];
    return Array.isArray(arr) ? arr : null;
  }
  async function handleSubAdd(subKey, parentIdx) {
    var schema = subSchema(subKey);
    var arr = subArr(subKey, parentIdx);
    if (!schema || !arr) return;
    var init = typeof schema.newItem === "function" ? schema.newItem(doc, todayStr()) : clone(schema.defaults || {});
    var vals = await openForm({ title: "新增" + schema.label, sub: "保存后立即写入 store 并重新生成 Markdown 镜像。", fields: schema.fields, values: init, submitLabel: "添加并保存" });
    if (!vals) return;
    arr.push(Object.assign({}, init, vals));
    await save();
  }
  async function handleSubEdit(subKey, parentIdx, sidx) {
    var schema = subSchema(subKey);
    var arr = subArr(subKey, parentIdx);
    if (!schema || !arr || !arr[sidx]) return;
    var vals = await openForm({ title: "编辑" + schema.label, sub: "保存后立即写入 store 并重新生成 Markdown 镜像。", fields: schema.fields, values: clone(arr[sidx]), submitLabel: "保存修改" });
    if (!vals) return;
    Object.assign(arr[sidx], vals);
    await save();
  }
  async function handleSubDel(subKey, parentIdx, sidx) {
    var schema = subSchema(subKey);
    var arr = subArr(subKey, parentIdx);
    if (!schema || !arr || !arr[sidx]) return;
    var item = arr[sidx];
    var label = item.text || item.title || item.plan || item.how || item.firstStep || item.fact || item.dimension || item.name || ("第 " + (sidx + 1) + " 条");
    var ok = await confirmDialog({
      title: "删除这条" + schema.label + "？",
      html: "将删除 <strong>" + esc(String(label)) + "</strong>。保存前会自动备份，并重新生成 Markdown 镜像。",
      okLabel: "删除并保存"
    });
    if (!ok) return;
    arr.splice(sidx, 1);
    await save("已删除并保存");
  }

  /* ---------------- 编辑动作 ---------------- */
  async function handleAdd(collPath) {
    var schema = view.collections && view.collections[collPath];
    if (!schema || schema.noAdd) return;
    var arr = getPath(doc, collPath);
    if (!Array.isArray(arr)) return;
    var init = typeof schema.newItem === "function" ? schema.newItem(doc, todayStr()) : clone(schema.defaults || {});
    var vals = await openForm({ title: "新增" + schema.label, sub: "保存后立即写入 store 并重新生成 Markdown 镜像。", fields: schema.fields, values: init, submitLabel: "添加并保存" });
    if (!vals) return;
    arr.push(Object.assign({}, init, vals));
    await save();
  }

  async function handleEdit(collPath, idx) {
    var schema = view.collections && view.collections[collPath];
    if (!schema) return;
    var arr = getPath(doc, collPath);
    if (!Array.isArray(arr) || !arr[idx]) return;
    var vals = await openForm({ title: "编辑" + schema.label, sub: "保存后立即写入 store 并重新生成 Markdown 镜像。", fields: schema.fields, values: clone(arr[idx]), submitLabel: "保存修改" });
    if (!vals) return;
    Object.assign(arr[idx], vals);
    await save();
  }

  async function handleDelete(collPath, idx) {
    var schema = view.collections && view.collections[collPath];
    if (!schema) return;
    var arr = getPath(doc, collPath);
    if (!Array.isArray(arr) || !arr[idx]) return;
    var label = arr[idx].name || arr[idx].title || arr[idx].course || arr[idx].task || arr[idx].text || arr[idx].question ||
      arr[idx].activity || arr[idx].content || arr[idx].day || arr[idx].idea || arr[idx].week || arr[idx].who ||
      arr[idx].emotion || arr[idx].method || arr[idx].date || arr[idx].month || arr[idx].weekStart ||
      ("第 " + (idx + 1) + " 条");
    var ok = await confirmDialog({
      title: "删除这条" + schema.label + "？",
      html: "将删除 <strong>" + esc(String(label)) + "</strong>。保存前会自动备份到 <code>07_WebUI/backups/</code>，并重新生成 Markdown 镜像。",
      okLabel: "删除并保存"
    });
    if (!ok) return;
    arr.splice(idx, 1);
    await save("已删除并保存");
  }

  async function handleEditFields(groupKey) {
    var schema = view.fieldGroups && view.fieldGroups[groupKey];
    if (!schema) return;
    var basePath = schema.path || "";
    var targetObj = basePath ? getPath(doc, basePath) : doc;
    if (!targetObj || typeof targetObj !== "object") return;
    var values = {};
    schema.fields.forEach(function (f) { values[f.key] = targetObj[f.key]; });
    var vals = await openForm({ title: "编辑" + schema.label, sub: "保存后立即写入 store 并重新生成 Markdown 镜像。", fields: schema.fields, values: values, submitLabel: "保存修改" });
    if (!vals) return;
    Object.assign(targetObj, vals);
    await save();
  }

  function switchTab(btn) {
    var tab = btn.getAttribute("data-tab");
    var scope = btn.closest(".section") || root;
    $$('[data-act="switch-tab"]', scope).forEach(function (b) {
      b.setAttribute("aria-selected", b === btn ? "true" : "false");
    });
    $$("[data-panel]", root).forEach(function (p) {
      p.hidden = p.getAttribute("data-panel") !== tab;
    });
  }

  root.addEventListener("click", async function (e) {
    var el = e.target.closest("[data-act]");
    if (!el || !root.contains(el)) return;
    var act = el.getAttribute("data-act");
    if (act === "switch-tab") { switchTab(el); return; }
    if (!live) { toast("只读快照：运行 start.cmd 启动本地服务后即可编辑"); return; }
    if (busy) { toast("正在保存，请稍候…"); return; }
    var coll = el.getAttribute("data-coll");
    if (act === "add") { await handleAdd(coll); return; }
    if (act === "edit") { await handleEdit(coll, Number(el.getAttribute("data-idx"))); return; }
    if (act === "del") { await handleDelete(coll, Number(el.getAttribute("data-idx"))); return; }
    if (act === "edit-fields") { await handleEditFields(el.getAttribute("data-fields")); return; }
    if (act === "sub-add") { await handleSubAdd(el.getAttribute("data-sub"), Number(el.getAttribute("data-idx"))); return; }
    if (act === "sub-edit") { await handleSubEdit(el.getAttribute("data-sub"), Number(el.getAttribute("data-idx")), Number(el.getAttribute("data-sidx"))); return; }
    if (act === "sub-del") { await handleSubDel(el.getAttribute("data-sub"), Number(el.getAttribute("data-idx")), Number(el.getAttribute("data-sidx"))); return; }
    if (act === "toggle") {
      var arr = getPath(doc, coll);
      var idx = Number(el.getAttribute("data-idx"));
      var field = el.getAttribute("data-field");
      if (Array.isArray(arr) && arr[idx] && field) {
        arr[idx][field] = !arr[idx][field];
        await save("已保存");
      }
      return;
    }
    if (act === "custom") {
      var name = el.getAttribute("data-custom");
      var fn = view.actions && view.actions[name];
      if (!fn) return;
      try {
        var changed = await fn(doc, el, { today: todayStr(), now: nowSnap(), toast: toast, openForm: openForm, confirmDialog: confirmDialog });
        if (changed) await save("已保存");
      } catch (err) {
        toast("操作失败：" + (err && err.message ? err.message : err));
      }
    }
  });

  /* ---------------- 动态刷新：时钟节拍 + 聚焦/可见/跨日时同步最新数据 ---------------- */
  var pendingSync = false, pulling = false, lastPull = 0;

  function editableFocused() {
    var a = document.activeElement;
    if (!a || !root.contains(a)) return false;
    var tag = a.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || a.isContentEditable === true;
  }
  function modalOpen() { return !!document.querySelector(".wf-modal"); }

  async function pullLatest() {
    if (!live || busy || pulling || modalOpen()) return;
    pulling = true;
    lastPull = Date.now();
    try {
      var res = await fetch("/api/domains/" + domain, { cache: "no-store" });
      if (res.ok) {
        var j = await res.json();
        if (j && j.data && j.rev && j.rev !== rev) {
          if (busy || modalOpen() || editableFocused()) { pendingSync = true; return; }
          doc = j.data; rev = j.rev; pendingSync = false;
          render();
          toast("检测到最新数据：页面已自动同步");
        }
      }
    } catch (e2) { /* 本地服务暂不可用：保留当前内容 */ }
    finally { pulling = false; }
  }

  function onLive(ev) {
    if (ev.reason === "day") {                 // 跨日：日期相关显示全部重算，并拉取最新数据
      pendingSync = true;
      if (!editableFocused() && !modalOpen() && !busy) render();
      pullLatest();
      return;
    }
    if (reason === "minute" || reason === "visible" || reason === "focus") {
      // 每分钟（以及回到窗口时）：实时视图重绘；静默同步数据
      if (view.live && !busy && !modalOpen() && !editableFocused()) render();
      if (document.visibilityState !== "hidden" && Date.now() - lastPull > 15000) pullLatest();
      return;
    }
    pullLatest();                              // 其他事件：同步最新
  }

  root.addEventListener("focusout", function () {
    window.setTimeout(function () {
      if (!pendingSync || busy || modalOpen() || editableFocused()) return;
      pendingSync = false;
      render();
      pullLatest();
    }, 0);
  });

  /* ---------------- 启动 ---------------- */
  async function boot() {
    if (httpMode) {
      try {
        var res = await fetch("/api/state", { cache: "no-store" });
        if (res.ok) {
          var j = await res.json();
          if (j && j.ok && j.domains && j.domains[domain]) {
            live = true;
            stateMeta = j.meta || {};
            doc = j.domains[domain];
            rev = (j.revisions && j.revisions[domain]) || "";
            stamp = "";
          }
        }
      } catch (e) { /* 回退离线快照 */ }
    }
    if (!doc) {
      var D = window.WORKFLOW_DATA || {};
      stateMeta = D.meta || {};
      doc = D.records && D.records[domain] ? clone(D.records[domain]) : null;
      live = false;
      $$("[data-mirror]").forEach(function (a) {
        var off = a.getAttribute("data-offline-href");
        if (off) a.setAttribute("href", off);
      });
    }
    if (!doc) {
      root.innerHTML = '<div class="panel"><div class="empty"><p class="empty-title">没有找到该领域的数据</p><p class="empty-text">请确认 data.js 与页面在同一目录，或运行 start.cmd 启动本地服务读取 store/' + esc(domain) + '.json。</p></div></div>';
      updateModePill();
      return;
    }
    render();
    if (WLIVE) WLIVE.on(onLive);
  }

  boot();
})();
