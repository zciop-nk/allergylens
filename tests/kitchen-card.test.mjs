import test from 'node:test'
import assert from 'node:assert/strict'
import { DISH_BY_ID } from '../src/lib/ledger.js'
import { evaluateStaffAnswer, STAFF_STATE, MAX_QUESTIONS } from '../src/lib/decision.js'
import {
  buildKitchenAnswerCard,
  canReuseAnswer,
  ANSWER_CARD_STATUS,
  ANSWER_CARD_LOCK,
} from '../src/lib/answerCard.js'
import { createVoicePlayer, requestPollySpeech, VOICE_SOURCE } from '../src/lib/voiceClient.js'
import { STRINGS } from '../src/lib/i18n.js'

const DISH = DISH_BY_ID['AL60-01'] // 된장찌개
const Q_KO = DISH.staff_question_ko
const Q_EN = DISH.staff_question_en

const base = {
  lang: 'ko',
  dish: '된장찌개',
  dishAlt: 'Doenjang-jjigae (soybean paste stew)',
  question: Q_KO,
  questionAlt: Q_EN,
  ledgerId: 'AL60-01',
}

function evalFor(answer, allergens, focus, askCount = 1) {
  return evaluateStaffAnswer({ dish: DISH, allergens, answer, focusAllergens: focus, askCount })
}

// ---------------------------------------------------------------------------
// Kitchen Answer Card model
// ---------------------------------------------------------------------------

test('kitchen card: "yes" -> CONTAINS (red, do-not-order lock), always unconfirmed and never reusable', () => {
  const evalResult = evalFor('yes', ['wheat'], ['wheat'])
  const card = buildKitchenAnswerCard({ ...base, answer: 'yes', evalResult })
  assert.equal(card.status, ANSWER_CARD_STATUS.CONTAINS)
  assert.equal(card.tone, 'red')
  assert.equal(card.confirmation, 'unconfirmed')
  assert.equal(card.locked, true)
  assert.equal(card.reusable, false)
  assert.equal(card.doNotOrder, true)
  assert.equal(card.canRecord, false)
  assert.ok(card.locks.some((l) => l.code === ANSWER_CARD_LOCK.SESSION_ONLY))
  assert.ok(card.locks.some((l) => l.code === ANSWER_CARD_LOCK.DO_NOT_ORDER))
  assert.equal(card.answerLabel, STRINGS.ko.answerYes)
  assert.equal(card.title, STRINGS.ko.outcomeYesTitle)
  assert.match(card.shareText, /\[AskSauce\]/)
  assert.match(card.shareText, /된장찌개/)
  assert.match(card.shareText, /이 된장찌개에 고추장이 들어가나요\?/)
  assert.match(card.shareText, /네, 들어가요/)
  assert.match(card.shareText, /unconfirmed · 재사용 금지/)
})

test('kitchen card: contradiction -> red warning + no-record lock, even though staff said "no"', () => {
  const evalResult = evalFor('no', ['wheat'], ['wheat'])
  assert.equal(evalResult.contradiction, true)
  const card = buildKitchenAnswerCard({ ...base, answer: 'no', evalResult })
  assert.equal(card.status, ANSWER_CARD_STATUS.CONTRADICTION)
  assert.equal(card.contradiction, true)
  assert.equal(card.tone, 'red')
  assert.equal(card.confirmation, 'unconfirmed')
  assert.equal(card.reusable, false)
  assert.equal(card.locked, true)
  assert.equal(card.canRecord, false, 'a contradicted answer cannot be recorded')
  assert.ok(card.contradictionSources.includes('고추장'))
  assert.ok(card.locks.some((l) => l.code === ANSWER_CARD_LOCK.CONTRADICTION))
  assert.equal(card.title, STRINGS.ko.contradictionTitle)
  assert.match(card.body, /고추장/)
  assert.match(card.shareText, /^⛔ /)
  assert.match(card.shareText, /다시 확인해 주세요/)
  assert.equal(canReuseAnswer(card), false)
})

