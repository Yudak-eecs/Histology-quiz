import type { ExamRecord, QuizQuestion, SlideOverride, StatsData, ThemeMode, WrongbookEntry } from '../types';

const KEYS = {
  WRONGBOOK: 'histo_quiz_wrongbook_v1',
  STATS: 'histo_quiz_stats_v1',
  OVERRIDES: 'histo_quiz_overrides_v1',
  EXAMS: 'histo_quiz_exams_v1',
  THEME: 'histology_theme_v1',
} as const;

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const Storage = {
  getTheme(): ThemeMode {
    try {
      return localStorage.getItem(KEYS.THEME) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  },

  setTheme(theme: ThemeMode): void {
    try {
      localStorage.setItem(KEYS.THEME, theme);
    } catch {
      // ignore storage errors
    }
  },

  // ---- Wrongbook ----
  getWrongbook(): Record<string, WrongbookEntry> {
    return safeRead<Record<string, WrongbookEntry>>(KEYS.WRONGBOOK, {});
  },

  recordWrong(question: QuizQuestion, userInput: string): Record<string, WrongbookEntry> {
    const wb = this.getWrongbook();
    const prev = wb[question.key];
    wb[question.key] = {
      key: question.key,
      slideId: question.slideId,
      systemId: question.systemId,
      systemName: question.systemName,
      questionType: question.questionType,
      maskId: question.maskId,
      maskNumber: question.maskNumber,
      answer: question.answer,
      lastUserInput: userInput || '',
      wrongCount: (prev ? prev.wrongCount : 0) + 1,
      updatedAt: Date.now(),
    };
    safeWrite(KEYS.WRONGBOOK, wb);
    return wb;
  },

  removeWrong(questionKey: string): Record<string, WrongbookEntry> {
    const wb = this.getWrongbook();
    if (wb[questionKey]) {
      delete wb[questionKey];
      safeWrite(KEYS.WRONGBOOK, wb);
    }
    return wb;
  },

  clearWrongbook(): Record<string, WrongbookEntry> {
    safeWrite(KEYS.WRONGBOOK, {});
    return {};
  },

  // ---- Stats ----
  getStats(): StatsData {
    return safeRead<StatsData>(KEYS.STATS, {
      totalAnswered: 0,
      totalCorrect: 0,
      bySystem: {},
    });
  },

  recordAttempt(systemId: string, isCorrect: boolean): StatsData {
    const stats = this.getStats();
    stats.totalAnswered += 1;
    if (isCorrect) stats.totalCorrect += 1;
    if (!stats.bySystem[systemId]) {
      stats.bySystem[systemId] = { answered: 0, correct: 0 };
    }
    stats.bySystem[systemId].answered += 1;
    if (isCorrect) stats.bySystem[systemId].correct += 1;
    safeWrite(KEYS.STATS, stats);
    return stats;
  },

  adjustAttemptResult(systemId: string, wasCorrect: boolean, nowCorrect: boolean): StatsData {
    if (wasCorrect === nowCorrect) return this.getStats();
    const stats = this.getStats();
    const delta = nowCorrect ? 1 : -1;
    stats.totalCorrect = Math.max(0, stats.totalCorrect + delta);
    if (!stats.bySystem[systemId]) {
      stats.bySystem[systemId] = { answered: 1, correct: 0 };
    }
    stats.bySystem[systemId].correct = Math.max(0, stats.bySystem[systemId].correct + delta);
    safeWrite(KEYS.STATS, stats);
    return stats;
  },

  // ---- Exam History ----
  getExamHistory(): ExamRecord[] {
    return safeRead<ExamRecord[]>(KEYS.EXAMS, []);
  },

  saveExamRecord(record: ExamRecord): ExamRecord[] {
    const list = this.getExamHistory();
    list.unshift(record);
    if (list.length > 30) list.length = 30;
    safeWrite(KEYS.EXAMS, list);
    return list;
  },

  updateExamRecord(finishedAt: number, patch: Partial<ExamRecord>): ExamRecord[] {
    const list = this.getExamHistory();
    const idx = list.findIndex((item) => item.finishedAt === finishedAt);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...patch };
      safeWrite(KEYS.EXAMS, list);
    }
    return list;
  },

  // ---- Mask Editor Overrides ----
  getOverrides(): Record<string, SlideOverride> {
    return safeRead<Record<string, SlideOverride>>(KEYS.OVERRIDES, {});
  },

  saveSlideOverride(slideId: string, overrideObj: SlideOverride): Record<string, SlideOverride> {
    const all = this.getOverrides();
    all[slideId] = overrideObj;
    safeWrite(KEYS.OVERRIDES, all);
    return all;
  },

  deleteSlideOverride(slideId: string): Record<string, SlideOverride> {
    const all = this.getOverrides();
    if (all[slideId]) {
      delete all[slideId];
      safeWrite(KEYS.OVERRIDES, all);
    }
    return all;
  },

  replaceAllOverrides(slidesObj: Record<string, SlideOverride>): Record<string, SlideOverride> {
    safeWrite(KEYS.OVERRIDES, slidesObj || {});
    return slidesObj || {};
  },
};
