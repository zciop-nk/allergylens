// AskSauce — Kitchen Answer Card model (pure, no DOM).
//
// Turns the T-2 staff answer (3 buttons) + the decision engine result into ONE
// card that the guest and the kitchen can read together:
//
//   ✓ menu · question asked · staff answer · result · locks · share text
//
// Rules that hold for every card:
//   - `confirmation` is ALWAYS 'unconfirmed'. A staff answer is not a guarantee.
//   - `reusable` is ALWAYS false — the answer is scoped to today and this staff
//     member; the next visit asks again.
//   - Contradiction (staff says "no", but a common recipe always contains the
//     ingredient) turns the card red and locks recording / reuse.
//   - "Not sure" locks the recommendation when no narrower question remains.
import { STAFF_STATE } from './decision.js'
import { allergenLabel, t } from './i18n.js'

export const ANSWER_CARD_STATUS = {
  CONTAINS: 'CONTAINS',
  CONTRADICTION: 'CONTRADICTION',
  NOT_IN_CHAIN: 'NOT_IN_CHAIN_AS_ASKED',
  STILL_OPEN: 'STILL_OPEN',
  NO_PATH: 'NO_PATH',
}

export const ANSWER_CARD_LOCK = {
  SESSION_ONLY: 'session_only',
  CONTRADICTION: 'contradiction_no_record',
  DO_NOT_ORDER: 'do_not_order',
  STOP_RECOMMENDING: 'stop_recommending',
}

const ANSWER_KEY = { yes: 'answerYes', no: 'answerNo', unsure: 'answerUnsure' }

/**
 * @param {object} p
 * @param {'ko'|'en'} [p.lang]
 * @param {string} [p.dish]        dish name in the UI language
 * @param {string} [p.dishAlt]     the other language's dish name
 * @param {string} [p.question]    the question that was asked (UI language)
 * @param {string} [p.questionAlt] the other language's question
 * @param {'yes'|'no'|'unsure'|null} [p.answer]
 * @param {object} [p.evalResult]  result of evaluateStaffAnswer()
 * @param {string} [p.place]       optional restaurant name
 * @param {string} [p.ledgerId]    ledger record id (AL60-…)
 */
