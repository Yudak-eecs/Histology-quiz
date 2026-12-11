import { useCallback, useEffect, useMemo, useState } from 'react';
import type { QuestionType, QuizData, QuizQuestion, SlideData, SlideOverride, ThemeMode, ViewName } from './types';
import { Storage } from './lib/storage';
import { buildQuestionPool, mergeOverrides } from './lib/utils';
import { Header } from './components/Header';
import { Card, Skeleton } from './components/ui/primitives';
import { HomeView } from './views/HomeView';
import { PracticeView } from './views/PracticeView';
import { ExamView } from './views/ExamView';
import { WrongbookView } from './views/WrongbookView';
import { MaskEditorView } from './views/MaskEditorView';

export function App() {
  const [baseData, setBaseData] = useState<QuizData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => Storage.getTheme());
  const [view, setView] = useState<ViewName>('home');

  const [overrides, setOverrides] = useState<Record<string, SlideOverride>>(() => Storage.getOverrides());
  const [wrongbook, setWrongbook] = useState(() => Storage.getWrongbook());
  const [stats, setStats] = useState(() => Storage.getStats());
  const [examHistory, setExamHistory] = useState(() => Storage.getExamHistory());

  const [practiceSession, setPracticeSession] = useState<{
    id: number;
    questions: QuizQuestion[];
  } | null>(null);

  const [examSession, setExamSession] = useState<{
    id: number;
    questions: QuizQuestion[];
    secondsPerQuestion: number;
    scopeLabel: string;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.theme = theme;
    Storage.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    fetch('./data/quiz-data.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<QuizData>;
      })
      .then((json) => {
        if (active) setBaseData(json);
      })
      .catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : '題庫載入失敗');
      });
    return () => {
      active = false;
    };
  }, []);

  const mergedData = useMemo(() => {
    if (!baseData) return null;
    return mergeOverrides(baseData, overrides);
  }, [baseData, overrides]);

  const findSlide = useCallback(
    (slideId: string): SlideData | null => {
      if (!mergedData) return null;
      for (const sys of mergedData.systems) {
        const found = sys.slides.find((s) => s.id === slideId);
        if (found) return found;
      }
      return null;
    },
    [mergedData],
  );

  const handleStartPractice = (opts: {
    systemIds: string[];
    questionType: 'all' | QuestionType;
    shuffle: boolean;
    onlyWrongbook: boolean;
    maxCount?: number;
  }) => {
    if (!mergedData) return;
    let pool = buildQuestionPool(mergedData, {
      systemIds: opts.systemIds,
      questionType: opts.questionType,
      shuffle: opts.shuffle,
      onlyWrongbook: opts.onlyWrongbook,
      wrongbook,
    });
    if (!pool.length) {
      alert(opts.onlyWrongbook ? '所選範圍內目前沒有錯題！' : '所選範圍內沒有可用題目！');
      return;
    }
    if (opts.maxCount && opts.maxCount > 0) {
      pool = pool.slice(0, opts.maxCount);
    }
    setPracticeSession({ id: Date.now(), questions: pool });
    setView('practice');
  };

  const handleStartExam = (opts: {
    systemIds: string[];
    questionType: 'all' | QuestionType;
    maxCount: number;
    secondsPerQuestion: number;
  }) => {
    if (!mergedData) return;
    const pool = buildQuestionPool(mergedData, {
      systemIds: opts.systemIds,
      questionType: opts.questionType,
      shuffle: true,
    });
    if (!pool.length) {
      alert('所選範圍內沒有可用題目！');
      return;
    }
    const scopeLabel = mergedData.systems
      .filter((s) => opts.systemIds.includes(s.id))
      .map((s) => s.zhName)
      .join('、');

    setExamSession({
      id: Date.now(),
      questions: pool.slice(0, opts.maxCount),
      secondsPerQuestion: opts.secondsPerQuestion,
      scopeLabel,
    });
    setView('exam');
  };

  const focusMeta =
    view === 'practice' && practiceSession
      ? {
          title: '自由練習',
          current: 1,
          total: practiceSession.questions.length,
          tone: 'teal' as const,
          onExit: () => setView('home'),
        }
      : view === 'exam' && examSession
        ? {
            title: '模擬跑台考',
            current: 1,
            total: examSession.questions.length,
            tone: 'amber' as const,
            onExit: () => {
              if (confirm('確定要離開模擬跑台考嗎？')) setView('home');
            },
          }
        : null;

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        view={view}
        onNavigate={setView}
        wrongbookCount={Object.keys(wrongbook).length}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        focusMeta={focusMeta}
      />

      <main className="flex-1">
        {loadError ? (
          <Card className="mx-auto my-12 max-w-md p-8 text-center">
            <h2 className="text-lg font-bold">題庫載入失敗</h2>
            <p className="mt-2 text-sm text-zinc-500">{loadError}</p>
          </Card>
        ) : !mergedData ? (
          <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-4 py-6">
            <Skeleton className="h-28 w-full rounded-xl" />
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <Skeleton className="h-52 rounded-xl" />
              <Skeleton className="h-52 rounded-xl" />
              <Skeleton className="h-52 rounded-xl" />
              <Skeleton className="h-52 rounded-xl" />
            </div>
          </div>
        ) : view === 'home' ? (
          <HomeView
            data={mergedData}
            stats={stats}
            wrongbookCount={Object.keys(wrongbook).length}
            examHistory={examHistory}
            onStartPractice={handleStartPractice}
            onStartExam={handleStartExam}
          />
        ) : view === 'practice' ? (
          practiceSession ? (
            <PracticeView
              key={practiceSession.id}
              questions={practiceSession.questions}
              findSlide={findSlide}
              onAttemptRecorded={(q, isCorrect, userInput) => {
                setStats(Storage.recordAttempt(q.systemId, isCorrect));
                if (isCorrect) setWrongbook(Storage.removeWrong(q.key));
                else setWrongbook(Storage.recordWrong(q, userInput));
              }}
              onManualOverride={(q, wasCorrect, nowCorrect, userInput) => {
                setStats(Storage.adjustAttemptResult(q.systemId, wasCorrect, nowCorrect));
                if (nowCorrect) setWrongbook(Storage.removeWrong(q.key));
                else setWrongbook(Storage.recordWrong(q, userInput));
              }}
              onExit={() => setView('home')}
            />
          ) : (
            <Card className="mx-auto my-12 max-w-md p-8 text-center">
              <h2 className="text-lg font-bold">尚未開始自由練習</h2>
              <p className="mt-2 text-sm text-zinc-500">請回工作台選擇系統與題型。</p>
            </Card>
          )
        ) : view === 'exam' ? (
          examSession ? (
            <ExamView
              key={examSession.id}
              questions={examSession.questions}
              secondsPerQuestion={examSession.secondsPerQuestion}
              scopeLabel={examSession.scopeLabel}
              findSlide={findSlide}
              onFinishExam={(record, wrongItems) => {
                setExamHistory(Storage.saveExamRecord(record));
                let nextWb = Storage.getWrongbook();
                for (const item of wrongItems) {
                  nextWb = Storage.recordWrong(item.question, item.userInput);
                }
                setWrongbook(nextWb);
              }}
              onUpdateExamHistory={(finishedAt, patch) => {
                setExamHistory(Storage.updateExamRecord(finishedAt, patch));
              }}
              onReviewJudgeChange={(q, wasCorrect, nowCorrect, userInput) => {
                setStats(Storage.adjustAttemptResult(q.systemId, wasCorrect, nowCorrect));
                if (nowCorrect) setWrongbook(Storage.removeWrong(q.key));
                else setWrongbook(Storage.recordWrong(q, userInput));
              }}
              onExit={() => setView('home')}
            />
          ) : (
            <Card className="mx-auto my-12 max-w-md p-8 text-center">
              <h2 className="text-lg font-bold">尚未開始模擬跑台考</h2>
              <p className="mt-2 text-sm text-zinc-500">請回工作台設定模擬跑台考。</p>
            </Card>
          )
        ) : view === 'wrongbook' ? (
          <WrongbookView
            wrongbook={wrongbook}
            onStartWrongbookPractice={() =>
              handleStartPractice({
                systemIds: mergedData.systems.map((s) => s.id),
                questionType: 'all',
                shuffle: true,
                onlyWrongbook: true,
              })
            }
            onRemoveItem={(key) => setWrongbook(Storage.removeWrong(key))}
            onClearAll={() => setWrongbook(Storage.clearWrongbook())}
          />
        ) : (
          <MaskEditorView
            mergedData={mergedData}
            overrides={overrides}
            onSaveSlideOverride={(slideId, ov) => setOverrides(Storage.saveSlideOverride(slideId, ov))}
            onDeleteSlideOverride={(slideId) => setOverrides(Storage.deleteSlideOverride(slideId))}
            onReplaceAllOverrides={(all) => setOverrides(Storage.replaceAllOverrides(all))}
          />
        )}
      </main>
    </div>
  );
}
export default App;
