// Staff answers are scoped to THIS dish, THIS session, TODAY and THIS staff member.
// They are never promoted into shared data and never reused on a later visit:
//   - a new tab / new session gets a new session id -> old answers are stale
//   - an answer expires after 12 hours (or at latest the next calendar day)
//   - `loadStaffAnswer` returns { stale: true, ... } for expired/foreign answers so
//     the card can show the freshness note without applying the old answer.

const STORE_KEY = 'asksauce.staffAnswers.v2'
const SESSION_KEY = 'asksauce.sessionId.v2'
const TTL_MS = 12 * 60 * 60 * 1000

let memory = { sessionId: null, answers: {} }

function hasStorage() {
  try {
    return typeof sessionStorage !== 'undefined' && typeof localStorage !== 'undefined'
  } catch {
    return false
  }
}

export function getSessionId() {
  if (!hasStorage()) {
    if (!memory.sessionId) memory.sessionId = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    return memory.sessionId
  }
  try {
    let id = sessionStorage.getItem(SESSION_KEY)
    if (!id) {
      id = `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      sessionStorage.setItem(SESSION_KEY, id)
    }
    return id
  } catch {
    return 's-fallback'
  }
}

function readAll() {
  if (!hasStorage()) return memory.answers
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

function writeAll(all) {
  if (!hasStorage()) {
    memory.answers = all
    return
  }
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(all))
  } catch {
    /* storage full / private mode — the answer simply is not remembered */
  }
}

const entryKey = (dishId, focusKey) => `${dishId}::${focusKey || 'default'}`

/** Save an answer for this dish + this session only. */
export function saveStaffAnswer({ dishId, focusKey, answer, now = Date.now() }) {
  const all = readAll()
  const sessionId = getSessionId()
  const expiresAt = Math.min(now + TTL_MS, endOfDay(now) + 24 * 60 * 60 * 1000) // never beyond the next day
  all[entryKey(dishId, focusKey)] = { dishId, focusKey: focusKey || 'default', answer, at: now, expiresAt, sessionId }
  writeAll(all)
  return all[entryKey(dishId, focusKey)]
}

function endOfDay(now) {
  const d = new Date(now)
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

/**
 * Look up a previously stored answer.
 * Fresh only when it is from this session AND not expired. Otherwise `stale: true`
 * is returned (and the caller must NOT apply it — only show the freshness note).
 */
export function loadStaffAnswer({ dishId, focusKey, now = Date.now() }) {
  const all = readAll()
  const e = all[entryKey(dishId, focusKey)]
  if (!e) return null
  const fresh = e.sessionId === getSessionId() && now < e.expiresAt
  return { ...e, fresh, stale: !fresh }
}

export function clearStaffAnswers() {
  writeAll({})
}

/** Test helper: pure freshness evaluation without touching storage. */
export function isAnswerFresh(entry, { sessionId, now = Date.now() } = {}) {
  return Boolean(entry && entry.sessionId === sessionId && now < entry.expiresAt)
}
