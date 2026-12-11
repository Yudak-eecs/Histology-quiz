export type MaskType = 'label' | 'hide';
export type QuestionType = 'structure' | 'organ';
export type ViewName = 'home' | 'practice' | 'exam' | 'exam-result' | 'wrongbook' | 'editor';
export type ThemeMode = 'dark' | 'light';

export interface MaskItem {
  id: string;
  type: MaskType;
  number?: number;
  rawText?: string;
  answer?: string;
  synonyms?: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SlideData {
  id: string;
  systemId: string;
  pageNumber: number;
  image: string;
  width: number;
  height: number;
  organ: string;
  organSynonyms: string[];
  included: boolean;
  masks: MaskItem[];
}

export interface SystemData {
  id: string;
  name: string;
  zhName: string;
  sourcePdf: string;
  slides: SlideData[];
}

export interface QuizData {
  version: number;
  systems: SystemData[];
}

export interface QuizQuestion {
  key: string;
  slideId: string;
  systemId: string;
  systemName: string;
  pageNumber: number;
  questionType: QuestionType;
  maskId: string | null;
  maskNumber: number | null;
  prompt: string;
  answer: string;
  synonyms: string[];
}

export interface DiffOp {
  op: 'eq' | 'ins' | 'del';
  ch: string;
}

export interface GradeResult {
  isCorrect: boolean;
  matchType: 'exact' | 'normalized' | 'plural' | 'synonym' | 'wrong' | 'empty';
  matchedTarget: string;
  userInput: string;
  diff: DiffOp[];
  manualOverride?: boolean;
}

export interface WrongbookEntry {
  key: string;
  slideId: string;
  systemId: string;
  systemName: string;
  questionType: QuestionType;
  maskId: string | null;
  maskNumber: number | null;
  answer: string;
  lastUserInput: string;
  wrongCount: number;
  updatedAt: number;
}

export interface SystemStats {
  answered: number;
  correct: number;
}

export interface StatsData {
  totalAnswered: number;
  totalCorrect: number;
  bySystem: Record<string, SystemStats>;
}

export interface SlideOverride {
  organ?: string;
  organSynonyms?: string[];
  included?: boolean;
  masks?: MaskItem[];
}

export interface ExamAnswerRecord {
  question: QuizQuestion;
  userInput: string;
  timedOut: boolean;
  grade: GradeResult;
}

export interface ExamRecord {
  finishedAt: number;
  scopeLabel: string;
  secondsPerQuestion: number;
  score: number;
  total: number;
  pct: number;
}
