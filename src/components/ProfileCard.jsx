import { useState } from 'react'
import { ALLERGEN_OPTIONS, t } from '../lib/i18n.js'

export default function ProfileCard({ lang, profile, onSave, initialOpen = false }) {
  const [allergens, setAllergens] = useState(profile.allergens)
  const [severity, setSeverity] = useState(profile.severity)
  const [open, setOpen] = useState(initialOpen)
  const [saved, setSaved] = useState(false)

  const toggle = (id) => {
    setSaved(false)
    setAllergens((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }

  async function handleSave() {
    const ok = await onSave({ allergens, severity })
    if (ok) {
      setSaved(true)
      setTimeout(() => setSaved(false), 1800)
    }
  }

  const summary = allergens.length === 0 ? (lang === 'ko' ? '아직 선택 없음' : 'None selected') : allergens.join(' · ')

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <div style={{ fontWeight: 800 }}>{t(lang, 'profileTitle')}</div>
          <div className="xsmall">{summary}</div>
        </div>
        <button className="btn btn-ghost" style={{ width: 'auto', minHeight: 40, padding: '8px 14px' }} onClick={() => setOpen((o) => !o)}>
          {open ? '−' : '✎'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: 14 }}>
          <div className="xsmall" style={{ marginBottom: 8 }}>
            {t(lang, 'profileHint')}
          </div>
          <div className="chips">
            {ALLERGEN_OPTIONS.map((o) => (
              <button key={o.id} className={`chip ${allergens.includes(o.id) ? 'active' : ''}`} onClick={() => toggle(o.id)}>
                {o[lang]}
                <span className="en">{lang === 'ko' ? o.en : o.ko}</span>
              </button>
            ))}
          </div>

          <div className="xsmall" style={{ margin: '14px 0 6px' }}>
            {t(lang, 'severityLabel')}
          </div>
          <div className="severity-row">
            {['mild', 'moderate', 'severe'].map((s) => (
              <button
                key={s}
                className={severity === s ? 'active' : ''}
                onClick={() => {
                  setSeverity(s)
                  setSaved(false)
                }}
              >
                {t(lang, 'severity')[s]}
              </button>
            ))}
          </div>

          <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={handleSave} disabled={allergens.length === 0}>
            {saved ? t(lang, 'saved') : t(lang, 'saveProfile')}
          </button>
        </div>
      )}
    </div>
  )
}
