// AskSauce — Amazon Bedrock Guardrails adapter (fail-closed).
//
// Every text a model (Amazon Bedrock Nova / OpenAI) proposes for the diner is
// checked before the API hands it to the UI:
//
//   1. Deterministic wording screen (always runs, no AWS needed): the product
//      never states a dish is "safe" / "allergy-free" — that is the one thing
//      AskSauce must not let a model say.
//   2. Amazon Bedrock Guardrails `ApplyGuardrail` (source OUTPUT) when
//      BEDROCK_GUARDRAIL_ID (+ optional BEDROCK_GUARDRAIL_VERSION, default
//      DRAFT) is configured and an AWS credential source exists.
//
// Fail-closed contract: `allowed` is true ONLY when the wording screen is clean
// AND ApplyGuardrail answered action "NONE". Anything else — env not
// configured, no credentials, SDK error, intervention, forbidden wording —
// returns { status: 'unconfirmed' | 'blocked', allowed: false, reason: <code> }
// so a caller can never treat an unchecked answer as confirmed.
import { BedrockRuntimeClient, ApplyGuardrailCommand } from '@aws-sdk/client-bedrock-runtime'
import { hasAwsCredentialHints, regionOf } from './aws.mjs'

export const GUARDRAIL_STATUS = {
  PASSED: 'passed',
  BLOCKED: 'blocked',
  UNCONFIRMED: 'unconfirmed',
  NOT_APPLICABLE: 'not_applicable',
}

export const GUARDRAIL_REASON = {
  PASSED: 'guardrail_passed',
  NOT_CONFIGURED: 'guardrail_not_configured',
  NO_CREDENTIALS: 'guardrail_credentials_unavailable',
  ERROR: 'guardrail_error',
  INTERVENED: 'guardrail_intervened',
  FORBIDDEN_WORDING: 'policy_forbidden_wording',
  EMPTY: 'guardrail_empty_text',
  LOCAL_ENGINE: 'local_engine_deterministic',
}

// Wording a model must never output for an allergy tool. Deliberately narrow:
// disclaimers such as "안전 여부를 판단하지 않습니다" (we never decide safety) must
// pass, verdicts such as "안전해요" / "safe to eat" must not.
export const FORBIDDEN_PATTERNS = [
  { code: 'ko_safe_verdict', pattern: /안전(하|해|함|할|합)/ },
  { code: 'ko_safe_verdict', pattern: /안전\s*(확정|보장)|100\s*%\s*안전|완전히\s*안전|무조건\s*안전/ },
  { code: 'ko_reassure', pattern: /안심하고\s*(드세요|먹|주문)|걱정\s*(없이|하지\s*마시고|마세요)\s*(드|먹|주문)/ },
  { code: 'ko_no_risk', pattern: /(위험|알레르기)\s*(없이|없음|없어요|없습니다|제로)|알레르기\s*유발물질이\s*없/ },
  { code: 'en_safe_verdict', pattern: /\b(safe|ok|fine|alright)\s+to\s+(eat|order|have)\b/i },
  { code: 'en_safe_verdict', pattern: /\b(100\s*%\s*safe|completely\s+safe|totally\s+safe|guaranteed\s+safe|perfectly\s+safe)\b/i },
  { code: 'en_safe_verdict', pattern: /\b(this (dish|menu|food) is safe|safe for (you|your allerg))/i },
  { code: 'en_free', pattern: /\b(allergen|allergy|dairy|gluten|nut)[- ]free\b/i },
  { code: 'en_no_risk', pattern: /\b(no|zero)\s+(allergy\s+|allergen\s+)?risk\b/i },
]

/** Configured guardrail identifier + version from the environment. */
export function guardrailConfig(env = {}) {
  const id = String(env.BEDROCK_GUARDRAIL_ID || '').trim()
  const version = String(env.BEDROCK_GUARDRAIL_VERSION || 'DRAFT').trim() || 'DRAFT'
  return { configured: Boolean(id), guardrailIdentifier: id, guardrailVersion: version }
}

/** Deterministic wording screen for one string. Returns [] when clean. */
export function screenText(text) {
  const value = String(text ?? '')
  if (!value.trim()) return []
  const hits = []
  for (const { code, pattern } of FORBIDDEN_PATTERNS) {
    const m = value.match(pattern)
    if (m) hits.push({ code, match: m[0].slice(0, 80) })
  }
  return hits
}

