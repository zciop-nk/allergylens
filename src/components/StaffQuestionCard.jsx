import { useEffect, useRef, useState } from 'react'
import { allergenLabel, t } from '../lib/i18n.js'
import { createSpeechPlayer, speechLangFor } from '../lib/tts.js'
import { DISH_BY_ID, matchDish } from '../lib/ledger.js'
import { evaluateStaffAnswer, firstQuestion, STAFF_STATE } from '../lib/decision.js'
import { loadStaffAnswer, saveStaffAnswer } from '../lib/answerStore.js'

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
  if (!playerRef.current) playerRef.current = createSpeechPlayer()
  const player = playerRef.current
  const [ttsState, setTtsState] = useState(player.state)

  useEffect(() => {
    const unsubscribe = player.subscribe(setTtsState)
    setTtsState(player.state)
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

  function handleTts() {
    if (!question.trim()) return
    player.toggle(question, speechLangFor(lang))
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
  const contradictionIngredient = evalResult?.contradictionSources?.[0] || ''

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
                className={`tts-btn ${ttsState === 'speaking' ? 'speaking' : ''}`}
                aria-pressed={ttsState === 'speaking'}
                onClick={handleTts}
              >
                <span className="tts-icon" aria-hidden="true">
                  {ttsState === 'speaking' ? '■' : '🔊'}
                </span>
                {ttsState === 'speaking' ? t(lang, 'ttsStop') : t(lang, 'ttsPlay')}
              </button>
              <div className="tts-caption" role="status" aria-live="polite">
                {ttsState === 'speaking' ? t(lang, 'ttsSpeaking') : t(lang, 'ttsHint')}
              </div>
            </>
          ) : (
            <div className="tts-fallback" role="note">
              {t(lang, 'ttsUnsupported')}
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

        {answer === 'unsure' && evalResult && (
          <div className="staff-followup">
            <div className="label">{t(lang, 'outcomeUnsureTitle')}</div>
            {evalResult.nextQuestion ? (
              <div className="q">
                {lang === 'ko' ? evalResult.nextQuestion.question_ko : evalResult.nextQuestion.question_en}
                <span className="en">
                  {lang === 'ko' ? evalResult.nextQuestion.question_en : evalResult.nextQuestion.question_ko}
                </span>
              </div>
            ) : (
              <div className="q">{t(lang, 'stillOpenStop')}</div>
            )}
            <div className="xsmall" style={{ marginTop: 10 }}>
              {t(lang, 'outcomeUnsureBody')}
            </div>
            {evalResult.nextQuestion && (
              <button className="btn btn-primary" style={{ marginTop: 10 }} onClick={goToNextQuestion}>
                {t(lang, 'nextQuestionBtn')}
              </button>
            )}
          </div>
        )}

        {answer === 'yes' && (
          <>
            <div className="staff-outcome yes">
              <div style={{ fontWeight: 800 }}>{t(lang, 'outcomeYesTitle')}</div>
              <div style={{ marginTop: 4 }}>{t(lang, 'outcomeYesBody')}</div>
            </div>
            {alternatives.length > 0 && (
              <div className="alternatives" style={{ marginTop: 12 }}>
                {alternatives.map((a, i) => (
                  <div className="alt" key={i}>
                    <div className="name">{lang === 'ko' ? a.dish_ko : a.dish_en}</div>
                    <div className="why">{lang === 'ko' ? a.why_ko : a.why_en}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {answer === 'no' && evalResult && (
          <div className="staff-outcome no">
            <div style={{ fontWeight: 800 }}>{t(lang, 'outcomeNoTitle')}</div>
            <div style={{ marginTop: 4 }}>{t(lang, 'outcomeNoBody')}</div>

            {evalResult.contradiction && (
              <div className="contradiction-badge" role="alert">
                <div style={{ fontWeight: 800 }}>⛔ {t(lang, 'contradictionTitle')}</div>
                <div style={{ marginTop: 4 }}>{t(lang, 'contradictionBody')(contradictionIngredient)}</div>
              </div>
            )}

            {!evalResult.contradiction && (evalResult.remainingAllergens ?? []).length > 0 && (
              <div className="xsmall" style={{ marginTop: 8 }}>
                {t(lang, 'containsRemainingNote')(
                  evalResult.remainingAllergens.map((a) => allergenLabel(a, lang)).join(' · '),
                )}
              </div>
            )}
            {!evalResult.contradiction && (evalResult.remainingAllergens ?? []).length === 0 && (
              <div className="xsmall" style={{ marginTop: 8 }}>
                {t(lang, 'noRemainingPaths')}
              </div>
            )}
            {evalResult.nextQuestion && !evalResult.contradiction && (
              <button className="btn btn-ghost" style={{ marginTop: 10 }} onClick={goToNextQuestion}>
                {t(lang, 'nextQuestionBtn')}
              </button>
            )}

            {!evalResult.contradiction &&
              (saved ? (
                <div style={{ marginTop: 10, fontWeight: 800 }}>{t(lang, 'outcomeSaved')}</div>
              ) : (
                <>
                  <input
                    type="text"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    placeholder={lang === 'ko' ? '식당 이름 (선택)' : 'Restaurant name (optional)'}
                    style={{
                      marginTop: 10,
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
                </>
              ))}
          </div>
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
