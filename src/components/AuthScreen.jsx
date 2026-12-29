import { useState } from 'react'
import { t } from '../lib/i18n.js'

export default function AuthScreen({ lang, onAuth, onLang }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(mode) {
    setBusy(true)
    setMessage('')
    const err = await onAuth(mode, email, password)
    if (err) setMessage(String(err))
    setBusy(false)
  }

  return (
    <div className="auth-wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            AS
          </div>
          <span className="brand-name">{t(lang, 'brand')}</span>
        </div>
        <div className="lang-toggle">
          <button className={lang === 'ko' ? 'active' : ''} onClick={() => onLang('ko')}>
            KO
          </button>
          <button className={lang === 'en' ? 'active' : ''} onClick={() => onLang('en')}>
            EN
          </button>
        </div>
      </div>

      <h1 className="auth-title">{t(lang, 'authTitle')}</h1>
      <p className="muted small" style={{ marginTop: -8 }}>
        {t(lang, 'authSub')}
      </p>

      <div className="field">
        <label htmlFor="email">{t(lang, 'email')}</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="password">{t(lang, 'password')}</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      {message && <p className="error-text">{message}</p>}

      <button className="btn btn-primary" disabled={busy} onClick={() => submit('signin')}>
        {t(lang, 'signIn')}
      </button>
      <button className="btn btn-ghost" disabled={busy} onClick={() => submit('signup')}>
        {t(lang, 'signUp')}
      </button>
    </div>
  )
}