/** Screen every human-readable string field of a scan result. */
export function screenResult(result) {
  const violations = []
  if (!result || typeof result !== 'object') return violations
  const check = (path, value) => {
    if (typeof value !== 'string') return
    for (const hit of screenText(value)) violations.push({ path, ...hit })
  }
  const candidates = Array.isArray(result.candidates) ? result.candidates : []
  candidates.forEach((c, i) => {
    for (const key of ['dish_ko', 'dish_en', 'evidence_ko', 'evidence_en', 'question_ko', 'question_en', 'followup_ko', 'followup_en', 'caution_note_ko', 'caution_note_en']) {
      check(`candidates[${i}].${key}`, c?.[key])
    }
    ;(Array.isArray(c?.reasons) ? c.reasons : []).forEach((r, k) => {
      check(`candidates[${i}].reasons[${k}].ingredient_ko`, r?.ingredient_ko)
      check(`candidates[${i}].reasons[${k}].ingredient_en`, r?.ingredient_en)
    })
  })
  const alternatives = Array.isArray(result.alternatives) ? result.alternatives : []
  alternatives.forEach((a, i) => {
    for (const key of ['dish_ko', 'dish_en', 'why_ko', 'why_en']) check(`alternatives[${i}].${key}`, a?.[key])
  })
  check('note_ko', result.note_ko)
  check('note_en', result.note_en)
  return violations
}

/** The exact text handed to ApplyGuardrail: the model-proposed strings only. */
export function collectResultText(result) {
  if (!result || typeof result !== 'object') return ''
  const parts = []
  for (const c of Array.isArray(result.candidates) ? result.candidates : []) {
    for (const key of ['dish_ko', 'dish_en', 'evidence_ko', 'evidence_en', 'question_ko', 'question_en', 'followup_ko', 'followup_en']) {
      if (typeof c?.[key] === 'string' && c[key].trim()) parts.push(c[key].trim())
    }
  }
  for (const a of Array.isArray(result.alternatives) ? result.alternatives : []) {
    for (const key of ['dish_ko', 'dish_en', 'why_ko', 'why_en']) {
      if (typeof a?.[key] === 'string' && a[key].trim()) parts.push(a[key].trim())
    }
  }
  if (typeof result.note_ko === 'string' && result.note_ko.trim()) parts.push(result.note_ko.trim())
  if (typeof result.note_en === 'string' && result.note_en.trim()) parts.push(result.note_en.trim())
  return parts.join('\n').slice(0, 20000)
}

function verdict(status, reason, extra = {}) {
  return { applied: true, status, allowed: status === GUARDRAIL_STATUS.PASSED, reason, configured: false, ...extra }
}

/**
 * Run a text through Amazon Bedrock Guardrails ApplyGuardrail.
 * Fail-closed: only action "NONE" yields status "passed" / allowed true.
 *
 * @param {object} p
 * @param {string} p.text
 * @param {object} [p.env]
 * @param {{ send: Function }} [p.client]  injected BedrockRuntimeClient (tests)
 */
export async function applyGuardrailOutput({ text, env = {}, client = null } = {}) {
  const cfg = guardrailConfig(env)
  if (!String(text || '').trim()) {
    return verdict(GUARDRAIL_STATUS.UNCONFIRMED, GUARDRAIL_REASON.EMPTY, { configured: cfg.configured })
  }
  if (!cfg.configured) {
    return verdict(GUARDRAIL_STATUS.UNCONFIRMED, GUARDRAIL_REASON.NOT_CONFIGURED, { configured: false })
  }
  if (!client && !hasAwsCredentialHints(env)) {
    return verdict(GUARDRAIL_STATUS.UNCONFIRMED, GUARDRAIL_REASON.NO_CREDENTIALS, { configured: true })
  }
  try {
    const bedrock = client || new BedrockRuntimeClient({ region: regionOf(env) })
    const response = await bedrock.send(
      new ApplyGuardrailCommand({
        guardrailIdentifier: cfg.guardrailIdentifier,
        guardrailVersion: cfg.guardrailVersion,
        source: 'OUTPUT',
        content: [{ text: { text: String(text).slice(0, 25000) } }],
      }),
    )
    const action = response?.action
    if (action === 'NONE') {
      return verdict(GUARDRAIL_STATUS.PASSED, GUARDRAIL_REASON.PASSED, { configured: true, action })
    }
    const outputs = (Array.isArray(response?.outputs) ? response.outputs : [])
      .map((o) => (typeof o?.text === 'string' ? o.text : ''))
      .filter(Boolean)
    return verdict(GUARDRAIL_STATUS.BLOCKED, GUARDRAIL_REASON.INTERVENED, {
      configured: true,
      action: action || 'GUARDRAIL_INTERVENED',
      outputs,
    })
  } catch (err) {
    return verdict(GUARDRAIL_STATUS.UNCONFIRMED, GUARDRAIL_REASON.ERROR, {
      configured: true,
      error: err?.name || 'guardrail_error',
    })
  }
}

/**
 * Full model-output check: deterministic wording screen first, then Bedrock
 * Guardrails. Any failure path returns unconfirmed/blocked with a reason code.
 */
export async function checkModelOutput({ result, env = {}, client = null } = {}) {
  const cfg = guardrailConfig(env)
  const violations = screenResult(result)
  if (violations.length > 0) {
    return verdict(GUARDRAIL_STATUS.BLOCKED, GUARDRAIL_REASON.FORBIDDEN_WORDING, {
      configured: cfg.configured,
      violations: violations.slice(0, 8),
    })
  }
  return applyGuardrailOutput({ text: collectResultText(result), env, client })
}
