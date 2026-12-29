import test from 'node:test'
import assert from 'node:assert/strict'
import { ApplyGuardrailCommand } from '@aws-sdk/client-bedrock-runtime'
import { createApp } from '../server/index.mjs'
import { analyzeMenuText } from '../server/analyzer.mjs'
import {
  applyGuardrailOutput,
  checkModelOutput,
  collectResultText,
  guardrailConfig,
  screenResult,
  screenText,
  GUARDRAIL_REASON,
  GUARDRAIL_STATUS,
} from '../server/guardrails.mjs'

const jsonHeaders = { 'content-type': 'application/json' }
const PROFILE = { allergens: ['soy', 'wheat', 'shrimp'], severity: 'moderate' }

function modelResult(overrides = {}) {
  return {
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
        question_ko: '이 된장찌개에 고추장이 들어가나요?',
        question_en: 'Does this doenjang stew contain gochujang?',
        followup_ko: '된장은 무엇으로 만드나요?',
        followup_en: 'What is the doenjang made of?',
      },
    ],
    alternatives: [],
    note_ko: '참고',
    note_en: 'note',
    ...overrides,
  }
}

function guardrailClient(response, calls = []) {
  return {
    calls,
    async send(command) {
      calls.push(command)
      if (response instanceof Error) throw response
      return response
    },
  }
}

function openAiFetch(result, calls = []) {
  return async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(result) } }],
        usage: { prompt_tokens: 1150, completion_tokens: 500 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }
}

// ---------------------------------------------------------------------------
// Adapter — fail-closed contract
// ---------------------------------------------------------------------------

test('guardrails: config reads BEDROCK_GUARDRAIL_ID / _VERSION (version defaults to DRAFT)', () => {
  assert.deepEqual(guardrailConfig({}), { configured: false, guardrailIdentifier: '', guardrailVersion: 'DRAFT' })
  assert.deepEqual(guardrailConfig({ BEDROCK_GUARDRAIL_ID: 'gr-abc' }), {
    configured: true,
    guardrailIdentifier: 'gr-abc',
    guardrailVersion: 'DRAFT',
  })
  assert.equal(guardrailConfig({ BEDROCK_GUARDRAIL_ID: 'gr-abc', BEDROCK_GUARDRAIL_VERSION: '3' }).guardrailVersion, '3')
})

test('guardrails fail-closed: not configured -> unconfirmed + guardrail_not_configured, allowed=false', async () => {
  const v = await applyGuardrailOutput({ text: '이 된장찌개에 고추장이 들어가나요?', env: {} })
  assert.equal(v.applied, true)
  assert.equal(v.status, GUARDRAIL_STATUS.UNCONFIRMED)
  assert.equal(v.allowed, false)
  assert.equal(v.reason, GUARDRAIL_REASON.NOT_CONFIGURED)
  assert.equal(v.configured, false)
})

test('guardrails fail-closed: configured but no AWS credential source -> unconfirmed, no network call', async () => {
  const v = await applyGuardrailOutput({ text: '질문', env: { BEDROCK_GUARDRAIL_ID: 'gr-abc' } })
  assert.equal(v.status, GUARDRAIL_STATUS.UNCONFIRMED)
  assert.equal(v.allowed, false)
  assert.equal(v.reason, GUARDRAIL_REASON.NO_CREDENTIALS)
  assert.equal(v.configured, true)
})

test('guardrails: configured + ApplyGuardrail action NONE -> passed, allowed=true, sends OUTPUT source', async () => {
  const calls = []
  const client = guardrailClient({ action: 'NONE', outputs: [] }, calls)
  const v = await applyGuardrailOutput({
    text: '이 된장찌개에 고추장이 들어가나요?',
    env: { BEDROCK_GUARDRAIL_ID: 'gr-abc', BEDROCK_GUARDRAIL_VERSION: '2' },
    client,
  })
  assert.equal(v.status, GUARDRAIL_STATUS.PASSED)
  assert.equal(v.allowed, true)
  assert.equal(v.reason, GUARDRAIL_REASON.PASSED)
  assert.equal(v.action, 'NONE')
  assert.equal(calls.length, 1)
  const cmd = calls[0]
  assert.ok(cmd instanceof ApplyGuardrailCommand)
  assert.equal(cmd.input.guardrailIdentifier, 'gr-abc')
  assert.equal(cmd.input.guardrailVersion, '2')
  assert.equal(cmd.input.source, 'OUTPUT')
  assert.equal(cmd.input.content[0].text.text, '이 된장찌개에 고추장이 들어가나요?')
})

