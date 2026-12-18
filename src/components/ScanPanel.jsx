import { useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { isDemoMode } from '../lib/backend.js'

export default function ScanPanel({ lang, profile, onPickPhoto, onDemoPhoto, onTextScan }) {
  const inputRef = useRef(null)
  const [menuText, setMenuText] = useState('')
  const ready = profile.allergens.length > 0

  return (
    <div className="card">
      <p className="muted small" style={{ marginTop: 0 }}>
        {t(lang, 'scanHint')}
      </p>
      <div className="scan-panel">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            onPickPhoto(file)
          }}
        />
        <button className="btn btn-primary" disabled={!ready} onClick={() => inputRef.current?.click()}>
          ◉ {t(lang, 'pickPhoto')}
        </button>

        <div className="text-scan">
          <label className="xsmall" htmlFor="menu-text" style={{ display: 'block', marginBottom: 6 }}>
            {t(lang, 'scanTextLabel')}
          </label>
          <textarea
            id="menu-text"
            rows={3}
            value={menuText}
            onChange={(e) => setMenuText(e.target.value)}
            placeholder={t(lang, 'scanTextPlaceholder')}
          />
          <button
            className="btn btn-ghost"
            disabled={!ready || menuText.trim().length < 2}
            onClick={() => onTextScan?.(menuText)}
          >
            ⌨ {t(lang, 'scanTextButton')}
          </button>
        </div>

        {isDemoMode && (
          <button className="btn btn-ghost" disabled={!ready} onClick={onDemoPhoto}>
            {t(lang, 'demoPhoto')}
          </button>
        )}
        {!ready && (
          <div className="xsmall">
            {lang === 'ko'
              ? '먼저 알레르기 항목을 선택하고 프로필을 저장해 주세요.'
              : 'Select your allergens and save the profile first.'}
          </div>
        )}
      </div>
    </div>
  )
}
