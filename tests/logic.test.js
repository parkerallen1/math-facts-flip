import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUNDS, factsForSet, factsForRound, shuffleAvoidingOrder, sameOrder, nextRoundId,
  parseAnswer, isCorrect, scoreTest, isPass, resultOutcome, suggestedRound, formatTime,
  factText, factSpeech, emptyProgress, emptySetProgress, normalizeProgress, recordRound,
  resetProgress, passedCount, isoDate, STORAGE_VERSION,
} from '../js/logic.js';

// Deterministic PRNG for tests (mulberry32).
function seeded(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('five rounds in the documented order', () => {
  assert.deepEqual(ROUNDS.map((r) => r.id),
    ['practice1', 'practice2', 'practice3', 'testInOrder', 'testMixed']);
  assert.deepEqual(ROUNDS.map((r) => r.kind),
    ['practice', 'practice', 'practice', 'test', 'test']);
  assert.equal(nextRoundId('practice1'), 'practice2');
  assert.equal(nextRoundId('practice3'), 'testInOrder');
  assert.equal(nextRoundId('testInOrder'), 'testMixed');
  assert.equal(nextRoundId('testMixed'), null);
  assert.throws(() => nextRoundId('nope'));
});

test('a set has 12 facts N×1..N×12 in order', () => {
  const facts = factsForSet(7);
  assert.equal(facts.length, 12);
  assert.deepEqual(facts[0], { a: 7, b: 1, answer: 7 });
  assert.deepEqual(facts[11], { a: 7, b: 12, answer: 84 });
  assert.ok(facts.every((f, i) => f.b === i + 1 && f.answer === 7 * (i + 1)));
  assert.throws(() => factsForSet(0));
  assert.throws(() => factsForSet(13));
});

test('practice and In-Order rounds are in order', () => {
  for (const id of ['practice1', 'practice2', 'practice3', 'testInOrder']) {
    assert.ok(sameOrder(factsForRound(4, id), factsForSet(4)));
  }
});

test('Mixed test has the same 12 facts, shuffled, never in order', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const mixed = factsForRound(9, 'testMixed', seeded(seed));
    assert.equal(mixed.length, 12);
    assert.ok(!sameOrder(mixed, factsForSet(9)), `seed ${seed} produced the in-order sequence`);
    assert.deepEqual([...mixed].sort((x, y) => x.b - y.b), factsForSet(9));
  }
});

test('shuffle falls back safely with a constant random source', () => {
  // random() = 0.9999 makes Fisher–Yates swap each item with itself → identity.
  const items = factsForSet(3);
  const out = shuffleAvoidingOrder(items, () => 0.9999);
  assert.ok(!sameOrder(out, items));
  assert.equal(out.length, 12);
  assert.deepEqual(shuffleAvoidingOrder([1]), [1]);
});

test('shuffle does not mutate its input', () => {
  const items = factsForSet(5);
  const copy = structuredClone(items);
  shuffleAvoidingOrder(items, seeded(42));
  assert.deepEqual(items, copy);
});

test('Fisher–Yates distribution is roughly uniform for the first slot', () => {
  const counts = new Array(12).fill(0);
  const rand = seeded(7);
  const runs = 12000;
  for (let i = 0; i < runs; i++) counts[factsForRound(2, 'testMixed', rand)[0].b - 1]++;
  for (const c of counts) assert.ok(c > runs / 12 * 0.8 && c < runs / 12 * 1.2, `skewed: ${counts}`);
});

test('parseAnswer accepts digits only, max 3', () => {
  assert.equal(parseAnswer('12'), 12);
  assert.equal(parseAnswer(' 1a2 '), 12);
  assert.equal(parseAnswer('1449'), 144);
  assert.equal(parseAnswer(''), null);
  assert.equal(parseAnswer('abc'), null);
  assert.equal(parseAnswer('0'), 0);
  assert.equal(parseAnswer(undefined), null);
});

test('isCorrect compares to the fact answer', () => {
  const fact = { a: 3, b: 4, answer: 12 };
  assert.ok(isCorrect(fact, '12'));
  assert.ok(isCorrect(fact, 12));
  assert.ok(!isCorrect(fact, '13'));
  assert.ok(!isCorrect(fact, ''));
});

test('scoreTest counts score and lists missed facts', () => {
  const facts = factsForSet(6);
  const answers = facts.map((fact, i) => ({ fact, given: i, correct: i % 4 !== 0 }));
  const result = scoreTest(answers);
  assert.equal(result.total, 12);
  assert.equal(result.score, 9);
  assert.deepEqual(result.missed.map((f) => f.b), [1, 5, 9]);
});

test('pass rule: only 12/12 on Mixed passes', () => {
  assert.ok(isPass('testMixed', 12));
  assert.ok(!isPass('testMixed', 11));
  assert.ok(!isPass('testInOrder', 12));
  assert.ok(!isPass('practice1', 12));
  assert.ok(!isPass('testMixed', 6, 6));
});

test('result outcomes', () => {
  assert.equal(resultOutcome('testMixed', 12), 'passed');
  assert.equal(resultOutcome('testMixed', 11), 'tryAgain');
  assert.equal(resultOutcome('testInOrder', 12), 'gettingThere');
  assert.equal(resultOutcome('testInOrder', 3), 'tryAgain');
  assert.equal(resultOutcome('practice2', 0), 'practiceDone');
});