test('kitchen card: consistent "no" -> NOT_IN_CHAIN (amber), recordable but still unconfirmed + not reusable', () => {
  const evalResult = evalFor('no', ['shrimp'], ['shrimp'])
  assert.equal(evalResult.contradiction, false)
  const card = buildKitchenAnswerCard({ ...base, answer: 'no', evalResult, place: '금천 분식' })
  assert.equal(card.status, ANSWER_CARD_STATUS.NOT_IN_CHAIN)
  assert.equal(card.tone, 'amber')
  assert.equal(card.confirmation, 'unconfirmed')
  assert.equal(card.reusable, false)
  assert.equal(card.canRecord, true)
  assert.equal(card.doNotOrder, false)
  assert.deepEqual(card.locks.map((l) => l.code), [ANSWER_CARD_LOCK.SESSION_ONLY])
  assert.equal(card.title, STRINGS.ko.outcomeNoTitle)
  assert.ok(card.detail.length > 0, 'remaining paths / no remaining paths note is present')
  assert.match(card.shareText, /식당: 금천 분식/)
  assert.match(card.shareText, /아니요, 없어요/)
  assert.equal(canReuseAnswer(card), false)
})

test('kitchen card: "unsure" -> STILL_OPEN with the narrower next question; locked when questions run out', () => {
  const open = evalFor('unsure', ['wheat', 'soy', 'shrimp'], ['wheat'], 1)
  assert.ok(open.nextQuestion)
  const card = buildKitchenAnswerCard({ ...base, answer: 'unsure', evalResult: open })
  assert.equal(card.status, ANSWER_CARD_STATUS.STILL_OPEN)
  assert.equal(card.tone, 'amber')
  assert.equal(card.stopRecommending, false)
  assert.equal(card.canRecord, false)
  assert.equal(card.nextQuestion.question_ko, open.nextQuestion.question_ko)
  assert.ok(!card.locks.some((l) => l.code === ANSWER_CARD_LOCK.STOP_RECOMMENDING))

  const exhausted = evalFor('unsure', ['wheat', 'soy', 'shrimp'], ['wheat'], MAX_QUESTIONS)
  assert.equal(exhausted.nextQuestion, null)
  const stopped = buildKitchenAnswerCard({ ...base, answer: 'unsure', evalResult: exhausted })
  assert.equal(stopped.status, ANSWER_CARD_STATUS.STILL_OPEN)
  assert.equal(stopped.stopRecommending, true)
  assert.equal(stopped.nextQuestion, null)
  assert.ok(stopped.locks.some((l) => l.code === ANSWER_CARD_LOCK.STOP_RECOMMENDING))
  assert.equal(stopped.title, STRINGS.ko.outcomeUnsureTitle)
})

test('kitchen card: no path in the dish (allergen not in its chain) -> NO_PATH status', () => {
  const evalResult = evalFor('yes', ['cashew'], [], 1)
  assert.equal(evalResult.state, STAFF_STATE.NO_PATH)
  const card = buildKitchenAnswerCard({ ...base, answer: 'yes', evalResult })
  assert.equal(card.status, ANSWER_CARD_STATUS.NO_PATH)
  assert.equal(card.confirmation, 'unconfirmed')
  assert.equal(card.reusable, false)
})

test('kitchen card: English card + share text use English labels and still carry the Korean question', () => {
  const evalResult = evalFor('no', ['wheat'], ['wheat'])
  const card = buildKitchenAnswerCard({ ...base, lang: 'en', answer: 'no', evalResult })
  assert.equal(card.title, STRINGS.en.contradictionTitle)
  assert.equal(card.answerLabel, STRINGS.en.answerNo)
  assert.match(card.shareText, /Kitchen Answer Card/)
  assert.match(card.shareText, /unconfirmed · do not reuse/)
  assert.match(card.shareText, /이 된장찌개에 고추장이 들어가나요\?/)
})

