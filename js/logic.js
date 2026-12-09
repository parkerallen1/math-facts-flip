// Pure round logic for Math Facts Flip. No DOM, no storage, no clocks:
// everything here takes its inputs as arguments so it can be unit tested.

export const SET_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const FACTS_PER_SET = 12;

export const ROUNDS = [
  { id: 'practice1', kind: 'practice', label: 'Practice 1', order: 'in-order' },
  { id: 'practice2', kind: 'practice', label: 'Practice 2', order: 'in-order' },
  { id: 'practice3', kind: 'practice', label: 'Practice 3', order: 'in-order' },
  { id: 'testInOrder', kind: 'test', label: 'Test: In Order', order: 'in-order' },
  { id: 'testMixed', kind: 'test', label: 'Test: Mixed', order: 'mixed' },
];

export const STORAGE_VERSION = 1;

export function getRound(roundId) {
  const round = ROUNDS.find((r) => r.id === roundId);
  if (!round) throw new Error(`Unknown round: ${roundId}`);
  return round;
}

export function roundIndex(roundId) {
  return ROUNDS.indexOf(getRound(roundId));
}

/** The round after this one, or null after the last round. */
export function nextRoundId(roundId) {
  const next = ROUNDS[roundIndex(roundId) + 1];
  return next ? next.id : null;
}

function assertSet(setNumber) {
  if (!SET_NUMBERS.includes(setNumber)) throw new Error(`Unknown set: ${setNumber}`);
}

/** The 12 facts of a set, in order: N × 1 … N × 12. */
export function factsForSet(setNumber) {
  assertSet(setNumber);
  return SET_NUMBERS.map((b) => ({ a: setNumber, b, answer: setNumber * b }));
}

export function sameOrder(x, y) {
  return x.length === y.length && x.every((f, i) => f.a === y[i].a && f.b === y[i].b);
}

/**
 * Fisher–Yates shuffle that never returns the original order (for 2+ items).
 * `random` is injectable for tests and must return a number in [0, 1).
 */
export function shuffleAvoidingOrder(items, random = Math.random) {
  if (items.length < 2) return items.slice();
  for (let attempt = 0; attempt < 20; attempt++) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    if (!sameOrder(out, items)) return out;
  }
  // A broken or constant random source: fall back to a rotation, which is never in order.
  return items.slice(1).concat(items[0]);
}

/** The facts for one round of a set, in the order they are shown. */
export function factsForRound(setNumber, roundId, random = Math.random) {
  const facts = factsForSet(setNumber);
  return getRound(roundId).order === 'mixed' ? shuffleAvoidingOrder(facts, random) : facts;
}

/**
 * Parse a typed answer. Digits only, at most 3. Returns a number, or null when
 * there is nothing to check yet (empty input).
 */
export function parseAnswer(text) {
  const digits = String(text ?? '').replace(/\D/g, '').slice(0, 3);
  return digits === '' ? null : Number(digits);
}

export function isCorrect(fact, typed) {
  const value = typeof typed === 'number' ? typed : parseAnswer(typed);
  return value === fact.answer;
}

/** answers: [{ fact, given, correct }] → { score, total, missed: [fact] } */
export function scoreTest(answers) {
  const missed = answers.filter((a) => !a.correct).map((a) => a.fact);
  return { score: answers.length - missed.length, total: answers.length, missed };
}

/** Passing a set = 12/12 on the Mixed test, nothing else. */
export function isPass(roundId, score, total = FACTS_PER_SET) {
  return roundId === 'testMixed' && total === FACTS_PER_SET && score === FACTS_PER_SET;
}

/**
 * What the results screen should say:
 *  'passed'       – 12/12 on Mixed (set passed)
 *  'gettingThere' – 12/12 on In Order (not a pass)
 *  'tryAgain'     – a test under 12/12
 *  'practiceDone' – a practice round finished
 */
export function resultOutcome(roundId, score, total = FACTS_PER_SET) {
  const round = getRound(roundId);
  if (round.kind === 'practice') return 'practiceDone';
  if (isPass(roundId, score, total)) return 'passed';
  if (roundId === 'testInOrder' && score === total) return 'gettingThere';
  return 'tryAgain';
}

/** Which round a student should start on when they open a set. */
export function suggestedRound(setProgress) {
  const p = setProgress ?? emptySetProgress();
  if (p.passed) return 'testMixed';
  if (p.practiceRounds < 3) return ROUNDS[Math.min(p.practiceRounds, 2)].id;
  if ((p.bestInOrder ?? 0) < FACTS_PER_SET) return 'testInOrder';
  return 'testMixed';
}

