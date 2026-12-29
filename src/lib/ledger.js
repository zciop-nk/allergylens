// AskSauce ledger — the 60-dish hidden allergen chain map (data v2.0.0, 2026-12-29).
//
// T-1: this is the data the app actually renders. It is NOT a safety verdict:
// every record says "common-recipe possibility, not this restaurant's recipe".
// The ledger is deterministic (no model call): the model only maps a menu photo
// to one of these dish ids; the facts below come from the record.
import DATA from '../data/asksauce-korean-hidden-allergens-60-v2.json' with { type: 'json' }
import { nextDecidingQuestion } from './decision.js'

export const LEDGER = DATA
export const LEDGER_META = DATA.meta
export const TAXONOMY = DATA.allergen_taxonomy
export const DISHES = DATA.dishes
export const DISH_BY_ID = Object.fromEntries(DISHES.map((d) => [d.id, d]))
export const LEDGER_VERSION = DATA.meta.version
export const ALL_CODES = TAXONOMY.map((t) => t.code)

const TAX = Object.fromEntries(TAXONOMY.map((t) => [t.code, t]))

export const ledgerLabel = (code, lang = 'ko') => {
  const t = TAX[code]
  if (!t) return code
  return lang === 'en' ? t.en.split(' (')[0] : t.ko.split(' (')[0].split('(')[0]
}

export const ledgerCoverage = () => {
  const c = LEDGER_META.coverage || {}
  return {
    official: { covered: c.official_19_covered ?? 0, total: c.official_19_total ?? 19, missing: c.official_19_missing ?? [] },
    added2028: { covered: c.added_2028_covered ?? 0, total: c.added_2028_total ?? 4, missing: c.added_2028_missing ?? [] },
    dishes: DISHES.length,
    version: LEDGER_VERSION,
  }
}

