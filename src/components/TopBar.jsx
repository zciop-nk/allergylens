import { t } from '../lib/i18n.js'
import { isDemoMode } from '../lib/backend.js'

export default function TopBar({ lang, setLang, onSignOut, runtimeMode = isDemoMode ? 'mock' : 'amplify' }) {
  const sub =
    runtimeMode === 'amplify'
      ? t(lang, 'tagline')
      : runtimeMode === 'local'
        ? t(lang, 'localNote')
        : t(lang, 'demoNote')

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          AS
        </div>
        <div>
          <span className="brand-name">{t(lang, 'brand')}</span>
          <span className="brand-sub">{sub}</span>
        </div>
      </div>
      <div className="topbar-actions">
        <div className="lang-toggle" role="group" aria-label="Language">
          <button className={lang === 'ko' ? 'active' : ''} onClick={() => setLang('ko')}>
            KO
          </button>
          <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
            EN
          </button>
        </div>
        <button className="link-btn" onClick={onSignOut}>
          {t(lang, 'signOut')}
        </button>
      </div>
    </header>
  )
}
