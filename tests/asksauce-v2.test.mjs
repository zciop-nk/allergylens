import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import ledgerData from '../src/data/asksauce-korean-hidden-allergens-60-v2.json' with { type: 'json' }
import { DISHES, DISH_BY_ID, TAXONOMY, matchDish, buildLedgerResult } from '../src/lib/ledger.js'
import { evaluateStaffAnswer, STAFF_STATE, MAX_QUESTIONS, nextDecidingQuestion } from '../src/lib/decision.js'
import { isAnswerFresh } from '../src/lib/answerStore.js'
import { analyzeMenuText } from '../server/analyzer.mjs'
import { ALLERGEN_OPTIONS, STRINGS, allergenLabel } from '../src/lib/i18n.js'
import { MOCK_RESULT, DEMO_PROFILE } from '../src/lib/mock.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')

const ALL_CODES = TAXONOMY.map((t) => t.code)
const OFFICIAL = new Set(TAXONOMY.filter((t) => t.official_19).map((t) => t.code))
const ADDED_2028 = new Set(['sesame', 'perilla', 'almond', 'cashew'])

test('ledger v2: 60 dishes, 25 codes (19 official + 6 extended), all fields present', () => {
  assert.equal(DISHES.length, 60)
  assert.equal(TAXONOMY.length, 25)
  assert.equal(OFFICIAL.size, 19)
  for (const d of DISHES) {
    for (const k of [
      'id', 'dish_ko', 'dish_en', 'visible_allergens', 'hidden_allergens', 'hidden_source_ingredient',
      'cross_contamination_risk', 'cross_contamination_by_allergen', 'cross_contamination_note_ko',
      'cross_contamination_note_en', 'staff_question_ko', 'staff_question_en', 'question_focus_allergens',
      'severity_note', 'severity_note_en', 'caution_note_ko', 'caution_note_en', 'variable_by_recipe',
      'basis_note_ko', 'basis_note_en', 'disclaimer_ko', 'disclaimer_en', 'review_status',
    ]) {
      assert.ok(k in d, `${d.id} missing ${k}`)
    }
    assert.equal(d.review_status, 'unreviewed')
  }
})

test('ledger v2: One Question That Decides — exactly one "?", unique, chain-only, short', () => {
  const ko = DISHES.map((d) => d.staff_question_ko)
  const en = DISHES.map((d) => d.staff_question_en)
  assert.equal(new Set(ko).size, 60)
  assert.equal(new Set(en).size, 60)
  for (const d of DISHES) {
    assert.equal(d.staff_question_ko.split('?').length - 1, 1, `${d.id} ko ? count`)
    assert.equal(d.staff_question_en.split('?').length - 1, 1, `${d.id} en ? count`)
    assert.ok(d.staff_question_ko.length <= 40, `${d.id} ko length ${d.staff_question_ko.length}`)
    assert.ok(d.staff_question_ko.includes(d.dish_ko), `${d.id} ko question names the dish`)
    for (const a of d.question_focus_allergens) {
      assert.ok([...d.visible_allergens, ...d.hidden_allergens].includes(a), `${d.id} focus ${a}`)
    }
  }
})

test('ledger v2: severity notes name every allergen, per-allergen cross-contact is complete, flags derived', () => {
  for (const d of DISHES) {
    const all = [...new Set([...d.visible_allergens, ...d.hidden_allergens])].sort()
    assert.deepEqual(Object.keys(d.cross_contamination_by_allergen).sort(), all, `${d.id} per-allergen cross keys`)
    const order = { low: 1, medium: 2, high: 3 }
    const max = Math.max(...Object.values(d.cross_contamination_by_allergen).map((v) => order[v.risk]))
    assert.equal(order[d.cross_contamination_risk], max, `${d.id} dish risk = max(per-allergen)`)
    assert.equal(d.variable_by_recipe, d.hidden_source_ingredient.some((s) => s.commonness === 'varies'), `${d.id} derived flag`)
    assert.ok(d.hidden_source_ingredient.every((s) => s.allergens.length >= 1), `${d.id} no empty source`)
    // hidden = union(sources) - visible
    const union = new Set(d.hidden_source_ingredient.flatMap((s) => s.allergens))
    for (const v of d.visible_allergens) union.delete(v)
    assert.deepEqual([...union].sort(), [...d.hidden_allergens].sort(), `${d.id} hidden chain`)
    // KO severity names every allergen (octopus is written as 낙지·문어)
    const KO_CHECK = { octopus: ['낙지', '문어'] }
    for (const a of all) {
      const t = TAXONOMY.find((x) => x.code === a)
      const needles = KO_CHECK[a] ?? [t.ko.split('(')[0].split(' ')[0]]
      assert.ok(needles.some((n) => d.severity_note.includes(n)), `${d.id} severity names ${a}`)
    }
    assert.match(d.disclaimer_ko, /19개 분류/)
    assert.match(d.disclaimer_ko, /2028/)
    assert.match(d.disclaimer_en, /19 current/)
    assert.match(d.disclaimer_en, /2028/)
  }
})

