// Math Facts Flip — screens and UI.
import {
  SET_NUMBERS, ROUNDS, getRound, nextRoundId, factsForRound, factText, factSpeech,
  parseAnswer, isCorrect, scoreTest, resultOutcome, suggestedRound, formatTime,
  recordRound, resetProgress, passedCount, isoDate,
} from './logic.js';
import { loadProgress, saveProgress } from './storage.js';
import { loadThemes, pick } from './themes.js';
import { createSpeaker } from './speech.js';
import { playCheer } from './sound.js';
import { launchConfetti } from './confetti.js';

const app = document.getElementById('app');
/** How long a correct answer (and its cheer photo) stays up before the next fact. */
const CORRECT_HOLD_MS = 2000;
const live = document.getElementById('live');

const state = {
  progress: loadProgress(),
  themes: [],
  theme: null,
  screen: null,
};

// ---------- tiny DOM helper (text is always set via textContent) ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'style') el.style.cssText = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(markup) {
  const tpl = document.createElement('template');
  tpl.innerHTML = markup.trim(); // only ever called with constant markup from this file
  return tpl.content.firstElementChild;
}
const starIcon = (cls = 'star', label = 'Passed') => {
  const el = svg(`<svg class="${cls}" viewBox="0 0 24 24" role="img"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"/></svg>`);
  el.setAttribute('aria-label', label);
  return el;
};
const speakerIcon = () => svg(`<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`);

function announce(text) {
  live.textContent = '';
  setTimeout(() => { live.textContent = text; }, 30);
}

// ---------- persistence + settings ----------
function commit(progress) {
  state.progress = progress;
  saveProgress(progress);
}

function applySettings() {
  const { reduceMotion } = state.progress.settings;
  document.documentElement.classList.toggle('reduce-motion', reduceMotion);
}

function applyTheme(theme) {
  state.theme = theme;
  const root = document.documentElement.style;
  root.setProperty('--accent', theme.colors.accent);
  root.setProperty('--on-accent', theme.colors.onAccent);
  root.setProperty('--accent-text', theme.colors.accentText);
  root.setProperty('--soft', theme.colors.soft);
  // absolute URL: a relative url() in a custom property resolves against the stylesheet
  root.setProperty('--card-back', theme.cardBackUrl ? `url("${new URL(theme.cardBackUrl, document.baseURI).href}")` : 'none');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.colors.accent);
}

function themeById(id) {
  return state.themes.find((t) => t.id === id) ?? null;
}

// ---------- screen management ----------
let cleanup = [];
function onLeave(fn) { cleanup.push(fn); }

/** Run the previous screen's cleanups. Every show*() calls this first. */
function leave() {
  for (const fn of cleanup.splice(0)) { try { fn(); } catch { /* ignore */ } }
}

