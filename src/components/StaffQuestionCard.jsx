import { useEffect, useRef, useState } from 'react'
import { allergenLabel, t } from '../lib/i18n.js'
import { speechLangFor } from '../lib/tts.js'
import { createVoicePlayer, requestPollySpeech, VOICE_SOURCE } from '../lib/voiceClient.js'
import { DISH_BY_ID, matchDish } from '../lib/ledger.js'
import { evaluateStaffAnswer, firstQuestion, STAFF_STATE } from '../lib/decision.js'
import { loadStaffAnswer, saveStaffAnswer } from '../lib/answerStore.js'
import { buildKitchenAnswerCard } from '../lib/answerCard.js'
import KitchenAnswerCard from './KitchenAnswerCard.jsx'

// The Staff Question Card (T-2) — a full-screen sheet meant to be held up across
// a table. It shows the ONE deciding question of the dish's ledger record and
// takes one of 3 honest staff answers:
//
//   네, 들어가요   -> CONTAINS: do not order this dish (alternatives shown)
//   아니요, 없어요 -> NOT_IN_CHAIN_AS_ASKED: the asked ingredient is out, but other
//                    hidden paths may remain -> next narrower question.
//                    If a *common* recipe source contains the allergen, a
//                    contradiction badge appears (deterministic data + rule).
//   잘 모르겠어요 -> STILL_OPEN: next narrower question (max 2), then stop recommending.
//
// Every answer is logged for THIS dish + THIS session + TODAY only. A previous
// answer is never auto-applied on a later visit — the card only shows a freshness note.
// A saved journal entry is "직원 확인 기록" (staff-confirmed), never "safe".
//
// Read-aloud: Amazon Polly (Seoyeon, ko-KR) via POST /api/tts → browser Web
// Speech API → the text question card itself (see voiceClient.js).
// The result of a staff answer is rendered by KitchenAnswerCard (unconfirmed,
// never reusable, red + locked on a contradiction).
export default function StaffQuestionCard({ lang, candidate, alternatives, profileAllergens = [], onClose, onSaveSafe }) {
  const dish = candidate?.ledger_id ? DISH_BY_ID[candidate.ledger_id] : matchDish(candidate?.dish_ko || '')
  const allergens = (profileAllergens.length ? profileAllergens : candidate?.allergens ?? []).filter((a) =>
    dish ? [...dish.visible_allergens, ...dish.hidden_allergens].includes(a) : true,
  )

  const [currentQ, setCurrentQ] = useState(() => {
    if (dish) {
      const f = firstQuestion(dish)
      return { question_ko: f.question_ko, question_en: f.question_en, focus: [...(candidate?.question_focus_allergens ?? f.focus)], sourceKos: [] }
    }
    return {
      question_ko: candidate?.question_ko ?? '',
      question_en: candidate?.question_en ?? '',
      focus: candidate?.allergens ?? [],
      sourceKos: [],
    }
  })
  const [askedCount, setAskedCount] = useState(0)
  const [askedSourceKos, setAskedSourceKos] = useState([])
  const [answer, setAnswer] = useState(null) // 'yes' | 'no' | 'unsure' | null
  const [evalResult, setEvalResult] = useState(null)
  const [place, setPlace] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  // Freshness of any stored staff answer — shown as a note, NEVER applied.
  const [stored] = useState(() => {
    if (!dish) return null
    return loadStaffAnswer({ dishId: dish.id, focusKey: (candidate?.question_focus_allergens ?? dish.question_focus_allergens ?? []).join(',') })
  })

  const playerRef = useRef(null)
  if (!playerRef.current) {
    playerRef.current = createVoicePlayer({ fetchSpeech: (payload) => requestPollySpeech(payload) })
  }
  const player = playerRef.current
  const [ttsState, setTtsState] = useState(player.state)
  const [ttsSource, setTtsSource] = useState(player.source)

  useEffect(() => {
    const unsubscribe = player.subscribe((next) => {
      setTtsState(next)
      setTtsSource(player.source)
    })
    setTtsState(player.state)
    setTtsSource(player.source)
    return () => {
      unsubscribe()
      player.stop()
    }
  }, [player])

  useEffect(() => {
    // A new answer or language swaps the question — stop reading the old one.
    player.stop()
  }, [player, answer, lang, currentQ])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const question = lang === 'ko' ? currentQ.question_ko : currentQ.question_en
  const questionAlt = lang === 'ko' ? currentQ.question_en : currentQ.question_ko

  async function handleTts() {
    if (!question.trim()) return
    await player.toggle(question, speechLangFor(lang), lang)
    setTtsSource(player.source)
  }

  function handleAnswer(next) {
    setAnswer(next)
    const res = dish
      ? evaluateStaffAnswer({
          dish,
          allergens,
          answer: next,
          focusAllergens: currentQ.focus,
          askedSourceKos,
          askCount: askedCount + 1,
        })
      : legacyEvaluate(next)
    setEvalResult(res)
    setAskedCount((n) => n + 1)
    if (dish) {
      saveStaffAnswer({
        dishId: dish.id,
        focusKey: (candidate?.question_focus_allergens ?? dish.question_focus_allergens ?? []).join(','),
        answer: next,
      })
    }
  }

  // Fallback for results that are not one of the 60 ledger dishes (e.g. an AI
  // reading of a dish name the ledger does not cover yet).
  function legacyEvaluate(next) {
    if (next === 'yes') return { state: STAFF_STATE.CONTAINS, stop: true, doNotOrder: true, contradiction: false, nextQuestion: null }
    if (next === 'no') return { state: STAFF_STATE.NOT_IN_CHAIN_AS_ASKED, stop: true, contradiction: false, nextQuestion: null, remainingAllergens: [] }
    return { state: STAFF_STATE.STILL_OPEN, stop: true, contradiction: false, nextQuestion: null, remainingAllergens: [] }
  }

  function goToNextQuestion() {
    const nq = evalResult?.nextQuestion
    if (!nq) return
    setAskedSourceKos((cur) => [...cur, nq.source_ko])
    setCurrentQ({
      question_ko: nq.question_ko,
      question_en: nq.question_en,
      focus: nq.allergens,
      sourceKos: [nq.source_ko],
    })
    setAnswer(null)
    setEvalResult(null)
    setSaved(false)
  }

  async function handleSave() {
    if (!evalResult || evalResult.contradiction) return
    setSaving(true)
    const ok = await onSaveSafe({
      restaurant_name: place.trim() || (lang === 'ko' ? '이름 없는 식당' : 'Unnamed place'),
      dish_name: lang === 'ko' ? candidate.dish_ko : candidate.dish_en,
      verdict: 'staff-confirmed',
      note: lang === 'ko' ? `직원 답변: ${currentQ.question_ko} → 없음` : `Staff answer: ${currentQ.question_en} → no`,
    })
    setSaving(false)
    if (ok) setSaved(true)
  }

  const crossEntries = Object.entries(candidate.cross_contamination_by_allergen || {}).slice(0, 3)
  const answerCard =
    answer && evalResult
      ? buildKitchenAnswerCard({
          lang,
          dish: lang === 'ko' ? candidate.dish_ko : candidate.dish_en,
          dishAlt: lang === 'ko' ? candidate.dish_en : candidate.dish_ko,
          question,
          questionAlt,
          answer,
          evalResult,
          place: place.trim(),
          ledgerId: candidate.ledger_id || '',
        })
      : null
  const ttsActive = ttsState === 'speaking' || ttsState === 'loading'

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={t(lang, 'cardTitle')}>
      <div className="staff-card">
        <div className="staff-card-top">
          <span className="staff-kicker">{t(lang, 'cardKicker')}</span>
          <button className="sheet-close" onClick={onClose} aria-label={t(lang, 'closeCard')}>
            ×
          </button>
        </div>

        <div className="staff-dish">
          {lang === 'ko' ? candidate.dish_ko : candidate.dish_en}
          <span className="en">
            {lang === 'ko' ? candidate.dish_en : candidate.dish_ko}
            {candidate.ledger_id ? ` · ${t(lang, 'ledgerBadge')(candidate.ledger_id)}` : ''}
          </span>
        </div>

        <p className="staff-question">
          {question}
          <span className="en">{questionAlt}</span>
        </p>

        <div className="staff-tts">
          {player.supported ? (
            <>
              <button
                type="button"
                className={`tts-btn ${ttsActive ? 'speaking' : ''}`}
                aria-pressed={ttsActive}
                onClick={handleTts}
              >
                <span className="tts-icon" aria-hidden="true">
                  {ttsActive ? '■' : '🔊'}
                </span>
                {ttsActive ? t(lang, 'ttsStop') : t(lang, 'ttsPlay')}
              </button>
              <div className="tts-caption" role="status" aria-live="polite" data-tts-source={ttsSource || ''}>
                {ttsActive
                  ? ttsSource === VOICE_SOURCE.POLLY
                    ? t(lang, 'ttsSpeakingPolly')
                    : t(lang, 'ttsSpeakingWeb')
                  : ttsState === 'unsupported'
                    ? t(lang, 'ttsTextCardFallback')
                    : t(lang, 'ttsHint')}
              </div>
              {ttsSource === VOICE_SOURCE.POLLY && (
                <div className="tts-source-tag" data-source="polly">
                  {t(lang, 'ttsSourcePolly')}
                </div>
              )}
              {ttsSource === VOICE_SOURCE.WEB_SPEECH && (
                <div className="tts-source-tag" data-source="web-speech">
                  {t(lang, 'ttsSourceWeb')}
                </div>
              )}
            </>
          ) : (
            <div className="tts-fallback" role="note">
              {t(lang, 'ttsTextCardFallback')}
            </div>
          )}
        </div>

        <div className="staff-allergens" aria-label={t(lang, 'cardAllergenLabel')}>
          {(candidate.allergens ?? []).map((a) => (
            <span className="tag" key={a}>
              {allergenLabel(a, lang)}
            </span>
          ))}
        </div>

        {stored && stored.stale && !answer && (
          <div className="contradiction-badge" role="note">
            ⏱ {t(lang, 'freshnessStale')}
          </div>
        )}
        {stored && stored.fresh && !answer && (
          <div className="xsmall" role="note" style={{ marginTop: 8 }}>
            {t(lang, 'freshnessFresh')}
          </div>
        )}

        {answer && evalResult && answerCard && (
          <KitchenAnswerCard lang={lang} card={answerCard}>
            {answer === 'unsure' && evalResult.nextQuestion && (
              <div className="kitchen-next">
                <div className="xsmall">{t(lang, 'outcomeUnsureBody')}</div>
                <div className="kitchen-next-q">
                  {lang === 'ko' ? evalResult.nextQuestion.question_ko : evalResult.nextQuestion.question_en}
                  <span className="en">
                    {lang === 'ko' ? evalResult.nextQuestion.question_en : evalResult.nextQuestion.question_ko}
                  </span>
                </div>
                <button className="btn btn-primary" onClick={goToNextQuestion}>
                  {t(lang, 'nextQuestionBtn')}
                </button>
              </div>
            )}

            {answer === 'yes' && alternatives.length > 0 && (
              <div className="alternatives" style={{ marginTop: 12 }}>
                {alternatives.map((a, i) => (
                  <div className="alt" key={i}>
                    <div className="name">{lang === 'ko' ? a.dish_ko : a.dish_en}</div>
                    <div className="why">{lang === 'ko' ? a.why_ko : a.why_en}</div>
                  </div>
                ))}
              </div>
            )}

            {answer === 'no' && !evalResult.contradiction && evalResult.nextQuestion && (
              <button className="btn btn-ghost" style={{ marginTop: 10 }} onClick={goToNextQuestion}>
                {t(lang, 'nextQuestionBtn')}
              </button>
            )}

            {answer === 'no' &&
              !evalResult.contradiction &&
              (saved ? (
                <div style={{ marginTop: 10, fontWeight: 800 }}>{t(lang, 'outcomeSaved')}</div>
              ) : (
                <div className="kitchen-save">
                  <input
                    type="text"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    placeholder={lang === 'ko' ? '식당 이름 (선택)' : 'Restaurant name (optional)'}
                    style={{
                      width: '100%',
                      border: '1px solid #b9d4c8',
                      borderRadius: 10,
                      padding: '10px 12px',
                      fontSize: 14,
                      background: '#fff',
                    }}
                  />
                  <button className="btn btn-safe" style={{ marginTop: 10 }} disabled={saving} onClick={handleSave}>
                    {t(lang, 'outcomeSave')}
                  </button>
                </div>
              ))}
          </KitchenAnswerCard>
        )}

        {crossEntries.length > 0 && (
          <div className="staff-followup">
            <div className="label">{t(lang, 'crossContamTitle')}</div>
            {crossEntries.map(([code, v]) => (
              <div className="xsmall" key={code} style={{ marginTop: 4 }}>
                <strong>{allergenLabel(code, lang)}</strong> · {v.risk} · {lang === 'ko' ? v.via_ko : v.via_en}
              </div>
            ))}
          </div>
        )}

        <div className="staff-answers">
          <button
            className={`answer-btn answer-yes ${answer === 'yes' ? 'selected' : ''}`}
            onClick={() => handleAnswer('yes')}
          >
            <span className="icon">!</span>
            {t(lang, 'answerYes')}
          </button>
          <button
            className={`answer-btn answer-no ${answer === 'no' ? 'selected' : ''}`}
            onClick={() => handleAnswer('no')}
          >
            <span className="icon">✓</span>
            {t(lang, 'answerNo')}
          </button>
          <button
            className={`answer-btn answer-unsure ${answer === 'unsure' ? 'selected' : ''}`}
            onClick={() => handleAnswer('unsure')}
          >
            <span className="icon">?</span>
            {t(lang, 'answerUnsure')}
          </button>
        </div>

        <div className="staff-footnote">
          ⚠ {t(lang, 'disclaimerStrong')} {t(lang, 'trustLine')} {t(lang, 'ledgerCoverage')}
          {candidate.ledger_id ? ` · ${dish?.disclaimer_ko && lang === 'ko' ? '원장 v' + (candidate.ledger_version ?? '2') : 'ledger v' + (candidate.ledger_version ?? '2')}` : ''}
        </div>
      </div>
    </div>
  )
}