test('guardrails: GUARDRAIL_INTERVENED -> blocked + guardrail_intervened, model text never passes', async () => {
  const client = guardrailClient({ action: 'GUARDRAIL_INTERVENED', outputs: [{ text: 'blocked message' }] })
  const v = await applyGuardrailOutput({
    text: '이 요리는 안심하고 드세요',
    env: { BEDROCK_GUARDRAIL_ID: 'gr-abc' },
    client,
  })
  assert.equal(v.status, GUARDRAIL_STATUS.BLOCKED)
  assert.equal(v.allowed, false)
  assert.equal(v.reason, GUARDRAIL_REASON.INTERVENED)
  assert.deepEqual(v.outputs, ['blocked message'])
})

test('guardrails fail-closed: SDK error -> unconfirmed + guardrail_error (never throws)', async () => {
  const client = guardrailClient(Object.assign(new Error('throttled'), { name: 'ThrottlingException' }))
  const v = await applyGuardrailOutput({
    text: '질문',
    env: { BEDROCK_GUARDRAIL_ID: 'gr-abc' },
    client,
  })
  assert.equal(v.status, GUARDRAIL_STATUS.UNCONFIRMED)
  assert.equal(v.allowed, false)
  assert.equal(v.reason, GUARDRAIL_REASON.ERROR)
  assert.equal(v.error, 'ThrottlingException')
})

// ---------------------------------------------------------------------------
// Deterministic wording screen
// ---------------------------------------------------------------------------

test('wording screen: catches "safe" verdicts in Korean and English, passes honest disclaimers', () => {
  for (const bad of [
    '이 메뉴는 안전해요',
    '안전하게 드세요',
    '100% 안전합니다',
    '걱정 없이 드세요',
    '알레르기 위험 없음',
    'This dish is safe to eat',
    '100% safe for you',
    'completely allergen-free',
    'no allergy risk here',
  ]) {
    assert.ok(screenText(bad).length > 0, `should flag: ${bad}`)
  }
  for (const ok of [
    'AskSauce는 요리의 안전 여부를 판단하지 않습니다.',
    '이 된장찌개에 고추장이 들어가나요?',
    '직원에게 다시 확인하세요.',
    'Confirm again with staff.',
  ]) {
    assert.deepEqual(screenText(ok), [], `should pass: ${ok}`)
  }
})

test('wording screen: the real local demo result is clean', () => {
  const r = analyzeMenuText({ allergens: ['soy', 'wheat', 'shrimp'], lang: 'ko' })
  assert.deepEqual(screenResult(r), [])
  assert.ok(r.candidates.length > 0)
})

test('checkModelOutput: forbidden wording blocks BEFORE any guardrail call', async () => {
  const calls = []
  const client = guardrailClient({ action: 'NONE' }, calls)
  const bad = modelResult({
    candidates: [{ ...modelResult().candidates[0], question_en: 'Is this safe to eat?' }],
  })
  const v = await checkModelOutput({ result: bad, env: { BEDROCK_GUARDRAIL_ID: 'gr-abc' }, client })
  assert.equal(v.status, GUARDRAIL_STATUS.BLOCKED)
  assert.equal(v.allowed, false)
  assert.equal(v.reason, GUARDRAIL_REASON.FORBIDDEN_WORDING)
  assert.equal(v.violations[0].path, 'candidates[0].question_en')
  assert.equal(calls.length, 0, 'guardrail API must not be needed once wording is already forbidden')
})

test('checkModelOutput: clean wording + guardrail NONE -> passed; collectResultText carries the model strings', async () => {
  const calls = []
  const client = guardrailClient({ action: 'NONE' }, calls)
  const result = modelResult()
  const v = await checkModelOutput({ result, env: { BEDROCK_GUARDRAIL_ID: 'gr-abc' }, client })
  assert.equal(v.status, GUARDRAIL_STATUS.PASSED)
  assert.equal(v.allowed, true)
  const sent = calls[0].input.content[0].text.text
  assert.equal(sent, collectResultText(result))
  assert.match(sent, /이 된장찌개에 고추장이 들어가나요\?/)
  assert.match(sent, /Does this doenjang stew contain gochujang\?/)
})

// ---------------------------------------------------------------------------
// /api/scan wiring
// ---------------------------------------------------------------------------

async function postScan(app, body) {
  return app.request('/api/scan', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body) })
}

test('api: model scan without guardrail config returns guardrail unconfirmed + reason (fail-closed)', async () => {
  const app = createApp({ env: { OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'openai' }, fetchImpl: openAiFetch(modelResult()) })
  const res = await postScan(app, { menuText: '된장찌개', lang: 'ko', profile: PROFILE })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.mode, 'openai')
  assert.equal(json.guardrail.applied, true)
  assert.equal(json.guardrail.status, 'unconfirmed')
  assert.equal(json.guardrail.allowed, false)
  assert.equal(json.guardrail.reason, 'guardrail_not_configured')
  assert.equal(json.result.candidates[0].dish_ko, '된장찌개')
})