const norm = (s) => String(s || '').toLowerCase().replace(/[\s\-_·,.()'’/]/g, '')

const KEY_TO_DISH = new Map()
for (const d of DISHES) {
  const en = d.dish_en.split(' (')[0]
  const names = [d.dish_ko, d.dish_en, en, en.split(/[-–]/)[0]]
  for (const n of names) {
    const k = norm(n)
    if (k && !KEY_TO_DISH.has(k)) KEY_TO_DISH.set(k, d)
  }
}

export function cleanMenuLine(line) {
  return String(line || '')
    .replace(/[0-9,.]+ ?(원|won|krw)? ?$/i, '')
    .replace(/^[\s\-•·*]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Find the ledger record for a menu line (Korean name, English name or romanised name). */
export function matchDish(rawLine) {
  const line = cleanMenuLine(rawLine)
  if (!line) return null
  const k = norm(line)
  if (KEY_TO_DISH.has(k)) return KEY_TO_DISH.get(k)
  for (const [key, dish] of KEY_TO_DISH) {
    if (key.length < 3) continue
    if (k.includes(key)) return dish
    // a longer typed line may contain a shorter dish name — require ≥4 chars to avoid false hits like '찌개'
    if (k.length >= 4 && key.includes(k)) return dish
  }
  return null
}

export function dishCodes(dish) {
  return [...new Set([...(dish.visible_allergens || []), ...(dish.hidden_allergens || [])])]
}

export function dishSourcesFor(dish, allergens = []) {
  const set = new Set(allergens)
  return (dish.hidden_source_ingredient || []).filter((s) => s.allergens.some((a) => set.has(a)))
}

/** Risk of a dish for this profile, derived from where the allergen sits in the chain. */
export function riskForDish(dish, allergens = []) {
  const set = new Set(allergens)
  const vis = (dish.visible_allergens || []).some((a) => set.has(a))
  if (vis) return 'high'
  const sources = dishSourcesFor(dish, allergens)
  if (sources.some((s) => s.commonness === 'common')) return 'medium'
  return 'low'
}

/** Build a result candidate (same shape as the model result) from one ledger record. */
export function buildLedgerCandidate(dish, allergens = [], lang = 'ko', rawLabel = '') {
  const set = new Set(allergens)
  const hits = dishCodes(dish).filter((c) => set.has(c))
  if (hits.length === 0) return null

  const reasons = []
  for (const a of dish.visible_allergens || []) {
    if (!set.has(a)) continue
    reasons.push({
      ingredient_ko: dish.dish_ko,
      ingredient_en: dish.dish_en.split(' (')[0],
      allergen: a,
      commonness: 'visible',
      source_ko: dish.dish_ko,
    })
  }
  const sources = dishSourcesFor(dish, hits)
  for (const s of sources) {
    for (const a of s.allergens) {
      if (!set.has(a)) continue
      reasons.push({
        ingredient_ko: s.source_ko,
        ingredient_en: s.source_en,
        allergen: a,
        commonness: s.commonness,
        source_ko: s.source_ko,
      })
    }
  }

  const focus = (dish.question_focus_allergens || []).filter((a) => set.has(a))
  const next = nextDecidingQuestion(dish, hits, [])

  return {
    ledger_id: dish.id,
    dish_ko: dish.dish_ko,
    dish_en: dish.dish_en,
    risk: riskForDish(dish, hits),
    allergens: hits,
    reasons,
    evidence_ko: `AskSauce 원장 ${dish.id} · ${dish.category} · 일반 조리법 기준(이 매장의 확정 레시피 아님)${rawLabel ? ` · 메뉴 표기 '${rawLabel}'` : ''}`,
    evidence_en: `AskSauce ledger ${dish.id} · ${dish.category} · common-recipe guide (not this kitchen's recipe)${rawLabel ? ` · menu says '${rawLabel}'` : ''}`,
    question_ko: dish.staff_question_ko,
    question_en: dish.staff_question_en,
    question_focus_allergens: focus.length ? focus : hits.slice(0, 1),
    followup_ko: next ? next.question_ko : dish.caution_note_ko,
    followup_en: next ? next.question_en : dish.caution_note_en,
    variable_by_recipe: dish.variable_by_recipe,
    // full chain for the card (only sources that matter to this profile + the rest for context)
    chain: dish.hidden_source_ingredient,
    cross_contamination_risk: dish.cross_contamination_risk,
    cross_contamination_note_ko: dish.cross_contamination_note_ko,
    cross_contamination_note_en: dish.cross_contamination_note_en,
    cross_contamination_by_allergen: Object.fromEntries(
      Object.entries(dish.cross_contamination_by_allergen || {}).filter(([code]) => set.has(code)),
    ),
    severity_note: dish.severity_note,
    severity_note_en: dish.severity_note_en,
    caution_note_ko: dish.caution_note_ko,
    caution_note_en: dish.caution_note_en,
    disclaimer_ko: dish.disclaimer_ko,
    disclaimer_en: dish.disclaimer_en,
    review_status: dish.review_status,
    ledger_version: LEDGER_VERSION,
  }
}

/** Parse typed menu text and return ledger candidates for the diner's allergens. */
export function buildLedgerResult({ menuText = '', allergens = [], lang = 'ko' } = {}) {
  const items = String(menuText)
    .split(/\r?\n|;/)
    .map(cleanMenuLine)
    .filter(Boolean)
  const seen = new Set()
  const candidates = []
  const unmatched = []
  for (const item of items) {
    const dish = matchDish(item)
    if (!dish) {
      unmatched.push(item)
      continue
    }
    if (seen.has(dish.id)) continue
    seen.add(dish.id)
    const c = buildLedgerCandidate(dish, allergens, lang, item)
    if (c) candidates.push(c)
  }
  return { candidates, unmatched, dishIds: [...seen] }
}

export const LEDGER_STATS = {
  dishes: DISHES.length,
  taxonomy: TAXONOMY.length,
  official19: TAXONOMY.filter((t) => t.official_19).length,
  added2028: TAXONOMY.filter((t) => t.is_2028_addition).length,
}
