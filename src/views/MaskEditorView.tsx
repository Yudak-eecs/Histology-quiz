import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Eye, EyeOff, RotateCcw, Trash2, Upload } from 'lucide-react';
import type { MaskItem, MaskType, QuizData, SlideData, SlideOverride } from '../types';
import { cn } from '../lib/utils';
import { Badge, Button, Card } from '../components/ui/primitives';

interface MaskEditorViewProps {
  mergedData: QuizData;
  overrides: Record<string, SlideOverride>;
  onSaveSlideOverride: (slideId: string, override: SlideOverride) => void;
  onDeleteSlideOverride: (slideId: string) => void;
  onReplaceAllOverrides: (all: Record<string, SlideOverride>) => void;
}

type InteractionState =
  | {
      mode: 'move';
      maskId: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      moved: boolean;
    }
  | {
      mode: 'resize';
      maskId: string;
      handle: 'nw' | 'ne' | 'sw' | 'se';
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      moved: boolean;
    }
  | {
      mode: 'draw';
      maskId: string;
      startPctX: number;
      startPctY: number;
      moved: boolean;
    };

function renumberLabels(masks: MaskItem[]): MaskItem[] {
  const labels = masks.filter((m) => m.type === 'label');
  labels.sort((a, b) => Math.floor(a.y / 12) - Math.floor(b.y / 12) || a.x - b.x);
  const numMap = new Map<string, number>();
  labels.forEach((m, idx) => numMap.set(m.id, idx + 1));
  return masks.map((m) => (m.type === 'label' ? { ...m, number: numMap.get(m.id) } : m));
}

