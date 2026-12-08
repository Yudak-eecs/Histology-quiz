(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HistologyGrading = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const IRREGULAR_SINGULAR = {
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
  };

  // Words ending in 's' that should NOT have trailing 's' stripped
  const SINGULAR_KEEP_S = new Set([
    'corpus',
    'uterus',
    'isthmus',
    'glomerulus',
    'muscularis',
    'distalis',
    'intermedia',
    'nervosa',
    'albicans',
    'squamous',
    'mucous',
    'serous',
    'fibrous',
    'cavernous',
    'spongiosum',
    'oophorus',
    'pars',
    'pelvis',
    'cervix',
    'cortex',
    'calyx',
    'adventitia',
    'mucosa',
    'serosa',
    'stroma',
    'medulla',
    'pancreas',
    'thymus',
    'testis',
    'epididymis',
    'penis',
    'dermis',
    'epidermis',
    'hypophysis',
    'epiphysis',
    'alveolus',
    'nucleus',
    'villus',
    'focus',
    'locus',
    'sinus',
    'plexus',
    'ductus',
    'fundus',
    'mucus',
    'pus',
  ]);

  const WORD_EXPANSIONS = {
    epi: 'epithelium',
    epith: 'epithelium',
    ct: 'connective tissue',
    bv: 'blood vessel',
  };

  // Built-in global synonym groups so even manually edited or newly imported answers benefit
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
  ];

  function singularizeWord(word) {
    if (!word) return '';
    if (IRREGULAR_SINGULAR[word]) return IRREGULAR_SINGULAR[word];
    if (SINGULAR_KEEP_S.has(word)) return word;
    if (word.length <= 3) return word;

    // -ies -> -y (e.g. bodies -> body)
    if (word.endsWith('ies') && word.length > 4) {
      return word.slice(0, -3) + 'y';
    }
    // -ches, -shes, -xes, -zes -> drop -es
    if (/(?:ch|sh|x|z)es$/.test(word) && word.length > 4) {
      return word.slice(0, -2);
    }
    // regular trailing -s (avoid -ss, -us, -is)
    if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
      return word.slice(0, -1);
    }
    return word;
  }

  function normalizeBasic(str) {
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

  function normalizeForComparison(str) {
    const basic = normalizeBasic(str);
    if (!basic) return '';
    const tokens = basic.split(' ').filter((w) => w && w !== 'the' && w !== 'a' && w !== 'an' && w !== 'of');
    const expanded = [];
    for (const w of tokens) {
      if (WORD_EXPANSIONS[w]) {
        expanded.push(...WORD_EXPANSIONS[w].split(' '));
      } else {
        expanded.push(singularizeWord(w));
      }
    }
    return expanded.join(' ');
  }

  function expandCandidateStrings(canonicalAnswer, synonyms) {
    const rawList = [canonicalAnswer, ...(Array.isArray(synonyms) ? synonyms : [])].filter(
      (s) => typeof s === 'string' && s.trim().length > 0
    );
    const expanded = new Set();

    const visited = new Set();
    const SHARED_TAIL_NOUNS = [
      'epithelium',
      'cells',
      'cell',
      'duct',
      'ducts',
      'tubule',
      'tubules',
      'gland',
      'glands',
      'layer',
      'tissue',
      'muscle',
      'follicle',
      'follicles',
    ];

    function addWithSplits(text) {
      const trimmed = (text || '').trim();
      if (!trimmed || visited.has(trimmed)) return;
      visited.add(trimmed);
      expanded.add(trimmed);

      // Unwrap whole-string parentheses: "(stratified cuboidal or Stratified squamous epithelium)"
      if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
        const inner = trimmed.slice(1, -1).trim();
        if (inner.length >= 3) addWithSplits(inner);
      }

      // Extract any parenthetical part: "Anterior lobe (Pars distalis)" or "Stratified cuboid (Granulosa cells/ Stratum granulosum), Zona pellucida"
      const parenRegex = /\(([^()]+)\)/g;
      let match;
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

      // Split comma-separated multi-structure answers (only when outside parentheses)
      if (trimmed.includes(',') && !trimmed.includes('(')) {
        for (const part of trimmed.split(',')) {
          const p = part.trim();
          if (p.length >= 3) addWithSplits(p);
        }
      }

      // Split slash or " or " options (outside parentheses)
      if (!trimmed.includes('(') && (trimmed.includes('/') || /\bor\b/i.test(trimmed))) {
        const parts = trimmed.split(/\s*\/\s*|\s+\bor\b\s+/i).map((p) => p.trim()).filter((p) => p.length >= 3);
        if (parts.length > 1) {
          const lastWords = parts[parts.length - 1].toLowerCase().split(/\s+/);
          const sharedTail = lastWords.length >= 2 && SHARED_TAIL_NOUNS.includes(lastWords[lastWords.length - 1])
            ? lastWords[lastWords.length - 1]
            : null;
          for (const p of parts) {
            addWithSplits(p);
            if (sharedTail && !p.toLowerCase().endsWith(sharedTail)) {
              addWithSplits(`${p} ${sharedTail}`);
            }
          }
        }
      }
    }

    for (const item of rawList) {
      addWithSplits(item);
    }

    // Add built-in synonym group members if any normalized candidate matches
    const currentNorms = new Set(Array.from(expanded).map(normalizeForComparison));
    for (const group of BUILTIN_SYNONYM_GROUPS) {
      const groupNorms = group.map(normalizeForComparison);
      if (groupNorms.some((gn) => currentNorms.has(gn))) {
        for (const g of group) {
          expanded.add(g);
        }
      }
    }

    return Array.from(expanded);
  }

  /**
   * Compute character-level LCS diff between userInput and targetAnswer.
   * Returns array of { type: 'equal' | 'insert' | 'delete', text: string }
   * where 'insert' = extra/wrong chars typed by user, 'delete' = missing chars from target.
   */
  function computeCharDiff(userInput, targetAnswer) {
    const a = (userInput || '').trim();
    const b = (targetAnswer || '').trim();
    const aLow = a.toLowerCase();
    const bLow = b.toLowerCase();
    const m = a.length;
    const n = b.length;

    if (m === 0 && n === 0) return [];
    if (m === 0) return [{ type: 'delete', text: b }];
    if (n === 0) return [{ type: 'insert', text: a }];

    // DP table for LCS
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (aLow[i] === bLow[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    const ops = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aLow[i] === bLow[j]) {
        ops.push({ type: 'equal', text: b[j] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'insert', text: a[i] });
        i++;
      } else {
        ops.push({ type: 'delete', text: b[j] });
        j++;
      }
    }
    while (i < m) {
      ops.push({ type: 'insert', text: a[i++] });
    }
    while (j < n) {
      ops.push({ type: 'delete', text: b[j++] });
    }

    // Merge consecutive ops of same type
    const merged = [];
    for (const op of ops) {
      if (merged.length > 0 && merged[merged.length - 1].type === op.type) {
        merged[merged.length - 1].text += op.text;
      } else {
        merged.push({ type: op.type, text: op.text });
      }
    }
    return merged;
  }

  function gradeAnswer(userInput, canonicalAnswer, synonyms) {
    const rawUser = typeof userInput === 'string' ? userInput.trim() : '';
    const canonical = typeof canonicalAnswer === 'string' ? canonicalAnswer.trim() : '';

    if (!rawUser) {
      return {
        isCorrect: false,
        matchType: 'empty',
        matchedTarget: canonical,
        userInput: rawUser,
        canonicalAnswer: canonical,
        diff: computeCharDiff('', canonical),
      };
    }

    // 1. Exact case-insensitive match with canonical
    if (normalizeBasic(rawUser) === normalizeBasic(canonical)) {
      return {
        isCorrect: true,
        matchType: 'exact',
        matchedTarget: canonical,
        userInput: rawUser,
        canonicalAnswer: canonical,
        diff: computeCharDiff(rawUser, canonical),
      };
    }

    const userNorm = normalizeForComparison(rawUser);
    const canonicalNorm = normalizeForComparison(canonical);

    // 2. Normalized (plural/article/punctuation) match with canonical
    if (userNorm && userNorm === canonicalNorm) {
      return {
        isCorrect: true,
        matchType: 'normalized',
        matchedTarget: canonical,
        userInput: rawUser,
        canonicalAnswer: canonical,
        diff: computeCharDiff(rawUser, canonical),
      };
    }

    // 3. Synonym / alternate match
    const candidates = expandCandidateStrings(canonical, synonyms);
    for (const cand of candidates) {
      const candNorm = normalizeForComparison(cand);
      if (userNorm && candNorm && userNorm === candNorm) {
        return {
          isCorrect: true,
          matchType: 'synonym',
          matchedTarget: cand,
          userInput: rawUser,
          canonicalAnswer: canonical,
          diff: computeCharDiff(rawUser, cand),
        };
      }
    }

    // 4. Not matched -> return diff against closest candidate (prefer canonical)
    return {
      isCorrect: false,
      matchType: 'none',
      matchedTarget: canonical,
      userInput: rawUser,
      canonicalAnswer: canonical,
      diff: computeCharDiff(rawUser, canonical),
    };
  }

  return {
    singularizeWord,
    normalizeBasic,
    normalizeForComparison,
    expandCandidateStrings,
    computeCharDiff,
    gradeAnswer,
  };
});
