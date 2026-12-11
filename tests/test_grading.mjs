import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Grading = require('../js/grading.js');

test('exact and case-insensitive matching', () => {
  const r1 = Grading.gradeAnswer('Acidophil', 'Acidophil');
  assert.equal(r1.isCorrect, true);
  assert.equal(r1.matchType, 'exact');

  const r2 = Grading.gradeAnswer('  acidophil  ', 'Acidophil');
  assert.equal(r2.isCorrect, true);

  const r3 = Grading.gradeAnswer('ZONA GLOMERULOSA', 'Zona glomerulosa');
  assert.equal(r3.isCorrect, true);
});

test('singular and plural tolerance including Latin histology terms', () => {
  assert.equal(Grading.gradeAnswer('chief cell', 'Chief cells').isCorrect, true);
  assert.equal(Grading.gradeAnswer('Chief cells', 'Chief cell').isCorrect, true);
  assert.equal(Grading.gradeAnswer('primordial follicle', 'Primordial follicles').isCorrect, true);
  assert.equal(Grading.gradeAnswer('alveolus', 'Alveoli').isCorrect, true);
  assert.equal(Grading.gradeAnswer('arteries', 'Artery').isCorrect, true);
  assert.equal(Grading.gradeAnswer('capillaries', 'Capillary').isCorrect, true);
  assert.equal(Grading.gradeAnswer('septum', 'Septa').isCorrect, true);
  assert.equal(Grading.gradeAnswer('corpus cavernosum', 'Corpus cavernosum').isCorrect, true);
  assert.equal(Grading.gradeAnswer('glomerulus', 'Glomerulus').isCorrect, true);
  assert.equal(Grading.gradeAnswer('uterus', 'Uterus').isCorrect, true);
});

test('synonym, parenthetical, and slash matching', () => {
  // Parenthetical answer
  assert.equal(Grading.gradeAnswer('Anterior lobe', 'Anterior lobe (Pars distalis)').isCorrect, true);
  assert.equal(Grading.gradeAnswer('Pars distalis', 'Anterior lobe (Pars distalis)').isCorrect, true);
  assert.equal(Grading.gradeAnswer('anterior pituitary', 'Anterior lobe (Pars distalis)').isCorrect, true);

  // Slash answer
  assert.equal(Grading.gradeAnswer('Granulosa cell', 'Granulosa cells / Stratum granulosum').isCorrect, true);
  assert.equal(Grading.gradeAnswer('Stratum granulosum', 'Granulosa cells / Stratum granulosum').isCorrect, true);

  // Built-in histology synonyms
  assert.equal(Grading.gradeAnswer('Fallopian tube', 'Oviduct').isCorrect, true);
  assert.equal(Grading.gradeAnswer('uterine tube', 'Oviduct').isCorrect, true);
  assert.equal(Grading.gradeAnswer("Bowman's space", 'Urinary space').isCorrect, true);
  assert.equal(Grading.gradeAnswer('urothelium', 'Transitional epithelium').isCorrect, true);
  assert.equal(Grading.gradeAnswer('Graafian follicle', 'Mature follicle').isCorrect, true);
  assert.equal(Grading.gradeAnswer('C cell', 'Parafollicular cells').isCorrect, true);

  // Explicit synonym list
  assert.equal(Grading.gradeAnswer('CustomAlias', 'MyTarget', ['CustomAlias']).isCorrect, true);
});

test('empty, whitespace, and wrong answers must NOT pass', () => {
  const empty = Grading.gradeAnswer('', 'Glomerulus');
  assert.equal(empty.isCorrect, false);
  assert.equal(empty.matchType, 'empty');

  const spaces = Grading.gradeAnswer('   ', 'Glomerulus');
  assert.equal(spaces.isCorrect, false);

  // Misspelled answer (like exam example "uthera" vs "urethra")
  assert.equal(Grading.gradeAnswer('uthera', 'Urethra').isCorrect, false);
  assert.equal(Grading.gradeAnswer('Basophil', 'Acidophil').isCorrect, false);
  assert.equal(Grading.gradeAnswer('Kidney', 'Ureter').isCorrect, false);
  assert.equal(Grading.gradeAnswer('Proximal tubule', 'Proximal convoluted tubule').isCorrect, false);
});

test('character diff accurately separates equal, inserted, and deleted characters', () => {
  const diff = Grading.computeCharDiff('uthera', 'urethra');
  assert.ok(diff.length > 0);
  // Reconstructing user string from equal+insert (case-insensitive)
  const rebuiltUser = diff
    .filter((d) => d.type === 'equal' || d.type === 'insert')
    .map((d) => d.text.toLowerCase())
    .join('');
  assert.equal(rebuiltUser, 'uthera');

  // Reconstructing target string from equal+delete
  const rebuiltTarget = diff
    .filter((d) => d.type === 'equal' || d.type === 'delete')
    .map((d) => d.text.toLowerCase())
    .join('');
  assert.equal(rebuiltTarget, 'urethra');

  // Empty user input -> single delete op
  const emptyDiff = Grading.computeCharDiff('', 'Cortex');
  assert.deepEqual(emptyDiff, [{ type: 'delete', text: 'Cortex' }]);
});

test('compound, whole-parenthetical, and shared-noun slide answers match properly', () => {
  // female-reproductive-p38 #6
  assert.equal(
    Grading.gradeAnswer('Stratified squamous epithelium', '(stratified cuboidal or Stratified squamous epithelium)').isCorrect,
    true
  );
  assert.equal(
    Grading.gradeAnswer('Stratified cuboidal epithelium', '(stratified cuboidal or Stratified squamous epithelium)').isCorrect,
    true
  );

  // urinary-system-p20 #2
  assert.equal(
    Grading.gradeAnswer('Simple cuboidal epithelium', 'Simple Cuboidal /Low columnar epithelium (collecting/papillary duct)').isCorrect,
    true
  );
  assert.equal(
    Grading.gradeAnswer('Low columnar epithelium', 'Simple Cuboidal /Low columnar epithelium (collecting/papillary duct)').isCorrect,
    true
  );

  // female-reproductive-p05 #7
  assert.equal(
    Grading.gradeAnswer('Granulosa cells', 'Stratified cuboid (Granulosa cells/ Stratum granulosum), Zona pellucida').isCorrect,
    true
  );
  assert.equal(
    Grading.gradeAnswer('Zona pellucida', 'Stratified cuboid (Granulosa cells/ Stratum granulosum), Zona pellucida').isCorrect,
    true
  );
});