function show(screen, build, { title, focus } = {}) {
  state.screen = screen;
  app.replaceChildren(build());
  document.title = title ? `${title} · Math Facts Flip` : 'Math Facts Flip';
  for (const btn of document.querySelectorAll('[data-nav]')) {
    if (btn.dataset.nav === screen) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  const target = typeof focus === 'string' ? app.querySelector(focus) : focus;
  (target ?? app.querySelector('h1') ?? app).focus?.({ preventScroll: true });
}

// headings need tabindex=-1 to receive programmatic focus
const heading = (level, text, attrs = {}) => h(`h${level}`, { tabindex: '-1', ...attrs, text });

// ---------- Start screen ----------
function showStart() {
  leave();
  let chosen = state.theme?.id ?? null;
  const startBtn = h('button', {
    type: 'button', class: 'btn btn-primary btn-big', id: 'start-btn',
    onclick: () => {
      if (!chosen) return;
      commit({ ...state.progress, theme: chosen });
      showPicker();
    },
  }, 'Start');

  const tiles = state.themes.map((theme) => {
    const tile = h('button', {
      type: 'button', class: 'theme-tile', 'aria-pressed': String(theme.id === chosen),
      style: `--tile-accent:${theme.colors.accent}`,
      onclick: () => {
        chosen = theme.id;
        applyTheme(theme);
        for (const t of app.querySelectorAll('.theme-tile')) t.setAttribute('aria-pressed', String(t === tile));
        startBtn.disabled = false;
      },
    },
    theme.tileUrl ? h('img', { src: theme.tileUrl, alt: '' }) : h('div', { class: 'tile-fallback' }),
    h('span', { class: 'tile-name', text: theme.name }),
    theme.description ? h('span', { class: 'tile-desc', text: theme.description }) : null);
    return tile;
  });
  startBtn.disabled = !chosen;

  show('start', () => h('section', { 'aria-labelledby': 'start-title' },
    h('div', { class: 'start-head' },
      heading(1, 'Pick your theme', { id: 'start-title' })),
    h('div', { class: 'theme-grid', role: 'group', 'aria-label': 'Themes' }, tiles),
    h('div', { class: 'row center' }, startBtn),
  ), { title: 'Pick a theme', focus: chosen ? '#start-btn' : '.theme-tile' });
}

// ---------- Set picker ----------
function showPicker() {
  leave();
  const passed = passedCount(state.progress);
  show('picker', () => h('section', {},
    h('div', { class: 'picker-head' },
      heading(1, 'Pick a times table'),
      h('p', { text: `${passed} of 12 stars` })),
    h('div', { class: 'set-grid' }, SET_NUMBERS.map((n) => {
      const sp = state.progress.sets[n];
      return h('button', {
        type: 'button', class: `set-tile${sp.passed ? ' is-passed' : ''}`,
        'aria-label': `${n}s${sp.passed ? ', passed, star earned' : ''}`,
        onclick: () => showSet(n),
      },
      sp.passed ? starIcon() : null,
      h('span', { class: 'set-num', 'aria-hidden': 'true', text: `${n}s` }),
      h('span', { class: 'set-sub', 'aria-hidden': 'true', text: `${n} × 1 to 12` }));
    })),
  ), { title: 'Pick a set', focus: '.set-tile' });
}

// ---------- Set overview: choose a round ----------
function roundInfo(sp, round) {
  if (round.kind === 'practice') {
    const idx = Number(round.id.slice(-1));
    return sp.practiceRounds >= idx ? 'Done ✓' : 'Flip cards';
  }
  const best = round.id === 'testInOrder' ? sp.bestInOrder : sp.bestMixed;
  return best === null ? 'Type answers' : `Best: ${best} / 12`;
}

function showSet(setNumber) {
  leave();
  const sp = state.progress.sets[setNumber];
  const next = suggestedRound(sp);
  show('set', () => h('section', {},
    h('div', { class: 'picker-head' },
      heading(1, `The ${setNumber}s`),
      sp.passed ? h('p', {}, starIcon('star big-star-inline', 'Star earned'), ' Star earned') : null),
    h('p', { class: 'muted', text: 'Do the rounds in order. Pass the Mixed test with 12 out of 12 to earn a star.' }),
    h('div', { class: 'round-list' }, ROUNDS.map((round, i) => h('button', {
      type: 'button',
      class: `round-tile${round.id === next ? ' is-next' : ''}`,
      'data-round': round.id,
      onclick: () => showRound(setNumber, round.id),
    },
    h('span', { class: 'rt-step', text: `Step ${i + 1}` }),
    h('span', { class: 'rt-name', text: round.label }),
    round.id === next ? h('span', { class: 'badge', text: 'Up next' }) : null,
    h('span', { class: 'rt-info', text: roundInfo(sp, round) })))),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: showPicker }, '← All sets')),
  ), { title: `${setNumber}s`, focus: `[data-round="${next}"]` });
}

// ---------- Round screen ----------
function readItButton() {
  return h('button', { type: 'button', class: 'read-it' },
    h('span', { class: 'ring' },
      speakerIcon(),
      svg('<svg class="cool" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="4" pathLength="100"/></svg>')),
    h('span', { text: 'Read it' }));
}

function factEl(fact, withAnswer, { question = false } = {}) {
  const text = question ? `${factText(fact)} = ?` : factText(fact, withAnswer);
  const size = text.length >= 12 ? ' is-xlong' : text.length > 9 ? ' is-long' : '';
  return h('span', { class: `fact${size}`, text });
}

