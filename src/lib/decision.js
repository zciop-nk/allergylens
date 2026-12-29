// AskSauce M1 — "One Question That Decides" (pure state machine, no imports).
//
// A dish record has one deciding question (staff_question_*). Staff answer
// with 3 buttons: yes / no / not sure. Each answer moves the state:
//
//   yes    -> CONTAINS              "do not order this dish"
//   no     -> NOT_IN_CHAIN_AS_ASKED the asked ingredient is out, other paths may remain.
//                                    If a *common* source contains the allergen ->
//                                    contradiction badge (deterministic, data + rule).
//   unsure -> STILL_OPEN            a narrower next question (max 2), then stop recommending.
//
// Answers are scoped to (dish, session) and never reused on another visit —
// see answerStore.js.

export const STAFF_STATE = {
  CONTAINS: 'CONTAINS',
  NOT_IN_CHAIN_AS_ASKED: 'NOT_IN_CHAIN_AS_ASKED',
  STILL_OPEN: 'STILL_OPEN',
  NO_PATH: 'NO_PATH',
}

export const MAX_QUESTIONS = 2

const shortKo = (sourceKo) => String(sourceKo || '').split('(')[0].split('·').slice(0, 2).join('·').trim()
const shortEn = (sourceEn) => String(sourceEn || '').split('(')[0].trim()
export const shortDishEn = (dishEn) => String(dishEn || '').split(' (')[0]

/** Hidden sources of a dish that contain at least one of the diner's allergens. */
export function profileSources(dish, allergens = []) {
  const set = new Set(allergens)
  return (dish?.hidden_source_ingredient || []).filter((s) => s.allergens.some((a) => set.has(a)))
}

/** Next question worth asking, from a source that has not been asked yet. */
export function nextDecidingQuestion(dish, allergens = [], askedSourceKos = []) {
  const set = new Set(allergens)
  const candidates = (dish?.hidden_source_ingredient || []).filter(
    (s) => s.allergens.some((a) => set.has(a)) && !askedSourceKos.includes(s.source_ko),
  )
  if (candidates.length === 0) return null
  const sorted = [...candidates].sort(
    (a, b) => (a.commonness === 'varies' ? 0 : 1) - (b.commonness === 'varies' ? 0 : 1),
  )
  const s = sorted[0]
  return {
    source_ko: s.source_ko,
    source_en: s.source_en,
    commonness: s.commonness,
    allergens: s.allergens,
    question_ko: `이 ${dish.dish_ko}에 ${shortKo(s.source_ko)}이(가) 들어가나요?`,
    question_en: `Does this ${shortDishEn(dish.dish_en)} contain ${shortEn(s.source_en)}?`,
  }
}

/** The first deciding question = the record's staff_question (one line, one '?'). */
export function firstQuestion(dish) {
  return {
    question_ko: dish.staff_question_ko,
    question_en: dish.staff_question_en,
    focus: dish.question_focus_allergens || [],
  }
}

/**
 * Evaluate a staff answer against the ledger record.
 *
 * @param {object} p
 * @param {object} p.dish                 ledger dish record (v2)
 * @param {string[]} p.allergens          diner's allergen codes
 * @param {'yes'|'no'|'unsure'} p.answer
 * @param {string[]} [p.focusAllergens]   allergens the asked question decides (default: record focus)
 * @param {string[]} [p.askedSourceKos]   sources already asked in this session
 * @param {number} [p.askCount]           how many questions have been asked (incl. this one)
 */
export function evaluateStaffAnswer({
  dish,
  allergens = [],
  answer,
  focusAllergens,
  askedSourceKos = [],
  askCount = 1,
}) {
  const all = new Set([...(dish?.visible_allergens || []), ...(dish?.hidden_allergens || [])])
  const profile = [...new Set(allergens)].filter((a) => all.has(a))
  if (profile.length === 0) {
    return { state: STAFF_STATE.NO_PATH, stop: true, contradiction: false, nextQuestion: null, remainingAllergens: [] }
  }
  const focus = (focusAllergens?.length ? focusAllergens : dish.question_focus_allergens || []).filter((a) =>
    profile.includes(a),
  )
  const focusSet = new Set(focus.length ? focus : profile)
  const sources = profileSources(dish, profile)
  const impacted = sources.filter((s) => s.allergens.some((a) => focusSet.has(a)))

  if (answer === 'yes') {
    return {
      state: STAFF_STATE.CONTAINS,
      stop: true,
      doNotOrder: true,
      contradiction: false,
      nextQuestion: null,
      remainingAllergens: [...new Set(impacted.flatMap((s) => s.allergens).filter((a) => profile.includes(a)))],
      impacted,
    }
  }

  if (answer === 'no') {
    // contradiction rule: a *common* source containing the asked allergen cannot simply be absent
    const contradicted = impacted.filter(
      (s) => s.commonness === 'common' && s.allergens.some((a) => focusSet.has(a)),
    )
    const remaining = sources.filter((s) => !impacted.includes(s))
    const remainingAllergens = [...new Set(remaining.flatMap((s) => s.allergens).filter((a) => profile.includes(a)))]
    const asked = [...askedSourceKos, ...impacted.map((s) => s.source_ko)]
    const next = remaining.length > 0 && askCount < MAX_QUESTIONS ? nextDecidingQuestion(dish, profile, asked) : null
    return {
      state: STAFF_STATE.NOT_IN_CHAIN_AS_ASKED,
      stop: remaining.length === 0 || askCount >= MAX_QUESTIONS,
      doNotOrder: false,
      contradiction: contradicted.length > 0,
      contradictionSources: contradicted.map((s) => s.source_ko),
      nextQuestion: next,
      remainingAllergens,
      remainingSources: remaining.map((s) => s.source_ko),
    }
  }

  // 'unsure' (or anything else)
  const next = askCount < MAX_QUESTIONS ? nextDecidingQuestion(dish, profile, askedSourceKos) : null
  return {
    state: STAFF_STATE.STILL_OPEN,
    stop: next === null,
    doNotOrder: false,
    contradiction: false,
    nextQuestion: next,
    remainingAllergens: profile,
  }
}
