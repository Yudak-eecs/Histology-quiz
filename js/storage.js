(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HistologyStorage = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEYS = {
    WRONGBOOK: 'histo_quiz_wrongbook_v1',
    STATS: 'histo_quiz_stats_v1',
    OVERRIDES: 'histo_quiz_overrides_v1',
    EXAMS: 'histo_quiz_exams_v1',
  };

  function safeRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  // ---- Wrongbook ----
  function getWrongbook() {
    return safeRead(KEYS.WRONGBOOK, {});
  }

  function recordWrong(question, userInput) {
    const wb = getWrongbook();
    const key = question.key;
    const prev = wb[key];
    wb[key] = {
      key,
      slideId: question.slideId,
      systemId: question.systemId,
      systemName: question.systemName,
      questionType: question.questionType,
      maskId: question.maskId || null,
      maskNumber: question.maskNumber || null,
      answer: question.answer,
      lastUserInput: userInput || '',
      wrongCount: (prev ? prev.wrongCount : 0) + 1,
      updatedAt: Date.now(),
    };
    safeWrite(KEYS.WRONGBOOK, wb);
    return wb;
  }

  function removeWrong(questionKey) {
    const wb = getWrongbook();
    if (wb[questionKey]) {
      delete wb[questionKey];
      safeWrite(KEYS.WRONGBOOK, wb);
    }
    return wb;
  }

  function clearWrongbook() {
    safeWrite(KEYS.WRONGBOOK, {});
  }

  // ---- Stats ----
  function getStats() {
    return safeRead(KEYS.STATS, {
      totalAnswered: 0,
      totalCorrect: 0,
      bySystem: {},
    });
  }

  function recordAttempt(systemId, isCorrect) {
    const stats = getStats();
    stats.totalAnswered += 1;
    if (isCorrect) stats.totalCorrect += 1;
    if (!stats.bySystem[systemId]) {
      stats.bySystem[systemId] = { answered: 0, correct: 0 };
    }
    stats.bySystem[systemId].answered += 1;
    if (isCorrect) stats.bySystem[systemId].correct += 1;
    safeWrite(KEYS.STATS, stats);
    return stats;
  }

  function adjustAttemptResult(systemId, wasCorrect, nowCorrect) {
    if (wasCorrect === nowCorrect) return getStats();
    const stats = getStats();
    const delta = nowCorrect ? 1 : -1;
    stats.totalCorrect = Math.max(0, stats.totalCorrect + delta);
    if (!stats.bySystem[systemId]) {
      stats.bySystem[systemId] = { answered: 1, correct: 0 };
    }
    stats.bySystem[systemId].correct = Math.max(0, stats.bySystem[systemId].correct + delta);
    safeWrite(KEYS.STATS, stats);
    return stats;
  }

  // ---- Exam History ----
  function getExamHistory() {
    return safeRead(KEYS.EXAMS, []);
  }

  function saveExamRecord(record) {
    const list = getExamHistory();
    list.unshift(record);
    if (list.length > 30) list.length = 30;
    safeWrite(KEYS.EXAMS, list);
    return list;
  }

  function updateExamRecord(finishedAt, patch) {
    const list = getExamHistory();
    const target = list.find((r) => r.finishedAt === finishedAt);
    if (target) {
      Object.assign(target, patch);
      safeWrite(KEYS.EXAMS, list);
    }
    return list;
  }

  // ---- Slide Overrides (from Mask Editor) ----
  function getOverrides() {
    return safeRead(KEYS.OVERRIDES, {});
  }

  function saveSlideOverride(slideId, slideOverride) {
    const all = getOverrides();
    all[slideId] = slideOverride;
    safeWrite(KEYS.OVERRIDES, all);
    return all;
  }

  function deleteSlideOverride(slideId) {
    const all = getOverrides();
    delete all[slideId];
    safeWrite(KEYS.OVERRIDES, all);
    return all;
  }

  function replaceAllOverrides(overridesMap) {
    safeWrite(KEYS.OVERRIDES, overridesMap || {});
    return overridesMap || {};
  }

  function clearAllOverrides() {
    safeWrite(KEYS.OVERRIDES, {});
  }

  return {
    getWrongbook,
    recordWrong,
    removeWrong,
    clearWrongbook,
    getStats,
    recordAttempt,
    adjustAttemptResult,
    getExamHistory,
    saveExamRecord,
    updateExamRecord,
    getOverrides,
    saveSlideOverride,
    deleteSlideOverride,
    replaceAllOverrides,
    clearAllOverrides,
  };
});
