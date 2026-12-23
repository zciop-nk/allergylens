// AllergyLens — read-aloud (TTS) helpers for the Staff Question Card.
//
// Uses the browser's built-in Web Speech API (window.speechSynthesis), so it
// costs ₩0 and needs no external key or service. When the browser has no
// speech synthesis, `createSpeechPlayer` reports `supported: false` and the
// card shows a plain fallback line instead of a dead button.

/** BCP-47 tag for the card's current UI language. */
export function speechLangFor(lang) {
  return lang === 'en' ? 'en-US' : 'ko-KR'
}

/**
 * Text to read aloud for the card's current state.
 * The main question is read by default; when staff answered "Not sure" the
 * follow-up question is read instead — the same swap the card shows on screen.
 */
export function buildCardSpeech({ lang = 'ko', candidate, answer = null } = {}) {
  const speechLang = speechLangFor(lang)
  if (!candidate) return { text: '', speechLang, isFollowup: false }
  const isFollowup = answer === 'unsure'
  const text = isFollowup
    ? candidate[lang === 'en' ? 'followup_en' : 'followup_ko']
    : candidate[lang === 'en' ? 'question_en' : 'question_ko']
  return { text: String(text || '').trim(), speechLang, isFollowup }
}

/**
 * Small state machine over a speechSynthesis implementation.
 * Dependencies are injectable so the behaviour is unit-testable in Node.
 *
 * states: 'idle' | 'speaking' | 'unsupported'
 */
export function createSpeechPlayer({ synth, Utterance } = {}) {
  const s = synth !== undefined ? synth : typeof window !== 'undefined' ? window.speechSynthesis : null
  const U = Utterance !== undefined ? Utterance : typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null
  const supported = Boolean(s && typeof s.speak === 'function' && typeof U === 'function')

  let state = supported ? 'idle' : 'unsupported'
  let current = null
  const listeners = new Set()

  function setState(next) {
    state = next
    for (const fn of listeners) fn(next)
  }

  function subscribe(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  function stop() {
    if (!supported) return
    try {
      s.cancel()
    } catch {
      /* ignore */
    }
    current = null
    if (state !== 'idle') setState('idle')
  }

  function speak(text, speechLang = 'ko-KR') {
    const phrase = String(text || '').trim()
    if (!supported || !phrase) return false
    try {
      s.cancel()
    } catch {
      /* ignore */
    }
    const u = new U(phrase)
    u.lang = speechLang || 'ko-KR'
    u.rate = 0.95
    u.pitch = 1
    u.onend = () => {
      if (current !== u) return
      current = null
      setState('idle')
    }
    u.onerror = () => {
      if (current !== u) return
      current = null
      setState('idle')
    }
    current = u
    try {
      s.speak(u)
    } catch {
      current = null
      setState('idle')
      return false
    }
    setState('speaking')
    return true
  }

  function toggle(text, speechLang) {
    if (state === 'speaking') {
      stop()
      return 'stopped'
    }
    return speak(text, speechLang) ? 'speaking' : 'idle'
  }

  return {
    supported,
    get state() {
      return state
    },
    subscribe,
    speak,
    stop,
    toggle,
  }
}
