// AskSauce — Amazon Polly (Seoyeon, ko-KR) read-aloud adapter.
//
// The Staff Question Card asks the kitchen one Korean sentence such as
//   "이 된장찌개에 고추장이 들어가나요?"  ("Does this doenjang-jjigae have gochujang?")
// In a noisy restaurant a guest can hold the phone up and tap the read-aloud
// button. The server route POST /api/tts turns that sentence into MP3 with
// Amazon Polly `SynthesizeSpeech` (VoiceId: Seoyeon, LanguageCode: ko-KR).
//
// When AWS credentials are not configured (or the Polly call fails) the adapter
// never throws: it returns a structured fallback answer so the browser can
// speak the same sentence with the built-in Web Speech API, and if that is not
// available either the card itself stays on screen as the text fallback.
//
//   polly       → { mode: 'polly', audioBase64, contentType: 'audio/mpeg', voiceId: 'Seoyeon', ... }
//   web-speech  → { mode: 'fallback', reason: 'polly_not_configured' | 'polly_error' | 'voice_ko_only', fallback: 'web-speech', text }
//   text-card   → (client side, when speechSynthesis is missing too) the question card text.
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { hasAwsCredentialHints, regionOf } from './aws.mjs'

export const POLLY_VOICE_ID = 'Seoyeon'
export const POLLY_ENGINE = 'standard' // Seoyeon supports standard; standard is $4 / 1M chars
export const POLLY_LANGUAGE_CODE = 'ko-KR'
export const POLLY_OUTPUT_FORMAT = 'mp3'
export const MAX_TTS_CHARS = 300
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024

// Korean subject particle: 이 after a final consonant (batchim), 가 after a vowel.
export function hasBatchim(word) {
  const s = String(word || '').trim()
  if (!s) return false
  const ch = s.codePointAt(s.length - 1)
  if (ch < 0xac00 || ch > 0xd7a3) return false
  return (ch - 0xac00) % 28 !== 0
}

export function withSubjectParticle(word) {
  const s = String(word || '').trim()
  if (!s) return ''
  if (/[이가]$/.test(s)) return s
  return `${s}${hasBatchim(s) ? '이' : '가'}`
}

/**
 * The 10-second Korean question sentence for staff.
 *   buildAskSentence({ dishKo: '된장찌개', allergenKo: '고추장' })
 *     → '이 된장찌개에 고추장이 들어가나요?'
 *   buildAskSentence({ allergenKo: '대두' })
 *     → '이 메뉴에 대두가 들어가나요?'
 */
export function buildAskSentence({ dishKo = '', allergenKo = '' } = {}) {
  const allergen = String(allergenKo || '').trim()
  if (!allergen) return ''
  const dish = String(dishKo || '').trim()
  const subject = withSubjectParticle(allergen)
  return dish ? `이 ${dish}에 ${subject} 들어가나요?` : `이 메뉴에 ${subject} 들어가나요?`
}

/** Polly settings from the environment. */
export function pollyConfig(env = {}) {
  return {
    provider: 'polly',
    voiceId: String(env.POLLY_VOICE_ID || POLLY_VOICE_ID).trim() || POLLY_VOICE_ID,
    engine: String(env.POLLY_ENGINE || POLLY_ENGINE).trim() || POLLY_ENGINE,
    languageCode: POLLY_LANGUAGE_CODE,
    outputFormat: POLLY_OUTPUT_FORMAT,
    configured: hasAwsCredentialHints(env) && env.POLLY_DISABLED !== '1',
  }
}

async function streamToBytes(stream) {
  if (!stream) return new Uint8Array()
  if (typeof stream.transformToByteArray === 'function') {
    return new Uint8Array(await stream.transformToByteArray())
  }
  if (Buffer.isBuffer(stream)) return new Uint8Array(stream)
  if (stream instanceof Uint8Array) return stream
  if (typeof stream[Symbol.asyncIterator] === 'function') {
    const chunks = []
    let total = 0
    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      total += buf.length
      if (total > MAX_AUDIO_BYTES) throw new Error('polly_audio_too_large')
      chunks.push(buf)
    }
    return new Uint8Array(Buffer.concat(chunks))
  }
  return new Uint8Array()
}

/**
 * Synthesize one Korean sentence with Amazon Polly (Seoyeon).
 * Never throws — every failure becomes a structured fallback.
 */
export async function synthesizeSpeech({ text, env = {}, client = null } = {}) {
  const phrase = String(text || '').trim()
  const cfg = pollyConfig(env)
  if (!phrase) {
    return { mode: 'fallback', reason: 'empty_text', fallback: 'text-card', text: '', voiceId: cfg.voiceId }
  }
  if (env.POLLY_DISABLED === '1' || (!client && !cfg.configured)) {
    return {
      mode: 'fallback',
      reason: 'polly_not_configured',
      fallback: 'web-speech',
      text: phrase,
      voiceId: cfg.voiceId,
      engine: cfg.engine,
    }
  }
  try {
    const polly = client || new PollyClient({ region: regionOf(env) })
    const response = await polly.send(
      new SynthesizeSpeechCommand({
        Text: phrase,
        OutputFormat: cfg.outputFormat,
        VoiceId: cfg.voiceId,
        Engine: cfg.engine,
        LanguageCode: cfg.languageCode,
      }),
    )
    const bytes = await streamToBytes(response?.AudioStream)
    if (!bytes || bytes.length === 0) {
      return { mode: 'fallback', reason: 'polly_empty_audio', fallback: 'web-speech', text: phrase, voiceId: cfg.voiceId }
    }
    return {
      mode: 'polly',
      provider: 'polly',
      voiceId: cfg.voiceId,
      engine: cfg.engine,
      languageCode: cfg.languageCode,
      contentType: response?.ContentType || 'audio/mpeg',
      audioBase64: Buffer.from(bytes).toString('base64'),
      bytes: bytes.length,
      chars: phrase.length,
      text: phrase,
    }
  } catch (err) {
    return {
      mode: 'fallback',
      reason: 'polly_error',
      error: err?.name || 'polly_error',
      fallback: 'web-speech',
      text: phrase,
      voiceId: cfg.voiceId,
    }
  }
}
