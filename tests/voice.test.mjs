import test from 'node:test'
import assert from 'node:assert/strict'
import { SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { createApp } from '../server/index.mjs'
import {
  buildAskSentence,
  hasBatchim,
  withSubjectParticle,
  pollyConfig,
  synthesizeSpeech,
  POLLY_VOICE_ID,
  POLLY_ENGINE,
} from '../server/voice.mjs'

const jsonHeaders = { 'content-type': 'application/json' }
const ENV_WITH_CREDS = { AWS_ACCESS_KEY_ID: 'AKIA-TEST', AWS_SECRET_ACCESS_KEY: 'test', AWS_REGION: 'us-east-1' }

function pollyClient(response, calls = []) {
  return {
    calls,
    async send(command) {
      calls.push(command)
      if (response instanceof Error) throw response
      return response
    },
  }
}

function audioResponse(bytes = [1, 2, 3, 4], contentType = 'audio/mpeg') {
  return {
    ContentType: contentType,
    AudioStream: { transformToByteArray: async () => new Uint8Array(bytes) },
  }
}

// ---------------------------------------------------------------------------
// Korean question sentence (이/가 particle)
// ---------------------------------------------------------------------------

test('voice: Korean subject particle 이 after batchim, 가 after a vowel', () => {
  assert.equal(hasBatchim('밀'), true)
  assert.equal(hasBatchim('계란'), true)
  assert.equal(hasBatchim('땅콩'), true)
  assert.equal(hasBatchim('고추장'), true)
  assert.equal(hasBatchim('대두'), false)
  assert.equal(hasBatchim('새우'), false)
  assert.equal(hasBatchim('우유'), false)
  assert.equal(hasBatchim('복숭아'), false)
  assert.equal(withSubjectParticle('밀'), '밀이')
  assert.equal(withSubjectParticle('대두'), '대두가')
  assert.equal(withSubjectParticle('계란'), '계란이')
  assert.equal(withSubjectParticle('새우'), '새우가')
  assert.equal(withSubjectParticle('밀가'), '밀가', 'already has a particle')
  assert.equal(withSubjectParticle(''), '')
})

test('voice: buildAskSentence builds the 10-second Korean question', () => {
  assert.equal(
    buildAskSentence({ dishKo: '된장찌개', allergenKo: '고추장' }),
    '이 된장찌개에 고추장이 들어가나요?',
  )
  assert.equal(buildAskSentence({ dishKo: '된장찌개', allergenKo: '대두' }), '이 된장찌개에 대두가 들어가나요?')
  assert.equal(buildAskSentence({ allergenKo: '계란' }), '이 메뉴에 계란이 들어가나요?')
  assert.equal(buildAskSentence({ allergenKo: '새우' }), '이 메뉴에 새우가 들어가나요?')
  assert.equal(buildAskSentence({ allergenKo: '밀' }), '이 메뉴에 밀이 들어가나요?')
  assert.equal(buildAskSentence({ dishKo: '된장찌개' }), '')
  assert.equal(buildAskSentence({}), '')
})

// ---------------------------------------------------------------------------
// Polly adapter
// ---------------------------------------------------------------------------

test('voice: Polly config defaults to Seoyeon / standard / ko-KR mp3 and is "configured" only with credential hints', () => {
  assert.equal(POLLY_VOICE_ID, 'Seoyeon')
  assert.equal(POLLY_ENGINE, 'standard')
  const off = pollyConfig({})
  assert.equal(off.voiceId, 'Seoyeon')
  assert.equal(off.engine, 'standard')
  assert.equal(off.languageCode, 'ko-KR')
  assert.equal(off.outputFormat, 'mp3')
  assert.equal(off.configured, false)
  assert.equal(pollyConfig(ENV_WITH_CREDS).configured, true)
  assert.equal(pollyConfig({ ...ENV_WITH_CREDS, POLLY_DISABLED: '1' }).configured, false)
  assert.equal(pollyConfig({ ...ENV_WITH_CREDS, POLLY_VOICE_ID: 'Seoyeon', POLLY_ENGINE: 'neural' }).engine, 'neural')
})

test('voice: synthesizeSpeech sends Polly SynthesizeSpeech with VoiceId Seoyeon and returns mp3 base64', async () => {
  const calls = []
  const client = pollyClient(audioResponse([1, 2, 3, 4]), calls)
  const out = await synthesizeSpeech({
    text: '이 된장찌개에 고추장이 들어가나요?',
    env: ENV_WITH_CREDS,
    client,
  })
  assert.equal(out.mode, 'polly')
  assert.equal(out.voiceId, 'Seoyeon')
  assert.equal(out.engine, 'standard')
  assert.equal(out.contentType, 'audio/mpeg')
  assert.equal(out.audioBase64, Buffer.from([1, 2, 3, 4]).toString('base64'))
  assert.equal(out.bytes, 4)
  assert.equal(out.chars, '이 된장찌개에 고추장이 들어가나요?'.length)

  assert.equal(calls.length, 1)
  const cmd = calls[0]
  assert.ok(cmd instanceof SynthesizeSpeechCommand)
  assert.equal(cmd.input.VoiceId, 'Seoyeon')
  assert.equal(cmd.input.Engine, 'standard')
  assert.equal(cmd.input.LanguageCode, 'ko-KR')
  assert.equal(cmd.input.OutputFormat, 'mp3')
  assert.equal(cmd.input.Text, '이 된장찌개에 고추장이 들어가나요?')
})

test('voice: no AWS credentials -> structured fallback to Web Speech (never throws)', async () => {
  const out = await synthesizeSpeech({ text: '이 메뉴에 밀이 들어가나요?', env: {} })
  assert.equal(out.mode, 'fallback')
  assert.equal(out.reason, 'polly_not_configured')
  assert.equal(out.fallback, 'web-speech')
  assert.equal(out.text, '이 메뉴에 밀이 들어가나요?')
  assert.equal(out.voiceId, 'Seoyeon')
})

test('voice: Polly error -> structured fallback polly_error (never throws)', async () => {
  const client = pollyClient(Object.assign(new Error('denied'), { name: 'AccessDeniedException' }))
  const out = await synthesizeSpeech({ text: '이 메뉴에 밀이 들어가나요?', env: ENV_WITH_CREDS, client })
  assert.equal(out.mode, 'fallback')
  assert.equal(out.reason, 'polly_error')
  assert.equal(out.error, 'AccessDeniedException')
  assert.equal(out.fallback, 'web-speech')
})

test('voice: empty audio stream is a fallback, not a silent "polly" success', async () => {
  const client = pollyClient(audioResponse([]))
  const out = await synthesizeSpeech({ text: '질문', env: ENV_WITH_CREDS, client })
  assert.equal(out.mode, 'fallback')
  assert.equal(out.reason, 'polly_empty_audio')
})

// ---------------------------------------------------------------------------
// POST /api/tts
// ---------------------------------------------------------------------------

async function postTts(app, body) {
  return app.request('/api/tts', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body) })
}