test('ledger v2: coverage is 19/19 current + 4/4 added in 2028, mackerel/sulfites/cashew included', () => {
  const used = new Set(DISHES.flatMap((d) => [...d.visible_allergens, ...d.hidden_allergens]))
  for (const c of OFFICIAL) assert.ok(used.has(c), `official ${c} covered`)
  for (const c of ADDED_2028) assert.ok(used.has(c), `2028 ${c} covered`)
  assert.ok(used.has('mackerel') && used.has('sulfites') && used.has('cashew'))
  for (const c of ADDED_2028) {
    const t = TAXONOMY.find((x) => x.code === c)
    assert.equal(t.effective_from, '2028-01-01')
    assert.equal(t.is_2028_addition, true)
  }
})

test('ledger v2: no misleading "safe" wording in records', () => {
  const blob = JSON.stringify(DISHES)
  assert.ok(!/Safe places|Safer picks|안전해요|안전합니다|안전하게|allergen-free|\bsafe\b/i.test(blob))
  assert.ok(!/유발물질이 없/.test(blob))
})

test('i18n: 25 allergen options (조개류 label fixed), no "safe" UI strings', () => {
  assert.equal(ALLERGEN_OPTIONS.length, 25)
  assert.deepEqual(ALLERGEN_OPTIONS.map((a) => a.id).sort(), [...ALL_CODES].sort())
  assert.equal(allergenLabel('shellfish', 'ko'), '조개류')
  assert.equal(allergenLabel('crab', 'ko'), '게')
  assert.equal(allergenLabel('shrimp', 'ko'), '새우')
  for (const lang of ['ko', 'en']) {
    const s = STRINGS[lang]
    assert.equal(s.tabJournal, lang === 'ko' ? '확인한 곳' : 'Checked with staff')
    assert.match(s.disclaimerStrong, lang === 'ko' ? /판단하지 않습니다/ : /never decides whether a dish is safe/)
    assert.ok(s.trustLine.length > 10)
    for (const k of ['contradictionTitle', 'freshnessStale', 'stillOpenStop', 'nextQuestionBtn', 'ledgerCoverage']) {
      assert.ok(s[k], `${lang}.${k}`)
    }
  }
  const koBlob = Object.values(STRINGS.ko).filter((v) => typeof v === 'string').join(' ')
  const enBlob = Object.values(STRINGS.en).filter((v) => typeof v === 'string').join(' ')
  assert.ok(!/안전한 곳|안전하게 먹/.test(koBlob))
  assert.ok(!/Safe places|Ate safely|Safer picks/.test(enBlob))
})

test('ledger: menu lines map to dish ids and produce candidate records', () => {
  assert.equal(matchDish('된장찌개 9,000').id, 'AL60-01')
  assert.equal(matchDish('간장게장').id, 'AL60-54')
  assert.ok(DISH_BY_ID['AL60-54'].visible_allergens.includes('crab'))
  assert.ok(!DISH_BY_ID['AL60-54'].visible_allergens.includes('shellfish'))
  const { candidates } = buildLedgerResult({ menuText: '된장찌개 9,000\n간장게장 15,000', allergens: ['soy', 'crab'], lang: 'ko' })
  const doenjang = candidates.find((c) => c.ledger_id === 'AL60-01')
  const crab = candidates.find((c) => c.ledger_id === 'AL60-54')
  assert.ok(doenjang && crab)
  assert.equal(doenjang.question_ko, DISH_BY_ID['AL60-01'].staff_question_ko)
  assert.ok(crab.allergens.includes('crab') && crab.allergens.includes('soy'))
  assert.equal(crab.risk, 'high')
  assert.ok(crab.reasons.some((r) => r.allergen === 'crab'))
})

