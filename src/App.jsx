import { useEffect, useState } from 'react'
import * as api from './lib/backend.js'
import { t } from './lib/i18n.js'
import { DEMO_MENU_TEXT } from './lib/mock.js'
import TopBar from './components/TopBar.jsx'
import AuthScreen from './components/AuthScreen.jsx'
import ProfileCard from './components/ProfileCard.jsx'
import ScanPanel from './components/ScanPanel.jsx'
import ResultView from './components/ResultView.jsx'
import StaffQuestionCard from './components/StaffQuestionCard.jsx'
import CheckedJournal from './components/CheckedJournal.jsx'

export default function App() {
  const [lang, setLang] = useState('ko')
  const [session, setSession] = useState(undefined) // undefined = loading, null = signed out
  const [tab, setTab] = useState('scan')

  const [profile, setProfile] = useState({ allergens: [], severity: 'moderate' })
  const [profileLoaded, setProfileLoaded] = useState(false)
  const [journal, setJournal] = useState([])

  const [scanState, setScanState] = useState('idle') // idle | scanning | done | error
  const [scanData, setScanData] = useState(null)
  const [activePreset, setActivePreset] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [errorCode, setErrorCode] = useState(null)
  const [activeCandidate, setActiveCandidate] = useState(null)
  const [runtimeMode, setRuntimeMode] = useState(api.isDemoMode ? 'mock' : 'amplify')

  useEffect(() => {
    if (api.isDemoMode) {
      api.checkHealth().then((h) => {
        if (h?.ok) setRuntimeMode('local')
      })
    }
    api
      .getSession()
      .then(({ session }) => {
        setSession(session ?? null)
        if (session) return loadUserData()
      })
      .catch(() => setSession(null))
  }, [])

  async function loadUserData() {
    const [p, j] = await Promise.all([api.loadProfile(), api.loadJournal()])
    setProfile({ allergens: p.allergens ?? [], severity: p.severity ?? 'moderate' })
    setProfileLoaded(true)
    setJournal(j)
  }

  async function handleAuth(mode, email, password) {
    const { error } = mode === 'signup' ? await api.signUp(email, password) : await api.signIn(email, password)
    if (error) return error.code || t(lang, 'authError')
    const { session } = await api.getSession()
    if (session) {
      setSession(session)
      await loadUserData()
    }
    return null
  }

  async function handleSignOut() {
    await api.signOut()
    setSession(null)
    setScanState('idle')
    setScanData(null)
    setActiveCandidate(null)
  }

  async function handleSaveProfile(next) {
    const { error } = await api.saveProfile(next)
    if (!error) setProfile(next)
    return !error
  }

  async function runScan({ imageBase64, imageMime, menuText }) {
    setScanState('scanning')
    setErrorCode(null)
    setActiveCandidate(null)
    setActivePreset(null)
    try {
      const data = await api.requestScan({ imageBase64, imageMime, lang, profile, menuText })
      setScanData(data)
      setScanState('done')
      api
        .logScan({
          modelLabel: data.modelLabel,
          usage: data.usage,
          costUsd: data.costUsd,
          candidateCount: data.result?.candidates?.length ?? 0,
        })
        .catch(() => {})
    } catch (e) {
      setErrorCode(e.code || 'scan_failed')
      setScanState('error')
    }
  }

  async function handlePickPhoto(file) {
    if (!file) return
    try {
      const { imageBase64, imageMime, previewUrl } = await api.prepareImage(file)
      setPreviewUrl(previewUrl)
      await runScan({ imageBase64, imageMime })
    } catch {
      setErrorCode('image_failed')
      setScanState('error')
    }
  }

  async function handleTextScan(menuText) {
    setPreviewUrl(null)
    await runScan({ menuText })
  }

  async function handleDemoPhoto() {
    setPreviewUrl(null)
    await runScan({ menuText: DEMO_MENU_TEXT })
  }

  // One-tap scenario preset: a complete result in the same shape the model
  // returns, with its own allergen profile and expected Nova 2 Lite cost.
  async function handlePreset(preset) {
    setPreviewUrl(null)
    setErrorCode(null)
    setActiveCandidate(null)
    setActivePreset(preset)
    setScanState('scanning')
    await new Promise((r) => setTimeout(r, 350))
    const data = {
      result: preset.result,
      usage: preset.usage,
      costUsd: preset.costUsd,
      modelLabel: preset.modelLabel,
      krwPerUsd: preset.krwPerUsd,
      mode: 'preset',
    }
    setScanData(data)
    setScanState('done')
    api
      .logScan({
        modelLabel: data.modelLabel,
        usage: data.usage,
        costUsd: data.costUsd,
        candidateCount: data.result?.candidates?.length ?? 0,
      })
      .catch(() => {})
  }

  function handleRescan() {
    setScanState('idle')
    setScanData(null)
    setPreviewUrl(null)
    setActiveCandidate(null)
    setActivePreset(null)
  }

  async function handleSaveStaffCheck(entry) {
    const { error } = await api.addJournal(entry)
    if (error) return false
    const j = await api.loadJournal()
    setJournal(j)
    return true
  }

  if (session === undefined) {
    return (
      <div className="app-shell">
        <div className="auth-wrap">
          <div className="scanning-note">
            <span className="spinner" /> {t(lang, 'authTitle')}
          </div>
        </div>
      </div>
    )
  }

  if (session === null) {
    return (
      <div className="app-shell">
        <AuthScreen lang={lang} onAuth={handleAuth} onLang={setLang} />
      </div>
    )
  }

  const candidate = activeCandidate !== null ? scanData?.result?.candidates?.[activeCandidate] : null

  return (
    <div className="app-shell">
      <TopBar lang={lang} setLang={setLang} onSignOut={handleSignOut} runtimeMode={runtimeMode} />

      <main className="screen">
        {tab === 'scan' && (
          <>
            {scanState === 'idle' && (
              <>
                <div className="disclaimer">
                  <span>ⓘ</span>
                  <div>
                    <strong>{t(lang, 'disclaimerStrong')}</strong> {t(lang, 'disclaimerBody')}
                  </div>
                </div>

                <h2 className="section-title">{t(lang, 'profileTitle')}</h2>
                <ProfileCard
                  key={profileLoaded ? 'loaded' : 'loading'}
                  lang={lang}
                  profile={profile}
                  initialOpen={!profileLoaded || profile.allergens.length === 0}
                  onSave={handleSaveProfile}
                />

                <h2 className="section-title">{t(lang, 'scanTitle')}</h2>
                <ScanPanel
                  lang={lang}
                  profile={profile}
                  onPickPhoto={handlePickPhoto}
                  onDemoPhoto={handleDemoPhoto}
                  onTextScan={handleTextScan}
                  onPreset={handlePreset}
                />
              </>
            )}

            {scanState === 'scanning' && (
              <div className="card">
                {previewUrl && (
                  <div className="photo-frame">
                    <img src={previewUrl} alt="" />
                  </div>
                )}
                <div className="scanning-note">
                  <span className="spinner" />
                  <div>
                    {t(lang, 'scanning')}
                    <div className="xsmall">{t(lang, 'scanningSub')}</div>
                  </div>
                </div>
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            )}

            {scanState === 'error' && (
              <div className="card">
                <h3 style={{ marginTop: 0 }}>{errorCode === 'image_too_large' ? t(lang, 'scanTitle') : t(lang, 'resultTitle')}</h3>
                <p className="muted small">{errorMessage(errorCode, lang)}</p>
                <button className="btn btn-ghost" onClick={handleRescan}>
                  {t(lang, 'retry')}
                </button>
              </div>
            )}

            {scanState === 'done' && scanData && (
              <>
                {previewUrl && (
                  <div className="photo-frame">
                    <img src={previewUrl} alt="" />
                    <span className="badge-corner">{t(lang, 'confidence')[scanData.result.menu_confidence] ?? ''}</span>
                  </div>
                )}
                <ResultView
                  lang={lang}
                  result={scanData.result}
                  usage={scanData.usage}
                  costUsd={scanData.costUsd}
                  modelLabel={scanData.modelLabel}
                  krwPerUsd={scanData.krwPerUsd}
                  scenario={activePreset}
                  guardrail={scanData.guardrail}
                  onAskStaff={setActiveCandidate}
                  onRescan={handleRescan}
                />
              </>
            )}
          </>
        )}

        {tab === 'journal' && <CheckedJournal lang={lang} journal={journal} />}
      </main>

      <nav className="bottom-nav">
        <button className={tab === 'scan' ? 'active' : ''} onClick={() => setTab('scan')}>
          <span className="ico">◎</span>
          {t(lang, 'tabScan')}
        </button>
        <button className={tab === 'journal' ? 'active' : ''} onClick={() => setTab('journal')}>
          <span className="ico">✎</span>
          {t(lang, 'tabJournal')} {journal.length > 0 ? `· ${journal.length}` : ''}
        </button>
      </nav>

      {candidate && (
        <StaffQuestionCard
          lang={lang}
          candidate={candidate}
          alternatives={scanData?.result?.alternatives ?? []}
          profileAllergens={profile.allergens}
          onClose={() => setActiveCandidate(null)}
          onSaveSafe={handleSaveStaffCheck}
        />
      )}
    </div>
  )
}

