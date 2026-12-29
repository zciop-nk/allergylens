import { useEffect, useState } from 'react'
import { t } from '../lib/i18n.js'

// Kitchen Answer Card (T-2 result) — ONE card the guest and the kitchen read
// together after the 3-button staff answer:
//
//   dish · question asked · staff answer · result · locks · copy / share
//
// Every card is `unconfirmed` and never reusable (today + this staff member
// only). A contradiction (staff said "no", a common recipe always has it) turns
// the result red and adds the "cannot record / reuse" lock.
export default function KitchenAnswerCard({ lang, card, children }) {
  const [copied, setCopied] = useState(false)
  const [canShare, setCanShare] = useState(false)

  useEffect(() => {
    setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function')
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(card.shareText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard unavailable — the card text is still on screen */
    }
  }

  async function share() {
    try {
      await navigator.share({ title: t(lang, 'kitchenCardTitle'), text: card.shareText })
    } catch {
      /* user dismissed the share sheet */
    }
  }

  const isRed = card.tone === 'red'
  const badge = card.contradiction ? '⛔ ' : card.status === 'CONTAINS' ? '🚫 ' : ''

  return (
    <section
      className={`kitchen-card tone-${card.tone}`}
      data-status={card.status}
      data-confirmation={card.confirmation}
      data-reusable={String(card.reusable)}
      aria-label={t(lang, 'kitchenCardTitle')}
      aria-live="polite"
    >
      <header className="kitchen-card-head">
        <span className="kitchen-card-kicker">{t(lang, 'kitchenCardKicker')}</span>
        <span className="kitchen-lock-pill">🔒 {t(lang, 'kitchenStatusLocked')}</span>
      </header>

      <div className="kitchen-card-dish">
        {card.dishLabel}
        {card.dishLabelAlt && (
          <span className="en">
            {card.dishLabelAlt}
            {card.ledgerId ? ` · ${t(lang, 'ledgerBadge')(card.ledgerId)}` : ''}
          </span>
        )}
      </div>

      <dl className="kitchen-card-rows">
        <div className="row">
          <dt>{t(lang, 'kitchenAskedLabel')}</dt>
          <dd className="q">{card.question}</dd>
        </div>
        <div className="row">
          <dt>{t(lang, 'kitchenAnswerLabel')}</dt>
          <dd className="a">{card.answerLabel}</dd>
        </div>
      </dl>

      <div
        className={`kitchen-result ${isRed ? 'contradiction-badge' : ''}`}
        role={card.contradiction ? 'alert' : 'status'}
      >
        <div className="headline">
          {badge}
          {card.title}
        </div>
        {card.body && <div className="body">{card.body}</div>}
        {card.detail && <div className="detail">{card.detail}</div>}
      </div>

      <ul className="kitchen-locks">
        {card.locks.map((lock) => (
          <li key={lock.code} data-lock={lock.code}>
            <span aria-hidden="true">{lock.icon}</span> {lock.text}
          </li>
        ))}
      </ul>

      <div className="kitchen-share">
        <button type="button" className="kitchen-share-btn" onClick={copy} aria-label={t(lang, 'kitchenCopy')}>
          {copied ? t(lang, 'kitchenCopied') : `📋 ${t(lang, 'kitchenCopy')}`}
        </button>
        {canShare && (
          <button type="button" className="kitchen-share-btn" onClick={share}>
            ↗ {t(lang, 'kitchenShare')}
          </button>
        )}
      </div>

      {children}
    </section>
  )
}
