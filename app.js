/* ==========================================================================
   KTCT Mác – Lênin — Static Study Web App
   Works directly via file:/// or static hosting (GitHub Pages / Vercel / Netlify)
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.KTCT_DATA;
  if (!DATA || !Array.isArray(DATA.questions)) {
    const main = document.getElementById("main-content");
    if (main) {
      main.innerHTML = "<div class='card'><h1>Không tải được dữ liệu</h1><p>Hãy đảm bảo file <code>data.js</code> nằm cùng thư mục với <code>index.html</code>.</p></div>";
    }
    return;
  }

  const STORAGE_KEY = "ktct_mln_state_v1";
  const VALID_STATUSES = ["unstudied", "studying", "mastered", "confused"];
  const STATUS_META = {
    unstudied: { label: "Chưa học", short: "Chưa học" },
    studying: { label: "Đang ôn", short: "Đang ôn" },
    mastered: { label: "Đã thuộc", short: "Đã thuộc" },
    confused: { label: "Hay nhầm", short: "Hay nhầm" },
  };

  const STUDY_ORDER = DATA.meta.studyOrder.slice();
  const QUESTIONS_MAP = Object.create(null);
  DATA.questions.forEach((q) => {
    QUESTIONS_MAP[q.id] = q;
  });

  function createDefaultState() {
    const statuses = {};
    STUDY_ORDER.forEach((id) => {
      statuses[String(id)] = "unstudied";
    });
    return {
      version: 1,
      theme: "light",
      statuses,
      scheduleDone: {},
      drafts: {},
      recallChecks: {},
      lastQuestionId: STUDY_ORDER[0],
      prefs: {
        coreOnly: false,
        timerMode: "countdown",
        countdownMinutes: 15,
        sidebarCollapsed: false,
        exactSource: "clb",
      },
    };
  }

  function sanitizeState(raw) {
    const base = createDefaultState();
    if (!raw || typeof raw !== "object") return base;

    if (raw.theme === "dark" || raw.theme === "light") {
      base.theme = raw.theme;
    }

    if (raw.statuses && typeof raw.statuses === "object") {
      STUDY_ORDER.forEach((id) => {
        const key = String(id);
        const val = raw.statuses[key];
        if (VALID_STATUSES.includes(val)) {
          base.statuses[key] = val;
        }
      });
    }

    if (raw.scheduleDone && typeof raw.scheduleDone === "object") {
      for (let d = 1; d <= 16; d++) {
        const key = String(d);
        if (raw.scheduleDone[key] === true) {
          base.scheduleDone[key] = true;
        }
      }
    }

    if (raw.drafts && typeof raw.drafts === "object") {
      STUDY_ORDER.forEach((id) => {
        const key = String(id);
        if (typeof raw.drafts[key] === "string" && raw.drafts[key].length > 0) {
          base.drafts[key] = raw.drafts[key];
        }
      });
    }

    if (raw.recallChecks && typeof raw.recallChecks === "object") {
      STUDY_ORDER.forEach((id) => {
        const key = String(id);
        const list = raw.recallChecks[key];
        if (list && typeof list === "object" && !Array.isArray(list)) {
          const clean = {};
          Object.keys(list).forEach((secId) => {
            if (list[secId] === true) clean[secId] = true;
          });
          if (Object.keys(clean).length > 0) base.recallChecks[key] = clean;
        }
      });
    }

    if (QUESTIONS_MAP[raw.lastQuestionId]) {
      base.lastQuestionId = Number(raw.lastQuestionId);
    }

    if (raw.prefs && typeof raw.prefs === "object") {
      if (typeof raw.prefs.coreOnly === "boolean") {
        base.prefs.coreOnly = raw.prefs.coreOnly;
      }
      if (raw.prefs.timerMode === "countdown" || raw.prefs.timerMode === "countup") {
        base.prefs.timerMode = raw.prefs.timerMode;
      }
      if (raw.prefs.countdownMinutes === 15 || raw.prefs.countdownMinutes === 20) {
        base.prefs.countdownMinutes = raw.prefs.countdownMinutes;
      }
      if (typeof raw.prefs.sidebarCollapsed === "boolean") {
        base.prefs.sidebarCollapsed = raw.prefs.sidebarCollapsed;
      }
      if (raw.prefs.exactSource === "clb" || raw.prefs.exactSource === "hienthu") {
        base.prefs.exactSource = raw.prefs.exactSource;
      }
    }

    return base;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      return sanitizeState(JSON.parse(raw));
    } catch (err) {
      return createDefaultState();
    }
  }

  let state = loadState();
  let storageWarned = false;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      if (!storageWarned) {
        storageWarned = true;
        showToast("Trình duyệt đang chặn lưu tự động (localStorage).", true);
      }
    }
  }

  // Runtime UI state (ephemeral)
  const ui = {
    view: "dashboard", // dashboard | question | recall | schedule
    questionId: state.lastQuestionId || 1,
    recallQuestionId: state.lastQuestionId || 1,
    recallComparing: false,
    recallMobileTab: "draft", // draft | answer
    recallAnswerTab: "outline", // outline | exact
    blurRecall: false,
    revealedSections: new Set(),
    collapsedSections: new Set(),
    searchQuery: "",
    roundFilter: "all",
    statusFilter: "all",
    drawerOpen: false,
    compareAutoCollapsed: false,
    timerInterval: null,
    timerRunning: false,
    timerSeconds: state.prefs.timerMode === "countdown" ? state.prefs.countdownMinutes * 60 : 0,
    timerDone: false,
  };

  // DOM refs
  const dom = {
    appShell: document.querySelector(".app-shell"),
    sidebar: document.getElementById("sidebar"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
    btnOpenDrawer: document.getElementById("btn-open-drawer"),
    btnToggleSidebar: document.getElementById("btn-toggle-sidebar"),
    btnCloseDrawer: document.getElementById("btn-close-drawer"),
    searchInput: document.getElementById("sidebar-search"),
    btnClearSearch: document.getElementById("btn-clear-search"),
    roundFilters: document.getElementById("round-filters"),
    statusFilter: document.getElementById("status-filter"),
    sidebarList: document.getElementById("sidebar-list"),
    sidebarMasteredCount: document.getElementById("sidebar-mastered-count"),
    sidebarDaysCount: document.getElementById("sidebar-days-count"),
    sidebarProgressFill: document.getElementById("sidebar-progress-fill"),
    topbarTitle: document.getElementById("topbar-title"),
    topnavQuestions: document.getElementById("topnav-questions"),
    bottomNavQuestions: document.getElementById("bottom-nav-questions"),
    btnThemeToggle: document.getElementById("btn-theme-toggle"),
    btnOpenSettings: document.getElementById("btn-open-settings"),
    mainContent: document.getElementById("main-content"),
    settingsModal: document.getElementById("settings-modal"),
    btnCloseSettings: document.getElementById("btn-close-settings"),
    btnExportJson: document.getElementById("btn-export-json"),
    btnImportJson: document.getElementById("btn-import-json"),
    inputImportFile: document.getElementById("input-import-file"),
    textareaJsonSync: document.getElementById("textarea-json-sync"),
    btnCopyJson: document.getElementById("btn-copy-json"),
    btnApplyJson: document.getElementById("btn-apply-json"),
    btnPrintPage: document.getElementById("btn-print-page"),
    resetConfirmArea: document.getElementById("reset-confirm-area"),
    toastRegion: document.getElementById("toast-region"),
  };

  // Helpers
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeVi(text) {
    return String(text || "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function getStatus(qid) {
    return state.statuses[String(qid)] || "unstudied";
  }

  function setStatus(qid, status, { silent = false } = {}) {
    if (!VALID_STATUSES.includes(status) || !QUESTIONS_MAP[qid]) return;
    state.statuses[String(qid)] = status;
    saveState();
    renderSidebar();
    updateGlobalProgressWidgets();
    if (!silent) {
      showToast(`Câu ${qid}: ${STATUS_META[status].label}`);
    }
  }

  function getStats() {
    const counts = { unstudied: 0, studying: 0, mastered: 0, confused: 0 };
    STUDY_ORDER.forEach((id) => {
      counts[getStatus(id)] += 1;
    });
    const daysDone = Object.keys(state.scheduleDone).filter((k) => state.scheduleDone[k]).length;
    const pct = Math.round((counts.mastered / STUDY_ORDER.length) * 100);
    return { counts, daysDone, pct };
  }

  function getNextQuestionId() {
    const studying = STUDY_ORDER.find((id) => getStatus(id) === "studying");
    if (studying) return studying;
    const confused = STUDY_ORDER.find((id) => getStatus(id) === "confused");
    if (confused) return confused;
    const unstudied = STUDY_ORDER.find((id) => getStatus(id) === "unstudied");
    if (unstudied) return unstudied;
    return state.lastQuestionId || STUDY_ORDER[0];
  }

  function formatTimer(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function countWords(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }

  async function copyTextToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) {
      // Fallback below
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return Boolean(ok);
    } catch (err) {
      return false;
    }
  }

  function getActiveExactAnswer(q) {
    const list = Array.isArray(q.exactAnswers) ? q.exactAnswers : [];
    if (list.length === 0) return null;
    const preferred = state.prefs.exactSource || "clb";
    return list.find((s) => s.id === preferred) || list[0];
  }

  function renderExactAnswerControls(q, active) {
    const list = Array.isArray(q.exactAnswers) ? q.exactAnswers : [];
    const copyBtn =
      '<button type="button" class="btn btn-secondary btn-sm exact-copy-btn" data-copy-exact="true">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>' +
      '<span>Sao chép</span>' +
      "</button>";

    if (list.length > 1) {
      const tabs = list
        .map((src) => {
          const isAct = src.id === active.id;
          return (
            `<button type="button" class="exact-source-btn${isAct ? " is-active" : ""}" ` +
            `data-exact-source="${src.id}" aria-pressed="${isAct ? "true" : "false"}">` +
            `${escapeHtml(src.shortLabel)}` +
            `</button>`
          );
        })
        .join("");
      return `<div class="exact-toolbar no-print"><div class="exact-source-tabs" role="group" aria-label="Chọn bản tài liệu nguồn">${tabs}</div>${copyBtn}</div>`;
    }

    return (
      `<div class="exact-toolbar no-print">` +
      `<span class="exact-only-note">Chỉ có trong bản CLB 2023.1 (bản Hiền Thu không có Câu ${q.id})</span>` +
      `${copyBtn}` +
      `</div>`
    );
  }

  function renderExactAnswerInnerHtml(q) {
    const active = getActiveExactAnswer(q);
    if (!active) return "";
    return (
      `${renderExactAnswerControls(q, active)}` +
      `<div class="exact-source-meta">` +
      `Nguồn: <strong>${escapeHtml(active.label)}</strong> · ` +
      `<span class="exact-file">${escapeHtml(active.sourceFile)}</span> · ` +
      `<span>~${active.wordCount} từ</span>` +
      `</div>` +
      `<div class="exact-prose">${active.bodyHtml}</div>`
    );
  }

  function renderExactAnswerBlock(q) {
    const list = Array.isArray(q.exactAnswers) ? q.exactAnswers : [];
    if (list.length === 0) return "";
    const secId = `exact-${q.id}`;
    const isCollapsed = ui.collapsedSections.has(secId);
    const isRevealed = ui.revealedSections.has(secId);
    const hasPartialHt = list.some((s) => s.id === "hienthu" && s.isPartial);
    let badgeText = "Bản CLB 2023.1";
    if (list.length > 1) {
      badgeText = hasPartialHt ? "CLB 2023.1 + ĐN Hiền Thu" : "2 bản tài liệu";
    }

    return (
      `<section class="content-block block-exact-answer${isCollapsed ? " is-collapsed" : ""}" ` +
      `id="exact-answer-section" data-sec-id="${secId}" data-revealed="${isRevealed ? "true" : "false"}">` +
      `<button type="button" class="exact-card-header" data-toggle-exact="${secId}" aria-expanded="${isCollapsed ? "false" : "true"}">` +
      `<span class="exact-head-main">` +
      `<span class="content-block-title exact-title">Câu trả lời chính xác</span>` +
      `<span class="exact-badge">${escapeHtml(badgeText)}</span>` +
      `</span>` +
      `<svg class="outline-chevron exact-chevron no-print" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>` +
      `</button>` +
      `<div class="reveal-placeholder" data-reveal-section="${secId}" role="button" tabindex="0">Bấm để mở câu trả lời chính xác (nguyên bản tài liệu PDF)</div>` +
      `<div class="block-body exact-collapsible-body">${renderExactAnswerInnerHtml(q)}</div>` +
      `</section>`
    );
  }

  let toastTimer = null;
  function showToast(message, isError = false) {
    dom.toastRegion.innerHTML = "";
    const el = document.createElement("div");
    el.className = isError ? "toast is-error" : "toast";
    el.textContent = message;
    dom.toastRegion.appendChild(el);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.remove();
    }, 2800);
  }

  // Theme
  function applyTheme(theme) {
    state.theme = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    const meta = document.getElementById("meta-theme-color");
    if (meta) {
      meta.setAttribute("content", state.theme === "dark" ? "#0F141B" : "#F8F9FA");
    }
    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.setTheme === state.theme);
    });
    saveState();
  }

  // Drawer & Docked Sidebar (Desktop / iPad Landscape)
  function setDrawerOpen(open) {
    ui.drawerOpen = Boolean(open);
    dom.sidebar.classList.toggle("is-open", ui.drawerOpen);
    dom.drawerBackdrop.hidden = !ui.drawerOpen;
    dom.btnOpenDrawer.setAttribute("aria-expanded", ui.drawerOpen ? "true" : "false");
    document.body.style.overflow = ui.drawerOpen ? "hidden" : "";
  }

  function isCompactLandscape() {
    return window.innerWidth >= 1024 && window.innerWidth < 1280;
  }

  function syncSidebarCollapsedState() {
    const effectiveCollapsed = Boolean(state.prefs.sidebarCollapsed || ui.compareAutoCollapsed);
    if (dom.appShell) {
      dom.appShell.classList.toggle("is-sidebar-collapsed", effectiveCollapsed);
    }
    if (dom.btnToggleSidebar) {
      dom.btnToggleSidebar.classList.toggle("is-collapsed", effectiveCollapsed);
      dom.btnToggleSidebar.setAttribute("aria-expanded", effectiveCollapsed ? "false" : "true");
    }
  }

  // Modal
  function openSettingsModal() {
    applyTheme(state.theme);
    renderResetButton();
    dom.settingsModal.hidden = false;
    dom.btnCloseSettings.focus();
  }

  function closeSettingsModal() {
    dom.settingsModal.hidden = true;
  }

  function renderResetButton() {
    dom.resetConfirmArea.innerHTML =
      '<button type="button" id="btn-reset-request" class="btn btn-danger-outline">Xóa toàn bộ tiến độ</button>';
  }

  // Timer Management
  function stopTimer() {
    if (ui.timerInterval) {
      clearInterval(ui.timerInterval);
      ui.timerInterval = null;
    }
    ui.timerRunning = false;
  }

  function resetTimerState() {
    stopTimer();
    ui.timerDone = false;
    if (state.prefs.timerMode === "countdown") {
      ui.timerSeconds = state.prefs.countdownMinutes * 60;
    } else {
      ui.timerSeconds = 0;
    }
  }

  function updateTimerDisplayOnly() {
    const el = document.getElementById("recall-timer-display");
    if (el) {
      el.textContent = formatTimer(ui.timerSeconds);
      el.classList.toggle("is-done", ui.timerDone);
    }
    const startBtn = document.getElementById("btn-timer-toggle");
    if (startBtn) {
      startBtn.textContent = ui.timerRunning ? "Tạm dừng" : "Bắt đầu";
    }
  }

  function toggleTimer() {
    if (ui.timerRunning) {
      stopTimer();
      updateTimerDisplayOnly();
      return;
    }
    if (ui.timerDone && state.prefs.timerMode === "countdown") {
      ui.timerSeconds = state.prefs.countdownMinutes * 60;
      ui.timerDone = false;
    }
    ui.timerRunning = true;
    ui.timerInterval = setInterval(() => {
      if (state.prefs.timerMode === "countdown") {
        if (ui.timerSeconds <= 1) {
          ui.timerSeconds = 0;
          ui.timerDone = true;
          stopTimer();
          showToast("Hết giờ viết thử! Hãy bấm “Đối chiếu đáp án”.");
        } else {
          ui.timerSeconds -= 1;
        }
      } else {
        ui.timerSeconds += 1;
      }
      updateTimerDisplayOnly();
    }, 1000);
    updateTimerDisplayOnly();
  }

  // Sidebar Filtering & Rendering
  function filterQuestions() {
    const base = DATA.questions.filter((q) => {
      if (ui.roundFilter !== "all" && String(q.round) !== String(ui.roundFilter)) {
        return false;
      }
      if (ui.statusFilter !== "all" && getStatus(q.id) !== ui.statusFilter) {
        return false;
      }
      return true;
    });
    const needle = normalizeVi(ui.searchQuery);
    if (!needle) return base;
    // Prefer exact normalized phrase match so "tich tu" / "tien cong" stay razor-sharp
    const exactMatches = base.filter((q) => q.searchPlain.includes(needle));
    if (exactMatches.length > 0) return exactMatches;
    // Fallback to multi-token AND for non-adjacent keywords
    const tokens = needle.split(" ").filter(Boolean);
    return base.filter((q) => tokens.every((tok) => q.searchPlain.includes(tok)));
  }

  function updateGlobalProgressWidgets() {
    const { counts, daysDone, pct } = getStats();
    dom.sidebarMasteredCount.textContent = `${counts.mastered}/20 đã thuộc`;
    dom.sidebarDaysCount.textContent = `${daysDone}/16 ngày`;
    dom.sidebarProgressFill.style.width = `${pct}%`;
    dom.sidebarProgressFill.classList.toggle("is-mastered", pct === 100);

    // Update status filter dropdown option counts
    const opts = dom.statusFilter.options;
    opts[0].textContent = `Mọi trạng thái (20)`;
    opts[1].textContent = `Chưa học (${counts.unstudied})`;
    opts[2].textContent = `Đang ôn (${counts.studying})`;
    opts[3].textContent = `Đã thuộc (${counts.mastered})`;
    opts[4].textContent = `Hay nhầm (${counts.confused})`;

    // Update nav question shortcuts
    const targetQ = state.lastQuestionId || 1;
    dom.topnavQuestions.setAttribute("href", `#q-${targetQ}`);
    dom.bottomNavQuestions.setAttribute("href", `#q-${targetQ}`);
  }

  function renderSidebar() {
    dom.btnClearSearch.hidden = !ui.searchQuery;
    const filtered = filterQuestions();

    if (filtered.length === 0) {
      dom.sidebarList.innerHTML =
        '<div class="sidebar-empty">' +
        '<p>Không tìm thấy câu nào khớp bộ lọc hiện tại.</p>' +
        '<button type="button" id="btn-reset-filters" class="btn btn-secondary btn-sm">Xóa bộ lọc</button>' +
        '</div>';
      return;
    }

    const htmlParts = [];
    DATA.rounds.forEach((round) => {
      const qs = filtered.filter((q) => q.round === round.id);
      if (qs.length === 0) return;
      const roundMastered = round.questionIds.filter((id) => getStatus(id) === "mastered").length;
      htmlParts.push('<div class="sidebar-round-group">');
      htmlParts.push(
        `<div class="sidebar-round-title"><span>${escapeHtml(round.name)}</span><span>${roundMastered}/${round.questionIds.length}</span></div>`
      );
      qs.forEach((q) => {
        const st = getStatus(q.id);
        const isActive =
          (ui.view === "question" && ui.questionId === q.id) ||
          (ui.view === "recall" && ui.recallQuestionId === q.id);
        htmlParts.push(
          `<button type="button" class="sidebar-q-item${isActive ? " is-active" : ""}" data-goto-q="${q.id}">` +
          `<span class="status-dot" data-status="${st}" title="${STATUS_META[st].label}"></span>` +
          `<span class="sidebar-q-num">C${q.id}</span>` +
          `<span class="sidebar-q-title">${escapeHtml(q.title)}</span>` +
          `</button>`
        );
      });
      htmlParts.push("</div>");
    });

    dom.sidebarList.innerHTML = htmlParts.join("");
  }

  function updateNavHighlight() {
    const viewKey = ui.view;
    document.querySelectorAll("[data-nav]").forEach((el) => {
      const nav = el.dataset.nav;
      el.classList.toggle("is-active", nav === viewKey);
    });
    if (viewKey === "dashboard") {
      dom.topbarTitle.textContent = "Tổng quan";
    } else if (viewKey === "question") {
      const q = QUESTIONS_MAP[ui.questionId];
      dom.topbarTitle.textContent = q ? `Câu ${q.id} · Lượt ${q.round}` : "20 Câu";
    } else if (viewKey === "recall") {
      dom.topbarTitle.textContent = `Tự kiểm tra · Câu ${ui.recallQuestionId}`;
    } else if (viewKey === "schedule") {
      dom.topbarTitle.textContent = "Lịch ôn 16 ngày";
    }
    dom.mainContent.classList.toggle(
      "is-wide",
      viewKey === "recall" && ui.recallComparing
    );
  }

  // Outline HTML helper (reused by Question Detail & Recall Comparison)
  function renderOutlineListItems(items, tag) {
    const cls = tag === "ol" ? "outline-ol" : "outline-ul";
    const rows = items.map((item) => {
      let childrenHtml = "";
      if (Array.isArray(item.children) && item.children.length > 0) {
        childrenHtml = item.children
          .map((child) => {
            const subItems = child.items.map((txt) => `<li>${txt}</li>`).join("");
            return `<ul class="outline-nested-ul">${subItems}</ul>`;
          })
          .join("");
      }
      return `<li>${item.html}${childrenHtml}</li>`;
    });
    return `<${tag} class="${cls}">${rows.join("")}</${tag}>`;
  }

  function renderOutlineBlock(block) {
    if (block.type === "table") {
      const head = block.headers.map((h) => `<th>${h}</th>`).join("");
      const body = block.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
        .join("");
      return `<div class="table-wrap"><table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    }
    return renderOutlineListItems(block.items, block.type === "ol" ? "ol" : "ul");
  }

  function renderOutlineSectionsHtml(q, { interactive = true } = {}) {
    return q.outline
      .map((sec) => {
        const isCollapsed = interactive && ui.collapsedSections.has(sec.id);
        const isRevealed = interactive && ui.revealedSections.has(sec.id);
        const blocksHtml = sec.blocks.map(renderOutlineBlock).join("");
        const leadHtml = sec.leadHtml ? `<p class="outline-lead">${sec.leadHtml}</p>` : "";
        const noteHtml = sec.labelNoteHtml
          ? `<span class="outline-label-note">${sec.labelNoteHtml}</span>`
          : "";
        const starBadge = sec.isCore
          ? '<span class="badge-core" title="Ý lõi bắt buộc">★ Lõi</span>'
          : "";

        return (
          `<section class="outline-card${isCollapsed ? " is-collapsed" : ""}" ` +
          `data-sec-id="${sec.id}" data-core="${sec.isCore ? "true" : "false"}" ` +
          `data-revealed="${isRevealed ? "true" : "false"}">` +
          `<button type="button" class="outline-card-header" data-toggle-section="${sec.id}" aria-expanded="${isCollapsed ? "false" : "true"}">` +
          `<span class="outline-head-main">` +
          `<span class="outline-label">${sec.labelHtml}</span>` +
          `${starBadge}${noteHtml}` +
          `</span>` +
          `<svg class="outline-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>` +
          `</button>` +
          `<div class="reveal-placeholder" data-reveal-section="${sec.id}" role="button" tabindex="0">Bấm để mở nội dung mục này và tự kiểm tra trí nhớ</div>` +
          `<div class="outline-body">${leadHtml}${blocksHtml}</div>` +
          `</section>`
        );
      })
      .join("");
  }

  // =========================================================================
  // VIEW 1: DASHBOARD
  // =========================================================================
  function renderDashboard() {
    const { counts, daysDone, pct } = getStats();
    const nextQId = getNextQuestionId();
    const nextQ = QUESTIONS_MAP[nextQId];
    const allMastered = counts.mastered === STUDY_ORDER.length;

    const roundsHtml = DATA.rounds
      .map((round) => {
        const doneInRound = round.questionIds.filter((id) => getStatus(id) === "mastered").length;
        const chipsHtml = round.questionIds
          .map((id) => {
            const st = getStatus(id);
            const q = QUESTIONS_MAP[id];
            return (
              `<button type="button" class="q-pill" data-goto-q="${id}" title="${escapeHtml(q.title)}">` +
              `<span class="status-dot" data-status="${st}"></span>` +
              `<span>Câu ${id}</span>` +
              `</button>`
            );
          })
          .join("");

        return (
          `<article class="round-card">` +
          `<div class="round-card-head">` +
          `<span class="round-name">${escapeHtml(round.name)}</span>` +
          `<span class="round-progress-label">${doneInRound}/${round.questionIds.length} đã thuộc</span>` +
          `</div>` +
          `<div class="round-topic">${round.topicHtml}</div>` +
          `<div class="round-goal">${round.goalHtml}</div>` +
          `<div class="round-q-chips">${chipsHtml}</div>` +
          `</article>`
        );
      })
      .join("");

    const notesHtml = DATA.meta.examNotesHtml.map((n) => `<li>${n}</li>`).join("");

    const connectionsHtml = DATA.connections
      .map((item) => {
        const links = item.questionIds
          .map(
            (id) =>
              `<button type="button" class="q-pill" data-goto-q="${id}"><span class="status-dot" data-status="${getStatus(id)}"></span><span>Câu ${id}</span></button>`
          )
          .join("");
        return (
          `<article class="relation-card">` +
          `<h3 class="relation-title">${escapeHtml(item.label)}</h3>` +
          `<p class="relation-detail">${escapeHtml(item.chain)}</p>` +
          `<div class="relation-links">${links}</div>` +
          `</article>`
        );
      })
      .join("");

    const confusionsHtml = DATA.confusionPairs
      .map((item) => {
        const links = item.questionIds
          .map(
            (id) =>
              `<button type="button" class="q-pill" data-goto-q="${id}"><span class="status-dot" data-status="${getStatus(id)}"></span><span>Câu ${id}</span></button>`
          )
          .join("");
        return (
          `<article class="relation-card is-confusion">` +
          `<h3 class="relation-title">${escapeHtml(item.title)}</h3>` +
          `<p class="relation-detail">${escapeHtml(item.detail)}</p>` +
          `<div class="relation-links">${links}</div>` +
          `</article>`
        );
      })
      .join("");

    dom.mainContent.innerHTML =
      `<section class="card hero-card">` +
      `<h1 class="hero-title">${escapeHtml(DATA.meta.title)}</h1>` +
      `<p class="hero-subtitle">Ôn thi tự luận đề đóng · Dàn ý trọng tâm 20 câu kèm <strong>Câu trả lời chính xác</strong> nguyên bản từ CLB Hỗ trợ Học tập (2023.1) &amp; Đề cương Hiền Thu.</p>` +
      `<div class="hero-stats">` +
      `<div class="stat-tile"><span class="stat-value">${counts.mastered}/20</span><span class="stat-label">Câu đã thuộc</span></div>` +
      `<div class="stat-tile"><span class="stat-value">${pct}%</span><span class="stat-label">Hoàn thành</span></div>` +
      `<div class="stat-tile"><span class="stat-value">${daysDone}/16</span><span class="stat-label">Ngày ôn đã tick</span></div>` +
      `</div>` +
      `<div class="progress-track" aria-label="Tiến độ thuộc bài ${pct}%">` +
      `<div class="progress-fill${pct === 100 ? " is-mastered" : ""}" style="width:${pct}%"></div>` +
      `</div>` +
      `<div class="status-summary-row">` +
      `<span class="status-chip"><span class="status-dot" data-status="mastered"></span>Đã thuộc: ${counts.mastered}</span>` +
      `<span class="status-chip"><span class="status-dot" data-status="studying"></span>Đang ôn: ${counts.studying}</span>` +
      `<span class="status-chip"><span class="status-dot" data-status="confused"></span>Hay nhầm: ${counts.confused}</span>` +
      `<span class="status-chip"><span class="status-dot" data-status="unstudied"></span>Chưa học: ${counts.unstudied}</span>` +
      `</div>` +
      `<div class="hero-actions">` +
      `<button type="button" class="btn btn-primary" data-goto-q="${nextQId}">${
        allMastered
          ? `Ôn lại Câu ${nextQ.id}: ${escapeHtml(nextQ.title)}`
          : `Học tiếp Câu ${nextQ.id}: ${escapeHtml(nextQ.title)}`
      }</button>` +
      `<button type="button" class="btn btn-secondary" data-goto-view="recall">Tự kiểm tra</button>` +
      `<button type="button" class="btn btn-secondary" data-goto-view="schedule">Lịch 16 ngày</button>` +
      `</div>` +
      `</section>` +
      `<section class="exam-notes-card">` +
      `<h3>Lưu ý khi làm bài thi tự luận đề đóng</h3>` +
      `<ul class="exam-notes-list">${notesHtml}</ul>` +
      `</section>` +
      `<div class="section-heading"><h2>Lộ trình 4 lượt học</h2><span>4 lượt × 5 câu</span></div>` +
      `<div class="rounds-grid">${roundsHtml}</div>` +
      `<div class="section-heading"><h2>Mối liên hệ giữa các câu</h2><span>Bấm mã câu để mở nhanh</span></div>` +
      `<div class="relation-list">${connectionsHtml}</div>` +
      `<div class="section-heading"><h2>Các cặp nội dung dễ nhầm</h2><span>${DATA.confusionPairs.length} điểm cần phân biệt rõ</span></div>` +
      `<div class="relation-list">${confusionsHtml}</div>`;
  }

  // =========================================================================
  // VIEW 2: QUESTION DETAIL
  // =========================================================================
  function renderQuestion(qid) {
    const q = QUESTIONS_MAP[qid];
    if (!q) {
      renderDashboard();
      return;
    }

    const pos = STUDY_ORDER.indexOf(qid);
    const prevId = pos > 0 ? STUDY_ORDER[pos - 1] : null;
    const nextId = pos < STUDY_ORDER.length - 1 ? STUDY_ORDER[pos + 1] : null;
    const currentStatus = getStatus(qid);
    const coreOnly = Boolean(state.prefs.coreOnly);
    const blurOn = Boolean(ui.blurRecall);

    const statusBtns = VALID_STATUSES.map((st) => {
      const active = currentStatus === st ? " is-active" : "";
      return (
        `<button type="button" class="status-btn${active}" data-set-status="${st}" data-status="${st}">` +
        `<span class="status-dot" data-status="${st}"></span>` +
        `<span>${STATUS_META[st].short}</span>` +
        `</button>`
      );
    }).join("");

    const modeClasses = [];
    if (coreOnly) modeClasses.push("mode-core-only");
    if (blurOn) modeClasses.push("mode-blur-recall");

    const modeBanners = [];
    if (coreOnly) {
      modeBanners.push(
        `<div class="mode-banner">Đang bật <strong>Chỉ hiện ý ★ (Lõi)</strong> — ẩn bớt mục phụ, phần giải thích dài và mục Câu trả lời chính xác để tập trung khung ăn điểm (${q.coreCount}/${q.outline.length} mục dàn ý).</div>`
      );
    }
    if (blurOn) {
      modeBanners.push(
        `<div class="mode-banner is-blur">Đang bật <strong>Che đáp án</strong> — bấm vào từng mục để tự nhẩm lại và mở kiểm tra trí nhớ.</div>`
      );
    }

    const blurQuickBtns = blurOn
      ? `<div class="recall-mini-actions">` +
        `<button type="button" class="btn btn-secondary btn-sm" id="btn-reveal-all">Mở hết để dò</button>` +
        `<button type="button" class="btn btn-secondary btn-sm" id="btn-hide-all">Che lại toàn bộ</button>` +
        `</div>`
      : "";

    const extraBadges = [];
    if (q.hasSupplement) extraBadges.push('<span class="badge-supplement">[bổ sung]</span>');
    if (q.hasTable) extraBadges.push('<span class="meta-pill is-muted">Có bảng so sánh</span>');

    const explanationBlock = q.explanationHtml
      ? `<section class="content-block block-explanation" data-sec-id="exp-${q.id}" data-revealed="${ui.revealedSections.has(`exp-${q.id}`) ? "true" : "false"}">` +
        `<div class="content-block-head"><h2 class="content-block-title">Giải thích dễ hiểu &amp; ví dụ</h2></div>` +
        `<div class="block-body">${q.explanationHtml}</div>` +
        `<div class="reveal-placeholder" data-reveal-section="exp-${q.id}" role="button" tabindex="0">Bấm để mở phần giải thích &amp; ví dụ</div>` +
        `</section>`
      : "";

    const mnemonicBlock = q.mnemonicHtml
      ? `<section class="content-block block-mnemonic" data-sec-id="mne-${q.id}" data-revealed="${ui.revealedSections.has(`mne-${q.id}`) ? "true" : "false"}">` +
        `<div class="content-block-head"><h2 class="content-block-title">Mẹo nhớ nhanh</h2></div>` +
        `<div class="block-body mnemonic-content">${q.mnemonicHtml}</div>` +
        `<div class="reveal-placeholder" data-reveal-section="mne-${q.id}" role="button" tabindex="0">Bấm để mở mẹo nhớ</div>` +
        `</section>`
      : "";

    const pitfallBlock = q.pitfallHtml
      ? `<section class="content-block block-pitfall" data-sec-id="pit-${q.id}" data-revealed="${ui.revealedSections.has(`pit-${q.id}`) ? "true" : "false"}">` +
        `<div class="content-block-head"><h2 class="content-block-title">Lỗi dễ nhầm &amp; lưu ý liên hệ</h2></div>` +
        `<div class="block-body">${q.pitfallHtml}</div>` +
        `<div class="reveal-placeholder" data-reveal-section="pit-${q.id}" role="button" tabindex="0">Bấm để mở lưu ý lỗi dễ nhầm</div>` +
        `</section>`
      : "";

    const exactAnswerBlock = renderExactAnswerBlock(q);

    const relatedBlock =
      q.relatedIds.length > 0
        ? `<section class="content-block">` +
          `<div class="content-block-head"><h2 class="content-block-title">Liên hệ câu khác</h2></div>` +
          `<div class="related-grid">` +
          q.relatedIds
            .map((rid) => {
              const rq = QUESTIONS_MAP[rid];
              return (
                `<button type="button" class="related-pill" data-goto-q="${rid}" title="Câu ${rid}: ${escapeHtml(rq.title)}">` +
                `<span class="status-dot" data-status="${getStatus(rid)}"></span>` +
                `<strong>Câu ${rid}</strong>` +
                `<span>${escapeHtml(rq.title)}</span>` +
                `</button>`
              );
            })
            .join("") +
          `</div></section>`
        : "";

    dom.mainContent.innerHTML =
      `<article class="question-view ${modeClasses.join(" ")}" data-qid="${q.id}">` +
      `<header class="q-header">` +
      `<div class="q-meta-row">` +
      `<div class="q-badges">` +
      `<span class="meta-pill">Lượt ${q.round}</span>` +
      `<span class="meta-pill is-muted">Vị trí ${q.orderIndex}/20</span>` +
      `${extraBadges.join("")}` +
      `</div>` +
      `<button type="button" class="btn btn-secondary btn-sm no-print" data-goto-recall="${q.id}">Viết thử câu này</button>` +
      `</div>` +
      `<h1 class="q-title">Câu ${q.id}: ${escapeHtml(q.title)}</h1>` +
      `</header>` +
      `<div class="sticky-toolbar no-print" role="region" aria-label="Công cụ học câu ${q.id}">` +
      `<div class="status-bar" role="group" aria-label="Trạng thái học">${statusBtns}</div>` +
      `<div class="study-toggles">` +
      `<button type="button" class="toggle-btn${coreOnly ? " is-active" : ""}" data-toggle="core" aria-pressed="${coreOnly}">` +
      `<span>Chỉ hiện ý <span class="star-mark">★</span></span>` +
      `</button>` +
      `<button type="button" class="toggle-btn${blurOn ? " is-active" : ""}" data-toggle="blur" aria-pressed="${blurOn}">` +
      `<span>Che đáp án</span>` +
      `</button>` +
      `</div>` +
      `${blurQuickBtns}` +
      `</div>` +
      `${modeBanners.join("")}` +
      `<section class="content-block block-prompt">` +
      `<div class="content-block-head"><h2 class="content-block-title">Đề hỏi gì</h2></div>` +
      `<p>${q.promptHtml}</p>` +
      `</section>` +
      `<div class="outline-controls">` +
      `<h2>Dàn ý chi tiết</h2>` +
      `<div class="outline-ctrl-btns no-print">` +
      `<button type="button" class="btn btn-secondary btn-sm" data-scroll-exact="true">Câu trả lời chuẩn ↓</button>` +
      `<button type="button" class="btn btn-secondary btn-sm" id="btn-collapse-all">Thu gọn tất cả</button>` +
      `<button type="button" class="btn btn-secondary btn-sm" id="btn-expand-all">Mở rộng tất cả</button>` +
      `</div>` +
      `</div>` +
      `<div class="outline-list">${renderOutlineSectionsHtml(q, { interactive: true })}</div>` +
      `${explanationBlock}` +
      `${mnemonicBlock}` +
      `${pitfallBlock}` +
      `${exactAnswerBlock}` +
      `${relatedBlock}` +
      `<footer class="q-footer-nav no-print">` +
      `<button type="button" class="nav-card-btn"${prevId ? ` data-goto-q="${prevId}"` : " disabled"}>` +
      `<span class="nav-card-dir">← Câu trước</span>` +
      `<span class="nav-card-title">${prevId ? `Câu ${prevId}: ${escapeHtml(QUESTIONS_MAP[prevId].title)}` : "Đầu lộ trình"}</span>` +
      `</button>` +
      `<button type="button" class="nav-card-btn is-next"${nextId ? ` data-goto-q="${nextId}"` : " disabled"}>` +
      `<span class="nav-card-dir">Câu tiếp →</span>` +
      `<span class="nav-card-title">${nextId ? `Câu ${nextId}: ${escapeHtml(QUESTIONS_MAP[nextId].title)}` : "Cuối lộ trình"}</span>` +
      `</button>` +
      `</footer>` +
      `</article>`;
  }

  // =========================================================================
  // VIEW 3: ACTIVE RECALL
  // =========================================================================
  function renderRecallOptionsHtml(selectedId) {
    return DATA.rounds
      .map((round) => {
        const opts = round.questionIds
          .map((id) => {
            const q = QUESTIONS_MAP[id];
            const st = STATUS_META[getStatus(id)].short;
            const sel = id === selectedId ? " selected" : "";
            return `<option value="${id}"${sel}>Câu ${id}: ${escapeHtml(q.title)} (${st})</option>`;
          })
          .join("");
        return `<optgroup label="${escapeHtml(round.name)}">${opts}</optgroup>`;
      })
      .join("");
  }

  function renderRecall() {
    const q = QUESTIONS_MAP[ui.recallQuestionId] || QUESTIONS_MAP[STUDY_ORDER[0]];
    ui.recallQuestionId = q.id;
    const draftKey = String(q.id);
    const draftText = state.drafts[draftKey] || "";
    const checksMap = state.recallChecks[draftKey] || {};
    const coreSections = q.outline.filter((s) => s.isCore);
    const checkedCount = coreSections.filter((s) => checksMap[s.id]).length;

    const timerMode = state.prefs.timerMode;
    const cdMins = state.prefs.countdownMinutes;
    const timerModesHtml =
      `<button type="button" class="pill-btn${timerMode === "countdown" && cdMins === 15 ? " is-active" : ""}" data-timer-mode="countdown-15">15 phút</button>` +
      `<button type="button" class="pill-btn${timerMode === "countdown" && cdMins === 20 ? " is-active" : ""}" data-timer-mode="countdown-20">20 phút</button>` +
      `<button type="button" class="pill-btn${timerMode === "countup" ? " is-active" : ""}" data-timer-mode="countup">Đếm xuôi</button>`;

    const controlsHtml =
      `<section class="card recall-controls-card no-print">` +
      `<div class="recall-picker-row">` +
      `<label for="recall-question-select" class="sr-only">Chọn câu tự kiểm tra</label>` +
      `<select id="recall-question-select" class="recall-select">${renderRecallOptionsHtml(q.id)}</select>` +
      `<button type="button" id="btn-random-question" class="btn btn-secondary">Bốc ngẫu nhiên 1 câu</button>` +
      `</div>` +
      `<div class="timer-row">` +
      `<div class="timer-display${ui.timerDone ? " is-done" : ""}" id="recall-timer-display">${formatTimer(ui.timerSeconds)}</div>` +
      `<div class="timer-modes">${timerModesHtml}</div>` +
      `<div class="timer-actions">` +
      `<button type="button" id="btn-timer-toggle" class="btn btn-primary btn-sm">${ui.timerRunning ? "Tạm dừng" : "Bắt đầu"}</button>` +
      `<button type="button" id="btn-timer-reset" class="btn btn-secondary btn-sm">Đặt lại</button>` +
      `</div>` +
      `</div>` +
      `</section>`;

    if (!ui.recallComparing) {
      dom.mainContent.innerHTML =
        `<div class="recall-header">` +
        `<h1>Tự kiểm tra (đề đóng)</h1>` +
        `<p>Ẩn toàn bộ đáp án để tự viết khung ý hoặc đoạn văn nhỏ giống phòng thi thật. Bài nháp tự lưu theo từng câu.</p>` +
        `</div>` +
        `${controlsHtml}` +
        `<section class="card recall-prompt-card">` +
        `<div class="q-badges"><span class="meta-pill">Lượt ${q.round}</span><span class="meta-pill is-muted">${q.coreCount} mục ý ★</span></div>` +
        `<h2 class="recall-question-title">Câu ${q.id}: ${escapeHtml(q.title)}</h2>` +
        `<details class="hint-details">` +
        `<summary>Xem gợi ý dạng câu &amp; số vế phải trả lời</summary>` +
        `<div class="hint-details-body">${q.promptHtml}</div>` +
        `</details>` +
        `</section>` +
        `<section class="card">` +
        `<label for="recall-draft-input" class="content-block-title" style="margin-bottom:8px;">Bài tự viết của bạn</label>` +
        `<textarea id="recall-draft-input" class="draft-textarea" placeholder="Ghi nhanh các ý ★ trước, hoặc viết thành từng đoạn văn nhỏ như bài thi tự luận...">${escapeHtml(draftText)}</textarea>` +
        `<div class="draft-meta">` +
        `<span id="draft-word-count">${countWords(draftText)} từ · Tự động lưu</span>` +
        `<button type="button" id="btn-clear-draft" class="btn btn-ghost btn-sm">Xóa nháp câu này</button>` +
        `</div>` +
        `<div class="recall-submit-row">` +
        `<button type="button" id="btn-compare-answer" class="btn btn-primary">Đối chiếu đáp án</button>` +
        `<button type="button" class="btn btn-secondary" data-goto-q="${q.id}">Mở trang học câu ${q.id}</button>` +
        `</div>` +
        `</section>`;
      return;
    }

    // Comparison Mode
    const draftPaneHidden = ui.recallMobileTab !== "draft" ? " is-hidden-mobile" : "";
    const answerPaneHidden = ui.recallMobileTab !== "answer" ? " is-hidden-mobile" : "";

    const checklistHtml = coreSections
      .map((sec) => {
        const checked = Boolean(checksMap[sec.id]);
        return (
          `<label class="checklist-item${checked ? " is-checked" : ""}">` +
          `<input type="checkbox" data-recall-check="${sec.id}"${checked ? " checked" : ""}>` +
          `<span>${sec.checklistLabelHtml}</span>` +
          `</label>`
        );
      })
      .join("");

    const answerExtras = [];
    if (q.explanationHtml) {
      answerExtras.push(
        `<div class="content-block block-explanation" style="margin-top:12px;">` +
        `<div class="content-block-title" style="margin-bottom:6px;">Giải thích dễ hiểu &amp; ví dụ</div>` +
        `<div>${q.explanationHtml}</div></div>`
      );
    }
    if (q.mnemonicHtml) {
      answerExtras.push(
        `<div class="content-block block-mnemonic" style="margin-top:12px;">` +
        `<div class="content-block-title" style="margin-bottom:6px;">Mẹo nhớ nhanh</div>` +
        `<div class="mnemonic-content">${q.mnemonicHtml}</div></div>`
      );
    }
    if (q.pitfallHtml) {
      answerExtras.push(
        `<div class="content-block block-pitfall" style="margin-top:12px;">` +
        `<div class="content-block-title" style="margin-bottom:6px;">Lỗi dễ nhầm</div>` +
        `<div>${q.pitfallHtml}</div></div>`
      );
    }

    const hasExact = Array.isArray(q.exactAnswers) && q.exactAnswers.length > 0;
    const answerTab = hasExact && ui.recallAnswerTab === "exact" ? "exact" : "outline";
    const rightPaneHeading =
      answerTab === "exact"
        ? `Câu trả lời chính xác · Câu ${q.id}`
        : `Dàn ý chuẩn · Câu ${q.id}`;
    const rightPaneTabs = hasExact
      ? `<div class="recall-answer-tabs no-print" role="tablist" aria-label="Chọn dạng đáp án đối chiếu">` +
        `<button type="button" class="recall-answer-tab${answerTab === "outline" ? " is-active" : ""}" data-recall-answer-tab="outline" role="tab" aria-selected="${answerTab === "outline" ? "true" : "false"}">Dàn ý chuẩn</button>` +
        `<button type="button" class="recall-answer-tab${answerTab === "exact" ? " is-active" : ""}" data-recall-answer-tab="exact" role="tab" aria-selected="${answerTab === "exact" ? "true" : "false"}">Câu trả lời chính xác</button>` +
        `</div>`
      : "";
    const rightPaneBody =
      answerTab === "exact"
        ? `<div class="recall-exact-wrap" id="recall-exact-wrap">${renderExactAnswerInnerHtml(q)}</div>`
        : `<div class="outline-list">${renderOutlineSectionsHtml(q, { interactive: false })}</div>${answerExtras.join("")}`;

    dom.mainContent.innerHTML =
      `<div class="recall-header">` +
      `<h1>Đối chiếu đáp án · Câu ${q.id}</h1>` +
      `<p>${escapeHtml(q.title)} — hiện trạng thái: <strong>${STATUS_META[getStatus(q.id)].label}</strong></p>` +
      `</div>` +
      `${controlsHtml}` +
      `<div class="compare-tabs no-print" role="tablist" aria-label="Chuyển đổi khung đối chiếu">` +
      `<button type="button" class="compare-tab-btn${ui.recallMobileTab === "draft" ? " is-active" : ""}" data-compare-tab="draft" role="tab">Bài tự viết</button>` +
      `<button type="button" class="compare-tab-btn${ui.recallMobileTab === "answer" ? " is-active" : ""}" data-compare-tab="answer" role="tab">Đáp án chuẩn</button>` +
      `</div>` +
      `<div class="compare-grid">` +
      `<section class="card compare-pane${draftPaneHidden}">` +
      `<h2 class="compare-pane-title">Bài tự viết của bạn (${countWords(draftText)} từ)</h2>` +
      `<div class="user-draft-preview">${draftText ? escapeHtml(draftText) : "<em>Bạn chưa nhập nội dung — có thể nhẩm trong đầu rồi tự tick các ý ★ bên dưới.</em>"}</div>` +
      `<div class="recall-submit-row no-print">` +
      `<button type="button" id="btn-back-to-write" class="btn btn-secondary">Quay lại sửa bài</button>` +
      `<button type="button" id="btn-compare-random" class="btn btn-secondary">Bốc câu khác</button>` +
      `</div>` +
      `</section>` +
      `<section class="card compare-pane${answerPaneHidden}">` +
      `<h2 class="compare-pane-title">${rightPaneHeading}</h2>` +
      `${rightPaneTabs}` +
      `${rightPaneBody}` +
      `</section>` +
      `</div>` +
      `<section class="card checklist-card">` +
      `<div class="content-block-head">` +
      `<h2 class="content-block-title"><span class="star-mark">★</span> Tự chấm các ý lõi bắt buộc</h2>` +
      `<span class="meta-pill is-muted" id="checklist-progress-pill">${checkedCount}/${coreSections.length} ý ★ đã đủ</span>` +
      `</div>` +
      `<div class="checklist-list">${checklistHtml}</div>` +
      `<div class="rate-actions no-print">` +
      `<button type="button" class="btn btn-primary" data-rate-status="mastered">Đánh dấu Đã thuộc</button>` +
      `<button type="button" class="btn btn-secondary" data-rate-status="studying">Đánh dấu Đang ôn</button>` +
      `<button type="button" class="btn btn-danger-outline" data-rate-status="confused">Đánh dấu Hay nhầm</button>` +
      `</div>` +
      `</section>`;
  }

  // =========================================================================
  // VIEW 4: 16-DAY SCHEDULE
  // =========================================================================
  function renderSchedule() {
    const { daysDone } = getStats();
    const pct = Math.round((daysDone / DATA.schedule.length) * 100);

    const daysHtml = DATA.schedule
      .map((d) => {
        const done = Boolean(state.scheduleDone[String(d.day)]);
        const cls = ["day-card"];
        if (d.isMockExam) cls.push("is-mock-exam");
        else if (d.isFinalSprint) cls.push("is-final-sprint");
        else if (d.isSpacedReview) cls.push("is-spaced-review");
        if (done) cls.push("is-done");

        const tags = [];
        if (d.isMockExam) tags.push('<span class="day-tag is-mock">Thi thử viết tay</span>');
        else if (d.isFinalSprint) tags.push('<span class="day-tag is-sprint">Nước rút</span>');
        else if (d.isSpacedReview) tags.push('<span class="day-tag">Ôn ngắt quãng</span>');

        const qChips = d.questionIds
          .map(
            (id) =>
              `<button type="button" class="q-pill" data-goto-q="${id}"><span class="status-dot" data-status="${getStatus(id)}"></span><span>Câu ${id}</span></button>`
          )
          .join("");

        const mockBtn = d.isMockExam
          ? `<button type="button" class="btn btn-primary btn-sm" data-goto-view="recall">Vào chế độ thi thử</button>`
          : "";

        return (
          `<article class="${cls.join(" ")}">` +
          `<label class="day-check-label" aria-label="Đánh dấu hoàn thành ${escapeHtml(d.label)}">` +
          `<input type="checkbox" data-schedule-day="${d.day}"${done ? " checked" : ""}>` +
          `</label>` +
          `<div class="day-body">` +
          `<div class="day-head"><span class="day-num">${escapeHtml(d.label)}</span>${tags.join("")}</div>` +
          `<div class="day-content">${d.contentHtml}</div>` +
          `<div class="day-check-task"><strong>15 phút cuối:</strong> ${d.checkHtml}</div>` +
          `${qChips || mockBtn ? `<div class="day-actions no-print">${qChips}${mockBtn}</div>` : ""}` +
          `</div>` +
          `</article>`
        );
      })
      .join("");

    dom.mainContent.innerHTML =
      `<div class="schedule-header">` +
      `<h1>Lịch ôn lặp lại ngắt quãng (16 ngày · 1 giờ/ngày)</h1>` +
      `<p>Bấm vào từng mã câu để mở ngay dàn ý; nhóm ngày cuối (Ngày 12–16) được làm nổi bật để luyện viết thử đề đóng.</p>` +
      `</div>` +
      `<section class="card schedule-summary-card">` +
      `<div class="schedule-summary-row">` +
      `<span id="schedule-summary-label">${daysDone}/16 ngày đã hoàn thành</span>` +
      `<span id="schedule-summary-pct">${pct}%</span>` +
      `</div>` +
      `<div class="progress-track"><div id="schedule-progress-fill" class="progress-fill${pct === 100 ? " is-mastered" : ""}" style="width:${pct}%"></div></div>` +
      `</section>` +
      `<div class="schedule-list">${daysHtml}</div>`;
  }

  // Navigation & Routing
  function parseHash(hashStr) {
    const clean = String(hashStr || "").replace(/^#/, "").trim();
    if (!clean || clean === "dashboard") return { view: "dashboard" };
    if (clean === "schedule") return { view: "schedule" };
    if (clean === "recall") return { view: "recall", qid: ui.recallQuestionId || state.lastQuestionId || 1 };
    const qMatch = clean.match(/^q-(\d+)$/);
    if (qMatch) {
      const id = Number(qMatch[1]);
      if (QUESTIONS_MAP[id]) return { view: "question", qid: id };
    }
    const rMatch = clean.match(/^recall-(\d+)$/);
    if (rMatch) {
      const id = Number(rMatch[1]);
      if (QUESTIONS_MAP[id]) return { view: "recall", qid: id };
    }
    return { view: "dashboard" };
  }

  function navigateTo(hash, { scrollTop = true } = {}) {
    if (window.location.hash !== hash) {
      window.location.hash = hash;
      return;
    }
    handleRoute(scrollTop);
  }

  function handleRoute(scrollTop = true) {
    const route = parseHash(window.location.hash);
    if (route.view !== "recall") {
      stopTimer();
      ui.compareAutoCollapsed = false;
    }

    const prevView = ui.view;
    const prevQ = ui.questionId;
    ui.view = route.view;

    if (route.view === "question") {
      ui.questionId = route.qid;
      state.lastQuestionId = route.qid;
      if (prevView !== "question" || prevQ !== route.qid) {
        ui.revealedSections.clear();
        ui.collapsedSections.clear();
      }
      saveState();
    } else if (route.view === "recall") {
      if (route.qid !== ui.recallQuestionId) {
        ui.recallComparing = false;
        ui.compareAutoCollapsed = false;
        ui.recallMobileTab = "draft";
        resetTimerState();
      }
      ui.recallQuestionId = route.qid;
    }

    setDrawerOpen(false);
    syncSidebarCollapsedState();
    renderCurrentView();
    updateNavHighlight();
    updateGlobalProgressWidgets();
    renderSidebar();

    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function renderCurrentView() {
    if (ui.view === "dashboard") renderDashboard();
    else if (ui.view === "question") renderQuestion(ui.questionId);
    else if (ui.view === "recall") renderRecall();
    else if (ui.view === "schedule") renderSchedule();
  }

  function pickRandomQuestion(excludeId) {
    const pool = STUDY_ORDER.filter((id) => id !== excludeId);
    // Slight preference for non-mastered questions when available
    const notMastered = pool.filter((id) => getStatus(id) !== "mastered");
    const finalPool = notMastered.length > 0 ? notMastered : pool;
    const idx = Math.floor(Math.random() * finalPool.length);
    return finalPool[idx];
  }

  // Export / Import JSON
  function buildExportPayload() {
    return JSON.stringify(
      {
        app: "ktct-mln-20-cau",
        exportedAt: new Date().toISOString(),
        data: state,
      },
      null,
      2
    );
  }

  function importJsonString(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      showToast("File hoặc chuỗi JSON không hợp lệ.", true);
      return false;
    }
    const payload = parsed && parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
    if (!payload || typeof payload !== "object" || (!payload.statuses && !payload.scheduleDone && !payload.drafts)) {
      showToast("JSON không đúng định dạng tiến độ KTCT.", true);
      return false;
    }
    state = sanitizeState(payload);
    ui.compareAutoCollapsed = false;
    applyTheme(state.theme);
    saveState();
    syncSidebarCollapsedState();
    resetTimerState();
    updateGlobalProgressWidgets();
    renderSidebar();
    renderCurrentView();
    updateNavHighlight();
    showToast("Đã nhập tiến độ thành công!");
    return true;
  }

  // Event Binding
  dom.btnOpenDrawer.addEventListener("click", () => setDrawerOpen(true));
  dom.btnCloseDrawer.addEventListener("click", () => setDrawerOpen(false));
  dom.drawerBackdrop.addEventListener("click", () => setDrawerOpen(false));

  if (dom.btnToggleSidebar) {
    dom.btnToggleSidebar.addEventListener("click", () => {
      if (ui.compareAutoCollapsed) {
        ui.compareAutoCollapsed = false;
        state.prefs.sidebarCollapsed = false;
      } else {
        state.prefs.sidebarCollapsed = !state.prefs.sidebarCollapsed;
      }
      saveState();
      syncSidebarCollapsedState();
    });
  }

  dom.btnThemeToggle.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
    showToast(state.theme === "dark" ? "Đã chuyển sang nền tối" : "Đã chuyển sang nền sáng");
  });

  dom.btnOpenSettings.addEventListener("click", openSettingsModal);
  dom.btnCloseSettings.addEventListener("click", closeSettingsModal);
  dom.settingsModal.addEventListener("click", (e) => {
    if (e.target === dom.settingsModal) closeSettingsModal();
  });

  // Theme buttons in modal
  dom.settingsModal.addEventListener("click", (e) => {
    const themeBtn = e.target.closest("[data-set-theme]");
    if (themeBtn) {
      applyTheme(themeBtn.dataset.setTheme);
      return;
    }
    if (e.target.closest("#btn-reset-request")) {
      dom.resetConfirmArea.innerHTML =
        '<div class="reset-inline-confirm">' +
        '<button type="button" id="btn-reset-confirm" class="btn btn-danger-solid">Xác nhận xóa hết</button>' +
        '<button type="button" id="btn-reset-cancel" class="btn btn-secondary">Hủy</button>' +
        '</div>';
      return;
    }
    if (e.target.closest("#btn-reset-cancel")) {
      renderResetButton();
      return;
    }
    if (e.target.closest("#btn-reset-confirm")) {
      const keepTheme = state.theme;
      state = createDefaultState();
      state.theme = keepTheme;
      saveState();
      ui.recallComparing = false;
      ui.compareAutoCollapsed = false;
      syncSidebarCollapsedState();
      resetTimerState();
      updateGlobalProgressWidgets();
      renderSidebar();
      renderCurrentView();
      renderResetButton();
      showToast("Đã xóa toàn bộ tiến độ.");
    }
  });

  // Export JSON
  dom.btnExportJson.addEventListener("click", () => {
    const jsonStr = buildExportPayload();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `ktct-tien-do-${dateStamp}.json`;
    const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Đã xuất file ${filename}`);
  });

  dom.btnImportJson.addEventListener("click", () => {
    dom.inputImportFile.value = "";
    dom.inputImportFile.click();
  });

  dom.inputImportFile.addEventListener("change", () => {
    const file = dom.inputImportFile.files && dom.inputImportFile.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (importJsonString(String(reader.result || ""))) {
        closeSettingsModal();
      }
    };
    reader.onerror = () => showToast("Không đọc được file JSON đã chọn.", true);
    reader.readAsText(file, "utf-8");
  });

  dom.btnCopyJson.addEventListener("click", async () => {
    const jsonStr = buildExportPayload();
    dom.textareaJsonSync.value = jsonStr;
    try {
      await navigator.clipboard.writeText(jsonStr);
      showToast("Đã sao chép chuỗi JSON vào khay nhớ tạm.");
    } catch (e) {
      dom.textareaJsonSync.focus();
      dom.textareaJsonSync.select();
      showToast("Đã tạo chuỗi JSON — hãy chọn Sao chép thủ công.");
    }
  });

  dom.btnApplyJson.addEventListener("click", () => {
    const text = dom.textareaJsonSync.value.trim();
    if (!text) {
      showToast("Hãy dán chuỗi JSON vào ô trước khi áp dụng.", true);
      return;
    }
    if (importJsonString(text)) {
      closeSettingsModal();
    }
  });

  dom.btnPrintPage.addEventListener("click", () => {
    closeSettingsModal();
    setTimeout(() => window.print(), 120);
  });

  // Mobile Bottom Nav: tapping "20 Câu" while already viewing a question opens the drawer
  dom.bottomNavQuestions.addEventListener("click", (e) => {
    if (ui.view === "question" && window.innerWidth < 768) {
      e.preventDefault();
      setDrawerOpen(true);
    }
  });

  // Sidebar search & filters
  dom.searchInput.addEventListener("input", () => {
    ui.searchQuery = dom.searchInput.value;
    renderSidebar();
  });

  dom.btnClearSearch.addEventListener("click", () => {
    ui.searchQuery = "";
    dom.searchInput.value = "";
    dom.searchInput.focus();
    renderSidebar();
  });

  dom.roundFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-round-filter]");
    if (!btn) return;
    ui.roundFilter = btn.dataset.roundFilter;
    dom.roundFilters.querySelectorAll(".pill-btn").forEach((b) => {
      b.classList.toggle("is-active", b === btn);
    });
    renderSidebar();
  });

  dom.statusFilter.addEventListener("change", () => {
    ui.statusFilter = dom.statusFilter.value;
    renderSidebar();
  });

  dom.sidebarList.addEventListener("click", (e) => {
    if (e.target.closest("#btn-reset-filters")) {
      ui.searchQuery = "";
      ui.roundFilter = "all";
      ui.statusFilter = "all";
      dom.searchInput.value = "";
      dom.statusFilter.value = "all";
      dom.roundFilters.querySelectorAll(".pill-btn").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.roundFilter === "all");
      });
      renderSidebar();
      return;
    }
    const qBtn = e.target.closest("[data-goto-q]");
    if (qBtn) {
      navigateTo(`#q-${qBtn.dataset.gotoQ}`);
    }
  });

  // Global delegated clicks inside main content
  dom.mainContent.addEventListener("click", (e) => {
    const gotoQ = e.target.closest("[data-goto-q]");
    if (gotoQ) {
      navigateTo(`#q-${gotoQ.dataset.gotoQ}`);
      return;
    }

    const gotoView = e.target.closest("[data-goto-view]");
    if (gotoView) {
      navigateTo(`#${gotoView.dataset.gotoView}`);
      return;
    }

    const gotoRecall = e.target.closest("[data-goto-recall]");
    if (gotoRecall) {
      const id = Number(gotoRecall.dataset.gotoRecall);
      ui.recallQuestionId = id;
      ui.recallComparing = false;
      ui.recallMobileTab = "draft";
      resetTimerState();
      navigateTo(`#recall-${id}`);
      return;
    }

    // Question status selector
    const statusBtn = e.target.closest("[data-set-status]");
    if (statusBtn && ui.view === "question") {
      const st = statusBtn.dataset.setStatus;
      setStatus(ui.questionId, st);
      dom.mainContent.querySelectorAll(".status-btn").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.setStatus === st);
      });
      return;
    }

    // Study toggles (Core-only / Blur-recall)
    const toggleBtn = e.target.closest("[data-toggle]");
    if (toggleBtn && ui.view === "question") {
      const kind = toggleBtn.dataset.toggle;
      if (kind === "core") {
        state.prefs.coreOnly = !state.prefs.coreOnly;
        saveState();
      } else if (kind === "blur") {
        ui.blurRecall = !ui.blurRecall;
        if (ui.blurRecall) {
          ui.revealedSections.clear();
          ui.collapsedSections.clear();
        }
      }
      renderQuestion(ui.questionId);
      return;
    }

    if (e.target.closest("#btn-reveal-all")) {
      const q = QUESTIONS_MAP[ui.questionId];
      if (!q) return;
      q.outline.forEach((s) => ui.revealedSections.add(s.id));
      ui.revealedSections.add(`exp-${q.id}`);
      ui.revealedSections.add(`mne-${q.id}`);
      ui.revealedSections.add(`pit-${q.id}`);
      ui.revealedSections.add(`exact-${q.id}`);
      renderQuestion(ui.questionId);
      return;
    }

    if (e.target.closest("#btn-hide-all")) {
      ui.revealedSections.clear();
      renderQuestion(ui.questionId);
      return;
    }

    if (e.target.closest("#btn-collapse-all")) {
      const q = QUESTIONS_MAP[ui.questionId];
      if (!q) return;
      q.outline.forEach((s) => ui.collapsedSections.add(s.id));
      renderQuestion(ui.questionId);
      return;
    }

    if (e.target.closest("#btn-expand-all")) {
      ui.collapsedSections.clear();
      renderQuestion(ui.questionId);
      return;
    }

    // Reveal blurred section
    const revealEl = e.target.closest("[data-reveal-section]");
    if (revealEl) {
      const secId = revealEl.dataset.revealSection;
      ui.revealedSections.add(secId);
      const container = revealEl.closest("[data-sec-id]");
      if (container) container.setAttribute("data-revealed", "true");
      return;
    }

    // Exact answer quick jump
    if (e.target.closest("[data-scroll-exact]") && ui.view === "question") {
      const secId = `exact-${ui.questionId}`;
      ui.collapsedSections.delete(secId);
      const secEl = document.getElementById("exact-answer-section");
      if (secEl) {
        secEl.classList.remove("is-collapsed");
        const hdr = secEl.querySelector("[data-toggle-exact]");
        if (hdr) hdr.setAttribute("aria-expanded", "true");
        secEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }

    // Exact answer accordion toggle
    const exactToggle = e.target.closest("[data-toggle-exact]");
    if (exactToggle && ui.view === "question") {
      const secId = exactToggle.dataset.toggleExact;
      const card = exactToggle.closest(".block-exact-answer");
      if (ui.blurRecall && !ui.revealedSections.has(secId)) {
        ui.revealedSections.add(secId);
        if (card) card.setAttribute("data-revealed", "true");
        return;
      }
      if (ui.collapsedSections.has(secId)) {
        ui.collapsedSections.delete(secId);
        if (card) card.classList.remove("is-collapsed");
        exactToggle.setAttribute("aria-expanded", "true");
      } else {
        ui.collapsedSections.add(secId);
        if (card) card.classList.add("is-collapsed");
        exactToggle.setAttribute("aria-expanded", "false");
      }
      return;
    }

    // Exact answer source tab switch (in-place update prevents scroll jump)
    const exactSrcBtn = e.target.closest("[data-exact-source]");
    if (exactSrcBtn) {
      const nextSrc = exactSrcBtn.dataset.exactSource;
      if (nextSrc !== "clb" && nextSrc !== "hienthu") return;
      state.prefs.exactSource = nextSrc;
      saveState();
      if (ui.view === "question") {
        const q = QUESTIONS_MAP[ui.questionId];
        const secEl = document.getElementById("exact-answer-section");
        if (q && secEl) {
          const prevY = window.scrollY;
          secEl.outerHTML = renderExactAnswerBlock(q);
          window.scrollTo({ top: prevY, behavior: "auto" });
        }
      } else if (ui.view === "recall") {
        const q = QUESTIONS_MAP[ui.recallQuestionId];
        const wrap = document.getElementById("recall-exact-wrap");
        if (q && wrap) {
          const prevY = window.scrollY;
          wrap.innerHTML = renderExactAnswerInnerHtml(q);
          window.scrollTo({ top: prevY, behavior: "auto" });
        }
      }
      return;
    }

    // Exact answer copy button
    const copyExactBtn = e.target.closest("[data-copy-exact]");
    if (copyExactBtn) {
      const scope = copyExactBtn.closest(".block-exact-answer, .recall-exact-wrap, .compare-pane");
      const proseEl = scope ? scope.querySelector(".exact-prose") : null;
      if (!proseEl) return;
      const text = (proseEl.innerText || proseEl.textContent || "").trim();
      copyTextToClipboard(text).then((ok) => {
        showToast(
          ok
            ? "Đã sao chép câu trả lời chính xác!"
            : "Không thể tự động sao chép trên trình duyệt này.",
          !ok
        );
      });
      return;
    }

    // Recall right-pane tab switch (Dàn ý chuẩn vs Câu trả lời chính xác)
    const recallAnswerTabBtn = e.target.closest("[data-recall-answer-tab]");
    if (recallAnswerTabBtn && ui.view === "recall") {
      const nextTab = recallAnswerTabBtn.dataset.recallAnswerTab === "exact" ? "exact" : "outline";
      if (ui.recallAnswerTab !== nextTab) {
        const prevY = window.scrollY;
        ui.recallAnswerTab = nextTab;
        renderRecall();
        window.scrollTo({ top: prevY, behavior: "auto" });
      }
      return;
    }

    // Accordion toggle inside Question Detail
    const secHeader = e.target.closest("[data-toggle-section]");
    if (secHeader && ui.view === "question") {
      const secId = secHeader.dataset.toggleSection;
      const card = secHeader.closest(".outline-card");
      if (ui.blurRecall && !ui.revealedSections.has(secId)) {
        ui.revealedSections.add(secId);
        if (card) card.setAttribute("data-revealed", "true");
        return;
      }
      if (ui.collapsedSections.has(secId)) {
        ui.collapsedSections.delete(secId);
        if (card) card.classList.remove("is-collapsed");
        secHeader.setAttribute("aria-expanded", "true");
      } else {
        ui.collapsedSections.add(secId);
        if (card) card.classList.add("is-collapsed");
        secHeader.setAttribute("aria-expanded", "false");
      }
      return;
    }

    // Recall controls
    if (e.target.closest("#btn-random-question") || e.target.closest("#btn-compare-random")) {
      const nextId = pickRandomQuestion(ui.recallQuestionId);
      ui.recallQuestionId = nextId;
      ui.recallComparing = false;
      ui.compareAutoCollapsed = false;
      ui.recallMobileTab = "draft";
      syncSidebarCollapsedState();
      resetTimerState();
      navigateTo(`#recall-${nextId}`);
      showToast(`Đã bốc ngẫu nhiên Câu ${nextId}`);
      return;
    }

    const timerModeBtn = e.target.closest("[data-timer-mode]");
    if (timerModeBtn) {
      const mode = timerModeBtn.dataset.timerMode;
      if (mode === "countdown-15") {
        state.prefs.timerMode = "countdown";
        state.prefs.countdownMinutes = 15;
      } else if (mode === "countdown-20") {
        state.prefs.timerMode = "countdown";
        state.prefs.countdownMinutes = 20;
      } else {
        state.prefs.timerMode = "countup";
      }
      saveState();
      resetTimerState();
      renderRecall();
      return;
    }

    if (e.target.closest("#btn-timer-toggle")) {
      toggleTimer();
      return;
    }

    if (e.target.closest("#btn-timer-reset")) {
      resetTimerState();
      updateTimerDisplayOnly();
      return;
    }

    if (e.target.closest("#btn-clear-draft")) {
      delete state.drafts[String(ui.recallQuestionId)];
      saveState();
      const ta = document.getElementById("recall-draft-input");
      if (ta) ta.value = "";
      const wc = document.getElementById("draft-word-count");
      if (wc) wc.textContent = "0 từ · Tự động lưu";
      showToast("Đã xóa bản nháp của câu này.");
      return;
    }

    if (e.target.closest("#btn-compare-answer")) {
      stopTimer();
      ui.recallComparing = true;
      ui.recallMobileTab = "answer";
      if (isCompactLandscape()) {
        ui.compareAutoCollapsed = true;
        syncSidebarCollapsedState();
      }
      renderRecall();
      updateNavHighlight();
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    if (e.target.closest("#btn-back-to-write")) {
      ui.recallComparing = false;
      ui.compareAutoCollapsed = false;
      syncSidebarCollapsedState();
      renderRecall();
      updateNavHighlight();
      return;
    }

    const tabBtn = e.target.closest("[data-compare-tab]");
    if (tabBtn) {
      ui.recallMobileTab = tabBtn.dataset.compareTab;
      renderRecall();
      return;
    }

    const rateBtn = e.target.closest("[data-rate-status]");
    if (rateBtn && ui.view === "recall") {
      setStatus(ui.recallQuestionId, rateBtn.dataset.rateStatus);
      renderRecall();
      return;
    }
  });

  // Delegated input & change events inside main content
  dom.mainContent.addEventListener("input", (e) => {
    if (e.target.id === "recall-draft-input") {
      const val = e.target.value;
      const key = String(ui.recallQuestionId);
      if (val) state.drafts[key] = val;
      else delete state.drafts[key];
      saveState();
      const wc = document.getElementById("draft-word-count");
      if (wc) wc.textContent = `${countWords(val)} từ · Tự động lưu`;
    }
  });

  dom.mainContent.addEventListener("change", (e) => {
    if (e.target.id === "recall-question-select") {
      const id = Number(e.target.value);
      if (QUESTIONS_MAP[id]) {
        ui.recallQuestionId = id;
        ui.recallComparing = false;
        ui.compareAutoCollapsed = false;
        ui.recallMobileTab = "draft";
        syncSidebarCollapsedState();
        resetTimerState();
        navigateTo(`#recall-${id}`);
      }
      return;
    }

    if (e.target.dataset.recallCheck) {
      const secId = e.target.dataset.recallCheck;
      const key = String(ui.recallQuestionId);
      if (!state.recallChecks[key]) state.recallChecks[key] = {};
      if (e.target.checked) state.recallChecks[key][secId] = true;
      else delete state.recallChecks[key][secId];
      if (Object.keys(state.recallChecks[key]).length === 0) {
        delete state.recallChecks[key];
      }
      saveState();
      const item = e.target.closest(".checklist-item");
      if (item) item.classList.toggle("is-checked", e.target.checked);
      const q = QUESTIONS_MAP[ui.recallQuestionId];
      const coreSecs = q.outline.filter((s) => s.isCore);
      const doneCnt = coreSecs.filter(
        (s) => state.recallChecks[key] && state.recallChecks[key][s.id]
      ).length;
      const pill = document.getElementById("checklist-progress-pill");
      if (pill) pill.textContent = `${doneCnt}/${coreSecs.length} ý ★ đã đủ`;
      return;
    }

    if (e.target.dataset.scheduleDay) {
      const dayKey = String(e.target.dataset.scheduleDay);
      if (e.target.checked) state.scheduleDone[dayKey] = true;
      else delete state.scheduleDone[dayKey];
      saveState();
      const card = e.target.closest(".day-card");
      if (card) card.classList.toggle("is-done", e.target.checked);
      const { daysDone } = getStats();
      const pct = Math.round((daysDone / DATA.schedule.length) * 100);
      const lbl = document.getElementById("schedule-summary-label");
      const pctEl = document.getElementById("schedule-summary-pct");
      const fill = document.getElementById("schedule-progress-fill");
      if (lbl) lbl.textContent = `${daysDone}/16 ngày đã hoàn thành`;
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (fill) {
        fill.style.width = `${pct}%`;
        fill.classList.toggle("is-mastered", pct === 100);
      }
      updateGlobalProgressWidgets();
      showToast(e.target.checked ? `Đã hoàn thành Ngày ${dayKey}` : `Bỏ tick Ngày ${dayKey}`);
    }
  });

  // Keyboard activation for reveal-placeholder divs
  dom.mainContent.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-reveal-section]")) {
      e.preventDefault();
      e.target.click();
    }
  });

  // Global keyboard shortcuts (ArrowLeft / ArrowRight on Question Detail, Escape for modal/drawer)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!dom.settingsModal.hidden) closeSettingsModal();
      else if (ui.drawerOpen) setDrawerOpen(false);
      return;
    }

    if (!dom.settingsModal.hidden) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (ui.view !== "question") return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;

    const pos = STUDY_ORDER.indexOf(ui.questionId);
    if (e.key === "ArrowRight" && pos < STUDY_ORDER.length - 1) {
      e.preventDefault();
      navigateTo(`#q-${STUDY_ORDER[pos + 1]}`);
    } else if (e.key === "ArrowLeft" && pos > 0) {
      e.preventDefault();
      navigateTo(`#q-${STUDY_ORDER[pos - 1]}`);
    }
  });

  window.addEventListener("hashchange", () => handleRoute(true));
  window.addEventListener("resize", () => {
    if (ui.compareAutoCollapsed && !isCompactLandscape()) {
      ui.compareAutoCollapsed = false;
      syncSidebarCollapsedState();
    }
  });

  // Initial boot
  applyTheme(state.theme);
  syncSidebarCollapsedState();
  if (!window.location.hash) {
    window.location.hash = "#dashboard";
  }
  handleRoute(true);
})();
