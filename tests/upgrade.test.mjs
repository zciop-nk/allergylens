import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { summarizeCost, formatUsd, formatKrw, MONTHLY_SCAN_BASIS } from '../src/lib/cost.js'
import { speechLangFor, buildCardSpeech, createSpeechPlayer } from '../src/lib/tts.js'
import { MENU_PRESETS, findPreset, PRESET_MODEL_ID } from '../src/lib/presets.js'
import { STRINGS, ALLERGEN_OPTIONS } from '../src/lib/i18n.js'
import { estimateCostUsd, priceFor, USD_TO_KRW } from '../server/prompt.mjs'
import { MOCK_USAGE, MOCK_COST_USD } from '../src/lib/mock.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const RISK_ORDER = { high: 3, medium: 2, low: 1 }
const KNOWN_ALLERGENS = ALLERGEN_OPTIONS.map((a) => a.id)

// --------------------------------------------------------------------------
// Cost footnote math
// --------------------------------------------------------------------------

test('cost summary: per-scan tokens/USD/KRW plus the 1,000-scan monthly basis', () => {
  const c = summarizeCost({ usage: MOCK_USAGE, costUsd: MOCK_COST_USD, krwPerUsd: 1400 })
  assert.equal(c.inputTokens, 1150)
  assert.equal(c.outputTokens, 486)
  assert.equal(c.totalTokens, 1636)
  assert.equal(c.monthlyScans, MONTHLY_SCAN_BASIS)
  assert.equal(c.monthlyScans, 1000)
  assert.ok(Math.abs(c.krw - MOCK_COST_USD * 1400) < 1e-9)
  assert.ok(Math.abs(c.monthlyUsd - MOCK_COST_USD * 1000) < 1e-9)
  assert.ok(Math.abs(c.monthlyKrw - MOCK_COST_USD * 1400 * 1000) < 1e-6)
})

test('cost formatting: USD and KRW labels for tiny, mid and zero amounts', () => {
  assert.equal(formatUsd(0), '$0.00')
  assert.equal(formatUsd(0.001755), '$0.0018')
  assert.equal(formatUsd(1.755), '$1.76')
  assert.equal(formatKrw(0), '₩0')
  assert.equal(formatKrw(2.457), '₩2.5')
  assert.equal(formatKrw(2457), '₩2,457')
  assert.equal(formatKrw(2.457, 'ko'), '₩2.5')
})

test('cost summary: local demo engine at ₩0 still shows a valid 1,000-scan line', () => {
  const c = summarizeCost({ usage: { inputTokens: 0, outputTokens: 0 }, costUsd: 0, krwPerUsd: USD_TO_KRW })
  assert.equal(formatUsd(c.usd), '$0.00')
  assert.equal(formatKrw(c.krw), '₩0')
  assert.equal(formatUsd(c.monthlyUsd), '$0.00')
  assert.equal(formatKrw(c.monthlyKrw), '₩0')
})

test('cost math: Nova 2 Lite 1,000-scan estimate matches the price table (≈ $1.76 / ₩2,457)', () => {
  const one = estimateCostUsd(PRESET_MODEL_ID, 1150, 500)
  assert.ok(Math.abs(one - 0.001755) < 1e-6)
  const c = summarizeCost({ usage: { inputTokens: 1150, outputTokens: 500 }, costUsd: one, krwPerUsd: USD_TO_KRW })
  assert.equal(formatUsd(c.monthlyUsd), '$1.76')
  assert.equal(formatKrw(c.monthlyKrw), '₩2,457')
})

// --------------------------------------------------------------------------
// Staff Question Card read-aloud (Web Speech API)
// --------------------------------------------------------------------------

const CANDIDATE = {
  dish_ko: '된장찌개',
  dish_en: 'Doenjang stew',
  question_ko: '이 된장찌개에 간장이나 고추장이 더 들어가나요?',
  question_en: 'Is soy sauce or extra gochujang added to this doenjang stew?',
  followup_ko: '국물을 낼 때 간장을 따로 넣으시나요?',
  followup_en: 'Do you add soy sauce to the broth?',
}

test('tts: speech language follows the UI language (ko-KR / en-US)', () => {
  assert.equal(speechLangFor('ko'), 'ko-KR')
  assert.equal(speechLangFor('en'), 'en-US')
  assert.equal(speechLangFor(undefined), 'ko-KR')
})

test('tts: buildCardSpeech reads the main question in the active language', () => {
  const ko = buildCardSpeech({ lang: 'ko', candidate: CANDIDATE, answer: null })
  assert.equal(ko.text, CANDIDATE.question_ko)
  assert.equal(ko.speechLang, 'ko-KR')
  assert.equal(ko.isFollowup, false)

  const en = buildCardSpeech({ lang: 'en', candidate: CANDIDATE, answer: 'yes' })
  assert.equal(en.text, CANDIDATE.question_en)
  assert.equal(en.speechLang, 'en-US')
  assert.equal(en.isFollowup, false)
})