function showRound(setNumber, roundId) {
  leave();
  const round = getRound(roundId);
  const facts = factsForRound(setNumber, roundId);
  const isTest = round.kind === 'test';
  const answers = [];
  let index = 0;
  let revealed = false; // practice: card flipped; test: answer shown
  let busy = false; // test: waiting between facts
  const started = performance.now();
  let finishedMs = null;

  // --- top bar
  const timer = h('div', { class: 'timer', role: 'timer', 'aria-label': 'Time', hidden: !state.progress.settings.showTimer, text: '00:00' });
  const dots = h('div', { class: 'dots', role: 'img' }, facts.map(() => h('span', { class: 'dot' })));
  const tick = () => { timer.textContent = formatTime(performance.now() - started); };
  const timerId = setInterval(tick, 250);
  onLeave(() => clearInterval(timerId));

  // --- side: Read it + cheer area
  const readBtn = readItButton();
  const cheerSlot = h('div', { class: 'cheer-slot', 'aria-hidden': 'true' });
  const speaker = createSpeaker(readBtn, () => factSpeech(facts[index], revealed));
  onLeave(() => speaker.destroy());

  // --- card + controls
  const cardHolder = h('div', { class: 'card-holder' });
  const controls = h('div', { class: 'controls' });
  const hint = h('p', { class: 'key-hint' });

  let nextBtn, input, checkBtn, card;
  const timers = [];
  onLeave(() => timers.forEach(clearTimeout));

  function updateDots() {
    [...dots.children].forEach((d, i) => {
      d.classList.toggle('is-done', i < index);
      d.classList.toggle('is-current', i === index);
    });
    dots.setAttribute('aria-label', `Fact ${index + 1} of ${facts.length}`);
  }

  // Warm the cache so cheer photos appear instantly.
  for (const url of state.theme.cheerImageUrls) { const im = new Image(); im.src = url; }
  let lastImg = null;

  function showCheer() {
    const theme = state.theme;
    const choices = theme.cheerImageUrls.filter((u) => u !== lastImg);
    const img = pick(choices.length ? choices : theme.cheerImageUrls);
    lastImg = img;
    cheerSlot.replaceChildren(h('div', { class: 'cheer' },
      img ? h('img', { src: img, alt: '' }) : null,
      h('span', { text: pick(theme.cheers) })));
  }

  // ---- practice (flip cards)
  function renderPracticeFact() {
    revealed = false;
    const fact = facts[index];
    card = h('button', {
      type: 'button', class: 'card',
      'aria-label': `${factText(fact)}. Press to flip.`,
      onclick: () => (revealed ? goNext() : flip()),
    },
    h('span', { class: 'card-inner' },
      h('span', { class: 'face face-front' }, factEl(fact, false)),
      h('span', { class: 'face face-back' }, h('span', { class: 'fact-panel' }, factEl(fact, true)))));
    cardHolder.replaceChildren(card);
    nextBtn = h('button', { type: 'button', class: 'btn btn-primary btn-big is-invisible', tabindex: '-1', onclick: goNext },
      index === facts.length - 1 ? 'Finish' : 'Next →');
    controls.replaceChildren(nextBtn);
    hint.replaceChildren('Press ', h('kbd', { text: 'Space' }), ' or click the card to flip it.');
    updateDots();
    card.focus({ preventScroll: true });
  }

  function flip() {
    revealed = true;
    const fact = facts[index];
    card.classList.add('is-flipped');
    card.setAttribute('aria-label', `${factText(fact, true)}. Press for the next fact.`);
    nextBtn.classList.remove('is-invisible');
    nextBtn.removeAttribute('tabindex');
    hint.replaceChildren('Press ', h('kbd', { text: 'Space' }), ' again or Next to go on.');
    announce(factSpeech(fact, true));
  }

  // ---- tests (typed answers)
  function renderTestFact() {
    revealed = false;
    busy = false;
    const fact = facts[index];
    card = h('div', { class: 'test-card' }, factEl(fact, false, { question: true }));
    cardHolder.replaceChildren(card);
    cheerSlot.replaceChildren();
    input = h('input', {
      class: 'answer', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '3',
      autocomplete: 'off', autocorrect: 'off', spellcheck: 'false',
      'aria-label': `${factSpeech(fact)} equals`,
    });
    input.addEventListener('input', () => {
      const clean = input.value.replace(/\D/g, '').slice(0, 3);
      if (clean !== input.value) input.value = clean;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); check(); }
    });
    checkBtn = h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: check }, 'Check');
    controls.replaceChildren(input, checkBtn);
    hint.replaceChildren('Type the answer, then press ', h('kbd', { text: 'Enter' }), '.');
    updateDots();
    input.focus({ preventScroll: true });
  }

  function check() {
    if (busy || revealed) return;
    const value = parseAnswer(input.value);
    if (value === null) { input.focus(); return; }
    const fact = facts[index];
    const correct = isCorrect(fact, value);
    answers.push({ fact, given: value, correct });
    revealed = true;
    busy = true;
    if (index === facts.length - 1) finishedMs = performance.now() - started;
    input.disabled = true;

    if (correct) {
      card.className = 'test-card is-correct';
      card.replaceChildren(factEl(fact, true));
      showCheer();
      if (state.progress.settings.sound) playCheer(state.theme);
      announce(`Correct! ${factSpeech(fact, true)}`);
      checkBtn.disabled = true;
      hint.replaceChildren('Nice!');
      timers.push(setTimeout(goNext, CORRECT_HOLD_MS));
    } else {
      card.className = 'test-card is-reveal';
      card.replaceChildren(h('div', { class: 'stack' },
        factEl(fact, true),
        h('p', { class: 'reveal-note', text: `Good try. The answer is ${fact.answer}.` })));
      announce(`The answer is ${fact.answer}. ${factSpeech(fact, true)}`);
      nextBtn = h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: goNext },
        index === facts.length - 1 ? 'Finish' : 'Next →');
      controls.replaceChildren(input, nextBtn);
      hint.replaceChildren('Press ', h('kbd', { text: 'Enter' }), ' or Next to go on.');
      nextBtn.focus({ preventScroll: true });
    }
  }

  function goNext() {
    if (index < facts.length - 1) {
      index += 1;
      isTest ? renderTestFact() : renderPracticeFact();
    } else {
      finish();
    }
  }

  function finish() {
    const timeMs = finishedMs ?? performance.now() - started;
    clearInterval(timerId);
    const date = isoDate(new Date());
    const before = state.progress.sets[setNumber].passed;
    if (isTest) {
      const result = scoreTest(answers);
      commit(recordRound(state.progress, setNumber, roundId, { score: result.score, total: result.total, timeMs, date }));
      showResults({ setNumber, roundId, ...result, timeMs, newlyPassed: !before && state.progress.sets[setNumber].passed });
    } else {
      commit(recordRound(state.progress, setNumber, roundId, { date }));
      showResults({ setNumber, roundId, score: null, total: facts.length, missed: [], timeMs });
    }
  }

  show('round', () => h('section', { class: 'round' },
    h('div', { class: 'round-top' },
      heading(1, `${setNumber}s · ${round.label}`, { class: 'round-title' }),
      dots,
      timer),
    h('div', { class: 'stage' },
      h('div', { class: 'side side-left' }),
      cardHolder,
      h('div', { class: 'side' }, readBtn, cheerSlot)),
    controls,
    hint,
  ), { title: `${setNumber}s ${round.label}`, focus: null });

  isTest ? renderTestFact() : renderPracticeFact();
}