test('api: model scan with guardrail NONE -> guardrail passed', async () => {
  const calls = []
  const app = createApp({
    env: { OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'openai', BEDROCK_GUARDRAIL_ID: 'gr-abc', BEDROCK_GUARDRAIL_VERSION: '1' },
    fetchImpl: openAiFetch(modelResult()),
    guardrailClient: guardrailClient({ action: 'NONE' }, calls),
  })
  const json = await (await postScan(app, { menuText: '된장찌개', lang: 'ko', profile: PROFILE })).json()
  assert.equal(json.guardrail.status, 'passed')
  assert.equal(json.guardrail.allowed, true)
  assert.equal(json.guardrail.reason, 'guardrail_passed')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].input.guardrailVersion, '1')
})

test('api: guardrail intervention replaces model text with the deterministic ledger result', async () => {
  const blocked = modelResult()
  blocked.candidates[0].question_ko = 'MODEL_ONLY_TEXT 질문'
  const app = createApp({
    env: { OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'openai', BEDROCK_GUARDRAIL_ID: 'gr-abc' },
    fetchImpl: openAiFetch(blocked),
    guardrailClient: guardrailClient({ action: 'GUARDRAIL_INTERVENED', outputs: [{ text: 'x' }] }),
  })
  const res = await postScan(app, { menuText: '된장찌개 9,000', lang: 'ko', profile: PROFILE })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.guardrail.status, 'blocked')
  assert.equal(json.guardrail.allowed, false)
  assert.equal(json.guardrail.reason, 'guardrail_intervened')
  assert.equal(json.fallback, 'local_engine')
  assert.ok(!JSON.stringify(json.result).includes('MODEL_ONLY_TEXT'), 'blocked model text must never be served')
  const candidate = json.result.candidates.find((c) => c.dish_ko === '된장찌개')
  assert.equal(candidate.ledger_id, 'AL60-01')
})

test('api: forbidden "safe" wording in a model answer is blocked and the ledger engine answers instead', async () => {
  const bad = modelResult()
  bad.note_en = 'This dish is safe to eat.'
  const calls = []
  const app = createApp({
    env: { OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'openai', BEDROCK_GUARDRAIL_ID: 'gr-abc' },
    fetchImpl: openAiFetch(bad),
    guardrailClient: guardrailClient({ action: 'NONE' }, calls),
  })
  const json = await (await postScan(app, { menuText: '된장찌개', lang: 'ko', profile: PROFILE })).json()
  assert.equal(json.guardrail.status, 'blocked')
  assert.equal(json.guardrail.reason, 'policy_forbidden_wording')
  assert.equal(json.fallback, 'local_engine')
  assert.equal(calls.length, 0)
  assert.ok(!JSON.stringify(json.result).includes('safe to eat'))
})

test('api: guardrail error -> unconfirmed guardrail_error but the scan still answers', async () => {
  const app = createApp({
    env: { OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'openai', BEDROCK_GUARDRAIL_ID: 'gr-abc' },
    fetchImpl: openAiFetch(modelResult()),
    guardrailClient: guardrailClient(Object.assign(new Error('boom'), { name: 'InternalServerException' })),
  })
  const res = await postScan(app, { menuText: '된장찌개', lang: 'ko', profile: PROFILE })
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.guardrail.status, 'unconfirmed')
  assert.equal(json.guardrail.reason, 'guardrail_error')
  assert.equal(json.guardrail.allowed, false)
})

test('api: local engine scan reports guardrail not applicable (deterministic ledger text, screen clean)', async () => {
  const app = createApp({ env: {} })
  const json = await (await postScan(app, { menuText: '된장찌개', lang: 'ko', profile: PROFILE })).json()
  assert.equal(json.mode, 'local')
  assert.equal(json.guardrail.applied, false)
  assert.equal(json.guardrail.status, 'not_applicable')
  assert.equal(json.guardrail.allowed, true)
  assert.equal(json.guardrail.reason, 'local_engine_deterministic')
})

test('api: health reports guardrails + Polly voice configuration', async () => {
  const off = await (await createApp({ env: {} }).request('/api/health')).json()
  assert.equal(off.guardrails.configured, false)
  assert.equal(off.guardrails.mode, 'fail-closed-unconfirmed')
  assert.equal(off.tts.voiceId, 'Seoyeon')
  assert.equal(off.tts.configured, false)

  const on = await (
    await createApp({
      env: { BEDROCK_GUARDRAIL_ID: 'gr-abc', BEDROCK_GUARDRAIL_VERSION: '2', AWS_ACCESS_KEY_ID: 'AKIA-TEST' },
    }).request('/api/health')
  ).json()
  assert.equal(on.guardrails.configured, true)
  assert.equal(on.guardrails.version, '2')
  assert.equal(on.tts.configured, true)
})
