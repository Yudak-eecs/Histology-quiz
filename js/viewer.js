(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HistologyViewer = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class SlideViewer {
    constructor(containerEl) {
      this.container = containerEl;
      this.scale = 1;
      this.minScale = 1;
      this.maxScale = 5;
      this.tx = 0;
      this.ty = 0;
      this.isDragging = false;
      this.dragStartX = 0;
      this.dragStartY = 0;
      this.startTx = 0;
      this.startTy = 0;
      this.revealed = false;
      this.currentSlide = null;
      this.targetMaskId = null;
      this.mode = 'structure'; // 'structure' | 'organ'
      this.isFullscreen = false;

      this._buildDOM();
      this._bindEvents();
    }

    _buildDOM() {
      this.container.innerHTML = '';
      this.container.classList.add('slide-viewer');

      // Toolbar overlay
      const toolbar = document.createElement('div');
      toolbar.className = 'viewer-toolbar';
      toolbar.innerHTML = `
        <div class="viewer-zoom-group">
          <button type="button" class="btn-icon" data-action="zoom-out" title="縮小"><i data-lucide="zoom-out"></i></button>
          <span class="viewer-zoom-label" data-role="zoom-label">100%</span>
          <button type="button" class="btn-icon" data-action="zoom-in" title="放大"><i data-lucide="zoom-in"></i></button>
          <button type="button" class="btn-icon btn-text" data-action="reset" title="重設檢視"><i data-lucide="rotate-ccw"></i><span>重設</span></button>
          <button type="button" class="btn-icon" data-action="fullscreen" title="全螢幕顯微鏡模式 (F)"><i data-lucide="maximize-2"></i></button>
        </div>
        <div class="viewer-hint"><i data-lucide="hand"></i><span>滾輪縮放・拖曳平移</span></div>
      `;
      this.toolbar = toolbar;
      this.zoomLabel = toolbar.querySelector('[data-role="zoom-label"]');

      // Viewport
      const viewport = document.createElement('div');
      viewport.className = 'viewer-viewport';
      this.viewport = viewport;

      // Stage (transformed)
      const stage = document.createElement('div');
      stage.className = 'viewer-stage';
      this.stage = stage;

      // Frame that tightly wraps the image so % masks align 1:1
      const frame = document.createElement('div');
      frame.className = 'viewer-image-frame';
      this.frame = frame;

      const img = document.createElement('img');
      img.className = 'viewer-img';
      img.draggable = false;
      img.alt = 'Histology slide';
      this.img = img;

      const maskLayer = document.createElement('div');
      maskLayer.className = 'viewer-mask-layer';
      this.maskLayer = maskLayer;

      frame.appendChild(img);
      frame.appendChild(maskLayer);
      stage.appendChild(frame);
      viewport.appendChild(stage);
      this.container.appendChild(toolbar);
      this.container.appendChild(viewport);
      if (typeof window !== 'undefined' && window.refreshLucideIcons) {
        window.refreshLucideIcons();
      }
    }

    _bindEvents() {
      this.toolbar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.dataset.action;
        if (action === 'zoom-in') this.zoomBy(1.35);
        else if (action === 'zoom-out') this.zoomBy(1 / 1.35);
        else if (action === 'reset') this.resetView();
        else if (action === 'fullscreen') this.toggleFullscreen();
      });

      this.viewport.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const rect = this.viewport.getBoundingClientRect();
          const cx = e.clientX - rect.left - rect.width / 2;
          const cy = e.clientY - rect.top - rect.height / 2;
          const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
          this.zoomAt(factor, cx, cy);
        },
        { passive: false }
      );

      this.viewport.addEventListener('dblclick', (e) => {
        if (this.scale > 1.05) {
          this.resetView();
        } else {
          const rect = this.viewport.getBoundingClientRect();
          const cx = e.clientX - rect.left - rect.width / 2;
          const cy = e.clientY - rect.top - rect.height / 2;
          this.zoomAt(2.2, cx, cy);
        }
      });

      this.viewport.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        this.isDragging = true;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.startTx = this.tx;
        this.startTy = this.ty;
        this.viewport.classList.add('is-dragging');
        this.viewport.setPointerCapture(e.pointerId);
      });

      this.viewport.addEventListener('pointermove', (e) => {
        if (!this.isDragging) return;
        const dx = e.clientX - this.dragStartX;
        const dy = e.clientY - this.dragStartY;
        this.tx = this.startTx + dx;
        this.ty = this.startTy + dy;
        this._clampTranslation();
        this._applyTransform();
      });

      const endDrag = (e) => {
        if (!this.isDragging) return;
        this.isDragging = false;
        this.viewport.classList.remove('is-dragging');
        try {
          this.viewport.releasePointerCapture(e.pointerId);
        } catch (_) {}
      };
      this.viewport.addEventListener('pointerup', endDrag);
      this.viewport.addEventListener('pointercancel', endDrag);
    }

    zoomBy(factor) {
      this.zoomAt(factor, 0, 0);
    }

    zoomAt(factor, cx, cy) {
      const nextScale = Math.min(this.maxScale, Math.max(this.minScale, this.scale * factor));
      const ratio = nextScale / this.scale;
      this.tx = cx - (cx - this.tx) * ratio;
      this.ty = cy - (cy - this.ty) * ratio;
      this.scale = nextScale;
      if (this.scale <= 1.01) {
        this.scale = 1;
        this.tx = 0;
        this.ty = 0;
      } else {
        this._clampTranslation();
      }
      this._applyTransform();
    }

    _clampTranslation() {
      const rect = this.viewport.getBoundingClientRect();
      const maxX = (rect.width * (this.scale - 1)) / 2 + 80;
      const maxY = (rect.height * (this.scale - 1)) / 2 + 80;
      this.tx = Math.min(maxX, Math.max(-maxX, this.tx));
      this.ty = Math.min(maxY, Math.max(-maxY, this.ty));
    }

    resetView() {
      this.scale = 1;
      this.tx = 0;
      this.ty = 0;
      this._applyTransform();
    }

    _applyTransform() {
      this.stage.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${this.scale})`;
      this.zoomLabel.textContent = `${Math.round(this.scale * 100)}%`;
    }

    renderSlide(slide, options = {}) {
      this.currentSlide = slide;
      this.targetMaskId = options.targetMaskId || null;
      this.mode = options.mode || 'structure';
      this.revealed = Boolean(options.revealed);
      this.resetView();

      this.img.src = slide.image;
      this.img.style.aspectRatio = slide.width && slide.height ? `${slide.width} / ${slide.height}` : '4 / 3';
      this._renderMasks();
    }

    setRevealed(revealed) {
      this.revealed = Boolean(revealed);
      this.maskLayer.classList.toggle('is-revealed', this.revealed);
    }

    _renderMasks() {
      this.maskLayer.innerHTML = '';
      this.maskLayer.classList.toggle('is-revealed', this.revealed);
      if (!this.currentSlide || !Array.isArray(this.currentSlide.masks)) return;

      for (const mask of this.currentSlide.masks) {
        const el = document.createElement('div');
        el.className = 'slide-mask';
        el.style.left = `${mask.x}%`;
        el.style.top = `${mask.y}%`;
        el.style.width = `${mask.w}%`;
        el.style.height = `${mask.h}%`;

        if (mask.type === 'hide') {
          el.classList.add('mask-hide');
        } else {
          el.classList.add('mask-label');
          const isTarget = this.mode === 'structure' && mask.id === this.targetMaskId;
          if (isTarget) {
            el.classList.add('mask-target');
          }
          if (this.mode === 'organ') {
            el.classList.add('mask-organ-hidden');
          } else {
            const badge = document.createElement('span');
            badge.className = 'mask-badge';
            badge.textContent = `#${mask.number}`;
            el.appendChild(badge);
          }
        }
        this.maskLayer.appendChild(el);
      }
    }

    toggleFullscreen(force) {
      this.isFullscreen = typeof force === 'boolean' ? force : !this.isFullscreen;
      this.container.classList.toggle('is-fullscreen', this.isFullscreen);
      const btn = this.toolbar.querySelector('[data-action="fullscreen"]');
      if (btn) {
        btn.innerHTML = `<i data-lucide="${this.isFullscreen ? 'minimize-2' : 'maximize-2'}"></i>`;
        btn.title = this.isFullscreen ? '退出全螢幕 (Esc)' : '全螢幕顯微鏡模式 (F)';
      }
      if (typeof window !== 'undefined' && window.refreshLucideIcons) {
        window.refreshLucideIcons();
      }
    }
  }

  return { SlideViewer };
});