test('kitchen card: i18n has every new Kitchen Card / voice / guardrail string in ko and en', () => {
  const keys = [
    'kitchenCardKicker', 'kitchenCardTitle', 'kitchenStatusLocked', 'kitchenAskedLabel', 'kitchenAnswerLabel',
    'kitchenLockNextVisit', 'kitchenLockContradiction', 'kitchenLockDoNotOrder', 'kitchenLockStop',
    'kitchenCopy', 'kitchenCopied', 'kitchenShare', 'outcomeNoPathTitle', 'outcomeNoPathBody',
    'ttsSpeakingPolly', 'ttsSpeakingWeb', 'ttsTextCardFallback', 'ttsSourcePolly', 'ttsSourceWeb',
    'guardrailPassed', 'guardrailUnconfirmed', 'guardrailBlocked',
  ]
  for (const k of keys) {
    assert.ok(STRINGS.ko[k], `ko.${k}`)
    assert.ok(STRINGS.en[k], `en.${k}`)
  }
  assert.equal(STRINGS.ko.kitchenStatusLocked, 'unconfirmed · 재사용 금지')
  assert.match(STRINGS.ko.ttsSourcePolly, /Polly · Seoyeon/)
  assert.match(STRINGS.en.guardrailUnconfirmed, /unconfirmed/)
})

// ---------------------------------------------------------------------------
// Client voice path — Polly → Web Speech → text card
// ---------------------------------------------------------------------------

function fakeWebSpeech() {
  const calls = { spoken: [], cancel: 0 }
  class FakeUtterance {
    constructor(text) {
      this.text = text
      this.lang = ''
      this.rate = 1
      this.pitch = 1
      this.onend = null
      this.onerror = null
    }
  }
  const synth = {
    speak(u) {
      calls.spoken.push(u)
    },
    cancel() {
      calls.cancel += 1
    },
  }
  return { synth, Utterance: FakeUtterance, calls }
}

function fakeAudioClass(log) {
  return class FakeAudio {
    constructor(src) {
      this.src = src
      this.onended = null
      this.onerror = null
      this.paused = false
      log.push({ src })
    }
    play() {
      return Promise.resolve()
    }
    pause() {
      this.paused = true
    }
  }
}

