import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ALLERGENS,
  estimateCostUsd,
  priceFor,
  parseResult,
  buildUserText,
  SYSTEM_PROMPT,
} from '../server/prompt.mjs'

test('price table recognises Bedrock Nova and OpenAI models', () => {
  assert.equal(priceFor('us.amazon.nova-2-lite-v1:0').label, 'Nova 2 Lite')
  assert.equal(priceFor('amazon.nova-lite-v1:0').label, 'Nova Lite')
  assert.equal(priceFor('gpt-4o-mini').label, 'GPT-4o mini')
  assert.ok(ALLERGENS.includes('soy'))
})

test('one Nova 2 Lite scan costs about $0.0018 (README numbers)', () => {
  const cost = estimateCostUsd('us.amazon.nova-2-lite-v1:0', 1150, 500)
  // 1150*0.33/1e6 + 500*2.75/1e6 = 0.0017545 -> rounded to 6 decimals
  assert.equal(cost, 0.001755)
  assert.ok(Math.abs(cost - 0.0018) < 0.0001)
})

test('parseResult accepts bare JSON and code-fenced JSON', () => {
  const json = JSON.stringify({
    menu_confidence: 'high',
    candidates: [{ dish_ko: '된장찌개', risk: 'high' }],
    alternatives: [],
    note_ko: '메모',
    note_en: 'note',
  })
  const a = parseResult(json)
  assert.equal(a.menu_confidence, 'high')
  assert.equal(a.candidates.length, 1)

  const b = parseResult('```json\n' + json + '\n```')
  assert.equal(b.candidates[0].dish_ko, '된장찌개')
})

test('parseResult returns null for non-JSON or empty text', () => {
  assert.equal(parseResult('I am sorry, I cannot read this.'), null)
  assert.equal(parseResult(''), null)
  assert.equal(parseResult(null), null)
})

test('parseResult normalises missing arrays and invalid confidence', () => {
  const r = parseResult('{"menu_confidence":"weird","note_ko":"x"}')
  assert.equal(r.menu_confidence, 'medium')
  assert.deepEqual(r.candidates, [])
  assert.deepEqual(r.alternatives, [])
})

test('buildUserText includes allergens, severity, language and typed menu text', () => {
  const text = buildUserText({ allergens: ['soy', 'wheat'], severity: 'severe', menuText: '된장찌개' }, 'en')
  assert.match(text, /soy, wheat/)
  assert.match(text, /Severity: severe/)
  assert.match(text, /Preferred language.*en/)
  assert.match(text, /된장찌개/)
})

test('system prompt forbids a safe/unsafe verdict and requires JSON', () => {
  assert.match(SYSTEM_PROMPT, /Return ONLY a JSON object/)
  assert.match(SYSTEM_PROMPT, /never write "safe"/i)
})
