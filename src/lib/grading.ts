import type { DiffOp, GradeResult } from '../types';

const IRREGULAR_SINGULAR: Record<string, string> = {
  alveoli: 'alveolus',
  arteries: 'artery',
  capillaries: 'capillary',
  cavities: 'cavity',
  corpora: 'corpus',
  epithelia: 'epithelium',
  laminae: 'lamina',
  nuclei: 'nucleus',
  ovaries: 'ovary',
  septa: 'septum',
  strata: 'stratum',
  villi: 'villus',
  calyces: 'calyx',
  calices: 'calyx',
  foci: 'focus',
  loci: 'locus',
  papillae: 'papilla',
  thecae: 'theca',
  tunicae: 'tunica',
  venules: 'venule',
  arterioles: 'arteriole',
  spermatozoa: 'spermatozoon',
  spermatogonia: 'spermatogonium',
};

const SINGULAR_KEEP_S = new Set([
  'corpus', 'uterus', 'isthmus', 'glomerulus', 'muscularis', 'distalis',
  'intermedia', 'nervosa', 'albicans', 'squamous', 'mucous', 'serous',
  'fibrous', 'cavernous', 'spongiosum', 'oophorus', 'pars', 'pelvis',
  'cervix', 'cortex', 'calyx', 'adventitia', 'mucosa', 'serosa', 'stroma',
  'medulla', 'pancreas', 'thymus', 'testis', 'epididymis', 'penis',
  'dermis', 'epidermis', 'hypophysis', 'epiphysis', 'alveolus', 'nucleus',
  'villus', 'focus', 'locus', 'sinus', 'plexus', 'ductus', 'fundus',
  'mucus', 'pus', 'vas', 'deferens',
]);

const WORD_EXPANSIONS: Record<string, string> = {
  epi: 'epithelium',
  epith: 'epithelium',
  ct: 'connective tissue',
  bv: 'blood vessel',
};

const BUILTIN_SYNONYM_GROUPS = [
  ['anterior lobe', 'pars distalis', 'anterior pituitary', 'adenohypophysis'],
  ['posterior lobe', 'pars nervosa', 'posterior pituitary', 'neurohypophysis'],
  ['pars intermedia', 'intermediate lobe'],
  ['pituitary gland', 'hypophysis'],
  ['adrenal gland', 'suprarenal gland'],
  ['pineal gland', 'pineal body', 'epiphysis cerebri'],
  ['brain sand', 'corpora arenacea'],
  ['blood vessel', 'vessel', 'bv'],
  ['parafollicular cell', 'c cell', 'clear cell'],
  ['oviduct', 'uterine tube', 'fallopian tube'],
  ['uterus', 'uterine'],
  ['cervix', 'uterine cervix'],
  ['mammary gland', 'breast'],
  ['proliferative phase', 'follicular phase'],
  ['secretory phase', 'progravid phase', 'luteal phase'],
  ['mature follicle', 'graafian follicle', 'tertiary follicle'],
  ['granulosa cell', 'stratum granulosum'],
  ['follicle cell', 'follicular cell'],
  ['nabothian cyst', 'nobothian cyst'],
  ['corpus albicans', 'corpus albican'],
  ['lamina propria', 'laminal propria', 'lp'],
  ['stratified squamous epithelium', 'non keratinized stratified squamous epithelium', 'sse'],
  ['ciliated simple columnar epithelium', 'simple columnar ciliated epithelium'],
  ['transitional epithelium', 'urothelium', 'te'],
  ['proximal convoluted tubule', 'pct'],
  ['distal convoluted tubule', 'dct'],
  ['parietal layer of bowmans capsule', 'parietal layer of bowman capsule', 'bowmans capsule'],
  ['urinary space', 'bowmans space', 'bowman space', 'capsular space'],
  ['renal corpuscle', 'malpighian corpuscle'],
  ['collecting duct', 'collecting tubule'],
  ['papillary duct', 'duct of bellini'],
  ['umbrella cell', 'dome cell', 'superficial cell'],
  ['urinary bladder', 'bladder'],
  ['terminal duct lobule unit', 'tdlu'],
  ['endometrial stroma', 'endometrium stroma'],
  ['adipose tissue', 'adipose'],
  ['seminal vesicle', 'seminal gland'],
  ['prostate gland', 'prostate'],
  ['ductus deferens', 'vas deferens'],
  ['prostate concretion', 'prostatic concretion', 'corpora amylacea'],
  ['efferent tubule', 'efferent ductule', 'ductuli efferente'],
  ['leydig cell', 'interstitial cell'],
  ['sertoli cell', 'sustentacular cell'],
  ['spermatozoon', 'sperm'],
];

const SHARED_TAIL_NOUNS = [
  'epithelium', 'cells', 'cell', 'duct', 'ducts', 'tubule', 'tubules',
  'gland', 'glands', 'layer', 'tissue', 'muscle', 'follicle', 'follicles',
];

