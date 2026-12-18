import { allergenLabel, t } from '../lib/i18n.js'
import CostFootnote from './CostFootnote.jsx'

export default function ResultView({ lang, result, usage, costUsd, modelLabel, krwPerUsd, onAskStaff, onRescan }) {
  const note = lang === 'ko' ? result.note_ko : result.note_en
  const candidates = result.candidates ?? []
  const alternatives = result.alternatives ?? []

  return (
    <>
      {note && (
        <p className="muted small" style={{ marginTop: 0 }}>
          {note}
        </p>
      )}

      <h2 className="section-title">
        {t(lang, 'resultTitle')} · {candidates.length}
      </h2>

      {candidates.length === 0 && <div className="card muted small">{note}</div>}

      {candidates.map((c, i) => (
        <article className="candidate" key={i}>
          <div className="candidate-head">
            <div className="dish-name">
              {lang === 'ko' ? c.dish_ko : c.dish_en}
              <span className="en">{lang === 'ko' ? c.dish_en : c.dish_ko}</span>
            </div>
            <span className={`risk-badge risk-${c.risk}`}>{t(lang, 'risk')[c.risk] ?? c.risk}</span>
          </div>

          <div className="reasons">
            {(c.reasons ?? []).map((r, k) => (
              <div className="reason" key={k}>
                <span className="ing">{lang === 'ko' ? r.ingredient_ko : r.ingredient_en}</span>
                <span className="arrow">→</span>
                <span className="alg">{allergenLabel(r.allergen, lang)}</span>
              </div>
            ))}
          </div>

          <div className="evidence">{lang === 'ko' ? c.evidence_ko : c.evidence_en}</div>

          <div className="candidate-actions">
            <button className="btn btn-primary" onClick={() => onAskStaff(i)}>
              {t(lang, 'askStaff')}
            </button>
          </div>
        </article>
      ))}

      <h2 className="section-title">{t(lang, 'alternativesTitle')}</h2>
      {alternatives.length === 0 ? (
        <div className="card muted small">{t(lang, 'noneAlternatives')}</div>
      ) : (
        <div className="alternatives">
          {alternatives.map((a, i) => (
            <div className="alt" key={i}>
              <div className="name">
                {lang === 'ko' ? a.dish_ko : a.dish_en}
                <span className="xsmall" style={{ marginLeft: 6 }}>
                  {lang === 'ko' ? a.dish_en : a.dish_ko}
                </span>
              </div>
              <div className="why">{lang === 'ko' ? a.why_ko : a.why_en}</div>
            </div>
          ))}
        </div>
      )}

      <CostFootnote lang={lang} usage={usage} costUsd={costUsd} modelLabel={modelLabel} krwPerUsd={krwPerUsd} />

      <button className="btn btn-ghost" style={{ marginTop: 14 }} onClick={onRescan}>
        {t(lang, 'retry')}
      </button>
    </>
  )
}
