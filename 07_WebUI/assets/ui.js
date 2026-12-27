/* 个人工作流 · 领域二级页面共享脚本（主题切换、分段控件、复制与轻提示）
   无外部依赖；偏好只存本机 localStorage 的 pf-workflow-theme。 */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- 左上角返回键（19 个领域二级页统一注入） ---------- */
  var topbarInner = $(".topbar-inner");
  var brand = topbarInner && $(".brand", topbarInner);
  if (topbarInner && brand && !$(".back-btn", topbarInner)) {
    var backBtn = document.createElement("a");
    backBtn.className = "back-btn";
    backBtn.href = "../index.html";
    backBtn.setAttribute("aria-label", "返回今日驾驶舱");
    backBtn.title = "返回今日驾驶舱";
    backBtn.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m0 0 6-6m-6 6 6 6"/></svg><span>返回</span>';
    topbarInner.insertBefore(backBtn, brand);
  }

  /* ---------- 主题切换（与首页一致：5 套风格 + 悬停预览 + Alt+T 循环） ---------- */
  var THEMES = [
    { id: "claude", name: "Claude 米白", tagline: "暖纸底 + 陶土橙，编辑部气质", swatches: ["#faf9f5", "#ffffff", "#b8502c"] },
    { id: "claude-dark", name: "Claude 暖夜", tagline: "同一套暖色，深色阅读模式", swatches: ["#262624", "#30302e", "#d97757"] },
    { id: "paper", name: "极简冷白", tagline: "中性灰白 + 墨蓝，专注数据", swatches: ["#f7f8fa", "#ffffff", "#2050c8"] },
    { id: "blossom", name: "樱花粉", tagline: "浅粉主色 + 白瓷卡片，轻盈柔和", swatches: ["#fdf6f8", "#ffffff", "#c44271"] },
    { id: "midnight", name: "深海", tagline: "深蓝底 + 青色霓虹，安静沉浸", swatches: ["#070b14", "#0c1421", "#67e8f9"] }
  ];
  var THEME_KEY = "pf-workflow-theme";
  var root = document.documentElement;
  var switcher = $("#theme-switcher");
  var trigger = $("#theme-trigger");
  var menu = $("#theme-menu");
  var themeName = $("#theme-name");
  var swatchWrap = $("#theme-swatches");
  var previewTimer = null;
  var isOpen = false;
  var activeTheme = "claude";

  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) { if (THEMES[i].id === id) return THEMES[i]; }
    return THEMES[0];
  }
  function readStoredTheme() {
    var stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch (e) {}
    if (stored === "light") stored = "claude";
    if (stored === "dark") stored = "claude-dark";
    return themeById(stored).id;
  }
  function persistTheme(id) {
    try { localStorage.setItem(THEME_KEY, id); } catch (e) {}
  }
  function syncThemeUI(id) {
    var t = themeById(id);
    if (themeName) themeName.textContent = t.name;
    if (swatchWrap) swatchWrap.innerHTML = t.swatches.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("");
    if (trigger) {
      trigger.setAttribute("title", "切换界面风格（Alt+T 快速循环）· 当前：" + t.name);
      trigger.setAttribute("aria-label", "切换界面风格，当前：" + t.name);
    }
    $$(".theme-option", menu).forEach(function (btn) {
      btn.setAttribute("aria-checked", btn.getAttribute("data-theme-id") === id ? "true" : "false");
    });
  }
  function paintTheme(id) {
    root.dataset.theme = id;
    syncThemeUI(id);
  }
  function endPreview() {
    window.clearTimeout(previewTimer);
    paintTheme(activeTheme);
  }
  function openMenu() {
    if (!menu) return;
    isOpen = true;
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    syncThemeUI(activeTheme);
  }
  function closeMenu() {
    if (!isOpen || !menu) return;
    isOpen = false;
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    endPreview();
  }
  function commitTheme(id) {
    activeTheme = themeById(id).id;
    persistTheme(activeTheme);
    paintTheme(activeTheme);
    closeMenu();
  }

  if (trigger && menu) {
    activeTheme = readStoredTheme();
    menu.innerHTML = '<div class="theme-menu-head"><span>界面风格</span><span>Alt + T</span></div>' +
      THEMES.map(function (t) {
        return '<button class="theme-option" type="button" role="menuitemradio" aria-checked="false" data-theme-id="' + t.id + '">' +
          '<span class="theme-thumb" aria-hidden="true">' + t.swatches.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + '</span>' +
          '<span class="theme-info"><span class="theme-option-name"><span>' + t.name + '</span>' +
          '<svg class="icon theme-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg></span>' +
          '<span class="theme-option-desc">' + t.tagline + '</span></span></button>';
      }).join("");
    paintTheme(activeTheme);

    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      if (isOpen) closeMenu(); else openMenu();
    });
    menu.addEventListener("click", function (e) {
      var option = e.target.closest(".theme-option");
      if (option) commitTheme(option.getAttribute("data-theme-id"));
    });
    menu.addEventListener("mouseover", function (e) {
      var option = e.target.closest(".theme-option");
      if (!option) return;
      var id = option.getAttribute("data-theme-id");
      window.clearTimeout(previewTimer);
      previewTimer = window.setTimeout(function () { if (isOpen) paintTheme(id); }, 110);
    });
    menu.addEventListener("mouseleave", function () { if (isOpen) endPreview(); });
    menu.addEventListener("mouseenter", function () {
      var checked = $('.theme-option[aria-checked="true"]', menu);
      if (checked) paintTheme(checked.getAttribute("data-theme-id"));
    });
    document.addEventListener("mousedown", function (e) {
      if (isOpen && !switcher.contains(e.target)) closeMenu();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isOpen) { closeMenu(); trigger.focus(); return; }
      if (e.altKey && (e.key === "t" || e.key === "T")) {
        e.preventDefault();
        var current = THEMES.indexOf(themeById(activeTheme));
        commitTheme(THEMES[(current + 1) % THEMES.length].id);
      }
    });
  }

  /* ---------- 轻提示 & 复制 ---------- */
  var toastEl = $("#toast");
  var toastTimer = null;
  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove("is-visible"); }, 2100);
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text, label) {
    function finish(ok) {
      if (ok) showToast(label || ("已复制：" + text));
      else {
        showToast("自动复制不可用，已打开手动复制框");
        window.setTimeout(function () { try { window.prompt("请手动复制：", text); } catch (e) {} }, 30);
      }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { finish(true); }, function () { finish(fallbackCopy(text)); });
    } else {
      finish(fallbackCopy(text));
    }
  }
  document.addEventListener("click", function (e) {
    var target = e.target.closest("[data-copy]");
    if (!target) return;
    copyText(target.getAttribute("data-copy"), target.getAttribute("data-copy-label"));
  });

  /* ---------- 分段控件：data-tabs 容器内 [data-tab] 与 [data-panel] ---------- */
  $$("[data-tabs]").forEach(function (group) {
    var scope = group.getAttribute("data-tabs-scope");
    var host = scope ? document.getElementById(scope) : document;
    if (!host) return;
    var buttons = $$("[data-tab]", group);
    var panels = $$("[data-panel]", host);
    function select(name) {
      buttons.forEach(function (b) {
        var on = b.getAttribute("data-tab") === name;
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.setAttribute("tabindex", on ? "0" : "-1");
      });
      panels.forEach(function (p) { p.hidden = p.getAttribute("data-panel") !== name; });
    }
    group.addEventListener("click", function (e) {
      var b = e.target.closest("[data-tab]");
      if (b) select(b.getAttribute("data-tab"));
    });
    group.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      var i = buttons.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      var next = buttons[(i + (e.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length];
      next.focus();
      select(next.getAttribute("data-tab"));
    });
    if (buttons.length) select(buttons[0].getAttribute("data-tab"));
  });

  /* ---------- 收件箱快速记录：仅生成格式并复制，不写入任何文件 ---------- */
  var capture = $("#capture-input");
  var capturePreview = $("#capture-preview");
  var captureBtn = $("#capture-copy");
  var captureType = $("#capture-type");
  function captureText() {
    if (!capture) return "";
    var raw = capture.value.replace(/\s+/g, " ").trim();
    if (!raw) return "";
    var type = captureType && captureType.value ? "（" + captureType.value + "）" : "";
    return "记一下：" + raw + type;
  }
  function syncCapture() {
    var text = captureText();
    if (capturePreview) {
      capturePreview.textContent = text || "记一下：……";
      capturePreview.classList.toggle("is-empty", !text);
    }
    if (captureBtn) captureBtn.disabled = !text;
  }
  if (capture) {
    capture.addEventListener("input", syncCapture);
    if (captureType) captureType.addEventListener("change", syncCapture);
    if (captureBtn) captureBtn.addEventListener("click", function () {
      var text = captureText();
      if (!text) return;
      copyText(text, "已复制记录；粘贴给 Agent 即可写入收件箱（此页不直接写文件）");
    });
    syncCapture();
  }

  /* 页脚年份 / 数据属性占位无需处理 */
})();
