// "Read it" button speech. Uses the browser's built-in speech synthesis only
// (on ChromeOS the default voices are on-device). Never auto-plays.
//
// Spam guard: after a press the button is locked for COOLDOWN_MS (and for as
// long as speech is still playing). Presses while locked are ignored, and every
// accepted press cancels anything queued first, so speech can never stack up.

export const COOLDOWN_MS = 2000;
const MAX_SPEECH_MS = 10000; // safety net if the engine never fires onend

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
    && typeof window.SpeechSynthesisUtterance === 'function';
}

let cachedVoice;
function pickVoice() {
  if (cachedVoice !== undefined) return cachedVoice;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null; // not loaded yet; try again next time
  const english = voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
  cachedVoice = english.find((v) => v.localService && /en-US/i.test(v.lang))
    ?? english.find((v) => v.localService)
    ?? english.find((v) => v.default)
    ?? english[0]
    ?? null;
  return cachedVoice;
}
if (speechSupported()) {
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { cachedVoice = undefined; });
}

/**
 * Wire a button to speak getText() with the spam guard.
 * The button gets the `is-cooling` class while locked; CSS draws the ring
 * using the --cooldown custom property for its duration.
 */
export function createSpeaker(button, getText) {
  let locked = false;
  let cooldownDone = true;
  let speechDone = true;
  let safetyTimer = null;
  let cooldownTimer = null;

  const supported = speechSupported();
  if (!supported) {
    button.disabled = true;
    button.title = 'Read-aloud is not available in this browser';
  }
  button.style.setProperty('--cooldown', `${COOLDOWN_MS}ms`);

  function maybeUnlock() {
    if (cooldownDone && speechDone) {
      locked = false;
      button.disabled = false;
      button.classList.remove('is-cooling');
      button.removeAttribute('aria-disabled');
    }
  }

  function press() {
    if (!supported || locked) return false;
    const text = getText();
    if (!text) return false;

    locked = true;
    cooldownDone = false;
    speechDone = false;
    // aria-disabled keeps keyboard focus on the button while it is locked.
    button.setAttribute('aria-disabled', 'true');
    button.classList.remove('is-cooling');
    void button.offsetWidth; // restart the ring animation
    button.classList.add('is-cooling');

    const synth = window.speechSynthesis;
    synth.cancel(); // drop anything queued
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? 'en-US';
    utterance.rate = 0.9;
    const finish = () => {
      if (speechDone) return;
      speechDone = true;
      clearTimeout(safetyTimer);
      maybeUnlock();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    safetyTimer = setTimeout(() => { synth.cancel(); finish(); }, MAX_SPEECH_MS);
    synth.speak(utterance);

    cooldownTimer = setTimeout(() => { cooldownDone = true; maybeUnlock(); }, COOLDOWN_MS);
    return true;
  }

  button.addEventListener('click', (e) => {
    e.preventDefault();
    press();
  });

  return {
    press,
    /** Stop speech and timers (when leaving the screen). */
    destroy() {
      clearTimeout(safetyTimer);
      clearTimeout(cooldownTimer);
      if (supported && !speechDone) window.speechSynthesis.cancel();
    },
  };
}