test('suggested round follows progress', () => {
  const p = emptySetProgress();
  assert.equal(suggestedRound(undefined), 'practice1');
  assert.equal(suggestedRound(p), 'practice1');
  assert.equal(suggestedRound({ ...p, practiceRounds: 1 }), 'practice2');
  assert.equal(suggestedRound({ ...p, practiceRounds: 2 }), 'practice3');
  assert.equal(suggestedRound({ ...p, practiceRounds: 7 }), 'testInOrder');
  assert.equal(suggestedRound({ ...p, practiceRounds: 3, bestInOrder: 12 }), 'testMixed');
  assert.equal(suggestedRound({ ...p, passed: true }), 'testMixed');
});

test('formatTime is mm:ss', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(999), '00:00');
  assert.equal(formatTime(61_000), '01:01');
  assert.equal(formatTime(10 * 60_000 + 5_500), '10:05');
  assert.equal(formatTime(-5), '00:00');
});

test('fact text and speech', () => {
  const f = { a: 3, b: 4, answer: 12 };
  assert.equal(factText(f), '3 × 4');
  assert.equal(factText(f, true), '3 × 4 = 12');
  assert.equal(factSpeech(f), '3 times 4');
  assert.equal(factSpeech(f, true), '3 times 4 equals 12');
});

test('normalizeProgress repairs garbage and keeps valid data', () => {
  assert.deepEqual(normalizeProgress(null), emptyProgress());
  assert.deepEqual(normalizeProgress('junk'), emptyProgress());
  const p = normalizeProgress({
    theme: 'capybara',
    settings: { showTimer: false, sound: 'yes', extra: true },
    sets: {
      3: { practiceRounds: 4, bestInOrder: 12, bestMixed: 99, passed: 'true',
        lastPracticed: '2026-12-01', times: { testMixed: { best: 50_000, latest: -1 } } },
      12: 'bad',
    },
  });
  assert.equal(p.version, STORAGE_VERSION);
  assert.equal(p.theme, 'capybara');
  assert.deepEqual(p.settings, { showTimer: false, sound: true, reduceMotion: false });
  assert.equal(p.sets[3].practiceRounds, 4);
  assert.equal(p.sets[3].bestInOrder, 12);
  assert.equal(p.sets[3].bestMixed, null);
  assert.equal(p.sets[3].passed, false);
  assert.equal(p.sets[3].lastPracticed, '2026-12-01');
  assert.deepEqual(p.sets[3].times.testMixed, { best: 50_000, latest: null });
  assert.deepEqual(p.sets[12], emptySetProgress());
});

test('recordRound: practice increments count, does not mutate input', () => {
  const p0 = emptyProgress();
  const p1 = recordRound(p0, 5, 'practice1', { date: '2026-12-09' });
  assert.equal(p0.sets[5].practiceRounds, 0);
  assert.equal(p1.sets[5].practiceRounds, 1);
  assert.equal(p1.sets[5].lastPracticed, '2026-12-09');
});

test('recordRound: tests keep best scores, pass only on Mixed 12/12', () => {
  let p = emptyProgress();
  p = recordRound(p, 8, 'testInOrder', { score: 12, timeMs: 60_000, date: '2026-12-09' });
  assert.equal(p.sets[8].bestInOrder, 12);
  assert.equal(p.sets[8].passed, false);
  p = recordRound(p, 8, 'testMixed', { score: 10, timeMs: 40_000, date: '2026-12-09' });
  assert.equal(p.sets[8].bestMixed, 10);
  assert.equal(p.sets[8].passed, false);
  assert.deepEqual(p.sets[8].times.testMixed, { best: null, latest: 40_000 });
  p = recordRound(p, 8, 'testMixed', { score: 12, timeMs: 70_000, date: '2026-12-10' });
  assert.equal(p.sets[8].passed, true);
  assert.deepEqual(p.sets[8].times.testMixed, { best: 70_000, latest: 70_000 });
  p = recordRound(p, 8, 'testMixed', { score: 9, timeMs: 30_000, date: '2026-12-11' });
  assert.equal(p.sets[8].bestMixed, 12, 'best score is kept');
  assert.equal(p.sets[8].passed, true, 'a pass is never lost');
  assert.deepEqual(p.sets[8].times.testMixed, { best: 70_000, latest: 30_000 });
  p = recordRound(p, 8, 'testMixed', { score: 12, timeMs: 55_000, date: '2026-12-12' });
  assert.equal(p.sets[8].times.testMixed.best, 55_000);
  assert.equal(passedCount(p), 1);
});

test('resetProgress clears sets but keeps theme and settings', () => {
  let p = emptyProgress();
  p.theme = 'warbirds';
  p.settings.showTimer = false;
  p = recordRound(p, 2, 'testMixed', { score: 12, timeMs: 1, date: '2026-12-09' });
  const r = resetProgress(p);
  assert.equal(r.theme, 'warbirds');
  assert.equal(r.settings.showTimer, false);
  assert.equal(passedCount(r), 0);
  assert.deepEqual(r.sets[2], emptySetProgress());
});

test('isoDate uses the local calendar date', () => {
  assert.equal(isoDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
