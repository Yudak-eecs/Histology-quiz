import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, EyeOff, Flame, LogOut, Send, SkipForward, X } from 'lucide-react';
import type { GradeResult, QuizQuestion, SlideData } from '../types';
import { gradeAnswer } from '../lib/grading';
import { preloadSlideUrls } from '../lib/preloader';
import { SlideViewer } from '../components/SlideViewer';
import { Badge, Button, Card } from '../components/ui/primitives';

interface PracticeViewProps {
  questions: QuizQuestion[];
  findSlide: (slideId: string) => SlideData | null;
  onAttemptRecorded: (q: QuizQuestion, isCorrect: boolean, userInput: string) => void;
  onManualOverride: (q: QuizQuestion, wasCorrect: boolean, nowCorrect: boolean, userInput: string) => void;
  onExit: () => void;
}

export function PracticeView({
  questions,
  findSlide,
  onAttemptRecorded,
  onManualOverride,
  onExit,
}: PracticeViewProps) {
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [result, setResult] = useState<GradeResult | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);

  const currentQ = questions[index];
  const slide = currentQ ? findSlide(currentQ.slideId) : null;

  // Background preload next 4 slides
  useEffect(() => {
    const urls: string[] = [];
    for (let offset = 1; offset <= 4; offset += 1) {
      const nq = questions[index + offset];
      if (!nq) break;
      const ns = findSlide(nq.slideId);
      if (ns) urls.push(ns.image);
    }
    preloadSlideUrls(urls);
  }, [index, questions, findSlide]);

  useEffect(() => {
    if (!result) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setTimeout(() => nextBtnRef.current?.focus(), 20);
    }
  }, [index, result]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQ || result) return;
    const graded = gradeAnswer(input, currentQ.answer, currentQ.synonyms);
    setResult(graded);
    setAnsweredCount((c) => c + 1);
    if (graded.isCorrect) {
      setCorrectCount((c) => c + 1);
      setStreak((s) => s + 1);
    } else {
      setStreak(0);
    }
    onAttemptRecorded(currentQ, graded.isCorrect, input);
  };

  const handleAdvance = () => {
    if (index + 1 < questions.length) {
      setIndex((i) => i + 1);
      setInput('');
      setResult(null);
      setRevealed(false);
    } else {
      const pct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
      alert(`本次自由練習完成！答對 ${correctCount} / ${answeredCount} 題（${pct}%）`);
      onExit();
    }
  };

  const handleJudge = (nowCorrect: boolean) => {
    if (!currentQ || !result || result.isCorrect === nowCorrect) return;
    const wasCorrect = result.isCorrect;
    setResult({ ...result, isCorrect: nowCorrect, manualOverride: true });
    setCorrectCount((c) => c + (nowCorrect ? 1 : -1));
    setStreak((s) => (nowCorrect ? s + 1 : 0));
    onManualOverride(currentQ, wasCorrect, nowCorrect, result.userInput);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false);
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFullscreen((fs) => !fs);
      } else if (result) {
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          setRevealed((r) => !r);
        } else if (e.key === ' ') {
          e.preventDefault();
          handleAdvance();
        } else if (e.key === '1') {
          handleJudge(true);
        } else if (e.key === '2') {
          handleJudge(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!currentQ || !slide) {
    return (
      <Card className="mx-auto my-12 max-w-md p-8 text-center">
        <h2 className="text-lg font-bold">尚未開始自由練習</h2>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">請回工作台選擇系統與題型。</p>
        <Button variant="primary" className="mt-5" onClick={onExit}>
          返回工作台
        </Button>
      </Card>
    );
  }

  return (
    <div className="mx-auto grid max-w-[1520px] grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      {/* Left: Slide Stage (~72% width on desktop) */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{currentQ.systemName}</Badge>
          <Badge tone="teal">
            {currentQ.questionType === 'organ' ? '器官辨識題' : `構造辨識題 #${currentQ.maskNumber}`}
          </Badge>
          {streak >= 2 && (
            <Badge tone="amber">
              <Flame className="h-3 w-3" />
              <span>連對 {streak}</span>
            </Badge>
          )}
          <span className="ml-auto font-mono text-xs text-zinc-500 dark:text-zinc-400">
            第 {index + 1} / {questions.length} 題・答對 {correctCount} / {answeredCount}
          </span>
        </div>

        <div className="h-[44vh] min-h-[280px] lg:h-[78vh] lg:min-h-[480px]">
          <SlideViewer
            slide={slide}
            targetMaskId={currentQ.maskId}
            mode={currentQ.questionType}
            revealed={revealed}
            fullscreenExternal={fullscreen}
            onToggleFullscreen={setFullscreen}
          />
        </div>
      </div>

      {/* Right: Question & Grading Panel */}
      <aside className="flex flex-col gap-3">
        <Card className="flex flex-col gap-4 p-5">
          <div className="text-base font-bold leading-snug text-zinc-900 dark:text-zinc-50">
            {currentQ.prompt}
          </div>

          <form onSubmit={handleSubmit} autoComplete="off" className="flex flex-col gap-3">
            <input
              ref={inputRef}
              type="text"
              value={input}
              disabled={Boolean(result)}
              onChange={(e) => setInput(e.target.value)}
              placeholder="請輸入英文答案..."
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="h-12 w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 font-mono text-base text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none disabled:opacity-65 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />

            {!result ? (
              <Button type="submit" variant="primary" size="lg" className="w-full">
                <Send className="h-4 w-4" />
                <span>送出批改 (Enter)</span>
              </Button>
            ) : (
              <Button
                ref={nextBtnRef}
                type="button"
                variant="primary"
                size="lg"
                className="w-full"
                onClick={handleAdvance}
              >
                <ArrowRight className="h-4 w-4" />
                <span>{index + 1 < questions.length ? '下一題 (Enter / Space)' : '完成本次練習'}</span>
              </Button>
            )}
          </form>

          {!result ? (
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={handleAdvance}>
                <SkipForward className="h-3.5 w-3.5" />
                <span>跳過此題</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={onExit}>
                <LogOut className="h-3.5 w-3.5" />
                <span>結束返回</span>
              </Button>
            </div>
          ) : (
            <div
              className={
                result.isCorrect
                  ? 'flex flex-col gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-4'
                  : 'flex flex-col gap-3 rounded-lg border border-red-500/35 bg-red-500/10 p-4'
              }
            >
              <div
                className={
                  result.isCorrect
                    ? 'text-sm font-bold text-emerald-700 dark:text-emerald-300'
                    : 'text-sm font-bold text-red-700 dark:text-red-300'
                }
              >
                {result.isCorrect
                  ? result.manualOverride
                    ? '已手動改判為正確'
                    : result.matchType === 'synonym'
                      ? '答對！（同義詞命中）'
                      : '答對！'
                  : result.manualOverride
                    ? '已手動改判為錯誤'
                    : '答錯了（已自動收入錯題本）'}
              </div>

              <div>
                <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">標準答案</div>
                <div className="font-mono text-sm font-bold text-zinc-900 dark:text-zinc-50">{currentQ.answer}</div>
              </div>

              {currentQ.synonyms.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">可接受同義詞</div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-300">{currentQ.synonyms.join(' / ')}</div>
                </div>
              )}

              <div>
                <div className="mb-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">字元比對</div>
                <div className="rounded-md border border-zinc-200 bg-white px-2.5 py-2 font-mono text-xs break-words dark:border-zinc-800 dark:bg-zinc-950/70">
                  {result.diff.map((op, i) => (
                    <span
                      key={i}
                      className={
                        op.op === 'eq'
                          ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                          : op.op === 'ins'
                            ? 'rounded bg-red-500/20 px-0.5 text-red-600 line-through dark:text-red-300'
                            : 'rounded bg-amber-500/20 px-0.5 text-amber-700 underline dark:text-amber-300'
                      }
                    >
                      {op.ch}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-3 dark:border-zinc-800">
                <Button variant="secondary" size="sm" onClick={() => setRevealed((r) => !r)}>
                  {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  <span>{revealed ? '恢復遮罩' : '揭露原圖'}</span>
                </Button>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={result.isCorrect ? 'primary' : 'outline'}
                    onClick={() => handleJudge(true)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>改對</span>
                  </Button>
                  <Button
                    size="sm"
                    variant={!result.isCorrect ? 'destructive' : 'outline'}
                    onClick={() => handleJudge(false)}
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>改錯</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Card>

        <div className="hidden lg:flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400">
          <span>
            <kbd className="rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-800">
              Enter
            </kbd>{' '}
            送出 / 下一題
          </span>
          <span>
            <kbd className="rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-800">
              R
            </kbd>{' '}
            揭露原圖
          </span>
          <span>
            <kbd className="rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-800">
              F
            </kbd>{' '}
            全螢幕
          </span>
        </div>
      </aside>
    </div>
  );
}