test('M1 decision engine: yes -> CONTAINS, no -> contradiction when a common source has it, unsure -> next question', () => {
  const dish = DISH_BY_ID['AL60-01'] // 된장찌개: 고추장(wheat, common) ...
  const yes = evaluateStaffAnswer({ dish, allergens: ['wheat'], answer: 'yes', focusAllergens: ['wheat'], askCount: 1 })
  assert.equal(yes.state, STAFF_STATE.CONTAINS)
  assert.equal(yes.doNotOrder, true)

  const no = evaluateStaffAnswer({ dish, allergens: ['wheat'], answer: 'no', focusAllergens: ['wheat'], askCount: 1 })
  assert.equal(no.state, STAFF_STATE.NOT_IN_CHAIN_AS_ASKED)
  assert.equal(no.contradiction, true)
  assert.ok(no.contradictionSources.includes('고추장'))

  // shrimp comes only from 새우젓 (varies) -> "no" is consistent, no contradiction
  const noShrimp = evaluateStaffAnswer({ dish, allergens: ['shrimp'], answer: 'no', focusAllergens: ['shrimp'], askCount: 1 })
  assert.equal(noShrimp.contradiction, false)
  assert.equal(noShrimp.stop, true)

  // unsure -> a narrower next question, capped at MAX_QUESTIONS
  const unsure = evaluateStaffAnswer({ dish, allergens: ['wheat', 'soy', 'shrimp'], answer: 'unsure', focusAllergens: ['wheat'], askCount: 1 })
  assert.equal(unsure.state, STAFF_STATE.STILL_OPEN)
  assert.ok(unsure.nextQuestion)
  assert.equal(unsure.nextQuestion.question_ko.split('?').length - 1, 1)
  assert.ok(unsure.nextQuestion.question_ko.includes(dish.dish_ko))
  const exhausted = evaluateStaffAnswer({ dish, allergens: ['wheat'], answer: 'unsure', focusAllergens: ['wheat'], askCount: MAX_QUESTIONS })
  assert.equal(exhausted.nextQuestion, null)
  assert.equal(exhausted.stop, true)
  assert.ok(nextDecidingQuestion(dish, ['wheat'], ['고추장', '복합조미료', '고추장 혼합'].slice(0, 2)))
})

test('unconfirmed staff answers expire and never carry across sessions', () => {
  const now = 1_800_000_000_000
  const entry = { dishId: 'AL60-01', answer: 'no', sessionId: 's-A', at: now, expiresAt: now + 60_000 }
  assert.equal(isAnswerFresh(entry, { sessionId: 's-A', now: now + 1 }), true)
  assert.equal(isAnswerFresh(entry, { sessionId: 's-B', now: now + 1 }), false, 'other session')
  assert.equal(isAnswerFresh(entry, { sessionId: 's-A', now: now + 61_000 }), false, 'expired')
})

test('local analyzer uses the ledger first (T-1) and keeps the demo result ledger-backed', () => {
  const r = analyzeMenuText({ menuText: '된장찌개 9,000\n간장게장 15,000', allergens: ['soy', 'wheat', 'crab'], lang: 'ko' })
  const doenjang = r.candidates.find((c) => c.dish_ko === '된장찌개')
  const crab = r.candidates.find((c) => c.dish_ko === '간장게장')
  assert.ok(doenjang.ledger_id === 'AL60-01')
  assert.ok(crab.ledger_id === 'AL60-54')
  assert.ok(crab.allergens.includes('crab'))
  assert.ok(MOCK_RESULT.candidates.length >= 3)
  for (const c of MOCK_RESULT.candidates) assert.ok(c.ledger_id, `${c.dish_ko} has ledger_id`)
  for (const a of MOCK_RESULT.alternatives) assert.ok(!/안전/.test(a.why_ko) && !/\bsafe\b/i.test(a.why_en))
  assert.ok(DEMO_PROFILE.allergens.length === 3)
})

test('verifier script exists in the repo for CI/manual re-run', () => {
  const script = readFileSync(join(root, 'scripts', 'verify_asksauce_v2.py'), 'utf8')
  assert.match(script, /violations_total/)
  assert.match(ledgerData.meta.version, /^2\./)
  assert.equal(ledgerData.meta.coverage.official_19_covered, 19)
  assert.equal(ledgerData.meta.coverage.added_2028_covered, 4)
})
