import { t } from '../lib/i18n.js'

export default function SafeJournal({ lang, journal }) {
  return (
    <div className="card">
      <h2 className="section-title" style={{ marginTop: 0 }}>
        {t(lang, 'journalTitle')}
      </h2>
      {journal.length === 0 ? (
        <p className="muted small">{t(lang, 'journalEmpty')}</p>
      ) : (
        <div>
          {journal.map((j) => (
            <div className="journal-item" key={j.id}>
              <div>
                <div className="where">{j.restaurant_name}</div>
                <div className="what">
                  {j.dish_name} · {j.verdict === 'safe' ? t(lang, 'journalVerdictSafe') : t(lang, 'journalVerdictAsk')}
                </div>
              </div>
              <div className="when">{j.eaten_on ?? ''}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