export function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.floor((ms ?? 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function factText(fact, withAnswer = false) {
  return withAnswer ? `${fact.a} × ${fact.b} = ${fact.answer}` : `${fact.a} × ${fact.b}`;
}

export function factSpeech(fact, withAnswer = false) {
  return withAnswer
    ? `${fact.a} times ${fact.b} equals ${fact.answer}`
    : `${fact.a} times ${fact.b}`;
}

// ---------- Saved progress (shape + pure updates) ----------

export function emptySetProgress() {
  return {
    practiceRounds: 0, // practice rounds completed (all time)
    bestInOrder: null, // best In-Order score out of 12
    bestMixed: null, // best Mixed score out of 12
    passed: false,
    times: {
      testInOrder: { best: null, latest: null }, // ms; best counts only 12/12 runs
      testMixed: { best: null, latest: null },
    },
    lastPracticed: null, // YYYY-MM-DD
  };
}

export function defaultSettings() {
  return { showTimer: true, sound: true, reduceMotion: false };
}

export function emptyProgress() {
  const sets = {};
  for (const n of SET_NUMBERS) sets[n] = emptySetProgress();
  return { version: STORAGE_VERSION, theme: null, settings: defaultSettings(), sets };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const scoreOrNull = (v) => (Number.isInteger(v) && v >= 0 && v <= FACTS_PER_SET ? v : null);
const msOrNull = (v) => (Number.isFinite(v) && v >= 0 ? v : null);

/** Take whatever was in storage and return a valid, current-version progress object. */
export function normalizeProgress(raw) {
  const base = emptyProgress();
  if (!isObj(raw)) return base;
  if (typeof raw.theme === 'string') base.theme = raw.theme;
  if (isObj(raw.settings)) {
    for (const key of Object.keys(base.settings)) {
      if (typeof raw.settings[key] === 'boolean') base.settings[key] = raw.settings[key];
    }
  }
  if (isObj(raw.sets)) {
    for (const n of SET_NUMBERS) {
      const s = raw.sets[n];
      if (!isObj(s)) continue;
      const out = base.sets[n];
      if (Number.isInteger(s.practiceRounds) && s.practiceRounds >= 0) out.practiceRounds = s.practiceRounds;
      out.bestInOrder = scoreOrNull(s.bestInOrder);
      out.bestMixed = scoreOrNull(s.bestMixed);
      out.passed = s.passed === true;
      if (typeof s.lastPracticed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.lastPracticed)) {
        out.lastPracticed = s.lastPracticed;
      }
      if (isObj(s.times)) {
        for (const id of ['testInOrder', 'testMixed']) {
          if (isObj(s.times[id])) {
            out.times[id].best = msOrNull(s.times[id].best);
            out.times[id].latest = msOrNull(s.times[id].latest);
          }
        }
      }
    }
  }
  return base;
}

const better = (a, b) => (a === null ? b : Math.max(a, b));

/**
 * Record a finished round. Returns a NEW progress object.
 * result: { score?, total?, timeMs, date: 'YYYY-MM-DD' }
 */
export function recordRound(progress, setNumber, roundId, result) {
  assertSet(setNumber);
  const round = getRound(roundId);
  const next = structuredClone(progress);
  const set = next.sets[setNumber];
  set.lastPracticed = result.date ?? set.lastPracticed;

  if (round.kind === 'practice') {
    set.practiceRounds += 1;
    return next;
  }

  const { score, total = FACTS_PER_SET, timeMs } = result;
  if (roundId === 'testInOrder') set.bestInOrder = better(set.bestInOrder, score);
  if (roundId === 'testMixed') set.bestMixed = better(set.bestMixed, score);
  if (isPass(roundId, score, total)) set.passed = true;

  const times = set.times[roundId];
  if (Number.isFinite(timeMs)) {
    const ms = Math.round(timeMs);
    times.latest = ms;
    if (score === total && (times.best === null || ms < times.best)) times.best = ms;
  }
  return next;
}

/** Teacher reset: clears every set's progress but keeps theme and settings. */
export function resetProgress(progress) {
  const fresh = emptyProgress();
  fresh.theme = progress?.theme ?? null;
  fresh.settings = { ...fresh.settings, ...(progress?.settings ?? {}) };
  return fresh;
}

export function passedCount(progress) {
  return SET_NUMBERS.filter((n) => progress.sets[n]?.passed).length;
}

/** Local calendar date as YYYY-MM-DD. */
export function isoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
