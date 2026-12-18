import { t } from '../lib/i18n.js'

export default function CostFootnote({ lang, usage, costUsd, modelLabel, krwPerUsd }) {
  const krw = costUsd * (krwPerUsd || 1400)
  const krwText = krw >= 100 ? Math.round(krw).toLocaleString() : krw.toFixed(1)
  const tokens = usage ?? { inputTokens: 0, outputTokens: 0 }

  return (
    <div className="cost-line">
      <span aria-hidden="true">ⓘ</span>
      <span>
        <strong>
          {t(lang, 'costPrefix')}: ≈ ₩{krwText}
        </strong>{' '}
        · {modelLabel} · {t(lang, 'costDetail')(tokens.inputTokens, tokens.outputTokens)} — {t(lang, 'costNote')}
      </span>
    </div>
  )
}