// ---------- Results ----------
const OUTCOME_TEXT = {
  practiceDone: (r) => ({ title: `${r.label} done!`, body: 'Great practice. Keep going!' }),
  passed: (r, n) => ({ title: `You passed the ${n}s!`, body: '12 out of 12 on the Mixed test. You earned a star!' }),
  gettingThere: () => ({ title: 'Getting there!', body: '12 out of 12 in order. Now try the Mixed test to earn your star.' }),
  tryAgain: () => ({ title: 'Nice effort!', body: 'Try the test again, or go back and practice first.' }),
};

function showResults({ setNumber, roundId, score, total, missed, timeMs, newlyPassed }) {
  leave();
  const round = getRound(roundId);
  const outcome = resultOutcome(roundId, score ?? 0, total);
  const text = OUTCOME_TEXT[outcome](round, setNumber);
  const theme = state.theme;
  const sp = state.progress.sets[setNumber];
  const nextId = nextRoundId(roundId);
  const passed = outcome === 'passed';

  const btn = (label, onclick, primary = false) =>
    h('button', { type: 'button', class: `btn${primary ? ' btn-primary' : ''}`, onclick }, label);
  const actions = [];
  if (outcome === 'practiceDone') {
    actions.push(btn(`Next: ${getRound(nextId).label}`, () => showRound(setNumber, nextId), true));
    actions.push(btn('Practice again', () => showRound(setNumber, roundId)));
  } else if (outcome === 'gettingThere') {
    actions.push(btn('Next: Test: Mixed', () => showRound(setNumber, 'testMixed'), true));
    actions.push(btn('Try again', () => showRound(setNumber, roundId)));
  } else if (outcome === 'tryAgain') {
    actions.push(btn('Try again', () => showRound(setNumber, roundId), true));
    actions.push(btn('Back to practice', () => showRound(setNumber, 'practice1')));
  } else {
    actions.push(btn('Pick another set', showPicker, true));
    actions.push(btn('My Progress', showProgress));
  }
  if (outcome !== 'passed') actions.push(btn('Pick set', showPicker));

  const best = round.kind === 'test' ? sp.times[roundId].best : null;
  const artUrl = passed ? (theme.celebrationImageUrl ?? pick(theme.cheerImageUrls)) : pick(theme.cheerImageUrls);
  const cheerLine = pick(theme.cheers);

  show('results', () => h('section', { class: `results${passed ? ' is-passed' : ''}` },
    h('div', { class: 'results-main' },
      h('p', { class: 'muted', text: `${setNumber}s · ${round.label}` }),
      heading(1, text.title, { id: 'results-title' }),
      passed ? h('p', {}, starIcon('big-star', 'Star earned'), newlyPassed ? ' New star!' : ' Star kept!') : null,
      score !== null ? h('p', { class: 'score-big' }, `${score}`, h('small', { text: ` / ${total}` })) : null,
      h('p', { text: text.body }),
      h('div', { class: 'stats' },
        h('span', {}, 'Time ', h('b', { text: formatTime(timeMs) })),
        best !== null ? h('span', {}, 'Best 12/12 time ', h('b', { text: formatTime(best) })) : null),
      missed.length ? h('div', { class: 'missed' },
        h('h2', { text: 'Facts to practice' }),
        h('ul', {}, missed.map((f) => h('li', { text: factText(f, true) })))) : null,
      h('div', { class: 'row' }, actions)),
    h('div', { class: 'results-art', 'aria-hidden': 'true' },
      artUrl ? h('img', { src: artUrl, alt: '' }) : null,
      h('p', { class: 'cheer-line', text: cheerLine })),
  ), { title: text.title, focus: '.results-main .btn-primary' });

  announce(`${text.title} ${score !== null ? `${score} out of ${total}.` : ''} Time ${formatTime(timeMs)}.`);
  if (passed) {
    if (state.progress.settings.sound) playCheer(theme, { big: true });
    if (!state.progress.settings.reduceMotion) {
      const stop = launchConfetti([theme.colors.accent, '#f2b705', '#ffffff', theme.colors.accentText]);
      onLeave(stop);
    }
  }
}