function errorMessage(code, lang) {
  const ko = {
    image_too_large: '사진이 너무 커요. 더 작은 사진으로 다시 시도해 주세요.',
    unreadable_result: '메뉴를 읽지 못했어요. 조명이 밝은 곳에서 다시 찍어 주세요.',
    model_error: '모델이 응답하지 않아요. 잠시 후 다시 시도해 주세요. (사진은 저장되지 않습니다)',
    empty_profile: '먼저 내 알레르기 프로필을 선택해 주세요.',
    missing_input: '사진을 찍거나 메뉴 이름을 입력해 주세요.',
    daily_cap_reached: '오늘 스캔 한도를 넘었어요. 내일 다시 시도해 주세요.',
    image_failed: '사진을 열지 못했어요. 다른 사진으로 시도해 주세요.',
    scan_failed: '스캔에 실패했어요. 다시 시도해 주세요.',
  }
  const en = {
    image_too_large: 'That photo is too large. Try a smaller one.',
    unreadable_result: 'Could not read this menu. Try again in better light.',
    model_error: 'The model did not answer. Try again shortly. (Your photo is not stored.)',
    empty_profile: 'Pick at least one allergen in your profile first.',
    missing_input: 'Take a photo or type the dish names first.',
    daily_cap_reached: 'Daily scan limit reached. Try again tomorrow.',
    image_failed: 'Could not open that photo. Try another one.',
    scan_failed: 'Scan failed. Please try again.',
  }
  return (lang === 'ko' ? ko : en)[code] ?? (lang === 'ko' ? ko.scan_failed : en.scan_failed)
}
