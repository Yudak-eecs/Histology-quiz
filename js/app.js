(function () {
  'use strict';

  const Grading = window.HistologyGrading;
  const Storage = window.HistologyStorage;
  const { SlideViewer } = window.HistologyViewer;
  const { MaskEditor } = window.HistologyEditor;

  const state = {
    baseData: null,
    mergedData: null,
    view: 'home', // 'home' | 'practice' | 'exam' | 'exam-result' | 'wrongbook' | 'editor'
    practice: null,
    exam: null,
    editor: null,
    reviewViewer: null,
    selectedReviewIndex: 0,
  };

  // ---- Data Loading & Merging ----
  async function loadQuizData() {
    if (window.HISTOLOGY_DATA && Array.isArray(window.HISTOLOGY_DATA.systems)) {
      state.baseData = window.HISTOLOGY_DATA;
    } else {
      const resp = await fetch('data/quiz-data.json');
      if (!resp.ok) throw new Error('無法載入題庫 data/quiz-data.json');
      state.baseData = await resp.json();
    }
    rebuildMergedData();
  }

  function rebuildMergedData() {
    const clone = JSON.parse(JSON.stringify(state.baseData));
    const overrides = Storage.getOverrides();
    for (const sys of clone.systems) {
      for (const slide of sys.slides) {
        const ov = overrides[slide.id];
        if (ov && typeof ov === 'object') {
          if (ov.organ !== undefined) slide.organ = ov.organ;
          if (ov.organSynonyms !== undefined) slide.organSynonyms = ov.organSynonyms;
          if (ov.included !== undefined) slide.included = ov.included;
          if (Array.isArray(ov.masks)) slide.masks = ov.masks;
        }
      }
    }
    state.mergedData = clone;
  }

  function findSlideById(slideId) {
    for (const sys of state.mergedData.systems) {
      for (const sl of sys.slides) {
        if (sl.id === slideId) return { system: sys, slide: sl };
      }
    }
    return null;
  }

  // ---- Question Pool Builder ----
  function buildQuestionPool(options) {
    const {
      systemIds,
      questionType = 'all', // 'all' | 'structure' | 'organ'
      onlyWrongbook = false,
      shuffle = true,
      dedupePerSlide = true,
    } = options;

    const selectedSet = new Set(systemIds || state.mergedData.systems.map((s) => s.id));
    const wrongbook = Storage.getWrongbook();
    const questions = [];

    for (const sys of state.mergedData.systems) {
      if (!selectedSet.has(sys.id)) continue;
      for (const slide of sys.slides) {
        if (slide.included === false) continue;

        // 1. Structure questions
        if (questionType === 'all' || questionType === 'structure') {
          const labelMasks = (slide.masks || []).filter(
            (m) => m.type === 'label' && m.answer && m.answer.trim().length > 0
          );

          if (dedupePerSlide && !onlyWrongbook) {
            const byAnswer = new Map();
            for (const m of labelMasks) {
              const norm = Grading.normalizeForComparison(m.answer);
              if (!byAnswer.has(norm)) byAnswer.set(norm, []);
              byAnswer.get(norm).push(m);
            }
            for (const group of byAnswer.values()) {
              const chosen = shuffle ? group[Math.floor(Math.random() * group.length)] : group[0];
              questions.push(makeStructureQuestion(sys, slide, chosen));
            }
          } else {
            for (const m of labelMasks) {
              const q = makeStructureQuestion(sys, slide, m);
              if (!onlyWrongbook || wrongbook[q.key]) {
                questions.push(q);
              }
            }
          }
        }

        // 2. Organ question
        if ((questionType === 'all' || questionType === 'organ') && slide.organ && slide.organ.trim()) {
          const q = makeOrganQuestion(sys, slide);
          if (!onlyWrongbook || wrongbook[q.key]) {
            questions.push(q);
          }
        }
      }
    }

    if (onlyWrongbook) {
      // Also ensure deduped wrongbook items match exact keys
      const wbKeys = new Set(Object.keys(wrongbook));
      const filtered = questions.filter((q) => wbKeys.has(q.key));
      return shuffle ? shuffleArray(filtered) : filtered;
    }

    return shuffle ? shuffleArray(questions) : questions;
  }

  function makeStructureQuestion(sys, slide, mask) {
    return {
      key: `${slide.id}::mask::${mask.id}`,
      questionType: 'structure',
      systemId: sys.id,
      systemName: `${sys.zhName}`,
      slideId: slide.id,
      pageNumber: slide.pageNumber,
      maskId: mask.id,
      maskNumber: mask.number,
      prompt: `請問圖中編號 #${mask.number} 所標示的組織構造名稱為何？（請輸入英文）`,
      answer: mask.answer,
      synonyms: mask.synonyms || [],
    };
  }

  function makeOrganQuestion(sys, slide) {
    return {
      key: `${slide.id}::organ`,
      questionType: 'organ',
      systemId: sys.id,
      systemName: `${sys.zhName}`,
      slideId: slide.id,
      pageNumber: slide.pageNumber,
      maskId: null,
      maskNumber: null,
      prompt: '請問此組織切片取自哪一個器官？（請輸入英文）',
      answer: slide.organ,
      synonyms: slide.organSynonyms || [],
    };
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderDiffHtml(diffOps) {
    if (!diffOps || !diffOps.length) return '<span class="muted">(未作答)</span>';
    return diffOps
      .map((op) => {
        const txt = escapeHtml(op.text);
        if (op.type === 'equal') return `<span class="diff-eq">${txt}</span>`;
        if (op.type === 'insert') return `<span class="diff-ins" title="多餘或拼錯字元">${txt}</span>`;
        return `<span class="diff-del" title="缺少字元">${txt}</span>`;
      })
      .join('');
  }

  // ---- Navigation ----
  function stopExamTimer() {
    if (state.exam && state.exam.timerId) {
      clearInterval(state.exam.timerId);
      state.exam.timerId = null;
    }
  }

  function setView(viewName) {
    if (state.view === 'exam' && viewName !== 'exam') {
      stopExamTimer();
    }
    state.view = viewName;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const target = btn.dataset.nav;
      const active = target === viewName || (viewName === 'exam-result' && target === 'exam');
      btn.classList.toggle('is-active', active);
    });
    updateNavBadges();
    renderCurrentView();
    if (window.refreshLucideIcons) window.refreshLucideIcons();
  }

  function updateNavBadges() {
    const wbCount = Object.keys(Storage.getWrongbook()).length;
    const badge = document.getElementById('nav-wrongbook-count');
    if (badge) {
      badge.textContent = wbCount > 0 ? String(wbCount) : '';
      badge.style.display = wbCount > 0 ? 'inline-flex' : 'none';
    }
  }

  function renderCurrentView() {
    const main = document.getElementById('app-main');
    if (state.view === 'home') renderHome(main);
    else if (state.view === 'practice') renderPractice(main);
    else if (state.view === 'exam') renderExam(main);
    else if (state.view === 'exam-result') renderExamResult(main);
    else if (state.view === 'wrongbook') renderWrongbook(main);
    else if (state.view === 'editor') renderEditor(main);
  }

  // ---- VIEW: HOME ----
  function renderHome(container) {
    const systems = state.mergedData.systems;
    const allStruct = buildQuestionPool({ questionType: 'structure', shuffle: false });
    const allOrgan = buildQuestionPool({ questionType: 'organ', shuffle: false });
    const totalSlides = systems.reduce((acc, s) => acc + s.slides.filter((sl) => sl.included !== false).length, 0);
    const stats = Storage.getStats();
    const wbCount = Object.keys(Storage.getWrongbook()).length;
    const accPct = stats.totalAnswered > 0 ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100) : 0;
    const exams = Storage.getExamHistory();

    const systemCheckboxes = (prefix) =>
      systems
        .map((s) => {
          const slideCnt = s.slides.filter((sl) => sl.included !== false).length;
          const qCnt = buildQuestionPool({ systemIds: [s.id], questionType: 'all', shuffle: false }).length;
          const sysStat = (stats.bySystem && stats.bySystem[s.id]) || { answered: 0, correct: 0 };
          const sysPct = sysStat.answered > 0 ? Math.round((sysStat.correct / sysStat.answered) * 100) : 0;
          return `
            <label class="sys-check-item">
              <input type="checkbox" name="${prefix}-sys" value="${s.id}" checked>
              <span class="sys-check-title">${escapeHtml(s.zhName)}</span>
              <span class="sys-check-sub">${escapeHtml(s.name)}・${slideCnt} 張玻片 / ${qCnt} 題</span>
              <div class="sys-mastery-row">
                <div class="sys-mastery-bar"><div class="sys-mastery-fill" style="width:${sysPct}%"></div></div>
                <span class="sys-mastery-pct">${sysStat.answered > 0 ? `${sysPct}% (${sysStat.correct}/${sysStat.answered})` : '尚未作答'}</span>
              </div>
            </label>
          `;
        })
        .join('');

    container.innerHTML = `
      <div class="home-wrap">
        <section class="hero-card">
          <div class="hero-text">
            <span class="eyebrow">HISTOLOGY PRACTICAL EXAM SIMULATOR</span>
            <h1>組織學實驗測驗與模擬跑台系統</h1>
            <p>全頁實心編號遮蔽、純英文填空拼寫、自動同義詞與單複數比對、內建遮罩編輯器，完全比照實考情境。</p>
          </div>
          <div class="hero-metrics">
            <div class="metric-box">
              <span class="metric-val">${totalSlides}</span>
              <span class="metric-lbl">組織玻片</span>
            </div>
            <div class="metric-box">
              <span class="metric-val">${allStruct.length}</span>
              <span class="metric-lbl">構造辨識題</span>
            </div>
            <div class="metric-box">
              <span class="metric-val">${allOrgan.length}</span>
              <span class="metric-lbl">器官辨識題</span>
            </div>
            <div class="metric-box">
              <span class="metric-val">${stats.totalAnswered > 0 ? accPct + '%' : '—'}</span>
              <span class="metric-lbl">累積答對率 (${stats.totalAnswered} 題)</span>
            </div>
          </div>
        </section>

        <section class="quick-strip" aria-label="快速開始">
          <button type="button" class="quick-action-btn" id="btn-quick-prac-10">
            <span class="quick-icon"><i data-lucide="zap"></i></span>
            <span class="quick-text">
              <strong>快速刷 10 題</strong>
              <span>全系統隨機・即時解析</span>
            </span>
          </button>
          <button type="button" class="quick-action-btn" id="btn-quick-exam-20">
            <span class="quick-icon quick-icon-amber"><i data-lucide="timer"></i></span>
            <span class="quick-text">
              <strong>標準跑台 20 題</strong>
              <span>全系統綜合・45 秒/題</span>
            </span>
          </button>
          <button type="button" class="quick-action-btn" id="btn-quick-wrongbook" ${wbCount === 0 ? 'disabled' : ''}>
            <span class="quick-icon quick-icon-red"><i data-lucide="bookmark-x"></i></span>
            <span class="quick-text">
              <strong>立即重練錯題本</strong>
              <span>${wbCount > 0 ? `目前累積 ${wbCount} 題待複習` : '目前沒有錯題'}</span>
            </span>
          </button>
        </section>

        <div class="mode-grid">
          <!-- Free Practice Card -->
          <section class="setup-card">
            <div class="setup-header">
              <h2><i data-lucide="book-open"></i><span>自由練習模式</span></h2>
              <span class="badge badge-teal">不限時・即時解析與揭露原圖</span>
            </div>
            <div class="setup-body">
              <div class="field-group">
                <span class="field-label">選擇練習系統</span>
                <div class="sys-check-list">${systemCheckboxes('prac')}</div>
              </div>
              <div class="setup-row">
                <label class="field">
                  <span>題型篩選</span>
                  <select id="prac-type">
                    <option value="all">全部題型（構造題 + 器官題）</option>
                    <option value="structure">僅構造辨識題（編號 #N）</option>
                    <option value="organ">僅器官辨識題</option>
                  </select>
                </label>
                <label class="field">
                  <span>出題順序</span>
                  <select id="prac-order">
                    <option value="random">隨機抽題</option>
                    <option value="sequential">依簡報頁序</option>
                  </select>
                </label>
              </div>
              <label class="checkbox-row">
                <input type="checkbox" id="prac-wrong-only" ${wbCount === 0 ? 'disabled' : ''}>
                <span>僅練習錯題本（目前累積 ${wbCount} 題）</span>
              </label>
            </div>
            <div class="setup-footer">
              <button type="button" class="btn btn-primary btn-lg" id="btn-start-practice"><i data-lucide="play"></i><span>開始自由練習</span></button>
            </div>
          </section>

          <!-- Mock Practical Exam Card -->
          <section class="setup-card">
            <div class="setup-header">
              <h2><i data-lucide="timer"></i><span>模擬跑台考模式</span></h2>
              <span class="badge badge-amber">每題倒數・考完統一結算檢討</span>
            </div>
            <div class="setup-body">
              <div class="field-group">
                <span class="field-label">選擇考試範圍</span>
                <div class="sys-check-list">${systemCheckboxes('exam')}</div>
              </div>
              <div class="setup-row">
                <label class="field">
                  <span>題型設定</span>
                  <select id="exam-type">
                    <option value="all">綜合實考（構造題 + 器官題）</option>
                    <option value="structure">僅構造辨識題</option>
                    <option value="organ">僅器官辨識題</option>
                  </select>
                </label>
                <label class="field">
                  <span>總題數</span>
                  <select id="exam-count">
                    <option value="10">10 題（快速測驗）</option>
                    <option value="20" selected>20 題（標準跑台）</option>
                    <option value="30">30 題（進階跑台）</option>
                    <option value="50">50 題（大範圍模擬）</option>
                    <option value="9999">全部題目</option>
                  </select>
                </label>
              </div>
              <div class="setup-row">
                <label class="field">
                  <span>每題倒數秒數</span>
                  <select id="exam-seconds">
                    <option value="30">30 秒 / 題（高壓）</option>
                    <option value="45" selected>45 秒 / 題（標準實考）</option>
                    <option value="60">60 秒 / 題（充裕）</option>
                    <option value="90">90 秒 / 題</option>
                    <option value="custom">自訂秒數...</option>
                  </select>
                </label>
                <label class="field" id="exam-custom-sec-wrap" style="display:none;">
                  <span>自訂秒數（10–300）</span>
                  <input type="number" id="exam-custom-sec" min="10" max="300" value="40">
                </label>
              </div>
            </div>
            <div class="setup-footer">
              <button type="button" class="btn btn-amber btn-lg" id="btn-start-exam"><i data-lucide="play"></i><span>開始模擬跑台考</span></button>
            </div>
          </section>
        </div>

        ${
          exams.length > 0
            ? `
              <section class="history-card">
                <h3>最近模擬跑台紀錄</h3>
                <div class="history-table-wrap">
                  <table class="history-table">
                    <thead>
                      <tr>
                        <th>時間</th>
                        <th>範圍</th>
                        <th>每題限時</th>
                        <th>答對 / 總題數</th>
                        <th>得分</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${exams
                        .slice(0, 6)
                        .map(
                          (ex) => `
                            <tr>
                              <td>${new Date(ex.finishedAt).toLocaleString('zh-TW')}</td>
                              <td>${escapeHtml(ex.scopeLabel)}</td>
                              <td>${ex.secondsPerQuestion} 秒</td>
                              <td>${ex.correctCount} / ${ex.totalCount}</td>
                              <td><strong>${ex.score}%</strong></td>
                            </tr>
                          `
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>
              </section>
            `
            : ''
        }
      </div>
    `;

    const secSelect = document.getElementById('exam-seconds');
    const customWrap = document.getElementById('exam-custom-sec-wrap');
    secSelect.addEventListener('change', () => {
      customWrap.style.display = secSelect.value === 'custom' ? 'flex' : 'none';
    });

    document.getElementById('btn-quick-prac-10').addEventListener('click', () => {
      const allIds = systems.map((s) => s.id);
      startPracticeSession({ systemIds: allIds, questionType: 'all', shuffle: true, onlyWrongbook: false, maxCount: 10 });
    });

    document.getElementById('btn-quick-exam-20').addEventListener('click', () => {
      const allIds = systems.map((s) => s.id);
      startExamSession({ systemIds: allIds, questionType: 'all', maxCount: 20, secondsPerQuestion: 45 });
    });

    document.getElementById('btn-quick-wrongbook').addEventListener('click', () => {
      const allIds = systems.map((s) => s.id);
      startPracticeSession({ systemIds: allIds, questionType: 'all', shuffle: true, onlyWrongbook: true });
    });

    document.getElementById('btn-start-practice').addEventListener('click', () => {
      const sysIds = Array.from(document.querySelectorAll('input[name="prac-sys"]:checked')).map((el) => el.value);
      if (!sysIds.length) return alert('請至少勾選一個系統！');
      const qType = document.getElementById('prac-type').value;
      const shuffle = document.getElementById('prac-order').value === 'random';
      const onlyWrong = document.getElementById('prac-wrong-only').checked;
      startPracticeSession({ systemIds: sysIds, questionType: qType, shuffle, onlyWrongbook: onlyWrong });
    });

    document.getElementById('btn-start-exam').addEventListener('click', () => {
      const sysIds = Array.from(document.querySelectorAll('input[name="exam-sys"]:checked')).map((el) => el.value);
      if (!sysIds.length) return alert('請至少勾選一個系統！');
      const qType = document.getElementById('exam-type').value;
      const maxCount = parseInt(document.getElementById('exam-count').value, 10) || 20;
      let sec = secSelect.value === 'custom'
        ? parseInt(document.getElementById('exam-custom-sec').value, 10)
        : parseInt(secSelect.value, 10);
      sec = Math.min(300, Math.max(10, isNaN(sec) ? 45 : sec));
      startExamSession({ systemIds: sysIds, questionType: qType, maxCount, secondsPerQuestion: sec });
    });
  }

  // ---- PRACTICE MODE ----
  function startPracticeSession(options) {
    let pool = buildQuestionPool(options);
    if (!pool.length) {
      alert(options.onlyWrongbook ? '所選範圍內目前沒有錯題！' : '所選範圍內沒有可用題目，請檢查設定。');
      return;
    }
    if (options.maxCount && options.maxCount > 0) {
      pool = pool.slice(0, options.maxCount);
    }
    state.practice = {
      questions: pool,
      index: 0,
      answered: false,
      revealed: false,
      currentResult: null,
      sessionCorrect: 0,
      sessionTotal: 0,
      sessionStreak: 0,
      viewer: null,
    };
    setView('practice');
  }

  function renderPractice(container) {
    const p = state.practice;
    if (!p || !p.questions.length) {
      container.innerHTML = `
        <div class="empty-card">
          <h2>尚未開始自由練習</h2>
          <p class="muted">請回首頁勾選要練習的系統與題型。</p>
          <button type="button" class="btn btn-primary" data-goto="home">返回首頁設定</button>
        </div>
      `;
      container.querySelector('[data-goto="home"]').addEventListener('click', () => setView('home'));
      return;
    }

    const q = p.questions[p.index];
    const found = findSlideById(q.slideId);
    if (!found) return;

    const pracPct = Math.round(((p.index + 1) / p.questions.length) * 100);
    container.innerHTML = `
      <div class="quiz-layout">
        <div class="quiz-viewer-col">
          <div class="quiz-progress-track" aria-hidden="true">
            <div class="quiz-progress-fill" style="width:${pracPct}%"></div>
          </div>
          <div class="quiz-slide-meta">
            <span class="meta-pill">${escapeHtml(q.systemName)}</span>
            <span class="meta-pill meta-pill-type">${q.questionType === 'organ' ? '器官辨識題' : `構造辨識題 #${q.maskNumber}`}</span>
            ${p.sessionStreak >= 2 ? `<span class="meta-pill meta-pill-streak"><i data-lucide="flame"></i><span>連對 ${p.sessionStreak}</span></span>` : ''}
            <span class="meta-progress">第 ${p.index + 1} / ${p.questions.length} 題・本次答對 ${p.sessionCorrect} / ${p.sessionTotal}</span>
          </div>
          <div class="viewer-host" id="practice-viewer-host"></div>
        </div>

        <aside class="quiz-panel-col">
          <div class="question-card">
            <div class="question-stem">${escapeHtml(q.prompt)}</div>
            <form id="practice-form" autocomplete="off">
              <input
                type="text"
                id="practice-input"
                class="answer-input"
                placeholder="請輸入英文答案..."
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
                ${p.answered ? 'disabled' : ''}
                value="${escapeHtml(p.currentResult ? p.currentResult.userInput : '')}"
              >
              <div class="form-btn-row">
                ${
                  !p.answered
                    ? `<button type="submit" class="btn btn-primary btn-block"><i data-lucide="send"></i><span>送出批改 (Enter)</span></button>`
                    : `<button type="button" class="btn btn-primary btn-block" id="btn-practice-next">
                         <i data-lucide="arrow-right"></i><span>${p.index + 1 < p.questions.length ? '下一題 (Enter / Space)' : '完成本次練習'}</span>
                       </button>`
                }
              </div>
            </form>

            ${
              p.answered && p.currentResult
                ? renderPracticeFeedbackHtml(q, p.currentResult, p.revealed)
                : `
                  <div class="practice-sub-actions">
                    <button type="button" class="btn btn-sm btn-ghost" id="btn-practice-skip"><i data-lucide="skip-forward"></i><span>跳過此題</span></button>
                    <button type="button" class="btn btn-sm btn-ghost" id="btn-practice-quit"><i data-lucide="log-out"></i><span>結束返回首頁</span></button>
                  </div>
                `
            }
          </div>
          <div class="kbd-bar" aria-label="快捷鍵說明">
            <span class="kbd-item"><kbd>Enter</kbd> 送出 / 下一題</span>
            <span class="kbd-item"><kbd>R</kbd> 揭露原圖</span>
            <span class="kbd-item"><kbd>F</kbd> 全螢幕</span>
          </div>
        </aside>
      </div>
    `;

    const viewerHost = document.getElementById('practice-viewer-host');
    p.viewer = new SlideViewer(viewerHost);
    p.viewer.renderSlide(found.slide, {
      targetMaskId: q.maskId,
      mode: q.questionType,
      revealed: p.revealed,
    });

    const inputEl = document.getElementById('practice-input');
    if (!p.answered) {
      setTimeout(() => inputEl && inputEl.focus(), 20);
      document.getElementById('practice-form').addEventListener('submit', (e) => {
        e.preventDefault();
        submitPracticeAnswer(inputEl.value);
      });
      document.getElementById('btn-practice-skip').addEventListener('click', () => advancePractice());
      document.getElementById('btn-practice-quit').addEventListener('click', () => setView('home'));
    } else {
      const nextBtn = document.getElementById('btn-practice-next');
      nextBtn.addEventListener('click', () => advancePractice());
      setTimeout(() => nextBtn.focus(), 20);

      const revealBtn = document.getElementById('btn-toggle-reveal');
      if (revealBtn) {
        revealBtn.addEventListener('click', () => {
          p.revealed = !p.revealed;
          p.viewer.setRevealed(p.revealed);
          revealBtn.innerHTML = `<i data-lucide="${p.revealed ? 'eye-off' : 'eye'}"></i><span>${p.revealed ? '恢復遮罩' : '一鍵揭露原圖標註'}</span>`;
          if (window.refreshLucideIcons) window.refreshLucideIcons();
        });
      }

      const overrideRight = document.getElementById('btn-override-correct');
      const overrideWrong = document.getElementById('btn-override-wrong');
      if (overrideRight) {
        overrideRight.addEventListener('click', () => manuallyJudgePractice(true));
      }
      if (overrideWrong) {
        overrideWrong.addEventListener('click', () => manuallyJudgePractice(false));
      }
    }
    if (window.refreshLucideIcons) window.refreshLucideIcons();
  }

  function renderPracticeFeedbackHtml(q, res, revealed) {
    const statusClass = res.isCorrect ? 'feedback-correct' : 'feedback-wrong';
    const statusTitle = res.isCorrect
      ? res.manualOverride
        ? '已手動改判為正確'
        : res.matchType === 'synonym'
          ? '答對！（同義詞命中）'
          : '答對！'
      : res.manualOverride
        ? '已手動改判為錯誤'
        : '答錯了（已自動收入錯題本）';

    const synsText = q.synonyms && q.synonyms.length ? q.synonyms.join(' / ') : '';

    return `
      <div class="feedback-box ${statusClass}">
        <div class="feedback-title">${statusTitle}</div>
        <div class="feedback-row">
          <span class="fb-lbl">標準答案</span>
          <strong class="fb-ans">${escapeHtml(q.answer)}</strong>
        </div>
        ${
          synsText
            ? `<div class="feedback-row">
                 <span class="fb-lbl">可接受同義詞</span>
                 <span class="fb-syns">${escapeHtml(synsText)}</span>
               </div>`
            : ''
        }
        <div class="feedback-row">
          <span class="fb-lbl">字元比對</span>
          <div class="diff-box">${renderDiffHtml(res.diff)}</div>
        </div>
        <div class="feedback-actions">
          <button type="button" class="btn btn-sm btn-secondary" id="btn-toggle-reveal">
            <i data-lucide="${revealed ? 'eye-off' : 'eye'}"></i><span>${revealed ? '恢復遮罩' : '一鍵揭露原圖標註'}</span>
          </button>
          <div class="manual-judge-group">
            <button type="button" class="btn btn-sm ${res.isCorrect ? 'btn-success-active' : 'btn-ghost'}" id="btn-override-correct"><i data-lucide="check"></i><span>改判正確</span></button>
            <button type="button" class="btn btn-sm ${!res.isCorrect ? 'btn-danger-active' : 'btn-ghost'}" id="btn-override-wrong"><i data-lucide="x"></i><span>改判錯誤</span></button>
          </div>
        </div>
      </div>
    `;
  }

  function submitPracticeAnswer(rawInput) {
    const p = state.practice;
    const q = p.questions[p.index];
    const graded = Grading.gradeAnswer(rawInput, q.answer, q.synonyms);
    graded.manualOverride = false;
    p.answered = true;
    p.currentResult = graded;
    p.sessionTotal += 1;
    if (graded.isCorrect) {
      p.sessionCorrect += 1;
      p.sessionStreak += 1;
      Storage.removeWrong(q.key);
    } else {
      p.sessionStreak = 0;
      Storage.recordWrong(q, rawInput);
    }
    Storage.recordAttempt(q.systemId, graded.isCorrect);
    updateNavBadges();
    renderPractice(document.getElementById('app-main'));
  }

  function manuallyJudgePractice(nowCorrect) {
    const p = state.practice;
    if (!p || !p.currentResult) return;
    const q = p.questions[p.index];
    const wasCorrect = p.currentResult.isCorrect;
    if (wasCorrect === nowCorrect) return;

    p.currentResult.isCorrect = nowCorrect;
    p.currentResult.manualOverride = true;
    p.sessionCorrect += nowCorrect ? 1 : -1;
    p.sessionStreak = nowCorrect ? p.sessionStreak + 1 : 0;
    Storage.adjustAttemptResult(q.systemId, wasCorrect, nowCorrect);
    if (nowCorrect) {
      Storage.removeWrong(q.key);
    } else {
      Storage.recordWrong(q, p.currentResult.userInput);
    }
    updateNavBadges();
    renderPractice(document.getElementById('app-main'));
  }

  function advancePractice() {
    const p = state.practice;
    if (p.index + 1 < p.questions.length) {
      p.index += 1;
      p.answered = false;
      p.revealed = false;
      p.currentResult = null;
      renderPractice(document.getElementById('app-main'));
    } else {
      const pct = p.sessionTotal > 0 ? Math.round((p.sessionCorrect / p.sessionTotal) * 100) : 0;
      alert(`本次自由練習完成！答對 ${p.sessionCorrect} / ${p.sessionTotal} 題（${pct}%）`);
      setView('home');
    }
  }

  // ---- MOCK PRACTICAL EXAM MODE ----
  function startExamSession(options) {
    const pool = buildQuestionPool({
      systemIds: options.systemIds,
      questionType: options.questionType,
      shuffle: true,
    });
    if (!pool.length) {
      alert('所選範圍內沒有可用題目！');
      return;
    }
    const questions = pool.slice(0, options.maxCount);
    const scopeNames = state.mergedData.systems
      .filter((s) => options.systemIds.includes(s.id))
      .map((s) => s.zhName)
      .join('、');

    state.exam = {
      questions,
      answers: [],
      index: 0,
      secondsPerQuestion: options.secondsPerQuestion,
      remaining: options.secondsPerQuestion,
      timerId: null,
      scopeLabel: scopeNames,
      viewer: null,
      finished: false,
      recordSaved: false,
    };
    setView('exam');
  }

  function renderExam(container) {
    const ex = state.exam;
    if (!ex || ex.finished) {
      container.innerHTML = `
        <div class="empty-card">
          <h2>尚未開始模擬跑台考</h2>
          <p class="muted">請回首頁設定考試範圍、題數與每題倒數秒數。</p>
          <button type="button" class="btn btn-amber" data-goto="home">前往設定模擬考</button>
        </div>
      `;
      container.querySelector('[data-goto="home"]').addEventListener('click', () => setView('home'));
      return;
    }

    const q = ex.questions[ex.index];
    const found = findSlideById(q.slideId);
    if (!found) return;

    const pct = Math.round((ex.remaining / ex.secondsPerQuestion) * 100);
    const isUrgent = ex.remaining <= 10;
    const isWarning = !isUrgent && ex.remaining <= 20;

    const examProgressPct = Math.round(((ex.index + 1) / ex.questions.length) * 100);
    container.innerHTML = `
      <div class="quiz-layout">
        <div class="quiz-viewer-col">
          <div class="quiz-progress-track" aria-hidden="true">
            <div class="quiz-progress-fill" style="width:${examProgressPct}%"></div>
          </div>
          <div class="quiz-slide-meta">
            <span class="meta-pill meta-pill-exam">模擬跑台考</span>
            <span class="meta-pill meta-pill-type">${q.questionType === 'organ' ? '器官辨識題' : `構造辨識題 #${q.maskNumber}`}</span>
            <span class="meta-progress">第 ${ex.index + 1} / ${ex.questions.length} 題</span>
          </div>
          <div class="viewer-host" id="exam-viewer-host"></div>
        </div>

        <aside class="quiz-panel-col">
          <div class="timer-card ${isUrgent ? 'is-urgent' : isWarning ? 'is-warning' : ''}" id="exam-timer-card">
            <div class="timer-top">
              <span class="timer-label"><span class="timer-dot"></span><i data-lucide="timer"></i><span>本題剩餘時間</span></span>
              <strong class="timer-digits" id="exam-timer-digits">${ex.remaining}s</strong>
            </div>
            <div class="timer-bar-bg">
              <div class="timer-bar-fill" id="exam-timer-bar" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="question-card">
            <div class="question-stem">${escapeHtml(q.prompt)}</div>
            <form id="exam-form" autocomplete="off">
              <input
                type="text"
                id="exam-input"
                class="answer-input"
                placeholder="請輸入英文答案..."
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
              >
              <div class="form-btn-row">
                <button type="submit" class="btn btn-amber btn-block">
                  <i data-lucide="lock"></i><span>${ex.index + 1 < ex.questions.length ? '鎖定並跳下一題 (Enter)' : '交卷並結算成績 (Enter)'}</span>
                </button>
              </div>
            </form>
            <div class="practice-sub-actions">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-exam-abort"><i data-lucide="flag"></i><span>中途結束交卷</span></button>
            </div>
          </div>
          <div class="kbd-bar" aria-label="快捷鍵說明">
            <span class="kbd-item"><kbd>Enter</kbd> 鎖定並下一題</span>
            <span class="kbd-item"><kbd>F</kbd> 全螢幕顯微鏡</span>
          </div>
        </aside>
      </div>
    `;

    ex.viewer = new SlideViewer(document.getElementById('exam-viewer-host'));
    ex.viewer.renderSlide(found.slide, {
      targetMaskId: q.maskId,
      mode: q.questionType,
      revealed: false,
    });

    const inputEl = document.getElementById('exam-input');
    setTimeout(() => inputEl && inputEl.focus(), 20);

    document.getElementById('exam-form').addEventListener('submit', (e) => {
      e.preventDefault();
      commitExamQuestion(inputEl.value, false);
    });

    document.getElementById('btn-exam-abort').addEventListener('click', () => {
      if (!confirm('確定要提前交卷嗎？未作答的題目將不予計分。')) return;
      commitExamQuestion(inputEl.value, false, true);
    });

    startExamQuestionTimer();
    if (window.refreshLucideIcons) window.refreshLucideIcons();
  }

  function startExamQuestionTimer() {
    stopExamTimer();
    const ex = state.exam;
    if (typeof ex.remaining !== 'number' || ex.remaining <= 0) {
      ex.remaining = ex.secondsPerQuestion;
    }
    ex.timerId = setInterval(() => {
      ex.remaining -= 1;
      const digits = document.getElementById('exam-timer-digits');
      const bar = document.getElementById('exam-timer-bar');
      const card = document.getElementById('exam-timer-card');
      if (digits) digits.textContent = `${Math.max(0, ex.remaining)}s`;
      if (bar) bar.style.width = `${Math.max(0, (ex.remaining / ex.secondsPerQuestion) * 100)}%`;
      if (card) {
        const urgent = ex.remaining <= 10;
        const warning = !urgent && ex.remaining <= 20;
        card.classList.toggle('is-urgent', urgent);
        card.classList.toggle('is-warning', warning);
      }

      if (ex.remaining <= 0) {
        const inputEl = document.getElementById('exam-input');
        commitExamQuestion(inputEl ? inputEl.value : '', true);
      }
    }, 1000);
  }

  function commitExamQuestion(rawInput, timedOut, abortRest = false) {
    stopExamTimer();
    const ex = state.exam;
    const q = ex.questions[ex.index];
    const graded = Grading.gradeAnswer(rawInput, q.answer, q.synonyms);
    graded.timedOut = timedOut;
    graded.manualOverride = false;
    ex.answers.push({ question: q, result: graded });

    if (abortRest) {
      for (let i = ex.index + 1; i < ex.questions.length; i++) {
        const rq = ex.questions[i];
        const rGraded = Grading.gradeAnswer('', rq.answer, rq.synonyms);
        rGraded.timedOut = false;
        rGraded.manualOverride = false;
        ex.answers.push({ question: rq, result: rGraded });
      }
      finishExam();
      return;
    }

    if (ex.index + 1 < ex.questions.length) {
      ex.index += 1;
      ex.remaining = ex.secondsPerQuestion;
      renderExam(document.getElementById('app-main'));
    } else {
      finishExam();
    }
  }

  function finishExam() {
    stopExamTimer();
    const ex = state.exam;
    ex.finished = true;

    // Update stats & wrongbook for all answers
    let correctCount = 0;
    for (const item of ex.answers) {
      if (item.result.isCorrect) {
        correctCount += 1;
      } else {
        Storage.recordWrong(item.question, item.result.userInput);
      }
      Storage.recordAttempt(item.question.systemId, item.result.isCorrect);
    }

    const totalCount = ex.answers.length;
    const score = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
    ex.finishedAt = Date.now();
    Storage.saveExamRecord({
      finishedAt: ex.finishedAt,
      scopeLabel: ex.scopeLabel,
      secondsPerQuestion: ex.secondsPerQuestion,
      correctCount,
      totalCount,
      score,
    });

    state.selectedReviewIndex = 0;
    setView('exam-result');
  }

  // ---- EXAM RESULT & REVIEW ----
  function renderExamResult(container) {
    const ex = state.exam;
    if (!ex || !ex.answers.length) {
      setView('home');
      return;
    }

    const total = ex.answers.length;
    const correct = ex.answers.filter((a) => a.result.isCorrect).length;
    const score = Math.round((correct / total) * 100);

    // Per-system breakdown
    const sysBreakdown = new Map();
    for (const a of ex.answers) {
      const name = a.question.systemName;
      if (!sysBreakdown.has(name)) sysBreakdown.set(name, { total: 0, correct: 0 });
      const b = sysBreakdown.get(name);
      b.total += 1;
      if (a.result.isCorrect) b.correct += 1;
    }

    const activeItem = ex.answers[state.selectedReviewIndex] || ex.answers[0];
    const found = findSlideById(activeItem.question.slideId);

    container.innerHTML = `
      <div class="result-wrap">
        <section class="result-summary-card">
          <div class="result-score-ring">
            <span class="score-num">${score}</span>
            <span class="score-unit">分</span>
          </div>
          <div class="result-summary-info">
            <h2>模擬跑台考成績結算</h2>
            <p>共答對 <strong>${correct} / ${total}</strong> 題（每題限時 ${ex.secondsPerQuestion} 秒・錯題已自動收入錯題本）</p>
            <div class="sys-breakdown-pills">
              ${Array.from(sysBreakdown.entries())
                .map(
                  ([name, b]) =>
                    `<span class="meta-pill">${escapeHtml(name)}：${b.correct}/${b.total} (${Math.round((b.correct / b.total) * 100)}%)</span>`
                )
                .join('')}
            </div>
          </div>
          <div class="result-summary-actions">
            <button type="button" class="btn btn-primary" id="btn-res-home">回首頁</button>
            <button type="button" class="btn btn-secondary" id="btn-res-wrongbook">前往錯題本</button>
          </div>
        </section>

        <div class="review-grid">
          <aside class="review-list-col">
            <h3>逐題檢討（點擊查看玻片）</h3>
            <div class="review-list">
              ${ex.answers
                .map((item, idx) => {
                  const ok = item.result.isCorrect;
                  return `
                    <button type="button" class="review-item ${idx === state.selectedReviewIndex ? 'is-active' : ''} ${ok ? 'is-ok' : 'is-bad'}" data-review-idx="${idx}">
                      <span class="review-num">#${idx + 1}</span>
                      <span class="review-body">
                        <span class="review-ans">${escapeHtml(item.question.answer)}</span>
                        <span class="review-sub">你的作答：${escapeHtml(item.result.userInput || '(未作答)')}</span>
                      </span>
                      <span class="review-mark">${ok ? '✓' : '✗'}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </aside>

          <section class="review-detail-col">
            <div class="review-detail-header">
              <div>
                <span class="meta-pill">${escapeHtml(activeItem.question.systemName)}</span>
                <span class="meta-pill meta-pill-type">${activeItem.question.questionType === 'organ' ? '器官辨識題' : `構造辨識題 #${activeItem.question.maskNumber}`}</span>
                ${activeItem.result.timedOut ? '<span class="badge badge-amber">逾時自動跳題</span>' : ''}
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="btn-review-reveal">一鍵揭露原圖標註</button>
            </div>

            <div class="viewer-host viewer-host-review" id="review-viewer-host"></div>

            <div class="feedback-box ${activeItem.result.isCorrect ? 'feedback-correct' : 'feedback-wrong'}">
              <div class="feedback-row">
                <span class="fb-lbl">題目</span>
                <span>${escapeHtml(activeItem.question.prompt)}</span>
              </div>
              <div class="feedback-row">
                <span class="fb-lbl">標準答案</span>
                <strong class="fb-ans">${escapeHtml(activeItem.question.answer)}</strong>
              </div>
              <div class="feedback-row">
                <span class="fb-lbl">字元比對</span>
                <div class="diff-box">${renderDiffHtml(activeItem.result.diff)}</div>
              </div>
              <div class="feedback-actions">
                <span class="muted">覺得系統判錯了嗎？可手動改判並同步更新本次成績與錯題本：</span>
                <div class="manual-judge-group">
                  <button type="button" class="btn btn-sm ${activeItem.result.isCorrect ? 'btn-success-active' : 'btn-ghost'}" id="btn-rev-ok">改判正確</button>
                  <button type="button" class="btn btn-sm ${!activeItem.result.isCorrect ? 'btn-danger-active' : 'btn-ghost'}" id="btn-rev-bad">改判錯誤</button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    if (found) {
      let revealed = false;
      state.reviewViewer = new SlideViewer(document.getElementById('review-viewer-host'));
      state.reviewViewer.renderSlide(found.slide, {
        targetMaskId: activeItem.question.maskId,
        mode: activeItem.question.questionType,
        revealed: false,
      });

      const revBtn = document.getElementById('btn-review-reveal');
      revBtn.addEventListener('click', () => {
        revealed = !revealed;
        state.reviewViewer.setRevealed(revealed);
        revBtn.textContent = revealed ? '恢復遮罩' : '一鍵揭露原圖標註';
      });
    }

    container.querySelectorAll('[data-review-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedReviewIndex = parseInt(btn.dataset.reviewIdx, 10);
        renderExamResult(container);
      });
    });

    document.getElementById('btn-res-home').addEventListener('click', () => setView('home'));
    document.getElementById('btn-res-wrongbook').addEventListener('click', () => setView('wrongbook'));

    const judgeReview = (nowCorrect) => {
      const wasCorrect = activeItem.result.isCorrect;
      if (wasCorrect === nowCorrect) return;
      activeItem.result.isCorrect = nowCorrect;
      activeItem.result.manualOverride = true;
      Storage.adjustAttemptResult(activeItem.question.systemId, wasCorrect, nowCorrect);
      if (nowCorrect) Storage.removeWrong(activeItem.question.key);
      else Storage.recordWrong(activeItem.question, activeItem.result.userInput);
      if (ex.finishedAt) {
        const nextCorrect = ex.answers.filter((a) => a.result.isCorrect).length;
        const nextScore = ex.answers.length > 0 ? Math.round((nextCorrect / ex.answers.length) * 100) : 0;
        Storage.updateExamRecord(ex.finishedAt, { correctCount: nextCorrect, score: nextScore });
      }
      updateNavBadges();
      renderExamResult(container);
    };
    document.getElementById('btn-rev-ok').addEventListener('click', () => judgeReview(true));
    document.getElementById('btn-rev-bad').addEventListener('click', () => judgeReview(false));
  }

  // ---- WRONGBOOK VIEW ----
  function renderWrongbook(container) {
    const wb = Storage.getWrongbook();
    const items = Object.values(wb).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    if (!items.length) {
      container.innerHTML = `
        <div class="empty-card">
          <h2>錯題本目前是空的！</h2>
          <p class="muted">在自由練習或模擬跑台考中答錯的題目會自動收錄到這裡，方便考前集中複習。</p>
          <button type="button" class="btn btn-primary" id="wb-go-home">回首頁開始練習</button>
        </div>
      `;
      document.getElementById('wb-go-home').addEventListener('click', () => setView('home'));
      return;
    }

    container.innerHTML = `
      <div class="wb-wrap">
        <div class="wb-header">
          <div>
            <h2>我的錯題本（共 ${items.length} 題）</h2>
            <p class="muted">答對後會自動移出錯題本，也可手動移除已熟記的題目。</p>
          </div>
          <div class="wb-header-actions">
            <button type="button" class="btn btn-primary" id="btn-wb-practice">開始錯題特訓（${items.length} 題）</button>
            <button type="button" class="btn btn-danger btn-sm" id="btn-wb-clear">清空錯題本</button>
          </div>
        </div>

        <div class="wb-list">
          ${items
            .map(
              (item) => `
                <div class="wb-item">
                  <div class="wb-item-main">
                    <div class="wb-item-tags">
                      <span class="meta-pill">${escapeHtml(item.systemName || item.systemId)}</span>
                      <span class="meta-pill meta-pill-type">${item.questionType === 'organ' ? '器官辨識題' : `構造題 #${item.maskNumber}`}</span>
                      <span class="badge badge-red">錯 ${item.wrongCount} 次</span>
                    </div>
                    <div class="wb-item-answer">標準答案：<strong>${escapeHtml(item.answer)}</strong></div>
                    <div class="wb-item-last">上次作答：<code>${escapeHtml(item.lastUserInput || '(未作答)')}</code></div>
                  </div>
                  <button type="button" class="btn btn-sm btn-ghost" data-remove-wb="${escapeHtml(item.key)}">移出</button>
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    `;

    document.getElementById('btn-wb-practice').addEventListener('click', () => {
      startPracticeSession({
        systemIds: state.mergedData.systems.map((s) => s.id),
        questionType: 'all',
        onlyWrongbook: true,
        shuffle: true,
      });
    });

    document.getElementById('btn-wb-clear').addEventListener('click', () => {
      if (!confirm('確定要清空整個錯題本嗎？')) return;
      Storage.clearWrongbook();
      updateNavBadges();
      renderWrongbook(container);
    });

    container.querySelectorAll('[data-remove-wb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Storage.removeWrong(btn.dataset.removeWb);
        updateNavBadges();
        renderWrongbook(container);
      });
    });
  }

  // ---- MASK EDITOR VIEW ----
  function renderEditor(container) {
    if (!state.editor) {
      state.editor = new MaskEditor(container, {
        getBaseData: () => state.baseData,
        getMergedData: () => state.mergedData,
        onDataChanged: () => rebuildMergedData(),
        storage: Storage,
      });
    } else {
      state.editor.rootEl = container;
    }
    state.editor.mount();
  }

  function handleGlobalKeydown(e) {
    if (e.key === 'Escape') {
      const activeViewer =
        (state.view === 'practice' && state.practice && state.practice.viewer) ||
        (state.view === 'exam' && state.exam && state.exam.viewer) ||
        null;
      if (activeViewer && activeViewer.isFullscreen) {
        activeViewer.toggleFullscreen(false);
        return;
      }
    }

    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return;
    }

    if (state.view === 'practice' && state.practice) {
      const p = state.practice;
      if ((e.key === 'f' || e.key === 'F') && p.viewer) {
        e.preventDefault();
        p.viewer.toggleFullscreen();
      } else if (p.answered) {
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          const rev = document.getElementById('btn-toggle-reveal');
          if (rev) rev.click();
        } else if (e.key === ' ') {
          e.preventDefault();
          advancePractice();
        } else if (e.key === '1') {
          manuallyJudgePractice(true);
        } else if (e.key === '2') {
          manuallyJudgePractice(false);
        }
      }
    } else if (state.view === 'exam' && state.exam && state.exam.viewer) {
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        state.exam.viewer.toggleFullscreen();
      }
    }
  }

  // ---- Bootstrap ----
  async function init() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.nav));
    });

    const themeBtn = document.getElementById('btn-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem('histology_theme_v1', next);
        } catch (err) {
          // ignore storage quota errors
        }
        if (window.refreshLucideIcons) window.refreshLucideIcons();
      });
    }

    document.addEventListener('keydown', handleGlobalKeydown);

    try {
      await loadQuizData();
      updateNavBadges();
      setView('home');
      if (window.refreshLucideIcons) window.refreshLucideIcons();
    } catch (err) {
      document.getElementById('app-main').innerHTML = `
        <div class="empty-card">
          <h2>題庫載入失敗</h2>
          <p class="muted">${escapeHtml(err.message)}</p>
          <p class="muted">請先執行資料夾內的 <code>匯入新簡報.bat</code> 產生題庫檔案。</p>
        </div>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