test('api /api/tts: returns Polly Seoyeon mp3 JSON when the Polly client answers', async () => {
  const calls = []
  const app = createApp({ env: ENV_WITH_CREDS, pollyClient: pollyClient(audioResponse([9, 8, 7]), calls) })
  const res = await postTts(app, { text: '이 된장찌개에 고추장이 들어가나요?', lang: 'ko' })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.mode, 'polly')
  assert.equal(json.voiceId, 'Seoyeon')
  assert.equal(json.contentType, 'audio/mpeg')
  assert.equal(json.audioBase64, Buffer.from([9, 8, 7]).toString('base64'))
  assert.equal(calls.length, 1)
})

test('api /api/tts: dishKo + allergenKo builds the Korean sentence; no creds -> 200 fallback web-speech', async () => {
  const app = createApp({ env: {} })
  const res = await postTts(app, { dishKo: '된장찌개', allergenKo: '고추장' })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.mode, 'fallback')
  assert.equal(json.reason, 'polly_not_configured')
  assert.equal(json.fallback, 'web-speech')
  assert.equal(json.text, '이 된장찌개에 고추장이 들어가나요?')
  assert.equal(json.voiceId, 'Seoyeon')
})

test('api /api/tts: English question -> fallback voice_ko_only (Seoyeon is a Korean voice)', async () => {
  const app = createApp({ env: ENV_WITH_CREDS, pollyClient: pollyClient(audioResponse()) })
  const json = await (await postTts(app, { text: 'Does this have gochujang?', lang: 'en' })).json()
  assert.equal(json.mode, 'fallback')
  assert.equal(json.reason, 'voice_ko_only')
  assert.equal(json.fallback, 'web-speech')
})

test('api /api/tts: forbidden "safe" wording is refused with 422 guardrail_blocked', async () => {
  const app = createApp({ env: ENV_WITH_CREDS, pollyClient: pollyClient(audioResponse()) })
  const res = await postTts(app, { text: '이 요리는 안전해요, 안심하고 드세요' })
  assert.equal(res.status, 422)
  const json = await res.json()
  assert.equal(json.error, 'guardrail_blocked')
  assert.equal(json.reason, 'policy_forbidden_wording')
  assert.ok(json.violations.length > 0)
})

test('api /api/tts: validation — invalid json, missing text, too long, daily cap', async () => {
  const app = createApp({ env: { DAILY_TTS_CAP: '1' } })
  const bad = await app.request('/api/tts', { method: 'POST', headers: jsonHeaders, body: '{nope' })
  assert.equal(bad.status, 400)
  assert.equal((await bad.json()).error, 'invalid_json')

  const missing = await postTts(app, { lang: 'ko' })
  assert.equal(missing.status, 400)
  assert.equal((await missing.json()).error, 'missing_text')

  const long = await postTts(app, { text: '가'.repeat(301) })
  assert.equal(long.status, 400)
  assert.equal((await long.json()).error, 'text_too_long')

  // the two 400s before the cap counter did not consume it; the first valid call passes, the next hits 429
  assert.equal((await postTts(app, { text: '이 메뉴에 밀이 들어가나요?' })).status, 200)
  const capped = await postTts(app, { text: '이 메뉴에 계란이 들어가나요?' })
  assert.equal(capped.status, 429)
  assert.equal((await capped.json()).error, 'daily_tts_cap_reached')
})
