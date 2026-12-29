import { t } from '../lib/i18n.js'

// "Checked with staff" journal. Each entry is a staff-confirmed check logged on
// that visit — the verdict is `staff-confirmed` (never "safe") and is valid for
// that visit only. Entries with any other verdict are labelled "needs confirmation".
export default function CheckedJournal({ lang, journal }) {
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
                  {j.dish_name} · {j.verdict === 'staff-confirmed' ? t(lang, 'journalVerdictSafe') : t(lang, 'journalVerdictAsk')}
                </div>
              </div>
              <div className="when">{j.eaten_on ?? ''}</div>
            </div>
          ))}
          <p className="muted xsmall" style={{ marginTop: 10 }}>
            {t(lang, 'freshnessFresh')}
          </p>
        </div>
      )}
    </div>
  )
}
