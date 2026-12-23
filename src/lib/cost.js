// AllergyLens — cost math shared by the CostFootnote and the scenario presets.
// Pure functions (no DOM, no React) so they can be unit-tested in Node.

export const DEFAULT_KRW_PER_USD = 1400
export const MONTHLY_SCAN_BASIS = 1000

/** Per-scan and monthly (default 1,000 scans) cost summary from real token usage. */
export function summarizeCost({ usage, costUsd = 0, krwPerUsd = DEFAULT_KRW_PER_USD, monthlyScans = MONTHLY_SCAN_BASIS } = {}) {
  const inputTokens = Number(usage?.inputTokens) || 0
  const outputTokens = Number(usage?.outputTokens) || 0
  const usd = Number(costUsd) || 0
  const rate = Number(krwPerUsd) || DEFAULT_KRW_PER_USD
  const scans = Number(monthlyScans) || MONTHLY_SCAN_BASIS
  const krw = usd * rate
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    usd,
    krw,
    rate,
    monthlyScans: scans,
    monthlyUsd: usd * scans,
    monthlyKrw: krw * scans,
  }
}

/** USD label: $0.00 · $0.0018 · $0.4725 · $1.76 */
export function formatUsd(usd) {
  const n = Number(usd) || 0
  if (n === 0) return '$0.00'
  if (n >= 1) return `$${(Math.round(n * 100) / 100).toFixed(2)}`
  const trimmed = n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
  return `$${trimmed}`
}

/** KRW label: ₩0 · ₩2.5 · ₩2,457 */
export function formatKrw(krw, lang = 'ko') {
  const n = Number(krw) || 0
  if (n === 0) return '₩0'
  if (n >= 100) return `₩${Math.round(n).toLocaleString(lang === 'en' ? 'en-US' : 'ko-KR')}`
  return `₩${n.toFixed(1)}`
}
