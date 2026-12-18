import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../server/index.mjs'
import { MAX_IMAGE_BYTES, REPAIR_PROMPT } from '../server/prompt.mjs'

const jsonHeaders = { 'content-type': 'application/json' }

async function postScan(app, body) {
  return app.request('/api/scan', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body) })
}

const PROFILE = { allergens: ['soy', 'wheat', 'shrimp'], severity: 'moderate' }

test('health reports local fallback when no AI key is configured', async () => {
  const app = createApp({ env: {} })
  const res = await app.request('/api/health')
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.mode, 'local')
  assert.equal(json.service, 'allergylens')
})

test('health reports bedrock when BEDROCK_MODEL_ID is set', async () => {
  const app = createApp({ env: { BEDROCK_MODEL_ID: 'us.amazon.nova-2-lite-v1:0' } })
  const json = await (await app.request('/api/health')).json()
  assert.equal(json.mode, 'bedrock')
  assert.equal(json.model, 'Nova 2 Lite')
})

test('local mode: text scan returns candidates, zero cost and mode=local', async () => {
  const app = createApp({ env: {} })
  const res = await postScan(app, {
    menuText: '된장찌개 9,000\n옛날 튀김만두 8,000\n삼계탕 16,000',
    lang: 'ko',
    profile: PROFILE,
  })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.mode, 'local')
  assert.equal(json.costUsd, 0)
  assert.equal(json.modelLabel, 'Local demo engine')
  assert.ok(json.result.candidates.length >= 2)
  assert.ok(json.result.candidates.some((c) => c.dish_ko === '된장찌개'))
  assert.ok(Array.isArray(json.result.alternatives))
  assert.equal(json.krwPerUsd, 1400)
})

test('local mode: image-only scan works with the sample menu and a note about demo engine', async () => {
  const app = createApp({ env: {} })
  const fakePng = Buffer.alloc(1024, 7).toString('base64')
  const res = await postScan(app, {
    imageBase64: `data:image/png;base64,${fakePng}`,
    imageMime: 'image/png',
    lang: 'en',
    profile: PROFILE,
  })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.mode, 'local')
  assert.ok(json.result.candidates.length > 0)
  assert.match(json.result.note_en, /local demo engine/i)
})

test('validation errors: invalid_json, missing_input, empty_profile', async () => {
  const app = createApp({ env: {} })

  const bad = await app.request('/api/scan', { method: 'POST', headers: jsonHeaders, body: '{not json' })
  assert.equal(bad.status, 400)
  assert.equal((await bad.json()).error, 'invalid_json')

  const missing = await postScan(app, { profile: PROFILE, lang: 'ko' })
  assert.equal(missing.status, 400)
  assert.equal((await missing.json()).error, 'missing_input')

  const emptyProfile = await postScan(app, { menuText: '된장찌개', profile: { allergens: [] } })
  assert.equal(emptyProfile.status, 400)
  assert.equal((await emptyProfile.json()).error, 'empty_profile')

  const unknownOnly = await postScan(app, { menuText: '된장찌개', profile: { allergens: ['dragonfruit'] } })
  assert.equal(unknownOnly.status, 400)
  assert.equal((await unknownOnly.json()).error, 'empty_profile')
})

test('validation errors: unsupported media type and image too large (413)', async () => {
  const app = createApp({ env: {} })

  const svg = await postScan(app, {
    imageBase64: 'data:image/svg+xml;base64,' + Buffer.alloc(200, 1).toString('base64'),
    imageMime: 'image/svg+xml',
    profile: PROFILE,
  })
  assert.equal(svg.status, 400)
  assert.equal((await svg.json()).error, 'unsupported_media')

  const big = Buffer.alloc(MAX_IMAGE_BYTES + 16, 1).toString('base64')
  const large = await postScan(app, {
    imageBase64: big,
    imageMime: 'image/jpeg',
    profile: PROFILE,
  })
  assert.equal(large.status, 413)
  assert.equal((await large.json()).error, 'image_too_large')
})

test('daily scan cap returns 429 after the configured number of scans', async () => {
  const app = createApp({ env: { DAILY_SCAN_CAP: '2' } })
  const body = { menuText: '삼계탕', profile: PROFILE }
  assert.equal((await postScan(app, body)).status, 200)
  assert.equal((await postScan(app, body)).status, 200)
  const third = await postScan(app, body)
  assert.equal(third.status, 429)
  assert.equal((await third.json()).error, 'daily_cap_reached')
})

