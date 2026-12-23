import { t } from '../lib/i18n.js'
import { MONTHLY_SCAN_BASIS, formatKrw, formatUsd, summarizeCost } from '../lib/cost.js'

// The cost footnote: what this scan used (tokens, USD, KRW) and what the
// same scan would cost at 1,000 scans a month — the number the article quotes.
// `estimated` switches the note for scenario presets whose cost is an expected
// list-price figure rather than a measured response.
export default function CostFootnote({
  lang,
  usage,
  costUsd,
  modelLabel,
  krwPerUsd,
  monthlyScans = MONTHLY_SCAN_BASIS,
  estimated = false,
}) {
  const c = summarizeCost({ usage, costUsd, krwPerUsd, monthlyScans })
  const n = c.monthlyScans.toLocaleString(lang === 'en' ? 'en-US' : 'ko-KR')

  return (
    <div className="cost-line" role="note">
      <span className="cost-icon" aria-hidden="true">
        ⓘ
      </span>
      <div className="cost-body">
        <div className="cost-main">
          <strong>
            {t(lang, 'costPrefix')}: ≈ {formatKrw(c.krw, lang)} <span className="cost-usd">({formatUsd(c.usd)})</span>
          </strong>
          <span className="cost-tokens">
            {' '}
            · {modelLabel} · {t(lang, 'costDetail')(c.inputTokens, c.outputTokens)}
          </span>
        </div>
        <div className="cost-monthly">
          {t(lang, 'costMonthly')(n, formatUsd(c.monthlyUsd), formatKrw(c.monthlyKrw, lang))}
        </div>
        <div className="cost-note">{t(lang, estimated ? 'costNoteExpected' : 'costNote')}</div>
      </div>
    </div>
  )
}
