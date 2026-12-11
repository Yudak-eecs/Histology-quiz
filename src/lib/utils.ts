import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { QuizData, QuizQuestion, QuestionType, SlideOverride, WrongbookEntry } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function mergeOverrides(
  baseData: QuizData,
  overrides: Record<string, SlideOverride>,
): QuizData {
  const cloned: QuizData = JSON.parse(JSON.stringify(baseData));
  for (const sys of cloned.systems) {
    for (const slide of sys.slides) {
      const ov = overrides[slide.id];
      if (!ov) continue;
      if (ov.organ !== undefined) slide.organ = ov.organ;
      if (ov.organSynonyms !== undefined) slide.organSynonyms = ov.organSynonyms;
      if (ov.included !== undefined) slide.included = ov.included;
      if (Array.isArray(ov.masks)) slide.masks = ov.masks;
    }
  }
  return cloned;
}

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildQuestionPool(
  data: QuizData,
  options: {
    systemIds: string[];
    questionType: 'all' | QuestionType;
    shuffle?: boolean;
    onlyWrongbook?: boolean;
    wrongbook?: Record<string, WrongbookEntry>;
  },
): QuizQuestion[] {
  const selectedSystems = new Set(options.systemIds);
  const qType = options.questionType || 'all';
  const wrongbook = options.wrongbook || {};
  const pool: QuizQuestion[] = [];

  for (const sys of data.systems) {
    if (!selectedSystems.has(sys.id)) continue;
    for (const slide of sys.slides) {
      if (slide.included === false) continue;

      if (qType === 'all' || qType === 'structure') {
        const labelMasks = slide.masks.filter((m) => m.type === 'label');
        for (const mask of labelMasks) {
          const key = `${slide.id}::${mask.id}`;
          if (options.onlyWrongbook && !wrongbook[key]) continue;
          pool.push({
            key,
            slideId: slide.id,
            systemId: sys.id,
            systemName: sys.zhName,
            pageNumber: slide.pageNumber,
            questionType: 'structure',
            maskId: mask.id,
            maskNumber: mask.number ?? null,
            prompt: `請問圖中編號 #${mask.number} 所標示的組織構造名稱為何？（請輸入英文）`,
            answer: mask.answer || '',
            synonyms: mask.synonyms || [],
          });
        }
      }

      if ((qType === 'all' || qType === 'organ') && slide.organ && slide.organ.trim()) {
        const key = `${slide.id}::organ`;
        if (options.onlyWrongbook && !wrongbook[key]) continue;
        pool.push({
          key,
          slideId: slide.id,
          systemId: sys.id,
          systemName: sys.zhName,
          pageNumber: slide.pageNumber,
          questionType: 'organ',
          maskId: null,
          maskNumber: null,
          prompt: '請問此組織切片取自哪一個器官？（請輸入英文）',
          answer: slide.organ,
          synonyms: slide.organSynonyms || [],
        });
      }
    }
  }

  return options.shuffle ? shuffleArray(pool) : pool;
}
