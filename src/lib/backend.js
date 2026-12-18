// AllergyLens — thin wrapper around the Amplify Gen 3 backend client + Data API.
// In demo mode (no AMPLIFY_BACKEND_URL at build time) everything runs on
// localStorage and src/lib/mock.js so the flow can be demoed without AWS.
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { DEMO_PROFILE, MOCK_RESULT, MOCK_USAGE, MOCK_COST_USD, MOCK_MODEL_LABEL } from './mock.js'

const BACKEND_URL = typeof __BACKEND_URL__ !== 'undefined' ? __BACKEND_URL__ : ''
const BACKEND_KEY = typeof __BACKEND_KEY__ !== 'undefined' ? __BACKEND_KEY__ : ''

export const isDemoMode = !BACKEND_URL

// 'amplify' when the Amplify Gen 3 backend URL is configured at build time,
// otherwise local/mock mode. `checkHealth()` upgrades 'mock' -> 'local' when the
// local Node server (npm run server) answers.
let runtimeMode = isDemoMode ? 'mock' : 'amplify'
export function getRuntimeMode() {
  return runtimeMode
}

export async function checkHealth() {
  if (!isDemoMode) return { ok: true, mode: 'amplify' }
  try {
    const res = await fetch('/api/health')
    if (!res.ok) return null
    const json = await res.json()
    if (json?.ok) {
      runtimeMode = 'local'
      return json
    }
  } catch {
    /* no local server — stay in mock demo mode */
  }
  return null
}

let _client
function db() {
  if (!_client) _client = createClient(BACKEND_URL, BACKEND_KEY)
  return _client
}