export function MaskEditorView({
  mergedData,
  overrides,
  onSaveSlideOverride,
  onDeleteSlideOverride,
  onReplaceAllOverrides,
}: MaskEditorViewProps) {
  const [systemId, setSystemId] = useState<string>(() => mergedData.systems[0]?.id || '');
  const currentSys = mergedData.systems.find((s) => s.id === systemId) || mergedData.systems[0];
  const [slideId, setSlideId] = useState<string>(() => currentSys?.slides[0]?.id || '');
  const [selectedMaskId, setSelectedMaskId] = useState<string | null>(null);
  const [translucent, setTranslucent] = useState(true);
  const [drawType, setDrawType] = useState<MaskType>('label');
  const [toast, setToast] = useState('');

  const layerRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<InteractionState | null>(null);

  const slide: SlideData | undefined =
    currentSys?.slides.find((sl) => sl.id === slideId) || currentSys?.slides[0];

  const [workingSlide, setWorkingSlide] = useState<SlideData | null>(() =>
    slide ? JSON.parse(JSON.stringify(slide)) : null,
  );

  useEffect(() => {
    if (slide) {
      setWorkingSlide(JSON.parse(JSON.stringify(slide)));
      setSelectedMaskId(null);
    }
  }, [slideId, systemId, mergedData]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2200);
  };

  const commitSlide = (nextSlide: SlideData) => {
    const masks = renumberLabels(nextSlide.masks);
    const updated = { ...nextSlide, masks };
    setWorkingSlide(updated);
    onSaveSlideOverride(updated.id, {
      organ: updated.organ || '',
      organSynonyms: updated.organSynonyms || [],
      included: updated.included !== false,
      masks,
    });
    showToast('已自動儲存至瀏覽器');
  };

  const workingRef = useRef(workingSlide);
  workingRef.current = workingSlide;

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const ia = interactionRef.current;
      const ws = workingRef.current;
      const layer = layerRef.current;
      if (!ia || !ws || !layer) return;
      const rect = layer.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      if (ia.mode === 'move') {
        const dxPct = ((e.clientX - ia.startClientX) / rect.width) * 100;
        const dyPct = ((e.clientY - ia.startClientY) / rect.height) * 100;
        if (Math.abs(dxPct) > 0.15 || Math.abs(dyPct) > 0.15) ia.moved = true;
        if (!ia.moved) return;
        setWorkingSlide((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            masks: prev.masks.map((m) =>
              m.id === ia.maskId
                ? {
                    ...m,
                    x: Number(Math.max(0, Math.min(100 - m.w, ia.origX + dxPct)).toFixed(2)),
                    y: Number(Math.max(0, Math.min(100 - m.h, ia.origY + dyPct)).toFixed(2)),
                  }
                : m,
            ),
          };
        });
      } else if (ia.mode === 'resize') {
        const dxPct = ((e.clientX - ia.startClientX) / rect.width) * 100;
        const dyPct = ((e.clientY - ia.startClientY) / rect.height) * 100;
        if (Math.abs(dxPct) > 0.15 || Math.abs(dyPct) > 0.15) ia.moved = true;
        if (!ia.moved) return;
        setWorkingSlide((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            masks: prev.masks.map((m) => {
              if (m.id !== ia.maskId) return m;
              let nx = ia.origX;
              let ny = ia.origY;
              let nw = ia.origW;
              let nh = ia.origH;
              if (ia.handle.includes('e')) nw = Math.max(1.5, Math.min(100 - nx, ia.origW + dxPct));
              if (ia.handle.includes('s')) nh = Math.max(1.8, Math.min(100 - ny, ia.origH + dyPct));
              if (ia.handle.includes('w')) {
                const maxLeft = ia.origX + ia.origW - 1.5;
                nx = Math.max(0, Math.min(maxLeft, ia.origX + dxPct));
                nw = ia.origX + ia.origW - nx;
              }
              if (ia.handle.includes('n')) {
                const maxTop = ia.origY + ia.origH - 1.8;
                ny = Math.max(0, Math.min(maxTop, ia.origY + dyPct));
                nh = ia.origY + ia.origH - ny;
              }
              return {
                ...m,
                x: Number(nx.toFixed(2)),
                y: Number(ny.toFixed(2)),
                w: Number(nw.toFixed(2)),
                h: Number(nh.toFixed(2)),
              };
            }),
          };
        });
      } else if (ia.mode === 'draw') {
        const curX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
        const curY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
        const x = Math.min(ia.startPctX, curX);
        const y = Math.min(ia.startPctY, curY);
        const w = Math.abs(curX - ia.startPctX);
        const h = Math.abs(curY - ia.startPctY);
        if (w > 1.0 && h > 1.0) ia.moved = true;

        setWorkingSlide((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            masks: prev.masks.map((m) =>
              m.id === ia.maskId
                ? {
                    ...m,
                    x: Number(x.toFixed(2)),
                    y: Number(y.toFixed(2)),
                    w: Number(Math.max(0.5, w).toFixed(2)),
                    h: Number(Math.max(0.5, h).toFixed(2)),
                  }
                : m,
            ),
          };
        });
      }
    };

    const onPointerUp = () => {
      const ia = interactionRef.current;
      const ws = workingRef.current;
      if (!ia || !ws) return;
      interactionRef.current = null;

      if (ia.mode === 'draw') {
        const drawn = ws.masks.find((m) => m.id === ia.maskId);
        if (!drawn || drawn.w < 1.2 || drawn.h < 1.2) {
          setWorkingSlide({ ...ws, masks: ws.masks.filter((m) => m.id !== ia.maskId) });
          return;
        }
        commitSlide(ws);
      } else if (ia.moved) {
        commitSlide(ws);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  if (!currentSys || !workingSlide) return null;

  const isModified = Boolean(overrides[workingSlide.id]);
  const selectedMask = workingSlide.masks.find((m) => m.id === selectedMaskId) || null;
  const labelCount = workingSlide.masks.filter((m) => m.type === 'label').length;
  const hideCount = workingSlide.masks.filter((m) => m.type === 'hide').length;

  const stepSlide = (delta: number) => {
    const idx = currentSys.slides.findIndex((s) => s.id === workingSlide.id);
    const next = idx + delta;
    if (next >= 0 && next < currentSys.slides.length) {
      setSlideId(currentSys.slides[next].id);
    }
  };

  const handleLayerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== layerRef.current || e.button !== 0) return;
    const rect = layerRef.current.getBoundingClientRect();
    const startPctX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const startPctY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    const newId = `${workingSlide.id}-custom-${Date.now()}`;
    const newMask: MaskItem = {
      id: newId,
      type: drawType,
      number: drawType === 'label' ? labelCount + 1 : undefined,
      rawText: drawType === 'label' ? 'New structure' : 'Hidden region',
      answer: drawType === 'label' ? 'New structure' : '',
      synonyms: [],
      x: Number(startPctX.toFixed(2)),
      y: Number(startPctY.toFixed(2)),
      w: 1,
      h: 1,
    };
    setSelectedMaskId(newId);
    setWorkingSlide({ ...workingSlide, masks: [...workingSlide.masks, newMask] });
    interactionRef.current = {
      mode: 'draw',
      maskId: newId,
      startPctX,
      startPctY,
      moved: false,
    };
  };

  const handleExport = () => {
    const payload = { version: 1, exportedAt: new Date().toISOString(), slides: overrides };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'overrides.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        onReplaceAllOverrides(parsed.slides || parsed);
        showToast('已匯入 overrides.json');
      } catch {
        alert('JSON 格式錯誤');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div className="mx-auto flex max-w-[1480px] flex-col gap-4 px-4 py-4">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg border border-teal-500/40 bg-zinc-950/90 px-4 py-2 text-xs font-semibold text-teal-300 shadow-lg backdrop-blur-md">
          {toast}
        </div>
      )}

      {/* Top Toolbar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={currentSys.id}
            onChange={(e) => {
              const nextSysId = e.target.value;
              setSystemId(nextSysId);
              const nextSys = mergedData.systems.find((s) => s.id === nextSysId);
              if (nextSys?.slides[0]) setSlideId(nextSys.slides[0].id);
            }}
            className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium dark:border-zinc-800 dark:bg-zinc-900"
          >
            {mergedData.systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.zhName} ({s.name})
              </option>
            ))}
          </select>

          <select
            value={workingSlide.id}
            onChange={(e) => setSlideId(e.target.value)}
            className="h-9 max-w-[260px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium dark:border-zinc-800 dark:bg-zinc-900"
          >
            {currentSys.slides.map((sl) => (
              <option key={sl.id} value={sl.id}>
                {overrides[sl.id] ? '★ ' : ''}P{String(sl.pageNumber).padStart(2, '0')} — {sl.organ || '未指定'} (
                {sl.masks.filter((m) => m.type === 'label').length} 題)
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" onClick={() => stepSlide(-1)}>
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>上一頁</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => stepSlide(1)}>
              <span>下一頁</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setTranslucent((t) => !t)}>
            {translucent ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{translucent ? '實心預覽' : '半透明預覽'}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!isModified}
            onClick={() => {
              if (!confirm('確定還原此頁為預設遮罩？')) return;
              onDeleteSlideOverride(workingSlide.id);
              showToast('已還原為預設遮罩');
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>還原預設</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            <span>匯出 overrides.json</span>
          </Button>
          <label className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>匯入 JSON</span>
            <input type="file" accept=".json,application/json" onChange={handleImport} hidden />
          </label>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_340px]">
        <div className="flex flex-col gap-2.5">
          <Card className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-xs">
            <span className="font-semibold text-zinc-500 dark:text-zinc-400">拖曳空白處框選新增：</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
              <input
                type="radio"
                name="drawType"
                checked={drawType === 'label'}
                onChange={() => setDrawType('label')}
                className="accent-teal-600"
              />
              <span>編號考題遮罩 (#N)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
              <input
                type="radio"
                name="drawType"
                checked={drawType === 'hide'}
                onChange={() => setDrawType('hide')}
                className="accent-teal-600"
              />
              <span>純隱藏遮罩 (頁首/頁尾/圖例)</span>
            </label>
          </Card>

          <div className="flex items-center justify-center overflow-hidden rounded-xl border border-zinc-800 bg-[#0c0e12] p-3">
            <div className="relative inline-block leading-none select-none">
              <img
                src={workingSlide.image}
                alt="Editor slide"
                draggable={false}
                className="block max-h-[70vh] w-auto max-w-full"
              />
              <div
                ref={layerRef}
                onPointerDown={handleLayerPointerDown}
                className="absolute inset-0 cursor-crosshair touch-none"
              >
                {workingSlide.masks.map((m) => {
                  const selected = m.id === selectedMaskId;
                  return (
                    <div
                      key={m.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedMaskId(m.id);
                        interactionRef.current = {
                          mode: 'move',
                          maskId: m.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: m.x,
                          origY: m.y,
                          moved: false,
                        };
                      }}
                      style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }}
                      className={cn(
                        'absolute flex items-center justify-center rounded-[3px] cursor-move border-2',
                        m.type === 'label'
                          ? translucent
                            ? 'border-sky-400 bg-sky-500/30'
                            : 'border-sky-400 bg-zinc-800'
                          : translucent
                            ? 'border-zinc-400 bg-zinc-900/45'
                            : 'border-zinc-400 bg-zinc-950',
                        selected && 'z-10 border-yellow-300 ring-2 ring-yellow-300/60',
                      )}
                    >
                      <span className="pointer-events-none rounded bg-zinc-950/85 px-1 py-0.5 font-mono text-[10px] font-bold text-white">
                        {m.type === 'label' ? `#${m.number}` : '隱藏'}
                      </span>
                      {selected &&
                        (['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                          <div
                            key={h}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              interactionRef.current = {
                                mode: 'resize',
                                maskId: m.id,
                                handle: h,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                origX: m.x,
                                origY: m.y,
                                origW: m.w,
                                origH: m.h,
                                moved: false,
                              };
                            }}
                            className={cn(
                              'absolute h-2.5 w-2.5 rounded-xs border border-zinc-950 bg-yellow-300',
                              h === 'nw' && '-top-1 -left-1 cursor-nwse-resize',
                              h === 'ne' && '-top-1 -right-1 cursor-nesw-resize',
                              h === 'sw' && '-bottom-1 -left-1 cursor-nesw-resize',
                              h === 'se' && '-bottom-1 -right-1 cursor-nwse-resize',
                            )}
                          />
                        ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <aside className="flex flex-col gap-3">
          <Card className="flex flex-col gap-3 p-4">
            <h3 className="text-sm font-bold">投影片設定</h3>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={workingSlide.included !== false}
                onChange={(e) => commitSlide({ ...workingSlide, included: e.target.checked })}
                className="accent-teal-600"
              />
              <span>納入測驗題庫</span>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-500">
              <span>器官名稱</span>
              <input
                type="text"
                value={workingSlide.organ}
                onChange={(e) => setWorkingSlide({ ...workingSlide, organ: e.target.value })}
                onBlur={() => commitSlide(workingSlide)}
                className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </label>
          </Card>

          <Card className="flex flex-col gap-3 p-4">
            <h3 className="text-sm font-bold">
              {selectedMask
                ? selectedMask.type === 'label'
                  ? `考題遮罩 #${selectedMask.number}`
                  : '純隱藏遮罩'
                : '點選左側遮罩以編輯'}
            </h3>
            {selectedMask && (
              <>
                {selectedMask.type === 'label' && (
                  <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-500">
                    <span>標準答案（英文）</span>
                    <input
                      type="text"
                      value={selectedMask.answer || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setWorkingSlide({
                          ...workingSlide,
                          masks: workingSlide.masks.map((m) =>
                            m.id === selectedMask.id ? { ...m, answer: val } : m,
                          ),
                        });
                      }}
                      onBlur={() => commitSlide(workingSlide)}
                      className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 font-mono text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </label>
                )}
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    const nextMasks = workingSlide.masks.filter((m) => m.id !== selectedMask.id);
                    setSelectedMaskId(null);
                    commitSlide({ ...workingSlide, masks: nextMasks });
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>刪除此遮罩</span>
                </Button>
              </>
            )}
          </Card>

          <Card className="flex flex-col gap-2 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">遮罩清單</h3>
              <Badge tone="neutral">
                考題 {labelCount} / 隱藏 {hideCount}
              </Badge>
            </div>
            <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
              {workingSlide.masks.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMaskId(m.id)}
                  className={cn(
                    'flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs cursor-pointer',
                    m.id === selectedMaskId
                      ? 'border-teal-500 bg-teal-500/10'
                      : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60',
                  )}
                >
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white',
                      m.type === 'label' ? 'bg-sky-600' : 'bg-zinc-600',
                    )}
                  >
                    {m.type === 'label' ? `#${m.number}` : '隱藏'}
                  </span>
                  <span className="truncate">{m.type === 'label' ? m.answer : m.rawText || '隱藏區域'}</span>
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
