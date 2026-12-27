/* 个人工作流 · 桌面端 GitHub 更新（检查 / 下载 / 安装）
   仅在 Rust 桌面应用（/api/health 返回 app=workflow-desktop）中显示；
   Python WebUI 与离线 file:// 打开时自动跳过，不产生任何界面元素。
   依赖接口：GET /api/update/check?force=1、POST /api/update/download、
            GET /api/update/progress、POST /api/update/install。 */
(function () {
  "use strict";

  var doc = document;
  var overlay = null, dialog = null, pollTimer = null;
  var state = { version: "", release: null, progress: null, phase: "idle", busy: false };
  var updateAvailable = false;

  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    function p(x) { return x < 10 ? "0" + x : "" + x; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function api(path, opts) {
    return fetch(path, Object.assign({ cache: "no-store" }, opts || {})).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "HTTP " + r.status }; });
    }).catch(function (e) {
      return { ok: false, error: "无法连接本地服务：" + (e && e.message ? e.message : e) };
    });
  }

  /* ---------- 样式（只注入一次，跟随 5 套主题变量） ---------- */
  function injectCss() {
    if (doc.getElementById("wf-update-style")) return;
    var css = [
      ".upd-trigger{position:relative;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 11px;border:1px solid var(--line);border-radius:9px;background:var(--surface);color:var(--muted);font:inherit;font-size:13px;font-weight:500;cursor:pointer;transition:border-color .15s var(--ease),color .15s var(--ease),background .15s var(--ease);white-space:nowrap}",
      ".upd-trigger:hover{border-color:var(--line-strong);color:var(--ink)}",
      ".upd-trigger .icon{width:15px;height:15px;color:var(--accent-text);flex:none}",
      ".upd-trigger .upd-dot{position:absolute;top:5px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--surface);display:none}",
      ".upd-trigger.has-update .upd-dot{display:block}",
      ".upd-trigger.is-busy .icon{animation:updSpin 1.1s linear infinite}",
      "@keyframes updSpin{to{transform:rotate(360deg)}}",
      ".upd-overlay{position:fixed;inset:0;z-index:400;display:grid;place-items:center;padding:20px;background:rgba(24,20,14,.34);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);animation:updFade .16s var(--ease)}",
      ".upd-overlay[hidden]{display:none}",
      "@keyframes updFade{from{opacity:0}to{opacity:1}}",
      ".upd-dialog{width:min(540px,100%);max-height:calc(100vh - 40px);display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow-pop);padding:22px 24px 18px;font-family:var(--font-sans);animation:updRise .2s var(--ease)}",
      "@keyframes updRise{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}",
      ".upd-head{display:flex;align-items:center;gap:12px;margin-bottom:16px}",
      ".upd-glyph{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;flex:none;background:var(--accent-soft);border:1px solid var(--accent-line);color:var(--accent-text)}",
      ".upd-glyph svg{width:19px;height:19px}",
      ".upd-kicker{margin:0 0 2px;font-family:var(--font-mono);font-size:10.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--faint)}",
      ".upd-title{margin:0;font-family:var(--font-display);font-size:21px;font-weight:600;letter-spacing:-.01em;color:var(--ink)}",
      ".upd-close{margin-left:auto;align-self:flex-start;width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--faint);font-size:20px;line-height:1;cursor:pointer}",
      ".upd-close:hover{background:var(--surface-2);color:var(--ink)}",
      ".upd-versions{display:flex;align-items:center;gap:14px;padding:12px 14px;border:1px solid var(--line);border-radius:13px;background:var(--surface-2);margin-bottom:14px}",
      ".upd-versions .cell{flex:1;min-width:0}",
      ".upd-versions .lab{display:block;font-size:11px;letter-spacing:.06em;color:var(--faint);margin-bottom:2px}",
      ".upd-versions .val{font-family:var(--font-mono);font-size:15px;font-weight:600;color:var(--ink)}",
      ".upd-versions .val.accent{color:var(--accent-text)}",
      ".upd-versions .arrow{color:var(--faint);font-size:16px;flex:none}",
      ".upd-body{overflow:auto;min-height:96px}",
      ".upd-msg{display:flex;align-items:flex-start;gap:10px;margin:0;font-size:13.5px;line-height:1.65;color:var(--ink-2)}",
      ".upd-msg strong{color:var(--ink);font-weight:600}",
      ".upd-msg.err{color:var(--danger)}",
      ".upd-msg .spin{flex:none;width:15px;height:15px;margin-top:3px;border:2px solid var(--line-strong);border-top-color:var(--accent);border-radius:50%;animation:updSpin .8s linear infinite}",
      ".upd-notes{margin:8px 0 0;padding:11px 13px;border:1px solid var(--line-soft);border-radius:11px;background:var(--surface-2);font-family:var(--font-sans);font-size:13px;line-height:1.68;color:var(--ink-2);white-space:pre-wrap;word-break:break-word;max-height:190px;overflow:auto}",
      ".upd-meta{margin:10px 0 0;font-size:12px;line-height:1.6;color:var(--faint)}",
      ".upd-meta code{font-family:var(--font-mono);font-size:11.5px;padding:1px 5px;border-radius:5px;background:var(--surface-2);border:1px solid var(--line-soft);color:var(--ink-2)}",
      ".upd-bar{height:7px;border-radius:999px;background:var(--surface-3);overflow:hidden;margin:14px 0 8px}",
      ".upd-bar i{display:block;height:100%;width:0;border-radius:inherit;background:var(--accent);transition:width .25s var(--ease)}",
      ".upd-bar.indet i{width:38%;animation:updIndet 1.2s ease-in-out infinite}",
      "@keyframes updIndet{0%{transform:translateX(-110%)}100%{transform:translateX(300%)}}",
      ".upd-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line-soft);flex-wrap:wrap}",
      ".upd-source{font-size:11.5px;color:var(--faint);line-height:1.5}",
      ".upd-source a{color:inherit;text-decoration:underline;text-underline-offset:2px}",
      ".upd-source a:hover{color:var(--ink)}",
      ".upd-actions{display:flex;gap:8px;margin-left:auto;flex-wrap:wrap}",
      ".upd-btn{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:10px;border:1px solid transparent;font:inherit;font-size:13px;font-weight:600;cursor:pointer;transition:background .15s var(--ease),border-color .15s var(--ease),color .15s var(--ease)}",
      ".upd-btn.primary{background:var(--accent);color:var(--accent-ink);box-shadow:var(--shadow-panel)}",
      ".upd-btn.primary:hover{background:var(--accent-hover)}",
      ".upd-btn.ghost{background:var(--surface);border-color:var(--line);color:var(--ink-2)}",
      ".upd-btn.ghost:hover{border-color:var(--line-strong);color:var(--ink)}",
      ".upd-btn[disabled]{opacity:.55;cursor:default}",
      "@media (max-width:640px){.upd-trigger .upd-label{display:none}.upd-trigger{padding:0 9px}.upd-dialog{padding:18px 16px 14px}}",
      "@media (prefers-reduced-motion:reduce){.upd-overlay,.upd-dialog,.upd-trigger.is-busy .icon,.upd-msg .spin,.upd-bar.indet i{animation:none}}"
    ].join("\n");
    var style = doc.createElement("style");
    style.id = "wf-update-style";
    style.textContent = css;
    doc.head.appendChild(style);
  }

  /* ---------- 顶栏按钮 ---------- */
  function buildButton(version) {
    var actions = doc.querySelector(".topbar-actions");
    if (!actions || doc.getElementById("update-trigger")) return null;
    var btn = el("button", "upd-trigger");
    btn.id = "update-trigger";
    btn.type = "button";
    btn.title = "检查更新（GitHub 渠道）";
    btn.setAttribute("aria-label", "检查软件更新");
    btn.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/><path d="M12 8v5m0 0 2.2-2.2M12 13l-2.2-2.2"/></svg>' +
      '<span class="upd-label">更新</span><span class="upd-dot" aria-hidden="true"></span>';
    btn.addEventListener("click", function () { openDialog(false); });
    var sw = doc.getElementById("theme-switcher");
    if (sw && sw.parentNode === actions) actions.insertBefore(btn, sw); else actions.appendChild(btn);
    return btn;
  }

  function setBusy(busy) {
    var btn = doc.getElementById("update-trigger");
    if (btn) btn.classList.toggle("is-busy", !!busy);
  }
  function markUpdate(has) {
    updateAvailable = !!has;
    var btn = doc.getElementById("update-trigger");
    if (btn) btn.classList.toggle("has-update", updateAvailable);
  }

  /* ---------- 弹窗 ---------- */
  function ensureDialog() {
    if (overlay) return;
    injectCss();
    overlay = el("div", "upd-overlay");
    overlay.id = "upd-overlay";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="upd-dialog" role="dialog" aria-modal="true" aria-labelledby="upd-title">' +
        '<div class="upd-head">' +
          '<span class="upd-glyph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0-4.2 4.2M12 4l4.2 4.2"/><path d="M4 16.5v1.7A1.8 1.8 0 0 0 5.8 20h12.4a1.8 1.8 0 0 0 1.8-1.8v-1.7"/></svg></span>' +
          '<div><p class="upd-kicker">GitHub Releases</p><h2 class="upd-title" id="upd-title">软件更新</h2></div>' +
          '<button class="upd-close" type="button" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="upd-versions">' +
          '<div class="cell"><span class="lab">当前版本</span><span class="val" id="upd-current">v—</span></div>' +
          '<span class="arrow" aria-hidden="true">→</span>' +
          '<div class="cell"><span class="lab">最新版本</span><span class="val" id="upd-latest">—</span></div>' +
        '</div>' +
        '<div class="upd-body" id="upd-body" aria-live="polite"></div>' +
        '<div class="upd-foot">' +
          '<span class="upd-source" id="upd-source"></span>' +
          '<div class="upd-actions" id="upd-actions"></div>' +
        '</div>' +
      '</div>';
    doc.body.appendChild(overlay);
    dialog = overlay.querySelector(".upd-dialog");
    overlay.querySelector(".upd-close").addEventListener("click", closeDialog);
    overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) closeDialog(); });
    doc.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && overlay && !overlay.hidden) closeDialog();
    });
  }

  function openDialog(force) {
    ensureDialog();
    overlay.hidden = false;
    doc.documentElement.style.overflow = "hidden";
    renderSource();
    if (state.phase === "installing") return;
    var ps = state.progress && state.progress.state;
    if ((ps === "downloading" || ps === "verifying" || ps === "ready" || ps === "error") && state.phase !== "error") {
      // 下载流程进行中 / 已完成：恢复进度视图并继续轮询
      renderProgress(state.progress);
      checkProgress(true);
      return;
    }
    runCheck(force === true);
  }
  function closeDialog() {
    if (!overlay) return;
    overlay.hidden = true;
    doc.documentElement.style.overflow = "";
    stopPoll();
  }

  function setVersions(current, latest) {
    var c = doc.getElementById("upd-current");
    var l = doc.getElementById("upd-latest");
    if (c && current) c.textContent = "v" + String(current).replace(/^v/i, "");
    if (l) {
      if (latest) { l.textContent = "v" + String(latest).replace(/^v/i, ""); l.classList.add("accent"); }
      else { l.textContent = "—"; l.classList.remove("accent"); }
    }
  }

  function renderSource() {
    var src = doc.getElementById("upd-source");
    var rel = state.release;
    var href = (rel && rel.repoUrl) || "https://github.com/goddog114514/personal-workflow";
    var repo = (rel && rel.repo) || "goddog114514/personal-workflow";
    clear(src);
    src.appendChild(doc.createTextNode("更新渠道：GitHub · "));
    var a = el("a", "", repo);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    src.appendChild(a);
  }
  function openExternal(url) {
    if (!url) return;
    // 桌面 WebView 中直接打开系统默认浏览器
    try { window.open(url, "_blank", "noopener"); } catch (e) {}
  }
  function actionButtons(list) {
    var box = doc.getElementById("upd-actions");
    clear(box);
    (list || []).forEach(function (b) {
      var btn = el("button", "upd-btn " + (b.primary ? "primary" : "ghost"), b.label);
      btn.type = "button";
      if (b.id) btn.id = b.id;
      if (b.disabled) btn.disabled = true;
      if (b.onClick) btn.addEventListener("click", b.onClick);
      box.appendChild(btn);
    });
  }
  function bodyMsg(text, isErr, spinning) {
    var body = doc.getElementById("upd-body");
    clear(body);
    var p = el("p", "upd-msg" + (isErr ? " err" : ""));
    if (spinning) p.appendChild(el("span", "spin"));
    var span = el("span");
    span.innerHTML = text;
    p.appendChild(span);
    body.appendChild(p);
    return body;
  }

  /* ---------- 检查 ---------- */
  function runCheck(force) {
    if (state.phase === "downloading" || state.phase === "verifying" || state.phase === "installing") return;
    state.phase = "checking";
    state.release = null;
    markUpdate(false);
    setBusy(true);
    setVersions(state.version, "");
    bodyMsg("正在检查 GitHub 上的最新版本…", false, true);
    renderSource();
    actionButtons([]);
    api("/api/update/check" + (force ? "?force=1" : "")).then(function (data) {
      setBusy(false);
      state.release = data;
      if (data && data.current) state.version = data.current;
      setVersions(state.version, data && data.ok ? data.latest : "");
      if (!data || !data.ok) {
        state.phase = "error";
        bodyMsg("检查失败：" + escapeHtml((data && data.error) || "未知错误"), true, false);
        actionButtons([
          { label: "重试", primary: true, onClick: function () { runCheck(true); } },
          data && data.repoUrl ? { label: "打开发布页", onClick: function () { openExternal(data.repoUrl + "/releases"); } } : null
        ].filter(Boolean));
        return;
      }
      if (!data.hasUpdate) {
        state.phase = "uptodate";
        markUpdate(false);
        bodyMsg("<strong>已是最新版本。</strong>当前 v" + escapeHtml(data.current) + "，GitHub 上最新为 v" + escapeHtml(data.latest) + "。", false, false);
        var meta = el("p", "upd-meta", "检查时间：" + (data.checkedAt || "") + "　·　更新渠道：GitHub Releases");
        doc.getElementById("upd-body").appendChild(meta);
        actionButtons([
          { label: "重新检查", onClick: function () { runCheck(true); } },
          { label: "查看发布页", primary: true, onClick: function () { openExternal(data.htmlUrl || (data.repoUrl + "/releases")); } }
        ]);
        return;
      }
      state.phase = "available";
      markUpdate(true);
      renderAvailable(data);
    });
  }

  function renderAvailable(data) {
    var body = doc.getElementById("upd-body");
    clear(body);
    var p = el("p", "upd-msg");
    p.innerHTML = "<span><strong>发现新版本 v" + escapeHtml(data.latest) + "</strong>" +
      (data.publishedAt ? "（" + escapeHtml(fmtDate(data.publishedAt)) + " 发布）" : "") +
      "，将下载官方安装包并静默覆盖安装，个人数据不受影响。</span>";
    body.appendChild(p);
    if (data.notes && String(data.notes).trim()) {
      var pre = el("pre", "upd-notes", String(data.notes).trim());
      body.appendChild(pre);
    }
    var meta = el("p", "upd-meta");
    var lines = [];
    if (data.asset) {
      var sz = data.asset.size ? " · " + fmtBytes(data.asset.size) : "";
      lines.push("安装包：<code>" + escapeHtml(data.asset.name) + "</code>" + sz);
    } else {
      lines.push("该版本未提供可自动安装的 Windows 安装包，请前往发布页手动下载。");
    }
    if (data.asset && data.asset.sha256) lines.push("官方 SHA-256 校验值可用");
    meta.innerHTML = lines.join("<br>");
    body.appendChild(meta);
    var actions = [];
    if (data.asset) actions.push({ label: "下载并安装更新", primary: true, id: "upd-download-btn", onClick: startDownload });
    actions.push({ label: "查看发布页", onClick: function () { openExternal(data.htmlUrl || (data.repoUrl + "/releases")); } });
    actions.push({ label: "稍后", onClick: closeDialog });
    actionButtons(actions);
  }

  /* ---------- 下载 ---------- */
  function startDownload() {
    if (state.phase === "downloading" || state.phase === "verifying") return;
    state.phase = "downloading";
    state.progress = null;
    bodyMsg("正在启动下载…", false, true);
    actionButtons([{ label: "下载中…", primary: true, disabled: true }]);
    api("/api/update/download", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) {
      if (!r || !r.ok) {
        state.phase = "error";
        bodyMsg("下载失败：" + escapeHtml((r && r.error) || "未知错误"), true, false);
        actionButtons([{ label: "重试下载", primary: true, onClick: startDownload }, { label: "关闭", onClick: closeDialog }]);
        return;
      }
      state.progress = r;
      renderProgress(r);
      startPoll();
    });
  }

  function startPoll() {
    stopPoll();
    pollTimer = window.setInterval(function () { checkProgress(false); }, 350);
  }
  function stopPoll() {
    if (pollTimer) { window.clearInterval(pollTimer); pollTimer = null; }
  }
  function checkProgress(silent) {
    api("/api/update/progress").then(function (p) {
      if (!p || !p.ok) return;
      state.progress = p;
      var active = p.state === "downloading" || p.state === "verifying";
      setBusy(active);
      if (p.state === "ready" || p.state === "error") stopPoll();
      if (overlay.hidden && !silent) return;
      if (active || p.state === "ready" || p.state === "error") renderProgress(p);
    });
  }

  function renderProgress(p) {
    var body = doc.getElementById("upd-body");
    if (p.state === "downloading") {
      state.phase = "downloading";
      clear(body);
      var pct = p.total > 0 ? Math.max(0, Math.min(100, Math.round((p.downloaded / p.total) * 100))) : 0;
      var line = el("p", "upd-msg");
      line.innerHTML = "<span>正在从 GitHub 下载 <strong>" + escapeHtml(p.asset || "安装包") + "</strong>…</span>";
      body.appendChild(line);
      var bar = el("div", "upd-bar" + (p.total > 0 ? "" : " indet"));
      var fill = el("i");
      if (p.total > 0) fill.style.width = pct + "%";
      bar.appendChild(fill);
      body.appendChild(bar);
      var meta = el("p", "upd-meta", p.total > 0
        ? fmtBytes(p.downloaded) + " / " + fmtBytes(p.total) + " · " + pct + "%"
        : "已下载 " + fmtBytes(p.downloaded));
      body.appendChild(meta);
      actionButtons([{ label: "下载中…", primary: true, disabled: true }]);
      return;
    }
    if (p.state === "verifying") {
      state.phase = "verifying";
      bodyMsg("下载完成，正在校验安装包 SHA-256…", false, true);
      actionButtons([{ label: "校验中…", primary: true, disabled: true }]);
      return;
    }
    if (p.state === "ready") {
      state.phase = "ready";
      setBusy(false);
      clear(body);
      var ok = el("p", "upd-msg");
      ok.innerHTML = "<span><strong>更新包已就绪</strong>（v" + escapeHtml(p.version || (state.release && state.release.latest) || "") + "）。点击下方按钮后，应用将退出并静默安装新版本，随后自动重新启动；个人数据不会受影响。</span>";
      body.appendChild(ok);
      var m = el("p", "upd-meta");
      m.innerHTML = "文件：<code>" + escapeHtml(p.path || "") + "</code><br>SHA-256：<code>" + escapeHtml(p.sha256 || "") + "</code>";
      body.appendChild(m);
      actionButtons([
        { label: "立即安装并重启", primary: true, id: "upd-install-btn", onClick: doInstall },
        { label: "稍后", onClick: closeDialog }
      ]);
      return;
    }
    if (p.state === "error") {
      state.phase = "error";
      setBusy(false);
      bodyMsg("下载失败：" + escapeHtml(p.error || "未知错误"), true, false);
      actionButtons([
        { label: "重试下载", primary: true, onClick: startDownload },
        { label: "查看发布页", onClick: function () { openExternal(state.release && state.release.htmlUrl); } },
        { label: "关闭", onClick: closeDialog }
      ]);
    }
  }

  function doInstall() {
    state.phase = "installing";
    bodyMsg("正在启动安装程序，应用即将退出并自动重启…", false, true);
    actionButtons([{ label: "正在安装…", primary: true, disabled: true }]);
    api("/api/update/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) {
      if (!r || !r.ok) {
        state.phase = "error";
        bodyMsg("启动安装失败：" + escapeHtml((r && r.error) || "未知错误"), true, false);
        actionButtons([
          { label: "重试安装", primary: true, onClick: doInstall },
          { label: "关闭", onClick: closeDialog }
        ]);
      }
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    api("/api/health").then(function (h) {
      if (!h || h.app !== "workflow-desktop") return; // 仅桌面版显示更新入口
      state.version = h.appVersion || "";
      injectCss();
      buildButton(state.version);
      window.addEventListener("wf:check-update", function () { openDialog(true); });
      // 启动后静默检查一次（不打扰）：有更新时按钮显示红点
      window.setTimeout(function () {
        api("/api/update/check").then(function (d) {
          if (d && d.ok) {
            if (d.current) state.version = d.current;
            if (d.hasUpdate) { markUpdate(true); state.release = d; }
          }
        });
      }, 900);
    });
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