test('voiceClient: requestPollySpeech posts /api/tts and maps a polly answer to a playable data URL', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return new Response(
      JSON.stringify({ mode: 'polly', voiceId: 'Seoyeon', engine: 'standard', contentType: 'audio/mpeg', audioBase64: 'AQID', bytes: 3, text: '질문' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }
  const res = await requestPollySpeech({ text: '이 메뉴에 밀이 들어가나요?', lang: 'ko', fetchImpl })
  assert.equal(calls[0].url, '/api/tts')
  assert.equal(calls[0].body.text, '이 메뉴에 밀이 들어가나요?')
  assert.equal(calls[0].body.lang, 'ko')
  assert.equal(res.mode, 'polly')
  assert.equal(res.voiceId, 'Seoyeon')
  assert.equal(res.audioUrl, 'data:audio/mpeg;base64,AQID')
})

test('voiceClient: requestPollySpeech maps server fallback and network errors to structured fallbacks', async () => {
  const fb = await requestPollySpeech({
    text: '질문',
    fetchImpl: async () =>
      new Response(JSON.stringify({ mode: 'fallback', reason: 'polly_not_configured', fallback: 'web-speech', text: '질문' }), { status: 200 }),
  })
  assert.equal(fb.mode, 'fallback')
  assert.equal(fb.reason, 'polly_not_configured')
  assert.equal(fb.fallback, 'web-speech')

  const net = await requestPollySpeech({
    text: '질문',
    fetchImpl: async () => {
      throw new Error('offline')
    },
  })
  assert.equal(net.mode, 'fallback')
  assert.equal(net.reason, 'network')
})

test('voiceClient: Polly audio plays first (Seoyeon) and returns to idle on ended', async () => {
  const log = []
  const FakeAudio = fakeAudioClass(log)
  const { synth, Utterance } = fakeWebSpeech()
  const player = createVoicePlayer({
    fetchSpeech: async () => ({ mode: 'polly', audioUrl: 'data:audio/mpeg;base64,AQID', voiceId: 'Seoyeon' }),
    synth,
    Utterance,
    AudioImpl: FakeAudio,
  })
  assert.equal(player.supported, true)
  const states = []
  player.subscribe((s) => states.push(s))
  const result = await player.toggle('이 된장찌개에 고추장이 들어가나요?', 'ko-KR', 'ko')
  assert.equal(result, 'speaking')
  assert.equal(player.state, 'speaking')
  assert.equal(player.source, VOICE_SOURCE.POLLY)
  assert.equal(log.length, 1)
  assert.equal(log[0].src, 'data:audio/mpeg;base64,AQID')
  assert.deepEqual(states, ['loading', 'speaking'])
})

test('voiceClient: when Polly falls back, Web Speech speaks the same sentence', async () => {
  const { synth, Utterance, calls } = fakeWebSpeech()
  const player = createVoicePlayer({
    fetchSpeech: async () => ({ mode: 'fallback', reason: 'polly_not_configured', fallback: 'web-speech' }),
    synth,
    Utterance,
    AudioImpl: null,
  })
  const result = await player.toggle('이 된장찌개에 고추장이 들어가나요?', 'ko-KR', 'ko')
  assert.equal(result, 'speaking')
  assert.equal(player.state, 'speaking')
  assert.equal(player.source, VOICE_SOURCE.WEB_SPEECH)
  assert.equal(player.reason, 'polly_not_configured')
  assert.equal(calls.spoken.length, 1)
  assert.equal(calls.spoken[0].lang, 'ko-KR')
})

test('voiceClient: no Polly audio and no Web Speech -> text-card fallback state', async () => {
  const player = createVoicePlayer({
    fetchSpeech: async () => ({ mode: 'fallback', reason: 'polly_not_configured' }),
    synth: null,
    Utterance: null,
    AudioImpl: null,
  })
  const result = await player.toggle('이 된장찌개에 고추장이 들어가나요?', 'ko-KR', 'ko')
  assert.equal(result, 'text-card')
  assert.equal(player.state, 'unsupported')
  assert.equal(player.source, VOICE_SOURCE.TEXT_CARD)

  const bare = createVoicePlayer({ synth: null, Utterance: null })
  assert.equal(bare.supported, false)
  assert.equal(await bare.toggle('질문', 'ko-KR', 'ko'), 'text-card')
})

test('voiceClient: English questions skip Polly and use Web Speech en-US', async () => {
  const { synth, Utterance, calls } = fakeWebSpeech()
  let fetchCalls = 0
  const player = createVoicePlayer({
    fetchSpeech: async () => {
      fetchCalls += 1
      return { mode: 'polly', audioUrl: 'data:audio/mpeg;base64,AA' }
    },
    synth,
    Utterance,
    AudioImpl: fakeAudioClass([]),
  })
  const result = await player.toggle('Does this contain gochujang?', 'en-US', 'en')
  assert.equal(result, 'speaking')
  assert.equal(fetchCalls, 0)
  assert.equal(player.source, VOICE_SOURCE.WEB_SPEECH)
  assert.equal(calls.spoken[0].lang, 'en-US')
})

test('voiceClient: second tap stops playback', async () => {
  const FakeAudio = fakeAudioClass([])
  const player = createVoicePlayer({
    fetchSpeech: async () => ({ mode: 'polly', audioUrl: 'data:audio/mpeg;base64,AQID' }),
    synth: null,
    Utterance: null,
    AudioImpl: FakeAudio,
  })
  await player.toggle('질문', 'ko-KR', 'ko')
  assert.equal(player.state, 'speaking')
  assert.equal(await player.toggle('질문', 'ko-KR', 'ko'), 'stopped')
  assert.equal(player.state, 'idle')
})
