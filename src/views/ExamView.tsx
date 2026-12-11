import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eye, EyeOff, Flag, Lock, Timer, X } from 'lucide-react';
import type { ExamAnswerRecord, ExamRecord, QuizQuestion, SlideData } from '../types';
import { gradeAnswer } from '../lib/grading';
import { preloadSlideUrls } from '../lib/preloader';
import { cn } from '../lib/utils';
import { SlideViewer } from '../components/SlideViewer';
import { Badge, Button, Card } from '../components/ui/primitives';

interface ExamViewProps {
  questions: QuizQuestion[];
  secondsPerQuestion: number;
  scopeLabel: string;
  findSlide: (slideId: string) => SlideData | null;
  onFinishExam: (record: ExamRecord, wrongItems: { question: QuizQuestion; userInput: string }[]) => void;
  onUpdateExamHistory: (finishedAt: number, patch: Partial<ExamRecord>) => void;
  onReviewJudgeChange: (q: QuizQuestion, wasCorrect: boolean, nowCorrect: boolean, userInput: string) => void;
  onExit: () => void;
}

export function ExamView({
  questions,
  secondsPerQuestion,
  scopeLabel,
  findSlide,
  onFinishExam,
  onUpdateExamHistory,
  onReviewJudgeChange,
  onExit,
}: ExamViewProps) {
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [remaining, setRemaining] = useState(secondsPerQuestion);
  const [imageReady, setImageReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const [answers, setAnswers] = useState<ExamAnswerRecord[]>([]);
  const [finished, setFinished] = useState(false);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [reviewRevealed, setReviewRevealed] = useState(true);

  const inputRef = useRef<HTMLInputElement>(null);
  const inputValRef = useRef('');
  inputValRef.current = input;

  const currentQ = questions[index];
  const slide = currentQ ? findSlide(currentQ.slideId) : null;

  // Preload next 4 slides
  useEffect(() => {
    if (finished) return;
    const urls: string[] = [];
    for (let offset = 1; offset <= 4; offset += 1) {
      const nq = questions[index + offset];
      if (!nq) break;
      const ns = findSlide(nq.slideId);
      if (ns) urls.push(ns.image);
    }
    preloadSlideUrls(urls);
  }, [index, finished, questions, findSlide]);

  const finalizeExam = useCallback(
    (finalAnswers: ExamAnswerRecord[]) => {
      const ts = Date.now();
      const score = finalAnswers.filter((a) => a.grade.isCorrect).length;
      const total = finalAnswers.length;
      const pct = total > 0 ? Math.round((score / total) * 100) : 0;
      const wrongItems = finalAnswers
        .filter((a) => !a.grade.isCorrect)
        .map((a) => ({ question: a.question, userInput: a.userInput }));

      setFinished(true);
      setFinishedAt(ts);
      setReviewIdx(0);
      setReviewRevealed(true);
      onFinishExam(
        {
          finishedAt: ts,
          scopeLabel,
          secondsPerQuestion,
          score,
          total,
          pct,
        },
        wrongItems,
      );
    },
    [onFinishExam, scopeLabel, secondsPerQuestion],
  );

  const commitQuestion = useCallback(
    (rawInput: string, timedOut: boolean, abortRest = false) => {
      if (!currentQ) return;
      const graded = gradeAnswer(rawInput, currentQ.answer, currentQ.synonyms);
      const nextAnswers = [...answers, { question: currentQ, userInput: rawInput.trim(), timedOut, grade: graded }];

      if (abortRest) {
        for (let k = index + 1; k < questions.length; k += 1) {
          const remQ = questions[k];
          nextAnswers.push({
            question: remQ,
            userInput: '',
            timedOut: false,
            grade: gradeAnswer('', remQ.answer, remQ.synonyms),
          });
        }
        setAnswers(nextAnswers);
        finalizeExam(nextAnswers);
        return;
      }

      if (index + 1 < questions.length) {
        setAnswers(nextAnswers);
        setIndex((i) => i + 1);
        setInput('');
        setRemaining(secondsPerQuestion);
        setImageReady(false);
      } else {
        setAnswers(nextAnswers);
        finalizeExam(nextAnswers);
      }
    },
    [answers, currentQ, finalizeExam, index, questions, secondsPerQuestion],
  );

  // Fair timer: only counts down once slide image is ready!
  useEffect(() => {
    if (finished || !imageReady) return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          commitQuestion(inputValRef.current, true, false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [finished, imageReady, index, commitQuestion]);

  useEffect(() => {
    if (!finished) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [index, finished]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false);
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!finished && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setFullscreen((fs) => !fs);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, fullscreen]);

  if (finished) {
    const score = answers.filter((a) => a.grade.isCorrect).length;
    const total = answers.length;
    const pct = total > 0 ? Math.round((score / total) * 100) : 0;
    const active = answers[reviewIdx];
    const activeSlide = active ? findSlide(active.question.slideId) : null;

    const judgeReview = (nowCorrect: boolean) => {
      if (!active || active.grade.isCorrect === nowCorrect) return;
      const wasCorrect = active.grade.isCorrect;
      const updated = answers.map((a, idx) =>
        idx === reviewIdx ? { ...a, grade: { ...a.grade, isCorrect: nowCorrect, manualOverride: true } } : a,
      );
      setAnswers(updated);
      onReviewJudgeChange(active.question, wasCorrect, nowCorrect, active.userInput);
      if (finishedAt !== null) {
        const nextScore = updated.filter((a) => a.grade.isCorrect).length;
        const nextPct = updated.length > 0 ? Math.round((nextScore / updated.length) * 100) : 0;
        onUpdateExamHistory(finishedAt, { score: nextScore, pct: nextPct });
      }
    };

    return (
      <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-4 py-6">
        <Card className="flex flex-wrap items-center justify-between gap-5 p-6">
          <div className="flex items-center gap-5">
            <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full bg-teal-600 text-white dark:bg-teal-500 dark:text-zinc-950">
              <span className="font-mono text-2xl font-extrabold leading-none">{pct}%</span>
              <span className="mt-0.5 text-[11px] font-semibold">
                {score}/{total}
              </span>
            </div>
            <div>
              <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">模擬跑台考成績結算</h2>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                範圍：{scopeLabel}・每題限時 {secondsPerQuestion} 秒・錯題已自動收入錯題本
              </p>
            </div>
          </div>

          <Button variant="primary" onClick={onExit}>
            返回工作台
          </Button>
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="flex max-h-[72vh] flex-col p-3.5">
            <h3 className="mb-2.5 text-sm font-semibold text-zinc-800 dark:text-zinc-200">逐題檢討清單</h3>
            <div className="flex flex-col gap-1.5 overflow-y-auto pr-1">
              {answers.map((item, idx) => (
                <button
                  key={`${item.question.key}-${idx}`}
                  type="button"
                  onClick={() => setReviewIdx(idx)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer',
                    idx === reviewIdx
                      ? 'border-teal-500 bg-teal-500/10'
                      : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700',
                  )}
                >
                  <span className="font-mono text-xs font-bold text-zinc-500">#{idx + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.question.answer}
                    </div>
                    <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      你的作答：{item.userInput || (item.timedOut ? '超時空白' : '空白')}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'text-sm font-bold',
                      item.grade.isCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
                    )}
                  >
                    {item.grade.isCorrect ? '✓' : '✕'}
                  </span>
                </button>
              ))}
            </div>
          </Card>

          {active && activeSlide && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">{active.question.systemName}</Badge>
                  <Badge tone="teal">
                    {active.question.questionType === 'organ'
                      ? '器官辨識題'
                      : `構造辨識題 #${active.question.maskNumber}`}
                  </Badge>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setReviewRevealed((r) => !r)}>
                  {reviewRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  <span>{reviewRevealed ? '恢復遮罩' : '顯示原圖標註'}</span>
                </Button>
              </div>

              <div className="h-[46vh] min-h-[300px]">
                <SlideViewer
                  slide={activeSlide}
                  targetMaskId={active.question.maskId}
                  mode={active.question.questionType}
                  revealed={reviewRevealed}
                />
              </div>

              <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex flex-col gap-1">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    標準答案：<strong className="font-mono text-zinc-900 dark:text-zinc-50">{active.question.answer}</strong>
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    你的作答：<span className="font-mono">{active.userInput || '(空白)'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={active.grade.isCorrect ? 'primary' : 'outline'}
                    onClick={() => judgeReview(true)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>改判正確</span>
                  </Button>
                  <Button
                    size="sm"
                    variant={!active.grade.isCorrect ? 'destructive' : 'outline'}
                    onClick={() => judgeReview(false)}
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>改判錯誤</span>
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!currentQ || !slide) return null;

  const pct = Math.round((remaining / secondsPerQuestion) * 100);
  const isUrgent = remaining <= 10;
  const isWarning = !isUrgent && remaining <= 20;

  return (
    <div className="mx-auto grid max-w-[1520px] grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="amber">模擬跑台考</Badge>
          <Badge tone="teal">
            {currentQ.questionType === 'organ' ? '器官辨識題' : `構造辨識題 #${currentQ.maskNumber}`}
          </Badge>
          <span className="ml-auto font-mono text-xs text-zinc-500 dark:text-zinc-400">
            第 {index + 1} / {questions.length} 題
          </span>
        </div>

        <div className="h-[44vh] min-h-[280px] lg:h-[78vh] lg:min-h-[480px]">
          <SlideViewer
            slide={slide}
            targetMaskId={currentQ.maskId}
            mode={currentQ.questionType}
            revealed={false}
            onImageReady={() => setImageReady(true)}
            fullscreenExternal={fullscreen}
            onToggleFullscreen={setFullscreen}
          />
        </div>
      </div>

      <aside className="flex flex-col gap-3">
        {/* Precision Fair Timer */}
        <Card
          className={cn(
            'p-4 transition-colors',
            isUrgent
              ? 'border-red-500/60 bg-red-500/10'
              : isWarning
                ? 'border-amber-500/50 bg-amber-500/5'
                : '',
          )}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              <Timer className="h-3.5 w-3.5" />
              <span>{imageReady ? '本題剩餘時間' : '等待玻片載入（暫停計時）'}</span>
            </span>
            <span
              className={cn(
                'font-mono text-2xl font-bold tabular-nums',
                isUrgent
                  ? 'text-red-600 dark:text-red-400'
                  : isWarning
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-900 dark:text-zinc-50',
              )}
            >
              {remaining}s
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className={cn(
                'h-full transition-all duration-300',
                isUrgent ? 'bg-red-500' : isWarning ? 'bg-amber-500' : 'bg-teal-500',
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
        </Card>

        <Card className="flex flex-col gap-4 p-5">
          <div className="text-base font-bold leading-snug text-zinc-900 dark:text-zinc-50">
            {currentQ.prompt}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitQuestion(input, false, false);
            }}
            autoComplete="off"
            className="flex flex-col gap-3"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="請輸入英文答案..."
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="h-12 w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 font-mono text-base text-zinc-900 placeholder:text-zinc-400 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <Button type="submit" variant="amber" size="lg" className="w-full">
              <Lock className="h-4 w-4" />
              <span>{index + 1 < questions.length ? '鎖定並跳下一題 (Enter)' : '交卷並結算成績 (Enter)'}</span>
            </Button>
          </form>

          <div className="flex justify-start">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (confirm('確定要提前交卷嗎？未作答的題目將不予計分。')) {
                  commitQuestion(input, false, true);
                }
              }}
            >
              <Flag className="h-3.5 w-3.5" />
              <span>中途結束交卷</span>
            </Button>
          </div>
        </Card>
      </aside>
    </div>
  );
}