// ---------- My Progress ----------
function showProgress() {
  leave();
  const rows = SET_NUMBERS.map((n) => {
    const s = state.progress.sets[n];
    const dash = h('span', { class: 'muted', text: '–' });
    const score = (v) => (v === null ? dash.cloneNode(true) : `${v} / 12`);
    const time = (v) => (v === null ? dash.cloneNode(true) : formatTime(v));
    return h('tr', {},
      h('th', { scope: 'row', text: `${n}s` }),
      h('td', {}, s.passed ? starIcon('star', 'Passed') : h('span', { class: 'visually-hidden', text: 'Not yet' })),
      h('td', {}, `${s.practiceRounds}`),
      h('td', {}, score(s.bestInOrder)),
      h('td', {}, score(s.bestMixed)),
      h('td', {}, time(s.times.testMixed.best)),
      h('td', {}, time(s.times.testMixed.latest)),
      h('td', {}, s.lastPracticed ? formatDate(s.lastPracticed) : dash.cloneNode(true)));
  });
  show('progress', () => h('section', {},
    h('div', { class: 'picker-head' },
      heading(1, 'My Progress'),
      h('p', { text: `${passedCount(state.progress)} of 12 stars` })),
    h('div', { class: 'table-wrap' },
      h('table', {},
        h('caption', { class: 'visually-hidden', text: 'Progress for each times table' }),
        h('thead', {}, h('tr', {},
          ['Set', 'Star', 'Practice rounds', 'Best In Order', 'Best Mixed', 'Best Mixed time', 'Latest Mixed time', 'Last practiced']
            .map((t) => h('th', { scope: 'col', text: t })))),
        h('tbody', {}, rows))),
    h('p', { class: 'muted', text: 'Best time counts only 12 out of 12 runs.' }),
  ), { title: 'My Progress' });
}

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ---------- Settings ----------
function showSettings() {
  leave();
  const toggle = (key, label, help) => {
    const id = `set-${key}`;
    const box = h('input', { type: 'checkbox', class: 'switch', id, role: 'switch' });
    box.checked = state.progress.settings[key];
    box.addEventListener('change', () => {
      commit({ ...state.progress, settings: { ...state.progress.settings, [key]: box.checked } });
      applySettings();
    });
    return h('label', { class: 'setting', for: id },
      h('span', {}, h('span', { class: 's-label', text: label }), h('br'), h('span', { class: 's-help', text: help })),
      box);
  };
  show('settings', () => h('section', { class: 'settings' },
    heading(1, 'Settings'),
    toggle('showTimer', 'Show timer', 'The clock at the top of each round. Times are still saved when it is hidden.'),
    toggle('sound', 'Sound', 'Short happy sounds for correct answers.'),
    toggle('reduceMotion', 'Reduce motion', 'No card flip animation and no confetti.'),
    h('div', { class: 'setting', style: 'cursor:default' },
      h('span', {}, h('span', { class: 's-label', text: 'Theme' }), h('br'),
        h('span', { class: 's-help', text: `Now: ${state.theme.name}` })),
      h('button', { type: 'button', class: 'btn', onclick: showStart }, 'Change theme')),
    h('div', { class: 'setting', style: 'cursor:default' },
      h('span', {}, h('span', { class: 's-label', text: 'Photo credits' }), h('br'),
        h('span', { class: 's-help', text: 'Who took the photos, and their licenses.' })),
      h('button', { type: 'button', class: 'btn', onclick: showCredits }, 'Show credits')),
  ), { title: 'Settings' });
}

