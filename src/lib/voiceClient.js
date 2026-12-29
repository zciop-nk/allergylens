// AskSauce — client-side voice path for the Staff Question Card.
//
//   1. Amazon Polly (Seoyeon, ko-KR) via POST /api/tts → MP3 played with an <audio> element
//   2. Browser Web Speech API (window.speechSynthesis) when Polly is not configured or fails
//   3. The question card itself as text when neither voice is available
//
// createVoicePlayer keeps the small state machine of tts.js (idle / speaking) and adds
// two honest states: 'loading' while the Polly request is in flight and 'unsupported'
// when no voice can play (the card's text fallback is then the answer).
// Dependencies are injectable so the whole path is unit-testable in Node.
import { createSpeechPlayer } from './tts.js'

export const VOICE_SOURCE = {
  POLLY: 'polly',
  WEB_SPEECH: 'web-speech',
  TEXT_CARD: 'text-card',
}

/**
 * Ask the server for an Amazon Polly Seoyeon MP3 of the Korean question.
 * Never throws: returns either
 *   { mode: 'polly', audioUrl, voiceId, engine, contentType, bytes, chars, text }
 * or
 *   { mode: 'fallback', reason, fallback: 'web-speech', voiceId, text }.
 */
export async function requestPollySpeech({ text, lang = 'ko', fetchImpl } = {}) {
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null)
  if (!f) return { mode: 'fallback', reason: 'no_fetch', fallback: 'web-speech', text: String(text || '') }
  try {
    const res = await f('/api/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, lang }),
    })
    const json = await res.json().catch(() => ({}))
    if (res.ok && json?.mode === 'polly' && typeof json.audioBase64 === 'string' && json.audioBase64.length > 0) {
      const contentType = json.contentType || 'audio/mpeg'
      return {
        mode: 'polly',
        provider: 'polly',
        voiceId: json.voiceId || 'Seoyeon',
        engine: json.engine || 'standard',
        contentType,
        audioUrl: `data:${contentType};base64,${json.audioBase64}`,
        bytes: json.bytes ?? null,
        chars: json.chars ?? String(text || '').length,
        text: json.text ?? text,
      }
    }
    return {
      mode: 'fallback',
      reason: json?.reason || json?.error || `http_${res.status}`,
      fallback: json?.fallback || 'web-speech',
      voiceId: json?.voiceId || 'Seoyeon',
      text: json?.text ?? text,
    }
  } catch {
    return { mode: 'fallback', reason: 'network', fallback: 'web-speech', text: String(text || '') }
  }
}

/**
 * One player that owns the Polly → Web Speech → text card fallback chain.
 *
 * states: 'idle' | 'loading' | 'speaking' | 'unsupported'
 * source: null | 'polly' | 'web-speech' | 'text-card'
 */
export function createVoicePlayer({ fetchSpeech, synth, Utterance, AudioImpl } = {}) {
  const web = createSpeechPlayer({ synth, Utterance })
  const A = AudioImpl !== undefined ? AudioImpl : typeof Audio === 'function' ? Audio : null

  let state = 'idle'
  let source = null
  let reason = null
  let token = 0
  let audio = null
  let activeSource = null
  const listeners = new Set()

  web.subscribe((s) => {
    if (activeSource === VOICE_SOURCE.WEB_SPEECH && s === 'idle') {
      activeSource = null
      setState('idle')
    }
  })

  function setState(next) {
    if (state === next) return
    state = next
    for (const fn of listeners) fn(next)
  }

  function subscribe(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  function stop() {
    token += 1
    if (audio) {
      try {
        audio.onended = null
        audio.onerror = null
        audio.pause()
      } catch {
        /* ignore */
      }
      audio = null
    }
    try {
      web.stop()
    } catch {
      /* ignore */
    }
    activeSource = null
    setState('idle')
  }

  function fallbackToWeb(phrase, speechLang, my, why) {
    if (my !== token) return 'idle'
    reason = why || null
    if (web.supported) {
      activeSource = VOICE_SOURCE.WEB_SPEECH
      source = VOICE_SOURCE.WEB_SPEECH
      const ok = web.speak(phrase, speechLang)
      if (!ok) {
        activeSource = null
        setState('idle')
        return 'idle'
      }
      setState('speaking')
      return 'speaking'
    }
    activeSource = VOICE_SOURCE.TEXT_CARD
    source = VOICE_SOURCE.TEXT_CARD
    reason = why || 'unsupported'
    setState('unsupported')
    return 'text-card'
  }

  async function toggle(text, speechLang = 'ko-KR', lang = 'ko') {
    if (state === 'speaking' || state === 'loading') {
      stop()
      return 'stopped'
    }
    const phrase = String(text || '').trim()
    if (!phrase) return 'idle'
    const my = ++token

    // 1) Amazon Polly Seoyeon — Korean questions only (Seoyeon is a ko-KR voice).
    if (lang === 'ko' && typeof fetchSpeech === 'function') {
      activeSource = VOICE_SOURCE.POLLY
      source = VOICE_SOURCE.POLLY
      reason = null
      setState('loading')
      let res = null
      try {
        res = await fetchSpeech({ text: phrase, lang })
      } catch {
        res = { mode: 'fallback', reason: 'network' }
      }
      if (my !== token) return 'idle'
      if (res && res.mode === 'polly' && res.audioUrl && A) {
        try {
          const el = new A(res.audioUrl)
          audio = el
          el.onended = () => {
            if (audio !== el) return
            audio = null
            activeSource = null
            setState('idle')
          }
          el.onerror = () => {
            if (audio !== el) return
            audio = null
            activeSource = null
            fallbackToWeb(phrase, speechLang, my, res.reason || 'audio_error')
          }
          const played = el.play()
          if (played && typeof played.then === 'function') {
            await played.catch(() => {
              if (audio === el && my === token) {
                audio = null
                activeSource = null
                fallbackToWeb(phrase, speechLang, my, 'audio_play_blocked')
              }
            })
          }
          if (my !== token || audio !== el) return state === 'unsupported' ? 'text-card' : state === 'idle' ? 'idle' : 'speaking'
          activeSource = VOICE_SOURCE.POLLY
          setState('speaking')
          return 'speaking'
        } catch {
          /* fall through to the browser voice */
        }
      }
      return fallbackToWeb(phrase, speechLang, my, res?.reason || 'not_configured')
    }

    // 2) English question or no server fetch: browser Web Speech directly.
    return fallbackToWeb(phrase, speechLang, my, lang === 'ko' ? null : 'voice_ko_only')
  }

  return {
    get supported() {
      return Boolean(fetchSpeech || web.supported)
    },
    get state() {
      return state
    },
    get source() {
      return source
    },
    get reason() {
      return reason
    },
    subscribe,
    toggle,
    stop,
  }
}