test('openai provider: calls chat/completions with the diner profile and computes real cost', async () => {
  const calls = []
  const modelResult = {
    menu_confidence: 'high',
    candidates: [
      {
        dish_ko: '된장찌개',
        dish_en: 'Doenjang stew',
        risk: 'high',
        allergens: ['soy'],
        reasons: [{ ingredient_ko: '된장', ingredient_en: 'doenjang', allergen: 'soy' }],
        evidence_ko: '메뉴 표기',
        evidence_en: 'menu line',
        question_ko: '간장이 들어가나요?',
        question_en: 'Does it contain soy sauce?',
        followup_ko: '된장은 무엇으로 만드나요?',
        followup_en: 'What is the doenjang made of?',
      },
    ],
    alternatives: [],
    note_ko: '참고',
    note_en: 'note',
  }
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(modelResult) } }],
        usage: { prompt_tokens: 1150, completion_tokens: 500 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }
  const app = createApp({
    env: { OPENAI_API_KEY: 'sk-test-not-real', OPENAI_MODEL: 'gpt-4o-mini' },
    fetchImpl,
  })

  const res = await postScan(app, { menuText: '된장찌개', lang: 'ko', profile: PROFILE })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.mode, 'openai')
  assert.equal(json.modelLabel, 'GPT-4o mini')
  assert.equal(json.usage.inputTokens, 1150)
  assert.equal(json.usage.outputTokens, 500)
  assert.ok(Math.abs(json.costUsd - 0.0004725) < 1e-6) // 1150*0.15/1e6 + 500*0.6/1e6

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(calls[0].init.headers.authorization, 'Bearer sk-test-not-real')
  assert.equal(calls[0].body.model, 'gpt-4o-mini')
  assert.match(JSON.stringify(calls[0].body.messages), /soy, wheat, shrimp/)
  assert.match(JSON.stringify(calls[0].body.messages), /된장찌개/)
})

test('openai provider: one repair retry when the first answer is not JSON', async () => {
  const calls = []
  const good = JSON.stringify({ menu_confidence: 'medium', candidates: [], alternatives: [], note_ko: 'ok', note_en: 'ok' })
  const responses = ['sorry, here is a sentence', good]
  const fetchImpl = async (url, init) => {
    calls.push(JSON.parse(init.body))
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: responses.shift() } }],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      }),
      { status: 200 },
    )
  }
  const app = createApp({ env: { OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'openai' }, fetchImpl })
  const res = await postScan(app, { menuText: '된장찌개', profile: PROFILE })
  assert.equal(res.status, 200)
  assert.equal(calls.length, 2)
  assert.match(JSON.stringify(calls[1].messages), new RegExp(REPAIR_PROMPT.slice(0, 30)))
  const json = await res.json()
  assert.equal(json.mode, 'openai')
})

test('openai provider: unreadable twice -> 502 unreadable_result; HTTP error -> 502 model_error', async () => {
  const badFetch = async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: 'not json' } }], usage: {} }), { status: 200 })
  const app1 = createApp({ env: { OPENAI_API_KEY: 'sk-test' }, fetchImpl: badFetch })
  const r1 = await postScan(app1, { menuText: '된장찌개', profile: PROFILE })
  assert.equal(r1.status, 502)
  assert.equal((await r1.json()).error, 'unreadable_result')

  const errFetch = async () => new Response('{"error":"quota"}', { status: 429 })
  const app2 = createApp({ env: { OPENAI_API_KEY: 'sk-test' }, fetchImpl: errFetch })
  const r2 = await postScan(app2, { menuText: '된장찌개', profile: PROFILE })
  assert.equal(r2.status, 502)
  assert.equal((await r2.json()).error, 'model_error')
})

test('AI_PROVIDER=local forces the local engine even when a key is present', async () => {
  const app = createApp({ env: { OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'local' } })
  const health = await (await app.request('/api/health')).json()
  assert.equal(health.mode, 'local')
  const res = await postScan(app, { menuText: '된장찌개', profile: PROFILE })
  const json = await res.json()
  assert.equal(json.mode, 'local')
})
