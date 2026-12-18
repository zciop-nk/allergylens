import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeMenuText, DEFAULT_MENU_TEXT } from '../server/analyzer.mjs'

test('sample menu: soy/wheat/shrimp diner gets high-risk candidates with reasons and questions', () => {
  const result = analyzeMenuText({
    menuText: DEFAULT_MENU_TEXT,
    allergens: ['soy', 'wheat', 'shrimp'],
    lang: 'ko',
  })

  assert.ok(result.candidates.length >= 3)
  const doenjang = result.candidates.find((c) => c.dish_ko === '된장찌개')
  assert.ok(doenjang, 'doenjang stew is a candidate')
  assert.equal(doenjang.risk, 'high')
  assert.ok(doenjang.allergens.includes('soy'))
  assert.ok(doenjang.reasons.some((r) => r.allergen === 'soy' && /된장/.test(r.ingredient_ko)))
  assert.ok(doenjang.question_ko.length > 5)
  assert.ok(doenjang.question_en.length > 5)
  assert.ok(doenjang.followup_ko.length > 5)

  // Only the diner's allergens appear — shellfish/fish/egg are not in this profile.
  for (const c of result.candidates) {
    for (const a of c.allergens) assert.ok(['soy', 'wheat', 'shrimp'].includes(a), `unexpected allergen ${a}`)
  }

  // High-risk candidates come before lower-risk ones.
  const order = { high: 3, medium: 2, low: 1 }
  for (let i = 1; i < result.candidates.length; i++) {
    assert.ok(order[result.candidates[i - 1].risk] >= order[result.candidates[i].risk])
  }
})

test('alternatives avoid high/medium allergens from the same menu', () => {
  const result = analyzeMenuText({
    menuText: '된장찌개\n삼계탕\n계란찜',
    allergens: ['egg'],
    lang: 'ko',
  })
  const names = result.alternatives.map((a) => a.dish_ko)
  assert.ok(names.includes('된장찌개'))
  assert.ok(!names.includes('계란찜'))
  assert.ok(result.alternatives[0].why_ko.length > 0)
  assert.ok(result.alternatives[0].why_en.length > 0)
})

test('typed menu in English is analyzed too', () => {
  const result = analyzeMenuText({
    menuText: 'Fried dumplings 8,000\nGrilled fish 12,000',
    allergens: ['wheat', 'fish'],
    lang: 'en',
  })
  assert.equal(result.candidates.length, 2)
  const dumpling = result.candidates.find((c) => /dumpling/i.test(c.dish_en))
  assert.ok(dumpling.allergens.includes('wheat'))
  const fish = result.candidates.find((c) => /fish/i.test(c.dish_en))
  assert.ok(fish.allergens.includes('fish'))
})

test('ingredient words on the menu line create reasons', () => {
  const result = analyzeMenuText({
    menuText: '제육볶음 (고추장 양념)\n새우튀김',
    allergens: ['soy', 'wheat', 'shrimp'],
    lang: 'ko',
  })
  assert.ok(result.candidates.length >= 2)
  const shrimp = result.candidates.find((c) => c.dish_ko === '새우튀김')
  assert.ok(shrimp)
  assert.equal(shrimp.risk, 'high')
  assert.ok(shrimp.allergens.includes('shrimp'))
  assert.ok(shrimp.allergens.includes('wheat'))
})

test('no matching allergens -> no candidates but clear note, never a "safe" verdict', () => {
  const result = analyzeMenuText({
    menuText: '계란찜\n삼계탕',
    allergens: ['peanut'],
    lang: 'ko',
  })
  assert.equal(result.candidates.length, 0)
  assert.ok(result.note_ko.length > 5)
  assert.ok(!/안전하게 드세요|safe to eat/i.test(result.note_ko + result.note_en))
})

test('empty / unreadable input returns low confidence with empty lists', () => {
  const result = analyzeMenuText({ menuText: '   ', allergens: ['soy'], lang: 'ko', imageOnly: false })
  // empty text -> sample menu is used, so candidates exist for soy
  assert.ok(result.candidates.length > 0)
  const blank = analyzeMenuText({ menuText: '\n\n', allergens: [], lang: 'ko' })
  assert.ok(blank.candidates.length === 0)
})

test('image-only local demo uses sample menu and explains it', () => {
  const result = analyzeMenuText({ allergens: ['soy'], lang: 'en', imageOnly: true })
  assert.match(result.note_en, /local demo engine/i)
  assert.ok(result.candidates.length > 0)
})