test('tts: "Not sure" swaps the read-aloud text to the follow-up question', () => {
  const ko = buildCardSpeech({ lang: 'ko', candidate: CANDIDATE, answer: 'unsure' })
  assert.equal(ko.text, CANDIDATE.followup_ko)
  assert.equal(ko.isFollowup, true)

  const en = buildCardSpeech({ lang: 'en', candidate: CANDIDATE, answer: 'unsure' })
  assert.equal(en.text, CANDIDATE.followup_en)
  assert.equal(en.speechLang, 'en-US')

  const empty = buildCardSpeech({ lang: 'ko', candidate: null })
  assert.equal(empty.text, '')
})

function fakeSpeech() {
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

test('tts: unsupported browser reports unsupported and fails gracefully', () => {
  const player = createSpeechPlayer({ synth: null, Utterance: null })
  assert.equal(player.supported, false)
  assert.equal(player.state, 'unsupported')
  assert.equal(player.speak('질문', 'ko-KR'), false)
  assert.equal(player.toggle('질문', 'ko-KR'), 'idle')
  assert.doesNotThrow(() => player.stop())
})

test('tts: speak sets ko-KR / en-US, cancels stale speech, and returns to idle on end', () => {
  const { synth, Utterance, calls } = fakeSpeech()
  const player = createSpeechPlayer({ synth, Utterance })
  assert.equal(player.supported, true)

  const states = []
  const unsubscribe = player.subscribe((s) => states.push(s))
  assert.equal(player.speak(CANDIDATE.question_ko, 'ko-KR'), true)
  assert.equal(player.state, 'speaking')
  assert.equal(calls.cancel, 1)
  assert.equal(calls.spoken.length, 1)
  assert.equal(calls.spoken[0].text, CANDIDATE.question_ko)
  assert.equal(calls.spoken[0].lang, 'ko-KR')
  assert.ok(calls.spoken[0].rate < 1)

  player.speak(CANDIDATE.question_en, 'en-US')
  assert.equal(calls.spoken[1].lang, 'en-US')
  assert.equal(calls.spoken[1].text, CANDIDATE.question_en)
  // the superseded utterance ending late must not flip the new one back to idle
  calls.spoken[0].onend?.()
  assert.equal(player.state, 'speaking')
  calls.spoken[1].onend?.()
  assert.equal(player.state, 'idle')
  assert.deepEqual(states, ['speaking', 'speaking', 'idle'])
  unsubscribe()

  // empty text is ignored
  assert.equal(player.speak('   ', 'ko-KR'), false)
  assert.equal(player.state, 'idle')
})

test('tts: toggle plays, stops on second tap and returns to idle on speech error', () => {
  const { synth, Utterance, calls } = fakeSpeech()
  const player = createSpeechPlayer({ synth, Utterance })

  assert.equal(player.toggle(CANDIDATE.question_ko, 'ko-KR'), 'speaking')
  assert.equal(player.state, 'speaking')
  assert.equal(player.toggle(CANDIDATE.question_ko, 'ko-KR'), 'stopped')
  assert.equal(player.state, 'idle')
  assert.equal(calls.cancel, 2) // cancel before speak + stop

  player.speak(CANDIDATE.question_ko, 'ko-KR')
  calls.spoken[calls.spoken.length - 1].onerror?.()
  assert.equal(player.state, 'idle')
})

// --------------------------------------------------------------------------
// Real Korean menu scenario presets
// --------------------------------------------------------------------------

test('presets: three real Korean menu scenarios with the expected themes', () => {
  assert.equal(MENU_PRESETS.length, 3)
  assert.equal(new Set(MENU_PRESETS.map((p) => p.id)).size, 3)
  const han = findPreset('hanjeongsik')
  assert.match(han.title_ko, /한정식/)
  assert.match(han.menuText, /된장찌개/)
  const bun = findPreset('bunsik')
  assert.match(bun.title_ko, /분식/)
  assert.match(bun.menuText, /김밥/)
  const sea = findPreset('seafood-kalguksu')
  assert.match(sea.title_ko, /해산물/)
  assert.match(sea.menuText, /칼국수/)
  assert.equal(findPreset('missing'), null)

  for (const p of MENU_PRESETS) {
    assert.ok(p.emoji && p.desc_ko && p.desc_en)
    assert.ok(p.allergens.length >= 3)
    for (const a of p.allergens) assert.ok(KNOWN_ALLERGENS.includes(a), `unknown allergen ${a}`)
  }
})

test('presets: every scenario has risk candidates with ingredient → allergen reason chains', () => {
  for (const p of MENU_PRESETS) {
    const { candidates } = p.result
    assert.ok(candidates.length >= 3, `${p.id} needs at least 3 candidates`)
    let prev = 4
    for (const c of candidates) {
      assert.ok(c.dish_ko && c.dish_en)
      assert.ok(c.risk in RISK_ORDER)
      assert.ok(RISK_ORDER[c.risk] <= prev, `${p.id}: candidates sorted high → low`)
      prev = RISK_ORDER[c.risk]
      assert.ok(c.reasons.length >= 1)
      for (const r of c.reasons) {
        assert.ok(r.ingredient_ko && r.ingredient_en)
        assert.ok(p.allergens.includes(r.allergen), `${p.id}: reason allergen ${r.allergen} must be in the profile`)
        assert.ok(c.allergens.includes(r.allergen))
      }
      assert.ok(c.evidence_ko && c.evidence_en)
    }
  }
})

test('presets: each scenario has questions + "Not sure" follow-ups and exactly two alternatives', () => {
  for (const p of MENU_PRESETS) {
    for (const c of p.result.candidates) {
      for (const key of ['question_ko', 'question_en', 'followup_ko', 'followup_en']) {
        assert.ok(typeof c[key] === 'string' && c[key].trim().length >= 8, `${p.id}: ${c.dish_ko} ${key}`)
      }
      // the follow-up is a different, more concrete question
      assert.notEqual(c.followup_ko, c.question_ko)
    }
    const alts = p.result.alternatives
    assert.equal(alts.length, 2, `${p.id} must offer exactly 2 alternatives`)
    for (const a of alts) {
      assert.ok(a.dish_ko && a.dish_en)
      assert.ok(a.why_ko.length > 10 && a.why_en.length > 10)
    }
    // honest wording: never a "safe to eat" verdict in the note
    assert.ok(!/안전하게 드세요|safe to eat/i.test(p.result.note_ko + p.result.note_en))
    assert.match(p.result.note_ko, /프리셋|시나리오/)
  }
})

test('presets: expected API cost is present and uses the Nova 2 Lite price table', () => {
  const label = priceFor(PRESET_MODEL_ID).label
  assert.equal(label, 'Nova 2 Lite')
  for (const p of MENU_PRESETS) {
    assert.ok(p.usage.inputTokens > 0 && p.usage.outputTokens > 0)
    assert.equal(p.costUsd, estimateCostUsd(PRESET_MODEL_ID, p.usage.inputTokens, p.usage.outputTokens))
    assert.ok(p.costUsd > 0.001 && p.costUsd < 0.003)
    assert.equal(p.krwPerUsd, USD_TO_KRW)
    assert.equal(p.modelLabel, 'Nova 2 Lite')
    const c = summarizeCost({ usage: p.usage, costUsd: p.costUsd, krwPerUsd: p.krwPerUsd })
    assert.ok(c.krw > 2.0 && c.krw < 3.0, `${p.id}: per-scan KRW ${c.krw}`)
    assert.match(formatKrw(c.krw), /^₩2\.[4-6]$/)
    assert.match(formatUsd(c.usd), /^\$0\.001[78]$/)
    assert.ok(c.monthlyUsd > 1.5 && c.monthlyUsd < 2.0)
  }
})

// --------------------------------------------------------------------------
// i18n + submission documentation
// --------------------------------------------------------------------------

test('i18n: every new TTS, preset and cost string exists in both ko and en', () => {
  const keys = [
    'ttsPlay',
    'ttsStop',
    'ttsSpeaking',
    'ttsHint',
    'ttsUnsupported',
    'presetTitle',
    'presetHint',
    'presetBanner',
    'presetProfileLabel',
    'presetExpectedCost',
    'costMonthly',
    'costNote',
    'costNoteExpected',
  ]
  for (const k of keys) {
    assert.ok(STRINGS.ko[k], `ko.${k}`)
    assert.ok(STRINGS.en[k], `en.${k}`)
  }
  assert.match(STRINGS.ko.costMonthly(1000, '$1.76', '₩2,457'), /1,000건/)
  assert.match(STRINGS.en.costMonthly(1000, '$1.76', '₩2,457'), /1,000 scans\/month/)
  assert.match(STRINGS.ko.ttsPlay, /읽어주기/)
  assert.match(STRINGS.en.ttsUnsupported, /read-aloud/i)
})

test('docs: README, article and evidence slots cover the Amplify skill proof and three-category guide', () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  const article = readFileSync(join(root, 'article-draft-en.md'), 'utf8')
  const evidencePath = join(root, 'docs', 'submission-evidence', 'README.md')
  assert.ok(existsSync(evidencePath))
  const evidence = readFileSync(evidencePath, 'utf8')

  for (const doc of [readme, article]) {
    assert.match(doc, /Daily life enhancement/)
    assert.match(doc, /Social good/)
    assert.match(doc, /Commercial potential/)
    assert.match(doc, /aws-amplify/)
    assert.match(doc, /Amplify skill/i)
  }
  // evidence capture slots: install + used (the rule needs both)
  assert.match(evidence, /01_amplify_skill_install\.png/)
  assert.match(evidence, /02_amplify_skill_list\.png/)
  assert.match(evidence, /03_amplify_skill_used\.png/)
  assert.match(evidence, /aws agent-toolkit add-skill --skill-name aws-amplify/)
  assert.match(readme, /docs\/submission-evidence/)
  assert.match(article, /docs\/submission-evidence/)
  // the article links the real repository, not a placeholder handle
  assert.ok(!article.includes('[handle]'))
  assert.match(article, /github\.com\/zciop-nk\/allergylens/)
})
