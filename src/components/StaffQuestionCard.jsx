import { useEffect, useRef, useState } from 'react'
import { allergenLabel, t } from '../lib/i18n.js'
import { buildCardSpeech, createSpeechPlayer } from '../lib/tts.js'

// The Staff Question Card — a full-screen sheet meant to be held up across a
// table. Three honest states: Contains it / Does not / Not sure. "Not sure" is
// not an error: it swaps in a second, more concrete question.
// A one-tap read-aloud button speaks the question through the browser's own
// Web Speech API (ko-KR / en-US) so staff can hear it in a noisy restaurant.
export default function StaffQuestionCard({ lang, candidate, alternatives, onClose, onSaveSafe }) {
  const [answer, setAnswer] = useState(null) // 'yes' | 'no' | 'unsure' | null
  const [place, setPlace] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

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
  }, [player, answer, lang])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const question = lang === 'ko' ? candidate.question_ko : candidate.question_en
  const questionAlt = lang === 'ko' ? candidate.question_en : candidate.question_ko
  const followup = lang === 'ko' ? candidate.followup_ko : candidate.followup_en
  const followupAlt = lang === 'ko' ? candidate.followup_en : candidate.followup_ko

  function handleTts() {
    const { text, speechLang } = buildCardSpeech({ lang, candidate, answer })
    if (!text) return
    player.toggle(text, speechLang)
  }

  async function handleSave() {
    setSaving(true)
    const ok = await onSaveSafe({
      restaurant_name: place.trim() || (lang === 'ko' ? '이름 없는 식당' : 'Unnamed place'),
      dish_name: lang === 'ko' ? candidate.dish_ko : candidate.dish_en,
      verdict: 'safe',
      note: '',
    })
    setSaving(false)
    if (ok) setSaved(true)
  }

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
          <span className="en">{lang === 'ko' ? candidate.dish_en : candidate.dish_ko}</span>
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

        {answer === 'unsure' && (
          <div className="staff-followup">
            <div className="label">{t(lang, 'followupLabel')}</div>
            <div className="q">
              {followup}
              <span className="en">{followupAlt}</span>
            </div>
            <div className="xsmall" style={{ marginTop: 10 }}>
              {t(lang, 'outcomeUnsureBody')}
            </div>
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

        {answer === 'no' && (
          <div className="staff-outcome no">
            <div style={{ fontWeight: 800 }}>{t(lang, 'outcomeNoTitle')}</div>
            <div style={{ marginTop: 4 }}>{t(lang, 'outcomeNoBody')}</div>
            {saved ? (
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
            )}
          </div>
        )}

        <div className="staff-answers">
          <button
            className={`answer-btn answer-yes ${answer === 'yes' ? 'selected' : ''}`}
            onClick={() => setAnswer('yes')}
          >
            <span className="icon">!</span>
            {t(lang, 'answerYes')}
          </button>
          <button
            className={`answer-btn answer-no ${answer === 'no' ? 'selected' : ''}`}
            onClick={() => setAnswer('no')}
          >
            <span className="icon">✓</span>
            {t(lang, 'answerNo')}
          </button>
          <button
            className={`answer-btn answer-unsure ${answer === 'unsure' ? 'selected' : ''}`}
            onClick={() => setAnswer('unsure')}
          >
            <span className="icon">?</span>
            {t(lang, 'answerUnsure')}
          </button>
        </div>

        <div className="staff-footnote">
          ⚠ {t(lang, 'disclaimerStrong')} {lang === 'ko' ? '최종 확인은 직원에게.' : 'Final check is with staff.'}
        </div>
      </div>
    </div>
  )
}