// ---------- Photo credits ----------
function showCredits() {
  leave();
  const sections = state.themes.filter((t) => t.credits.length).map((t) => h('section', { class: 'credits-theme' },
    h('h2', { text: t.name }),
    h('ul', { class: 'credits-list' }, t.credits.map((c) => h('li', {},
      c.thumbUrl ? h('img', { src: c.thumbUrl, alt: '', loading: 'lazy' }) : null,
      h('span', {},
        c.source ? h('a', { href: c.source, target: '_blank', rel: 'noopener noreferrer', text: c.title }) : c.title,
        h('br'),
        `Photo: ${c.author} · `,
        c.licenseUrl ? h('a', { href: c.licenseUrl, target: '_blank', rel: 'noopener noreferrer', text: c.license }) : c.license,
        c.changes ? ` · ${c.changes}` : '',
        ' · via Wikimedia Commons'))))));
  show('settings', () => h('section', { class: 'credits' },
    heading(1, 'Photo credits'),
    h('p', { class: 'muted', text: 'Thank you to these photographers for sharing their work with free licenses.' }),
    sections.length ? sections : h('p', { text: 'No photos yet.' }),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: showSettings }, '← Settings')),
  ), { title: 'Photo credits' });
}

// ---------- Teacher reset (hold logo 3 s) ----------
function setupLogo() {
  const logo = document.getElementById('logo');
  const dialog = document.getElementById('reset-dialog');
  let holdTimer = null;
  let triggered = false;

  const start = () => {
    if (holdTimer) return;
    triggered = false;
    logo.classList.add('is-holding');
    holdTimer = setTimeout(() => {
      holdTimer = null;
      triggered = true;
      logo.classList.remove('is-holding');
      dialog.showModal();
    }, 3000);
  };
  const cancel = () => {
    clearTimeout(holdTimer);
    holdTimer = null;
    logo.classList.remove('is-holding');
  };

  logo.addEventListener('pointerdown', (e) => { if (e.button === 0) start(); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) logo.addEventListener(ev, cancel);
  logo.addEventListener('contextmenu', (e) => e.preventDefault());
  logo.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) start();
    }
  });
  logo.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const wasHolding = holdTimer !== null;
      cancel();
      if (wasHolding && !triggered) goHome();
    }
  });
  logo.addEventListener('click', (e) => {
    // keyboard activation is handled in keyup; this is a short mouse/touch press
    if (e.detail === 0) return;
    if (triggered) { triggered = false; return; }
    goHome();
  });

  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'reset') {
      commit(resetProgress(state.progress));
      announce('Progress cleared.');
      showPicker();
    }
    dialog.returnValue = '';
  });
}

function goHome() {
  if (state.theme && state.progress.theme) showPicker();
  else showStart();
}

// ---------- boot ----------
async function boot() {
  applySettings();
  state.themes = await loadThemes();
  applyTheme(themeById(state.progress.theme) ?? themeById('classic') ?? state.themes[0]);
  if (!themeById(state.progress.theme)) state.progress.theme = null;

  setupLogo();
  for (const btn of document.querySelectorAll('[data-nav]')) {
    btn.addEventListener('click', () => {
      if (!state.progress.theme) return showStart();
      ({ picker: showPicker, progress: showProgress, settings: showSettings })[btn.dataset.nav]();
    });
  }
  showStart();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
