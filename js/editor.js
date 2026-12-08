(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HistologyEditor = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class MaskEditor {
    constructor(rootEl, options) {
      this.rootEl = rootEl;
      this.getBaseData = options.getBaseData;
      this.getMergedData = options.getMergedData;
      this.onDataChanged = options.onDataChanged;
      this.storage = options.storage;

      this.currentSystemId = null;
      this.currentSlideId = null;
      this.selectedMaskId = null;
      this.translucent = true;
      this.drawType = 'label'; // 'label' | 'hide'
      this.workingSlide = null;
      this.interaction = null;

      this._bindGlobalPointer();
    }

    mount() {
      const data = this.getMergedData();
      if (!data.systems.length) {
        this.rootEl.innerHTML = '<div class="empty-state">尚未載入任何簡報資料。</div>';
        return;
      }
      if (!this.currentSystemId || !data.systems.some((s) => s.id === this.currentSystemId)) {
        this.currentSystemId = data.systems[0].id;
      }
      const sys = data.systems.find((s) => s.id === this.currentSystemId);
      if (!this.currentSlideId || !sys.slides.some((sl) => sl.id === this.currentSlideId)) {
        this.currentSlideId = sys.slides[0] ? sys.slides[0].id : null;
      }
      this._loadWorkingSlide();
      this._renderLayout();
    }

    _loadWorkingSlide() {
      const data = this.getMergedData();
      const sys = data.systems.find((s) => s.id === this.currentSystemId);
      const slide = sys ? sys.slides.find((sl) => sl.id === this.currentSlideId) : null;
      this.workingSlide = slide ? JSON.parse(JSON.stringify(slide)) : null;
      this.selectedMaskId = null;
    }

    _renumberLabels() {
      if (!this.workingSlide) return;
      const labels = this.workingSlide.masks.filter((m) => m.type === 'label');
      labels.sort((a, b) => Math.floor(a.y / 12) - Math.floor(b.y / 12) || a.x - b.x);
      labels.forEach((m, idx) => {
        m.number = idx + 1;
      });
    }

    _saveWorkingSlide() {
      if (!this.workingSlide) return;
      this._renumberLabels();
      const override = {
        organ: this.workingSlide.organ || '',
        organSynonyms: this.workingSlide.organSynonyms || [],
        included: this.workingSlide.included !== false,
        masks: this.workingSlide.masks,
      };
      this.storage.saveSlideOverride(this.workingSlide.id, override);
      this.onDataChanged();
      this._renderCanvasMasks();
      this._renderInspector();
      this._syncTopbarState();
      this._showToast('已自動儲存至瀏覽器（立即生效於測驗）');
    }

    _syncTopbarState() {
      if (!this.workingSlide) return;
      const overrides = this.storage.getOverrides();
      const isModified = Boolean(overrides[this.workingSlide.id]);
      const resetBtn = this.rootEl.querySelector('[data-action="reset-slide"]');
      if (resetBtn) resetBtn.disabled = !isModified;

      const slideSelect = this.rootEl.querySelector('[data-role="slide-select"]');
      if (slideSelect) {
        const opt = Array.from(slideSelect.options).find((o) => o.value === this.workingSlide.id);
        if (opt) {
          const modMark = isModified ? '★ ' : '';
          const labelCount = this.workingSlide.masks.filter((m) => m.type === 'label').length;
          opt.textContent = `${modMark}P${String(this.workingSlide.pageNumber).padStart(2, '0')} — ${this.workingSlide.organ || '未指定器官'} (${labelCount} 題)`;
        }
      }
    }

    _showToast(msg) {
      const el = this.rootEl.querySelector('[data-role="editor-toast"]');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('is-visible');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2200);
    }

    _renderLayout() {
      const data = this.getMergedData();
      const sys = data.systems.find((s) => s.id === this.currentSystemId);
      const slides = sys ? sys.slides : [];
      const overrides = this.storage.getOverrides();
      const isModified = this.workingSlide && Boolean(overrides[this.workingSlide.id]);

      this.rootEl.innerHTML = `
        <div class="editor-shell">
          <div class="editor-topbar">
            <div class="editor-selectors">
              <label class="inline-field">
                <span>系統</span>
                <select data-role="sys-select">
                  ${data.systems
                    .map(
                      (s) =>
                        `<option value="${s.id}" ${s.id === this.currentSystemId ? 'selected' : ''}>${s.zhName} (${s.name})</option>`
                    )
                    .join('')}
                </select>
              </label>
              <label class="inline-field">
                <span>投影片</span>
                <select data-role="slide-select">
                  ${slides
                    .map((sl) => {
                      const modMark = overrides[sl.id] ? '★ ' : '';
                      const labelCount = sl.masks.filter((m) => m.type === 'label').length;
                      return `<option value="${sl.id}" ${sl.id === this.currentSlideId ? 'selected' : ''}>${modMark}P${String(sl.pageNumber).padStart(2, '0')} — ${sl.organ || '未指定器官'} (${labelCount} 題)</option>`;
                    })
                    .join('')}
                </select>
              </label>
              <div class="editor-nav-btns">
                <button type="button" class="btn btn-sm btn-ghost" data-action="prev-slide"><i data-lucide="chevron-left"></i><span>上一頁</span></button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="next-slide"><span>下一頁</span><i data-lucide="chevron-right"></i></button>
              </div>
            </div>
            <div class="editor-actions">
              <button type="button" class="btn btn-sm btn-ghost" data-action="toggle-opacity">
                <i data-lucide="${this.translucent ? 'eye-off' : 'eye'}"></i><span>${this.translucent ? '切換為實心預覽' : '切換為半透明預覽'}</span>
              </button>
              <button type="button" class="btn btn-sm btn-ghost" data-action="reset-slide" ${isModified ? '' : 'disabled'}><i data-lucide="rotate-ccw"></i><span>還原此頁預設</span></button>
              <button type="button" class="btn btn-sm btn-secondary" data-action="export-json"><i data-lucide="download"></i><span>匯出 overrides.json</span></button>
              <label class="btn btn-sm btn-ghost file-btn">
                <i data-lucide="upload"></i><span>匯入 JSON</span>
                <input type="file" accept=".json,application/json" data-role="import-input" hidden>
              </label>
            </div>
          </div>

          <div class="editor-toast" data-role="editor-toast"></div>

          <div class="editor-main">
            <div class="editor-canvas-col">
              <div class="editor-draw-bar">
                <span class="draw-tip">在圖片空白處拖曳即可框選新增遮罩：</span>
                <label class="radio-pill">
                  <input type="radio" name="drawType" value="label" ${this.drawType === 'label' ? 'checked' : ''}>
                  <i data-lucide="tag"></i><span>編號考題遮罩 (#N)</span>
                </label>
                <label class="radio-pill">
                  <input type="radio" name="drawType" value="hide" ${this.drawType === 'hide' ? 'checked' : ''}>
                  <i data-lucide="square-dashed"></i><span>純隱藏遮罩 (頁首/頁尾/圖例)</span>
                </label>
              </div>
              <div class="editor-canvas-wrap">
                <div class="editor-frame ${this.translucent ? 'is-translucent' : ''}" data-role="editor-frame">
                  ${
                    this.workingSlide
                      ? `<img src="${this.workingSlide.image}" class="editor-img" draggable="false" alt="Editor slide">
                         <div class="editor-mask-layer" data-role="editor-mask-layer"></div>`
                      : '<div class="empty-state">此系統沒有投影片</div>'
                  }
                </div>
              </div>
            </div>

            <aside class="editor-inspector" data-role="editor-inspector"></aside>
          </div>
        </div>
      `;

      this._bindLayoutEvents();
      this._renderCanvasMasks();
      this._renderInspector();
      if (window.refreshLucideIcons) window.refreshLucideIcons();
    }

    _bindLayoutEvents() {
      const sysSelect = this.rootEl.querySelector('[data-role="sys-select"]');
      const slideSelect = this.rootEl.querySelector('[data-role="slide-select"]');

      sysSelect.addEventListener('change', () => {
        this.currentSystemId = sysSelect.value;
        const data = this.getMergedData();
        const sys = data.systems.find((s) => s.id === this.currentSystemId);
        this.currentSlideId = sys && sys.slides[0] ? sys.slides[0].id : null;
        this._loadWorkingSlide();
        this._renderLayout();
      });

      slideSelect.addEventListener('change', () => {
        this.currentSlideId = slideSelect.value;
        this._loadWorkingSlide();
        this._renderLayout();
      });

      this.rootEl.querySelectorAll('input[name="drawType"]').forEach((r) => {
        r.addEventListener('change', () => {
          this.drawType = r.value;
        });
      });

      const shell = this.rootEl.querySelector('.editor-shell');
      if (shell) {
        shell.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-action]');
          if (!btn) return;
          const action = btn.dataset.action;
          if (action === 'prev-slide') this._stepSlide(-1);
          else if (action === 'next-slide') this._stepSlide(1);
          else if (action === 'toggle-opacity') {
            this.translucent = !this.translucent;
            const frame = this.rootEl.querySelector('[data-role="editor-frame"]');
            if (frame) frame.classList.toggle('is-translucent', this.translucent);
            btn.innerHTML = `<i data-lucide="${this.translucent ? 'eye-off' : 'eye'}"></i><span>${this.translucent ? '切換為實心預覽' : '切換為半透明預覽'}</span>`;
            if (window.refreshLucideIcons) window.refreshLucideIcons();
          } else if (action === 'reset-slide') {
            if (!this.workingSlide) return;
            if (!confirm('確定要還原此頁為 PDF 自動解析的預設遮罩嗎？')) return;
            this.storage.deleteSlideOverride(this.workingSlide.id);
            this.onDataChanged();
            this._loadWorkingSlide();
            this._renderLayout();
            this._showToast('已還原為預設遮罩');
          } else if (action === 'export-json') {
            this._exportOverrides();
          }
        });
      }

      const importInput = this.rootEl.querySelector('[data-role="import-input"]');
      if (importInput) {
        importInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result || '{}'));
              const map = parsed.slides && typeof parsed.slides === 'object' ? parsed.slides : parsed;
              this.storage.replaceAllOverrides(map);
              this.onDataChanged();
              this._loadWorkingSlide();
              this._renderLayout();
              this._showToast(`已匯入 ${Object.keys(map).length} 頁的遮罩設定！`);
            } catch (err) {
              alert('匯入失敗：JSON 格式錯誤 (' + err.message + ')');
            }
          };
          reader.readAsText(file, 'utf-8');
        });
      }

      const maskLayer = this.rootEl.querySelector('[data-role="editor-mask-layer"]');
      if (maskLayer) {
        maskLayer.addEventListener('pointerdown', (e) => this._onCanvasPointerDown(e));
      }
    }

    _stepSlide(delta) {
      const data = this.getMergedData();
      const sys = data.systems.find((s) => s.id === this.currentSystemId);
      if (!sys || !sys.slides.length) return;
      const idx = sys.slides.findIndex((s) => s.id === this.currentSlideId);
      const next = (idx + delta + sys.slides.length) % sys.slides.length;
      this.currentSlideId = sys.slides[next].id;
      this._loadWorkingSlide();
      this._renderLayout();
    }

    _exportOverrides() {
      const overrides = this.storage.getOverrides();
      const payload = {
        exportedAt: new Date().toISOString(),
        note: '將此檔案存為 data/overrides.json，未來執行 匯入新簡報.bat 時會自動保留您的微調。',
        slides: overrides,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'overrides.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this._showToast('已下載 overrides.json');
    }

    _renderCanvasMasks() {
      const layer = this.rootEl.querySelector('[data-role="editor-mask-layer"]');
      if (!layer || !this.workingSlide) return;
      layer.innerHTML = '';

      for (const mask of this.workingSlide.masks) {
        const el = document.createElement('div');
        el.className = `editor-mask ${mask.type === 'hide' ? 'is-hide' : 'is-label'} ${
          mask.id === this.selectedMaskId ? 'is-selected' : ''
        }`;
        el.dataset.maskId = mask.id;
        el.style.left = `${mask.x}%`;
        el.style.top = `${mask.y}%`;
        el.style.width = `${mask.w}%`;
        el.style.height = `${mask.h}%`;

        const tag = document.createElement('span');
        tag.className = 'editor-mask-tag';
        tag.textContent = mask.type === 'label' ? `#${mask.number}` : '隱藏';
        el.appendChild(tag);

        if (mask.id === this.selectedMaskId) {
          ['nw', 'ne', 'sw', 'se'].forEach((dir) => {
            const h = document.createElement('span');
            h.className = `resize-handle handle-${dir}`;
            h.dataset.handle = dir;
            h.dataset.maskId = mask.id;
            el.appendChild(h);
          });
        }
        layer.appendChild(el);
      }
    }

    _renderInspector() {
      const panel = this.rootEl.querySelector('[data-role="editor-inspector"]');
      if (!panel || !this.workingSlide) return;

      const selected = this.workingSlide.masks.find((m) => m.id === this.selectedMaskId) || null;
      const labels = this.workingSlide.masks.filter((m) => m.type === 'label');
      const hides = this.workingSlide.masks.filter((m) => m.type === 'hide');

      panel.innerHTML = `
        <section class="inspector-card">
          <h3>投影片設定 (P${String(this.workingSlide.pageNumber).padStart(2, '0')})</h3>
          <label class="field">
            <span>器官名稱（供器官辨識題使用，英文）</span>
            <input type="text" data-role="slide-organ" value="${this._esc(this.workingSlide.organ || '')}" placeholder="例：Pituitary gland">
          </label>
          <label class="field">
            <span>器官同義詞（以逗號分隔）</span>
            <input type="text" data-role="slide-organ-syns" value="${this._esc((this.workingSlide.organSynonyms || []).join(', '))}" placeholder="例：Hypophysis, Pituitary">
          </label>
          <label class="checkbox-row">
            <input type="checkbox" data-role="slide-included" ${this.workingSlide.included !== false ? 'checked' : ''}>
            <span>將此頁納入測驗題庫</span>
          </label>
        </section>

        <section class="inspector-card">
          <h3>${selected ? (selected.type === 'label' ? `編輯遮罩 #${selected.number}` : '編輯隱藏遮罩') : '點選左側遮罩以編輯'}</h3>
          ${
            selected
              ? `
                <label class="field">
                  <span>遮罩類型</span>
                  <select data-role="mask-type">
                    <option value="label" ${selected.type === 'label' ? 'selected' : ''}>編號考題遮罩 (#N)</option>
                    <option value="hide" ${selected.type === 'hide' ? 'selected' : ''}>純隱藏遮罩（不考）</option>
                  </select>
                </label>
                ${
                  selected.type === 'label'
                    ? `
                      <label class="field">
                        <span>標準英文答案</span>
                        <input type="text" data-role="mask-answer" value="${this._esc(selected.answer || '')}" placeholder="例：Acidophil">
                      </label>
                      <label class="field">
                        <span>同義詞／可接受寫法（逗號分隔）</span>
                        <input type="text" data-role="mask-syns" value="${this._esc((selected.synonyms || []).join(', '))}" placeholder="例：Eosinophil">
                      </label>
                    `
                    : ''
                }
                <div class="inspector-meta">
                  原始偵測文字：<code>${this._esc(selected.rawText || '(手動新增)')}</code>
                </div>
                <div class="inspector-btn-row">
                  <button type="button" class="btn btn-sm btn-primary" data-action="save-mask-fields">套用修改</button>
                  <button type="button" class="btn btn-sm btn-danger" data-action="delete-mask"><i data-lucide="trash-2"></i><span>刪除此遮罩</span></button>
                </div>
              `
              : `<p class="muted">點擊圖片上的任一遮罩即可移動、調整大小或修改答案；在圖片空白處按住拖曳可新增遮罩。</p>`
          }
        </section>

        <section class="inspector-card inspector-list-card">
          <h3>本頁遮罩清單（考題 ${labels.length} / 隱藏 ${hides.length}）</h3>
          <div class="mask-chip-list">
            ${this.workingSlide.masks
              .map(
                (m) => `
                  <button type="button" class="mask-list-item ${m.id === this.selectedMaskId ? 'is-selected' : ''}" data-select-mask="${m.id}">
                    <span class="pill ${m.type === 'label' ? 'pill-label' : 'pill-hide'}">${m.type === 'label' ? '#' + m.number : '隱'}</span>
                    <span class="mask-list-text">${this._esc(m.type === 'label' ? m.answer || '(未填答案)' : m.rawText || '隱藏區塊')}</span>
                  </button>
                `
              )
              .join('')}
          </div>
        </section>
      `;

      // Bind slide-level inputs
      const organInput = panel.querySelector('[data-role="slide-organ"]');
      const organSynsInput = panel.querySelector('[data-role="slide-organ-syns"]');
      const includedInput = panel.querySelector('[data-role="slide-included"]');

      const saveSlideMeta = () => {
        this.workingSlide.organ = organInput.value.trim();
        this.workingSlide.organSynonyms = organSynsInput.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        this.workingSlide.included = includedInput.checked;
        this._saveWorkingSlide();
      };
      organInput.addEventListener('change', saveSlideMeta);
      organSynsInput.addEventListener('change', saveSlideMeta);
      includedInput.addEventListener('change', saveSlideMeta);

      // Bind mask-level controls
      if (selected) {
        const typeSelect = panel.querySelector('[data-role="mask-type"]');
        const saveBtn = panel.querySelector('[data-action="save-mask-fields"]');
        const delBtn = panel.querySelector('[data-action="delete-mask"]');

        typeSelect.addEventListener('change', () => {
          selected.type = typeSelect.value;
          if (selected.type === 'label' && !selected.answer) {
            selected.answer = selected.rawText || '';
            selected.synonyms = selected.synonyms || [];
          }
          this._saveWorkingSlide();
        });

        saveBtn.addEventListener('click', () => {
          if (selected.type === 'label') {
            const ansEl = panel.querySelector('[data-role="mask-answer"]');
            const synsEl = panel.querySelector('[data-role="mask-syns"]');
            selected.answer = ansEl ? ansEl.value.trim() : '';
            selected.synonyms = synsEl
              ? synsEl.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [];
          }
          this._saveWorkingSlide();
        });

        delBtn.addEventListener('click', () => {
          this.workingSlide.masks = this.workingSlide.masks.filter((m) => m.id !== selected.id);
          this.selectedMaskId = null;
          this._saveWorkingSlide();
        });
      }

      panel.querySelectorAll('[data-select-mask]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedMaskId = btn.dataset.selectMask;
          this._renderCanvasMasks();
          this._renderInspector();
        });
      });
    }

    _onCanvasPointerDown(e) {
      if (e.button !== 0 || !this.workingSlide) return;
      const layer = this.rootEl.querySelector('[data-role="editor-mask-layer"]');
      if (!layer) return;
      const rect = layer.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * 100;
      const py = ((e.clientY - rect.top) / rect.height) * 100;

      const handleEl = e.target.closest('[data-handle]');
      if (handleEl) {
        e.preventDefault();
        const mask = this.workingSlide.masks.find((m) => m.id === handleEl.dataset.maskId);
        if (!mask) return;
        this.interaction = {
          mode: 'resize',
          handle: handleEl.dataset.handle,
          mask,
          rect,
          startX: px,
          startY: py,
          orig: { x: mask.x, y: mask.y, w: mask.w, h: mask.h },
          moved: false,
        };
        return;
      }

      const maskEl = e.target.closest('[data-mask-id]');
      if (maskEl) {
        e.preventDefault();
        const mask = this.workingSlide.masks.find((m) => m.id === maskEl.dataset.maskId);
        if (!mask) return;
        this.selectedMaskId = mask.id;
        this._renderCanvasMasks();
        this._renderInspector();
        this.interaction = {
          mode: 'move',
          mask,
          rect,
          startX: px,
          startY: py,
          orig: { x: mask.x, y: mask.y, w: mask.w, h: mask.h },
          moved: false,
        };
        return;
      }

      // Draw a new mask
      e.preventDefault();
      const newMask = {
        id: `${this.workingSlide.id}-u${Date.now()}`,
        type: this.drawType,
        number: 0,
        rawText: '',
        answer: this.drawType === 'label' ? '' : undefined,
        synonyms: this.drawType === 'label' ? [] : undefined,
        x: Math.max(0, Math.min(99, px)),
        y: Math.max(0, Math.min(99, py)),
        w: 1,
        h: 1,
      };
      this.workingSlide.masks.push(newMask);
      this.selectedMaskId = newMask.id;
      this.interaction = {
        mode: 'draw',
        mask: newMask,
        rect,
        startX: px,
        startY: py,
      };
      this._renderCanvasMasks();
    }

    _bindGlobalPointer() {
      window.addEventListener('pointermove', (e) => {
        if (!this.interaction) return;
        const { mode, mask, rect, startX, startY, orig, handle } = this.interaction;
        const px = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
        const py = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

        if (mode === 'move') {
          const dx = px - startX;
          const dy = py - startY;
          const nextX = round2(Math.max(0, Math.min(100 - orig.w, orig.x + dx)));
          const nextY = round2(Math.max(0, Math.min(100 - orig.h, orig.y + dy)));
          if (nextX !== mask.x || nextY !== mask.y) {
            mask.x = nextX;
            mask.y = nextY;
            this.interaction.moved = true;
          }
        } else if (mode === 'draw') {
          const x0 = Math.min(startX, px);
          const y0 = Math.min(startY, py);
          mask.x = round2(x0);
          mask.y = round2(y0);
          mask.w = round2(Math.max(1.5, Math.abs(px - startX)));
          mask.h = round2(Math.max(1.8, Math.abs(py - startY)));
          this.interaction.moved = true;
        } else if (mode === 'resize') {
          let x0 = orig.x;
          let y0 = orig.y;
          let x1 = orig.x + orig.w;
          let y1 = orig.y + orig.h;
          if (handle.includes('w')) x0 = Math.min(x1 - 1.5, px);
          if (handle.includes('e')) x1 = Math.max(x0 + 1.5, px);
          if (handle.includes('n')) y0 = Math.min(y1 - 1.5, py);
          if (handle.includes('s')) y1 = Math.max(y0 + 1.5, py);
          const nextX = round2(Math.max(0, x0));
          const nextY = round2(Math.max(0, y0));
          const nextW = round2(Math.min(100 - nextX, x1 - x0));
          const nextH = round2(Math.min(100 - nextY, y1 - y0));
          if (nextX !== mask.x || nextY !== mask.y || nextW !== mask.w || nextH !== mask.h) {
            mask.x = nextX;
            mask.y = nextY;
            mask.w = nextW;
            mask.h = nextH;
            this.interaction.moved = true;
          }
        }

        const el = this.rootEl.querySelector(`[data-mask-id="${mask.id}"]`);
        if (el) {
          el.style.left = `${mask.x}%`;
          el.style.top = `${mask.y}%`;
          el.style.width = `${mask.w}%`;
          el.style.height = `${mask.h}%`;
        }
      });

      window.addEventListener('pointerup', () => {
        if (!this.interaction) return;
        const { mode, mask, moved } = this.interaction;
        this.interaction = null;
        if (mode === 'draw' && (mask.w < 2 && mask.h < 2)) {
          // Cancel accidental tiny click
          this.workingSlide.masks = this.workingSlide.masks.filter((m) => m.id !== mask.id);
          this.selectedMaskId = null;
          this._renderCanvasMasks();
          this._renderInspector();
          return;
        }
        if (mode !== 'draw' && !moved) {
          return;
        }
        this._saveWorkingSlide();
      });
    }

    _esc(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  return { MaskEditor };
});
