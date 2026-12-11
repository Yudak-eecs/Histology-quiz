import { useState } from 'react';
import { BookOpen, Check, Play, RotateCcw, Timer, Zap } from 'lucide-react';
import type { ExamRecord, QuestionType, QuizData, StatsData } from '../types';
import { buildQuestionPool, cn } from '../lib/utils';
import { Badge, Button, Card } from '../components/ui/primitives';

interface HomeViewProps {
  data: QuizData;
  stats: StatsData;
  wrongbookCount: number;
  examHistory: ExamRecord[];
  onStartPractice: (opts: {
    systemIds: string[];
    questionType: 'all' | QuestionType;
    shuffle: boolean;
    onlyWrongbook: boolean;
    maxCount?: number;
  }) => void;
  onStartExam: (opts: {
    systemIds: string[];
    questionType: 'all' | QuestionType;
    maxCount: number;
    secondsPerQuestion: number;
  }) => void;
}

export function HomeView({
  data,
  stats,
  wrongbookCount,
  examHistory,
  onStartPractice,
  onStartExam,
}: HomeViewProps) {
  const systems = data.systems;
  const [selectedIds, setSelectedIds] = useState<string[]>(() => systems.map((s) => s.id));
  const [modeTab, setModeTab] = useState<'practice' | 'exam'>('practice');

  // Practice settings
  const [pracType, setPracType] = useState<'all' | QuestionType>('all');
  const [pracOrder, setPracOrder] = useState<'random' | 'sequential'>('random');
  const [pracWrongOnly, setPracWrongOnly] = useState(false);

  // Exam settings
  const [examType, setExamType] = useState<'all' | QuestionType>('all');
  const [examCount, setExamCount] = useState<number>(20);
  const [examSecOption, setExamSecOption] = useState<string>('45');
  const [examCustomSec, setExamCustomSec] = useState<number>(40);

  const totalSlides = systems.reduce((acc, s) => acc + s.slides.filter((sl) => sl.included !== false).length, 0);
  const allQuestions = buildQuestionPool(data, {
    systemIds: systems.map((s) => s.id),
    questionType: 'all',
  });
  const accPct = stats.totalAnswered > 0 ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100) : 0;

  const toggleSystem = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleLaunch = () => {
    if (!selectedIds.length) {
      alert('請至少選擇一個系統！');
      return;
    }
    if (modeTab === 'practice') {
      onStartPractice({
        systemIds: selectedIds,
        questionType: pracType,
        shuffle: pracOrder === 'random',
        onlyWrongbook: pracWrongOnly,
      });
    } else {
      const rawSec = examSecOption === 'custom' ? examCustomSec : parseInt(examSecOption, 10);
      const sec = Math.min(300, Math.max(10, Number.isNaN(rawSec) ? 45 : rawSec));
      onStartExam({
        systemIds: selectedIds,
        questionType: examType,
        maxCount: examCount,
        secondsPerQuestion: sec,
      });
    }
  };

  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-6 px-4 py-6">
      {/* Compact Header & Metrics Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111114] lg:flex-row lg:items-center">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-teal-600 dark:text-teal-400">
            Histology Practical Workbench
          </span>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl">
            組織學實驗跑台測驗系統
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            全頁實心編號遮蔽・純英文填空・WebP 極速預載・不提供字數提示
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="text-lg font-bold font-mono text-zinc-900 dark:text-zinc-50">{totalSlides}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">組織玻片</div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="text-lg font-bold font-mono text-zinc-900 dark:text-zinc-50">{allQuestions.length}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">總題庫數</div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="text-lg font-bold font-mono text-teal-600 dark:text-teal-400">
              {stats.totalAnswered > 0 ? `${accPct}%` : '—'}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">累積答對率</div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="text-lg font-bold font-mono text-zinc-900 dark:text-zinc-50">{wrongbookCount}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">待複習錯題</div>
          </div>
        </div>
      </div>

      {/* 4 System Cards Grid */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
            1. 選擇測驗系統（已選 {selectedIds.length} / {systems.length}）
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(systems.map((s) => s.id))}
              className="text-xs font-medium text-teal-600 hover:underline dark:text-teal-400 cursor-pointer"
            >
              全選
            </button>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-medium text-zinc-500 hover:underline dark:text-zinc-400 cursor-pointer"
            >
              清除
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {systems.map((sys) => {
            const isSelected = selectedIds.includes(sys.id);
            const activeSlides = sys.slides.filter((sl) => sl.included !== false);
            const thumb = activeSlides[0]?.image;
            const qCount = buildQuestionPool(data, { systemIds: [sys.id], questionType: 'all' }).length;
            const sysStat = stats.bySystem[sys.id] || { answered: 0, correct: 0 };
            const sysPct = sysStat.answered > 0 ? Math.round((sysStat.correct / sysStat.answered) * 100) : 0;

            return (
              <div
                key={sys.id}
                onClick={() => toggleSystem(sys.id)}
                role="checkbox"
                aria-checked={isSelected}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    toggleSystem(sys.id);
                  }
                }}
                className={cn(
                  'group relative flex flex-col overflow-hidden rounded-xl border bg-white transition-all cursor-pointer dark:bg-[#111114]',
                  isSelected
                    ? 'border-teal-500 ring-1 ring-teal-500/40 dark:border-teal-500/80'
                    : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700',
                )}
              >
                {/* Thumbnail Preview */}
                <div className="relative h-28 w-full overflow-hidden bg-zinc-900">
                  {thumb && (
                    <img
                      src={thumb}
                      alt={sys.zhName}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover opacity-85 transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                  <span
                    className={cn(
                      'absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full border text-xs transition-colors',
                      isSelected
                        ? 'border-teal-400 bg-teal-500 text-zinc-950'
                        : 'border-white/40 bg-black/40 text-transparent',
                    )}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                  <div className="absolute bottom-2 left-3 right-3 flex items-end justify-between text-white">
                    <span className="text-sm font-bold leading-tight">{sys.zhName}</span>
                    <span className="font-mono text-[11px] text-zinc-300">{activeSlides.length} 片</span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                  <div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">{sys.name}</div>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="text-zinc-600 dark:text-zinc-300 font-medium">{qCount} 題</span>
                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {sysStat.answered > 0 ? `掌握度 ${sysPct}%` : '尚未練習'}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                      <div className="h-full rounded-full bg-teal-500" style={{ width: `${sysPct}%` }} />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartPractice({
                        systemIds: [sys.id],
                        questionType: 'all',
                        shuffle: true,
                        onlyWrongbook: false,
                      });
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    <span>單科開刷</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Unified Launch Panel + Quick Start */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => setModeTab('practice')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
                  modeTab === 'practice'
                    ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
                )}
              >
                <BookOpen className="h-4 w-4" />
                <span>自由練習模式</span>
              </button>
              <button
                type="button"
                onClick={() => setModeTab('exam')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
                  modeTab === 'exam'
                    ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
                )}
              >
                <Timer className="h-4 w-4" />
                <span>模擬跑台考模式</span>
              </button>
            </div>

            <Badge tone={modeTab === 'practice' ? 'teal' : 'amber'}>
              {modeTab === 'practice' ? '不限時・即時解析與揭露原圖' : '圖片載入完成後開始倒數'}
            </Badge>
          </div>

          {modeTab === 'practice' ? (
            <div className="mt-4 flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span>題型篩選</span>
                  <select
                    value={pracType}
                    onChange={(e) => setPracType(e.target.value as 'all' | QuestionType)}
                    className="h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="all">全部題型（構造題 + 器官題）</option>
                    <option value="structure">僅構造辨識題（編號 #N）</option>
                    <option value="organ">僅器官辨識題</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span>出題順序</span>
                  <select
                    value={pracOrder}
                    onChange={(e) => setPracOrder(e.target.value as 'random' | 'sequential')}
                    className="h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="random">隨機抽題</option>
                    <option value="sequential">依簡報頁序</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pracWrongOnly}
                  disabled={wrongbookCount === 0}
                  onChange={(e) => setPracWrongOnly(e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
                <span>僅練習錯題本（目前累積 {wrongbookCount} 題）</span>
              </label>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                <span>題型設定</span>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as 'all' | QuestionType)}
                  className="h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value="all">綜合實考（構造 + 器官）</option>
                  <option value="structure">僅構造辨識題</option>
                  <option value="organ">僅器官辨識題</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                <span>總題數</span>
                <select
                  value={examCount}
                  onChange={(e) => setExamCount(Number(e.target.value))}
                  className="h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value={10}>10 題（快速測驗）</option>
                  <option value={20}>20 題（標準跑台）</option>
                  <option value={30}>30 題（進階跑台）</option>
                  <option value={50}>50 題（大範圍模擬）</option>
                  <option value={9999}>全部題目</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                <span>每題倒數秒數</span>
                <select
                  value={examSecOption}
                  onChange={(e) => setExamSecOption(e.target.value)}
                  className="h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value="30">30 秒 / 題（高壓）</option>
                  <option value="45">45 秒 / 題（標準）</option>
                  <option value="60">60 秒 / 題（充裕）</option>
                  <option value="90">90 秒 / 題</option>
                  <option value="custom">自訂秒數...</option>
                </select>
              </label>

              {examSecOption === 'custom' && (
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span>自訂秒數（10–300）</span>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={examCustomSec}
                    onChange={(e) => setExamCustomSec(Number(e.target.value))}
                    className="h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </label>
              )}
            </div>
          )}

          <div className="mt-5">
            <Button
              variant={modeTab === 'practice' ? 'primary' : 'amber'}
              size="lg"
              className="w-full"
              onClick={handleLaunch}
            >
              <Play className="h-4 w-4" />
              <span>{modeTab === 'practice' ? '開始自由練習' : '開始模擬跑台考'}</span>
            </Button>
          </div>
        </Card>

        {/* Quick-Start Actions */}
        <Card className="flex flex-col justify-between gap-2.5 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            一鍵快速啟動
          </div>
          <button
            type="button"
            onClick={() =>
              onStartPractice({
                systemIds: systems.map((s) => s.id),
                questionType: 'all',
                shuffle: true,
                onlyWrongbook: false,
                maxCount: 10,
              })
            }
            className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-left transition-colors hover:border-teal-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-teal-500 cursor-pointer"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400">
              <Zap className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">快速刷 10 題</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">全系統隨機・即時解析</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onStartExam({
                systemIds: systems.map((s) => s.id),
                questionType: 'all',
                maxCount: 20,
                secondsPerQuestion: 45,
              })
            }
            className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-left transition-colors hover:border-amber-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-amber-500 cursor-pointer"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Timer className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">標準跑台 20 題</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">全系統綜合・45 秒 / 題</div>
            </div>
          </button>

          <button
            type="button"
            disabled={wrongbookCount === 0}
            onClick={() =>
              onStartPractice({
                systemIds: systems.map((s) => s.id),
                questionType: 'all',
                shuffle: true,
                onlyWrongbook: true,
              })
            }
            className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-left transition-colors hover:border-red-500 disabled:opacity-45 disabled:cursor-not-allowed dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-red-500 cursor-pointer"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-500/15 text-red-600 dark:text-red-400">
              <RotateCcw className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">重練錯題本</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {wrongbookCount > 0 ? `目前累積 ${wrongbookCount} 題待複習` : '目前沒有錯題'}
              </div>
            </div>
          </button>
        </Card>
      </div>

      {/* Recent Exam History */}
      {examHistory.length > 0 && (
        <Card className="p-5">
          <h3 className="mb-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200">最近模擬跑台紀錄</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="py-2 pr-4 font-medium">時間</th>
                  <th className="py-2 pr-4 font-medium">範圍</th>
                  <th className="py-2 pr-4 font-medium">每題限時</th>
                  <th className="py-2 pr-4 font-medium">答對 / 總題數</th>
                  <th className="py-2 font-medium">得分</th>
                </tr>
              </thead>
              <tbody>
                {examHistory.slice(0, 6).map((ex) => (
                  <tr key={ex.finishedAt} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800/60">
                    <td className="py-2.5 pr-4 text-xs text-zinc-500 dark:text-zinc-400">
                      {new Date(ex.finishedAt).toLocaleString('zh-TW', { hour12: false })}
                    </td>
                    <td className="py-2.5 pr-4 text-zinc-800 dark:text-zinc-200">{ex.scopeLabel}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs">{ex.secondsPerQuestion}s</td>
                    <td className="py-2.5 pr-4 font-mono text-xs">
                      {ex.score} / {ex.total}
                    </td>
                    <td className="py-2.5">
                      <Badge tone={ex.pct >= 70 ? 'teal' : 'red'}>{ex.pct}%</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
