import { allergenLabel, t } from '../lib/i18n.js'
import { formatKrw, formatUsd } from '../lib/cost.js'
import CostFootnote from './CostFootnote.jsx'

export default function ResultView({ lang, result, usage, costUsd, modelLabel, krwPerUsd, scenario, guardrail, onAskStaff, onRescan }) {
  const note = lang === 'ko' ? result.note_ko : result.note_en
  const candidates = result.candidates ?? []
  const alternatives = result.alternatives ?? []
  const scenarioKrw = scenario ? scenario.costUsd * (scenario.krwPerUsd || 1400) : 0

  return (
    <>
      {scenario && (
        <div className="scenario-banner" role="note">
          <div className="scenario-kicker">{t(lang, 'presetBanner')}</div>
          <div className="scenario-title">{lang === 'ko' ? scenario.title_ko : scenario.title_en}</div>
          <div className="scenario-meta">
            {t(lang, 'presetProfileLabel')}: {scenario.allergens.map((a) => allergenLabel(a, lang)).join(' · ')}
          </div>
          <div className="scenario-meta">
            {t(lang, 'presetExpectedCost')}: {formatKrw(scenarioKrw, lang)} ({formatUsd(scenario.costUsd)})
          </div>
        </div>
      )}

      {note && (
        <p className="muted small" style={{ marginTop: scenario ? 10 : 0 }}>
          {note}
        </p>
      )}

      {guardrail && guardrail.applied && (
        <div
          className={`guardrail-chip guardrail-${guardrail.status}`}
          role="note"
          data-guardrail-status={guardrail.status}
          data-guardrail-reason={guardrail.reason}
        >
          {guardrail.status === 'passed'
            ? `🛡 ${t(lang, 'guardrailPassed')}`
            : guardrail.status === 'blocked'
              ? `⛔ ${t(lang, 'guardrailBlocked')}`
              : `🛡 ${t(lang, 'guardrailUnconfirmed')}`}
          <span className="guardrail-code">{guardrail.reason}</span>
        </div>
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
              {c.ledger_id && (
                <span className="xsmall" style={{ display: 'block', marginTop: 2 }}>
                  {t(lang, 'ledgerBadge')(c.ledger_id)}
                  {c.variable_by_recipe ? (lang === 'ko' ? ' · 레시피마다 달라요' : ' · varies by recipe') : ''}
                </span>
              )}
            </div>
            <span className={`risk-badge risk-${c.risk}`}>{t(lang, 'risk')[c.risk] ?? c.risk}</span>
          </div>

          <div className="xsmall" style={{ margin: '6px 0 2px' }}>
            {t(lang, 'reasonLabel')}
          </div>
          <div className="reasons">
            {(c.reasons ?? []).map((r, k) => (
              <div className="reason" key={k}>
                <span className="ing">{lang === 'ko' ? r.ingredient_ko : r.ingredient_en}</span>
                <span className="arrow">→</span>
                <span className="alg">{allergenLabel(r.allergen, lang)}</span>
                {r.commonness && r.commonness !== 'visible' && (
                  <span className="xsmall" style={{ marginLeft: 6 }}>
                    {r.commonness === 'common'
                      ? lang === 'ko'
                        ? '흔한 조리법'
                        : 'common recipe'
                      : lang === 'ko'
                        ? '레시피마다 다름'
                        : 'varies by recipe'}
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="evidence">{lang === 'ko' ? c.evidence_ko : c.evidence_en}</div>

          {c.cross_contamination_by_allergen && Object.keys(c.cross_contamination_by_allergen).length > 0 && (
            <div className="xsmall" style={{ marginTop: 6 }}>
              {t(lang, 'crossContamTitle')}:{' '}
              {Object.entries(c.cross_contamination_by_allergen)
                .map(([code, v]) => `${allergenLabel(code, lang)} ${v.risk}`)
                .join(' · ')}
            </div>
          )}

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

      <p className="muted xsmall" style={{ marginTop: 14 }}>
        {t(lang, 'trustLine')} · {t(lang, 'ledgerCoverage')}
      </p>

      <CostFootnote
        lang={lang}
        usage={usage}
        costUsd={costUsd}
        modelLabel={modelLabel}
        krwPerUsd={krwPerUsd}
        estimated={Boolean(scenario)}
      />

      <button className="btn btn-ghost" style={{ marginTop: 14 }} onClick={onRescan}>
        {t(lang, 'retry')}
      </button>
    </>
  )
}
