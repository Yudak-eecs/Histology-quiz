import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hand, Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { QuestionType, SlideData } from '../types';
import { cn } from '../lib/utils';
import { isImageCached, markImageLoaded } from '../lib/preloader';
import { Skeleton } from './ui/primitives';

interface SlideViewerProps {
  slide: SlideData;
  targetMaskId?: string | null;
  mode?: QuestionType;
  revealed?: boolean;
  onImageReady?: () => void;
  fullscreenExternal?: boolean;
  onToggleFullscreen?: (next: boolean) => void;
  className?: string;
}

export function SlideViewer({
  slide,
  targetMaskId = null,
  mode = 'structure',
  revealed = false,
  onImageReady,
  fullscreenExternal,
  onToggleFullscreen,
  className,
}: SlideViewerProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [internalFs, setInternalFs] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(() => isImageCached(slide.image));

  const dragRef = useRef({ active: false, startX: 0, startY: 0, baseTx: 0, baseTy: 0 });
  const readyNotifiedRef = useRef(false);
  const onReadyRef = useRef(onImageReady);
  onReadyRef.current = onImageReady;

  const isFullscreen = fullscreenExternal !== undefined ? fullscreenExternal : internalFs;

  const resetView = useCallback(() => {
    setScale(1);
    setTx(0);
    setTy(0);
  }, []);

  useEffect(() => {
    resetView();
    const cached = isImageCached(slide.image);
    setImgLoaded(cached);
    readyNotifiedRef.current = false;
    if (cached) {
      readyNotifiedRef.current = true;
      onReadyRef.current?.();
    }
  }, [slide.id, slide.image, resetView]);

  const handleImageLoad = () => {
    markImageLoaded(slide.image);
    setImgLoaded(true);
    if (!readyNotifiedRef.current) {
      readyNotifiedRef.current = true;
      onReadyRef.current?.();
    }
  };

  const clampPan = useCallback((nextTx: number, nextTy: number, nextScale: number) => {
    const vp = viewportRef.current;
    if (!vp) return { x: nextTx, y: nextTy };
    const rect = vp.getBoundingClientRect();
    const maxX = (rect.width * (nextScale - 1)) / 2 + 80;
    const maxY = (rect.height * (nextScale - 1)) / 2 + 80;
    return {
      x: Math.min(maxX, Math.max(-maxX, nextTx)),
      y: Math.min(maxY, Math.max(-maxY, nextTy)),
    };
  }, []);

  const zoomBy = useCallback(
    (factor: number, cx = 0, cy = 0) => {
      setScale((prev) => {
        const next = Math.min(5, Math.max(1, prev * factor));
        if (next === 1) {
          setTx(0);
          setTy(0);
          return 1;
        }
        const ratio = next / prev;
        setTx((prevTx) => {
          const nextTx = cx - (cx - prevTx) * ratio;
          setTy((prevTy) => {
            const nextTy = cy - (cy - prevTy) * ratio;
            const clamped = clampPan(nextTx, nextTy, next);
            return clamped.y;
          });
          return clampPan(nextTx, 0, next).x;
        });
        return next;
      });
    },
    [clampPan],
  );

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;
    zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, cx, cy);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || scale <= 1) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseTx: tx,
      baseTy: ty,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const clamped = clampPan(dragRef.current.baseTx + dx, dragRef.current.baseTy + dy, scale);
    setTx(clamped.x);
    setTy(clamped.y);
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
    setIsDragging(false);
  };

  const toggleFs = () => {
    if (onToggleFullscreen) {
      onToggleFullscreen(!isFullscreen);
    } else {
      setInternalFs((v) => !v);
    }
  };

  return (
    <div
      className={cn(
        'relative flex flex-col overflow-hidden select-none bg-[#0c0e12] border border-zinc-800',
        isFullscreen ? 'fixed inset-0 z-50 rounded-none border-none' : 'h-full w-full rounded-xl',
        className,
      )}
    >
      {/* Floating microscope toolbar */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-1 rounded-lg border border-white/15 bg-zinc-950/85 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => zoomBy(1 / 1.35)}
            title="縮小"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-200 hover:bg-white/10 hover:text-teal-300 cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-11 text-center font-mono text-xs text-zinc-300">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomBy(1.35)}
            title="放大"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-200 hover:bg-white/10 hover:text-teal-300 cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            title="重設檢視"
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-zinc-200 hover:bg-white/10 hover:text-teal-300 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">重設</span>
          </button>
          <button
            type="button"
            onClick={toggleFs}
            title={isFullscreen ? '退出全螢幕 (Esc)' : '全螢幕顯微鏡模式 (F)'}
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-200 hover:bg-white/10 hover:text-teal-300 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-zinc-950/75 px-2.5 py-1 text-[11px] text-zinc-300 backdrop-blur-sm">
          <Hand className="h-3 w-3 text-teal-400" />
          <span>滾輪縮放・拖曳平移</span>
        </div>
      </div>

      {/* Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => (scale > 1.05 ? resetView() : zoomBy(2.2))}
        className={cn(
          'relative flex flex-1 items-center justify-center overflow-hidden touch-none',
          isDragging ? 'cursor-grabbing' : scale > 1 ? 'cursor-grab' : 'cursor-default',
        )}
      >
        {!imgLoaded && (
          <div className="absolute inset-6 flex flex-col items-center justify-center gap-3">
            <Skeleton className="h-full w-full rounded-xl" />
            <span className="absolute rounded-full border border-zinc-700 bg-zinc-900/90 px-3 py-1 text-xs font-medium text-zinc-300">
              載入玻片影像中…
            </span>
          </div>
        )}

        <div
          style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})` }}
          className="flex max-h-full max-w-full origin-center items-center justify-center"
        >
          <div className="relative inline-block leading-none">
            <img
              src={slide.image}
              alt="Histology slide"
              draggable={false}
              decoding="async"
              onLoad={handleImageLoad}
              style={{
                aspectRatio: slide.width && slide.height ? `${slide.width} / ${slide.height}` : '4 / 3',
              }}
              className={cn(
                'block w-auto h-auto max-w-full object-contain transition-opacity duration-200',
                isFullscreen ? 'max-h-[94vh] max-w-[96vw]' : 'max-h-[44vh] lg:max-h-[76vh]',
                imgLoaded ? 'opacity-100' : 'opacity-0',
              )}
            />

            {/* Masks only render once image is loaded so boxes never float on empty black */}
            {imgLoaded && (
              <div className="pointer-events-none absolute inset-0">
                {slide.masks.map((mask) => {
                  const isHide = mask.type === 'hide';
                  const isTarget = !isHide && mode === 'structure' && mask.id === targetMaskId;
                  const isOrganMasked = !isHide && mode === 'organ';

                  return (
                    <div
                      key={mask.id}
                      style={{
                        left: `${mask.x}%`,
                        top: `${mask.y}%`,
                        width: `${mask.w}%`,
                        height: `${mask.h}%`,
                      }}
                      className={cn(
                        'absolute flex items-center justify-center rounded-[4px] transition-colors duration-200',
                        revealed
                          ? isTarget
                            ? 'border-2 border-dashed border-amber-400 bg-amber-400/15'
                            : 'border border-dashed border-zinc-400/75 bg-zinc-950/10'
                          : isHide || isOrganMasked
                            ? 'border border-zinc-800 bg-[#090d16]'
                            : isTarget
                              ? 'z-10 border-2 border-yellow-300 bg-amber-700 shadow-[0_0_0_3px_rgba(250,204,21,0.45)]'
                              : 'border border-zinc-500 bg-zinc-800 shadow-sm',
                      )}
                    >
                      {!isHide && !isOrganMasked && (
                        <span
                          className={cn(
                            'font-mono font-extrabold leading-none',
                            revealed
                              ? 'absolute -top-4 -left-0.5 rounded bg-zinc-900 px-1 py-0.5 text-[11px] text-yellow-300'
                              : isTarget
                                ? 'text-[clamp(11px,1.2vw,15px)] text-white'
                                : 'text-[clamp(10px,1vw,13px)] text-zinc-200',
                          )}
                        >
                          #{mask.number}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