export function singularizeWord(word: string): string {
  if (!word) return '';
  if (IRREGULAR_SINGULAR[word]) return IRREGULAR_SINGULAR[word];
  if (SINGULAR_KEEP_S.has(word)) return word;
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(?:ch|sh|x|z)es$/.test(word) && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

export function normalizeBasic(str: string): string {
  if (typeof str !== 'string') return '';
  return str
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/'s\b/g, 's')
    .replace(/[-/\\&+]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeForComparison(str: string): string {
  const basic = normalizeBasic(str);
  if (!basic) return '';
  const tokens = basic.split(' ').filter((w) => w && w !== 'the' && w !== 'a' && w !== 'an' && w !== 'of');
  const expanded: string[] = [];
  for (const w of tokens) {
    if (WORD_EXPANSIONS[w]) {
      expanded.push(...WORD_EXPANSIONS[w].split(' '));
    } else {
      expanded.push(singularizeWord(w));
    }
  }
  return expanded.join(' ');
}

export function expandCandidateStrings(canonicalAnswer: string, synonyms: string[] = []): string[] {
  const rawList = [canonicalAnswer, ...(Array.isArray(synonyms) ? synonyms : [])].filter(
    (s) => typeof s === 'string' && s.trim().length > 0,
  );
  const expanded = new Set<string>();
  const visited = new Set<string>();

  function addWithSplits(text: string) {
    const trimmed = (text || '').trim();
    if (!trimmed || visited.has(trimmed)) return;
    visited.add(trimmed);
    expanded.add(trimmed);

    if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
      const inner = trimmed.slice(1, -1).trim();
      if (inner.length >= 3) addWithSplits(inner);
    }

    const parenRegex = /\(([^()]+)\)/g;
    let match: RegExpExecArray | null;
    let hasParen = false;
    while ((match = parenRegex.exec(trimmed)) !== null) {
      hasParen = true;
      const inner = match[1].trim();
      if (inner.length >= 3 && !/^(?:cs|ls|h&e|he|sect|human|monkey|non-ciliated|ciliated and non-ciliated)$/i.test(inner)) {
        addWithSplits(inner);
      }
    }
    if (hasParen) {
      const stripped = trimmed.replace(/\s*\([^()]+\)/g, '').replace(/\s+/g, ' ').trim();
      if (stripped.length >= 3) addWithSplits(stripped);
    }

    if (trimmed.includes(',') && !trimmed.includes('(')) {
      for (const part of trimmed.split(',')) {
        const p = part.trim();
        if (p.length >= 3) addWithSplits(p);
      }
    }

    if (!trimmed.includes('(') && (trimmed.includes('/') || /\bor\b/i.test(trimmed))) {
      const parts = trimmed
        .split(/\s*\/\s*|\s+\bor\b\s+/i)
        .map((p) => p.trim())
        .filter((p) => p.length >= 3);
      if (parts.length > 1) {
        const lastWords = parts[parts.length - 1].toLowerCase().split(/\s+/);
        const tailWord = lastWords[lastWords.length - 1];
        const sharedTail = lastWords.length >= 2 && SHARED_TAIL_NOUNS.includes(tailWord) ? tailWord : null;
        for (const p of parts) {
          addWithSplits(p);
          if (sharedTail && !p.toLowerCase().endsWith(sharedTail)) {
            addWithSplits(`${p} ${sharedTail}`);
          }
        }
      }
    }
  }

  for (const item of rawList) addWithSplits(item);

  const currentNorms = new Set(Array.from(expanded).map(normalizeForComparison));
  for (const group of BUILTIN_SYNONYM_GROUPS) {
    const groupNorms = group.map(normalizeForComparison);
    if (groupNorms.some((gn) => currentNorms.has(gn))) {
      for (const g of group) expanded.add(g);
    }
  }

  return Array.from(expanded);
}

export function computeCharDiff(userInput: string, targetAnswer: string): DiffOp[] {
  const a = (userInput || '').trim();
  const b = (targetAnswer || '').trim();
  const aLow = a.toLowerCase();
  const bLow = b.toLowerCase();
  const m = a.length;
  const n = b.length;

  if (m === 0 && n === 0) return [];
  if (m === 0) return Array.from(b).map((ch) => ({ op: 'del', ch }));
  if (n === 0) return Array.from(a).map((ch) => ({ op: 'ins', ch }));

  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (aLow[i] === bLow[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aLow[i] === bLow[j]) {
      ops.push({ op: 'eq', ch: b[j] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ op: 'ins', ch: a[i] });
      i += 1;
    } else {
      ops.push({ op: 'del', ch: b[j] });
      j += 1;
    }
  }
  while (i < m) ops.push({ op: 'ins', ch: a[i++] });
  while (j < n) ops.push({ op: 'del', ch: b[j++] });
  return ops;
}

export function gradeAnswer(userInput: string, canonicalAnswer: string, synonyms: string[] = []): GradeResult {
  const rawUser = typeof userInput === 'string' ? userInput.trim() : '';
  const canonical = typeof canonicalAnswer === 'string' ? canonicalAnswer.trim() : '';

  if (!rawUser) {
    return {
      isCorrect: false,
      matchType: 'empty',
      matchedTarget: canonical,
      userInput: rawUser,
      diff: computeCharDiff('', canonical),
    };
  }

  if (normalizeBasic(rawUser) === normalizeBasic(canonical)) {
    return {
      isCorrect: true,
      matchType: 'exact',
      matchedTarget: canonical,
      userInput: rawUser,
      diff: computeCharDiff(rawUser, canonical),
    };
  }

  const userNorm = normalizeForComparison(rawUser);
  const canonicalNorm = normalizeForComparison(canonical);

  if (userNorm && userNorm === canonicalNorm) {
    return {
      isCorrect: true,
      matchType: 'normalized',
      matchedTarget: canonical,
      userInput: rawUser,
      diff: computeCharDiff(rawUser, canonical),
    };
  }

  const candidates = expandCandidateStrings(canonical, synonyms);
  for (const cand of candidates) {
    const candNorm = normalizeForComparison(cand);
    if (userNorm && candNorm && userNorm === candNorm) {
      return {
        isCorrect: true,
        matchType: 'synonym',
        matchedTarget: cand,
        userInput: rawUser,
        diff: computeCharDiff(rawUser, cand),
      };
    }
  }

  return {
    isCorrect: false,
    matchType: 'wrong',
    matchedTarget: canonical,
    userInput: rawUser,
    diff: computeCharDiff(rawUser, canonical),
  };
}