export function buildKitchenAnswerCard({
  lang = 'ko',
  dish = '',
  dishAlt = '',
  question = '',
  questionAlt = '',
  answer = null,
  evalResult = null,
  place = '',
  ledgerId = '',
} = {}) {
  const state = evalResult?.state ?? STAFF_STATE.STILL_OPEN
  const contradiction = Boolean(evalResult?.contradiction) && state === STAFF_STATE.NOT_IN_CHAIN_AS_ASKED
  const contradictionSources = evalResult?.contradictionSources ?? []
  const nextQuestion = evalResult?.nextQuestion ?? null
  const remaining = evalResult?.remainingAllergens ?? []

  let status
  if (contradiction) status = ANSWER_CARD_STATUS.CONTRADICTION
  else if (state === STAFF_STATE.CONTAINS) status = ANSWER_CARD_STATUS.CONTAINS
  else if (state === STAFF_STATE.NOT_IN_CHAIN_AS_ASKED) status = ANSWER_CARD_STATUS.NOT_IN_CHAIN
  else if (state === STAFF_STATE.NO_PATH) status = ANSWER_CARD_STATUS.NO_PATH
  else status = ANSWER_CARD_STATUS.STILL_OPEN

  const tone = status === ANSWER_CARD_STATUS.CONTRADICTION || status === ANSWER_CARD_STATUS.CONTAINS ? 'red' : 'amber'
  const canRecord = status === ANSWER_CARD_STATUS.NOT_IN_CHAIN
  const doNotOrder = status === ANSWER_CARD_STATUS.CONTAINS
  const stopRecommending = status === ANSWER_CARD_STATUS.STILL_OPEN && !nextQuestion

  let title
  let body
  let detail = ''
  if (status === ANSWER_CARD_STATUS.CONTRADICTION) {
    const ingredient = contradictionSources[0] || ''
    title = t(lang, 'contradictionTitle')
    body = t(lang, 'contradictionBody')(ingredient)
  } else if (status === ANSWER_CARD_STATUS.CONTAINS) {
    title = t(lang, 'outcomeYesTitle')
    body = t(lang, 'outcomeYesBody')
  } else if (status === ANSWER_CARD_STATUS.NOT_IN_CHAIN) {
    title = t(lang, 'outcomeNoTitle')
    body = t(lang, 'outcomeNoBody')
    detail =
      remaining.length > 0
        ? t(lang, 'containsRemainingNote')(remaining.map((a) => allergenLabel(a, lang)).join(' · '))
        : t(lang, 'noRemainingPaths')
  } else if (status === ANSWER_CARD_STATUS.NO_PATH) {
    title = t(lang, 'outcomeNoPathTitle')
    body = t(lang, 'outcomeNoPathBody')
  } else {
    title = t(lang, 'outcomeUnsureTitle')
    body = nextQuestion ? t(lang, 'outcomeUnsureBody') : t(lang, 'stillOpenStop')
  }

  // Locks — what this card forbids. Session-only is always present (unconfirmed).
  const locks = [{ code: ANSWER_CARD_LOCK.SESSION_ONLY, icon: '🔒', text: t(lang, 'kitchenLockNextVisit') }]
  if (contradiction) {
    locks.push({ code: ANSWER_CARD_LOCK.CONTRADICTION, icon: '⛔', text: t(lang, 'kitchenLockContradiction') })
  }
  if (doNotOrder) {
    locks.push({ code: ANSWER_CARD_LOCK.DO_NOT_ORDER, icon: '🚫', text: t(lang, 'kitchenLockDoNotOrder') })
  }
  if (stopRecommending) {
    locks.push({ code: ANSWER_CARD_LOCK.STOP_RECOMMENDING, icon: '⏸', text: t(lang, 'kitchenLockStop') })
  }

  const answerLabel = answer ? t(lang, ANSWER_KEY[answer] ?? 'answerUnsure') : ''
  const headline = title
  const shareText = buildShareText({
    lang,
    dish,
    dishAlt,
    question,
    questionAlt,
    answerLabel,
    title,
    body,
    place,
    ledgerId,
    status,
  })

  return {
    status,
    tone,
    confirmation: 'unconfirmed',
    reusable: false,
    locked: true,
    canRecord,
    doNotOrder,
    stopRecommending,
    contradiction,
    contradictionSources,
    title,
    headline,
    body,
    detail,
    answer,
    answerLabel,
    question,
    questionAlt,
    dishLabel: dish,
    dishLabelAlt: dishAlt,
    nextQuestion,
    remainingAllergens: remaining,
    locks,
    shareText,
    ledgerId: ledgerId || '',
    place: place || '',
  }
}

function buildShareText({ lang, dish, dishAlt, question, questionAlt, answerLabel, title, body, place, ledgerId, status }) {
  const lines = []
  const badge = status === ANSWER_CARD_STATUS.CONTRADICTION ? '⛔ ' : status === ANSWER_CARD_STATUS.CONTAINS ? '🚫 ' : ''
  lines.push(`${badge}[AskSauce] ${t(lang, 'kitchenCardTitle')} — ${title}`)
  if (place) lines.push(`${lang === 'ko' ? '식당' : 'Place'}: ${place}`)
  lines.push(`${lang === 'ko' ? '메뉴' : 'Dish'}: ${dish}${dishAlt ? ` (${dishAlt})` : ''}`)
  if (ledgerId) lines.push(`${lang === 'ko' ? '원장' : 'Ledger'}: ${ledgerId}`)
  lines.push(`${t(lang, 'kitchenAskedLabel')}: ${question}${questionAlt ? ` / ${questionAlt}` : ''}`)
  if (answerLabel) lines.push(`${t(lang, 'kitchenAnswerLabel')}: ${answerLabel}`)
  if (body) lines.push(`${lang === 'ko' ? '결과' : 'Result'}: ${body}`)
  lines.push(`${lang === 'ko' ? '상태' : 'Status'}: ${t(lang, 'kitchenStatusLocked')}`)
  if (lang === 'ko' && status === ANSWER_CARD_STATUS.NOT_IN_CHAIN) {
    lines.push('※ 직원 답변은 보증이 아니에요. 다음 방문에는 다시 확인하세요.')
  }
  return lines.join('\n')
}

/** Freshness/lock helper for any stored answer: a card answer is never reusable. */
export function canReuseAnswer(cardOrAnswer) {
  return false
}

/** Allergen names used in a share text line (exported for tests / UI). */
export function remainingNames(evalResult, lang = 'ko') {
  return (evalResult?.remainingAllergens ?? []).map((a) => allergenLabel(a, lang))
}