// ---------------------------------------------------------------------------
// demo storage
// ---------------------------------------------------------------------------
const DEMO_KEY = 'allergylens.demo.v1'
function readDemo() {
  try {
    const raw = localStorage.getItem(DEMO_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    /* ignore */
  }
  return { profile: DEMO_PROFILE, journal: [] }
}
function writeDemo(next) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// auth
// ---------------------------------------------------------------------------
export async function getSession() {
  if (isDemoMode) return { session: { user: { email: 'demo@allergylens.app' } } }
  const { data, error } = await db().auth.getSession()
  if (error) return { session: null }
  return data ?? { session: null }
}

export async function signIn(email, password) {
  if (isDemoMode) return { error: null }
  const { error } = await db().auth.signIn.email({ email, password })
  return { error }
}

export async function signUp(email, password) {
  if (isDemoMode) return { error: null }
  const { error } = await db().auth.signUp.email({ email, password })
  return { error }
}

export async function signOut() {
  if (isDemoMode) return
  await db().auth.signOut()
}

// ---------------------------------------------------------------------------
// allergy profile (table: allergy_profiles — RLS owner-only)
// ---------------------------------------------------------------------------
export async function loadProfile() {
  if (isDemoMode) return readDemo().profile
  const { data } = await db()
    .from('allergy_profiles')
    .select('id, allergens, severity, display_name')
    .eq('is_active', true)
    .maybeSingle()
  if (!data) return { allergens: [], severity: 'moderate', id: null }
  return { id: data.id, allergens: data.allergens ?? [], severity: data.severity ?? 'moderate' }
}

export async function saveProfile(profile) {
  if (isDemoMode) {
    const next = readDemo()
    next.profile = { allergens: profile.allergens, severity: profile.severity }
    writeDemo(next)
    return { error: null }
  }
  const existing = await loadProfile()
  if (existing.id) {
    const { error } = await db()
      .from('allergy_profiles')
      .update({
        allergens: profile.allergens,
        severity: profile.severity,
        display_name: profile.display_name ?? null,
      })
      .eq('id', existing.id)
    return { error }
  }
  const { error } = await db()
    .from('allergy_profiles')
    .insert({
      allergens: profile.allergens,
      severity: profile.severity,
      display_name: profile.display_name ?? null,
    })
  return { error }
}

// ---------------------------------------------------------------------------
// safe-places journal (table: safe_places — RLS owner-only)
// ---------------------------------------------------------------------------
export async function loadJournal() {
  if (isDemoMode) return readDemo().journal
  const { data } = await db()
    .from('safe_places')
    .select('id, restaurant_name, dish_name, verdict, note, eaten_on')
    .order('eaten_on', { ascending: false })
    .limit(30)
  return data ?? []
}

export async function addJournal(entry) {
  if (isDemoMode) {
    const next = readDemo()
    next.journal = [{ id: Date.now(), ...entry }, ...next.journal]
    writeDemo(next)
    return { error: null }
  }
  const { error } = await db().from('safe_places').insert({
    restaurant_name: entry.restaurant_name,
    dish_name: entry.dish_name,
    verdict: entry.verdict,
    note: entry.note ?? null,
  })
  return { error }
}

// ---------------------------------------------------------------------------
// scan events (table: scan_events) — real token usage + cost per scan
// ---------------------------------------------------------------------------
export async function logScan({ modelLabel, usage, costUsd, candidateCount }) {
  if (isDemoMode) return
  await db().from('scan_events').insert({
    model: modelLabel ?? 'unknown',
    input_tokens: usage?.inputTokens ?? 0,
    output_tokens: usage?.outputTokens ?? 0,
    cost_usd: costUsd ?? 0,
    candidate_count: candidateCount ?? 0,
  })
}

// ---------------------------------------------------------------------------
// /api/scan — Amplify Gen 3 server route (Bedrock / OpenAI / local engine)
// ---------------------------------------------------------------------------
async function postScan({ imageBase64, imageMime, lang, profile, menuText }) {
  const payload = {
    lang,
    profile: { allergens: profile.allergens, severity: profile.severity },
  }
  if (imageBase64) {
    payload.imageBase64 = imageBase64
    payload.imageMime = imageMime
  }
  if (menuText && menuText.trim()) payload.menuText = menuText

  let res
  try {
    res = await fetch('/api/scan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch {
    const err = new Error('network')
    err.code = 'network'
    throw err
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    // A dev proxy returns a plain 500/502/504 without our JSON error body when
    // the local server is down — treat that as offline so the mock can answer.
    if (!json.error && res.status >= 500) {
      const err = new Error('network')
      err.code = 'network'
      throw err
    }
    const err = new Error(json.error || 'scan_failed')
    err.code = json.error || 'scan_failed'
    throw err
  }
  return json
}

export async function requestScan({ imageBase64, imageMime, lang, profile, menuText }) {
  if (!isDemoMode) return postScan({ imageBase64, imageMime, lang, profile, menuText })

  // Demo build without the Amplify backend: use the local Node server when it
  // is running (it works with or without AI keys), otherwise fall back to the
  // bundled sample result so the UI is always demoable.
  try {
    return await postScan({ imageBase64, imageMime, lang, profile, menuText })
  } catch (e) {
    if (e.code !== 'network') throw e
    await wait(900)
    return {
      result: MOCK_RESULT,
      usage: MOCK_USAGE,
      costUsd: MOCK_COST_USD,
      modelLabel: MOCK_MODEL_LABEL,
      krwPerUsd: 1400,
      mode: 'mock',
    }
  }
}

// ---------------------------------------------------------------------------
// image helpers — compress in the browser before sending (target ≤ ~1.5 MB)
// ---------------------------------------------------------------------------
export async function prepareImage(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('read_failed'))
    reader.readAsDataURL(file)
  })
  const img = await new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = () => reject(new Error('image_failed'))
    i.src = dataUrl
  })
  const MAX_EDGE = 1600
  const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  const out = canvas.toDataURL('image/jpeg', 0.82)
  return { imageBase64: out, imageMime: 'image/jpeg', previewUrl: out }
}
