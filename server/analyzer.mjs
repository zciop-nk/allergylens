// AllergyLens — local demo / fallback analyzer.
//
// When no AI provider key is configured (no Bedrock model, no OpenAI key), the
// server still has to produce a complete, useful result so the whole flow
// (candidates -> staff question card -> alternatives) works offline.
//
// This module is import-free (plain Node) so it can be unit-tested directly.
// It reads menu text (typed by the user, or the sample menu when only a photo
// was sent) and applies a small, transparent Korean-kitchen knowledge base.
// It never decides "safe" — it only lists risk candidates with reasons.

import { ALLERGENS } from './prompt.mjs'
import { matchDish, buildLedgerCandidate } from '../src/lib/ledger.js'

// The sample menu used in demo mode and by the "Try with the demo menu" button.
// Every line below is a dish id in the AskSauce ledger v2 (T-1).
export const DEFAULT_MENU_TEXT = [
  '된장찌개 9,000',
  '군만두 8,000',
  '간장게장 15,000',
  '비빔밥 10,000',
  '해물파전 14,000',
  '삼계탕 16,000',
].join('\n')

// ---------------------------------------------------------------------------
// Knowledge base: dishes -> likely ingredient reasons
// risk is about a listed allergen being present:
//   high   = almost certainly in the dish
//   medium = likely / commonly in the dish or its sauce
//   low    = possible via seasoning, broth or cross-contact
// ---------------------------------------------------------------------------
const DISH_RULES = [
  {
    match: /된장\s*찌개|된장국|doenjang\s*(stew|jjigae|soup)/i,
    ko: '된장찌개',
    en: 'Doenjang stew',
    reasons: [
      { ingredient_ko: '된장', ingredient_en: 'doenjang (soybean paste)', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '고추장', ingredient_en: 'gochujang (chili paste)', allergen: 'wheat', risk: 'medium' },
    ],
  },
  {
    match: /김치\s*찌개|kimchi\s*(stew|jjigae)/i,
    ko: '김치찌개',
    en: 'Kimchi stew',
    reasons: [
      { ingredient_ko: '된장·간장', ingredient_en: 'doenjang / soy sauce', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '고추장·고춧가루', ingredient_en: 'gochujang / chili powder', allergen: 'wheat', risk: 'medium' },
      { ingredient_ko: '돼지고기', ingredient_en: 'pork', allergen: 'shrimp', risk: 'low' },
    ],
  },
  {
    match: /순두부|sundubu|soft\s*tofu\s*stew/i,
    ko: '순두부찌개',
    en: 'Soft tofu stew',
    reasons: [
      { ingredient_ko: '고추장·간장', ingredient_en: 'gochujang / soy sauce', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '고추장', ingredient_en: 'gochujang', allergen: 'wheat', risk: 'medium' },
      { ingredient_ko: '계란', ingredient_en: 'egg', allergen: 'egg', risk: 'high' },
      { ingredient_ko: '해물(새우·조개)', ingredient_en: 'seafood (shrimp / clam)', allergen: 'shrimp', risk: 'low' },
    ],
  },
  {
    match: /(튀김\s*만두|군만두|만두|dumpling|mandu)/i,
    ko: '튀김만두',
    en: 'Fried dumplings',
    reasons: [
      { ingredient_ko: '만두피·튀김옷', ingredient_en: 'wrapper & frying batter', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '만두소', ingredient_en: 'dumpling filling', allergen: 'shrimp', risk: 'medium' },
      { ingredient_ko: '튀김옷', ingredient_en: 'frying batter', allergen: 'egg', risk: 'low' },
    ],
  },
  {
    match: /간장\s*게장|양념\s*게장|gejang|soy[-\s]*marinated\s*crab/i,
    ko: '간장게장',
    en: 'Soy-marinated crab',
    reasons: [
      { ingredient_ko: '간장 양념', ingredient_en: 'soy sauce marinade', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '게', ingredient_en: 'crab', allergen: 'crab', risk: 'high' },
      { ingredient_ko: '양념의 밀', ingredient_en: 'wheat in brewed soy sauce', allergen: 'wheat', risk: 'medium' },
    ],
  },
  {
    match: /비빔밥|bibimbap/i,
    ko: '비빔밥',
    en: 'Bibimbap',
    reasons: [
      { ingredient_ko: '고추장', ingredient_en: 'gochujang (chili paste)', allergen: 'wheat', risk: 'medium' },
      { ingredient_ko: '고추장', ingredient_en: 'gochujang (chili paste)', allergen: 'soy', risk: 'medium' },
      { ingredient_ko: '계란', ingredient_en: 'egg topping', allergen: 'egg', risk: 'high' },
      { ingredient_ko: '나물 양념', ingredient_en: 'seasoned vegetables', allergen: 'sesame', risk: 'low' },
    ],
  },
  {
    match: /해물\s*파전|해물파전|seafood\s*pancake|haemul\s*pajeon/i,
    ko: '해물파전',
    en: 'Seafood scallion pancake',
    reasons: [
      { ingredient_ko: '파전 반죽', ingredient_en: 'pancake batter', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '해물(새우·오징어)', ingredient_en: 'seafood mix (shrimp, squid)', allergen: 'shrimp', risk: 'high' },
      { ingredient_ko: '해물', ingredient_en: 'seafood', allergen: 'shellfish', risk: 'medium' },
      { ingredient_ko: '반죽', ingredient_en: 'batter', allergen: 'egg', risk: 'medium' },
    ],
  },
  {
    match: /삼계탕|samgyetang|ginseng\s*chicken/i,
    ko: '삼계탕',
    en: 'Ginseng chicken soup',
    reasons: [
      { ingredient_ko: '육수 간장', ingredient_en: 'soy sauce in the broth', allergen: 'soy', risk: 'low' },
      { ingredient_ko: '찹쌀·인삼', ingredient_en: 'glutinous rice & ginseng', allergen: 'wheat', risk: 'low' },
    ],
  },
  {
    match: /라면|ramyeon|ramen/i,
    ko: '라면',
    en: 'Ramyeon noodles',
    reasons: [
      { ingredient_ko: '면', ingredient_en: 'noodles', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '스프', ingredient_en: 'soup powder', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '계란·건더기', ingredient_en: 'egg / dried flakes', allergen: 'egg', risk: 'low' },
      { ingredient_ko: '건더기', ingredient_en: 'dried flakes', allergen: 'shrimp', risk: 'low' },
    ],
  },
  {
    match: /우동|udon/i,
    ko: '우동',
    en: 'Udon',
    reasons: [
      { ingredient_ko: '면', ingredient_en: 'udon noodles', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '간장 육수', ingredient_en: 'soy sauce broth', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '가쓰오부시', ingredient_en: 'bonito flakes', allergen: 'fish', risk: 'medium' },
    ],
  },
  {
    match: /냉면|naengmyeon|cold\s*noodles/i,
    ko: '냉면',
    en: 'Cold noodles',
    reasons: [
      { ingredient_ko: '면', ingredient_en: 'noodles', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '육수·양념', ingredient_en: 'broth & sauce', allergen: 'soy', risk: 'medium' },
      { ingredient_ko: '겨자·양념', ingredient_en: 'mustard & sauce', allergen: 'wheat', risk: 'medium' },
      { ingredient_ko: '육수', ingredient_en: 'broth', allergen: 'fish', risk: 'low' },
    ],
  },
  {
    match: /불고기|bulgogi/i,
    ko: '불고기',
    en: 'Bulgogi',
    reasons: [
      { ingredient_ko: '간장 양념', ingredient_en: 'soy sauce marinade', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '배·양파 양념', ingredient_en: 'pear & onion marinade', allergen: 'wheat', risk: 'medium' },
      { ingredient_ko: '참기름', ingredient_en: 'sesame oil', allergen: 'sesame', risk: 'high' },
    ],
  },
  {
    match: /떡볶이|tteokbokki/i,
    ko: '떡볶이',
    en: 'Tteokbokki',
    reasons: [
      { ingredient_ko: '고추장', ingredient_en: 'gochujang', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '고추장', ingredient_en: 'gochujang', allergen: 'soy', risk: 'high' },
      { ingredient_ko: '어묵', ingredient_en: 'fish cake', allergen: 'fish', risk: 'medium' },
      { ingredient_ko: '어묵', ingredient_en: 'fish cake', allergen: 'wheat', risk: 'high' },
    ],
  },
  {
    match: /계란\s*찜|달걀\s*찜|steamed\s*egg/i,
    ko: '계란찜',
    en: 'Steamed egg',
    reasons: [
      { ingredient_ko: '계란', ingredient_en: 'egg', allergen: 'egg', risk: 'high' },
      { ingredient_ko: '다시마 국물', ingredient_en: 'kelp broth', allergen: 'soy', risk: 'low' },
    ],
  },
  {
    match: /생선\s*구이|고등어|연어|fish\s*grill|grilled\s*fish/i,
    ko: '생선구이',
    en: 'Grilled fish',
    reasons: [
      { ingredient_ko: '생선', ingredient_en: 'fish', allergen: 'fish', risk: 'high' },
      { ingredient_ko: '소금·간장 양념', ingredient_en: 'salt / soy seasoning', allergen: 'soy', risk: 'low' },
    ],
  },
  {
    match: /새우\s*튀김|shrimp\s*tempura|fried\s*shrimp/i,
    ko: '새우튀김',
    en: 'Fried shrimp',
    reasons: [
      { ingredient_ko: '새우', ingredient_en: 'shrimp', allergen: 'shrimp', risk: 'high' },
      { ingredient_ko: '튀김옷', ingredient_en: 'frying batter', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '새우 껍질', ingredient_en: 'shrimp shell', allergen: 'shrimp', risk: 'high' },
    ],
  },
  {
    match: /카레|curry/i,
    ko: '카레',
    en: 'Curry',
    reasons: [
      { ingredient_ko: '카레 루', ingredient_en: 'curry roux', allergen: 'wheat', risk: 'high' },
      { ingredient_ko: '카레 루', ingredient_en: 'curry roux', allergen: 'milk', risk: 'low' },
    ],
  },
]

// Ingredient words that can appear in any line (dish name, description…).
const INGREDIENT_RULES = [
  { match: /된장|doenjang/i, ko: '된장', en: 'doenjang (soybean paste)', allergen: 'soy', risk: 'high' },
  { match: /고추장|gochujang/i, ko: '고추장', en: 'gochujang (chili paste)', allergen: 'soy', risk: 'high' },
  { match: /고추장|gochujang/i, ko: '고추장', en: 'gochujang (chili paste)', allergen: 'wheat', risk: 'high' },
  { match: /쌈장|ssamjang/i, ko: '쌈장', en: 'ssamjang', allergen: 'soy', risk: 'high' },
  { match: /쌈장|ssamjang/i, ko: '쌈장', en: 'ssamjang', allergen: 'wheat', risk: 'high' },
  { match: /간장|soy\s*sauce|ganjang/i, ko: '간장', en: 'soy sauce', allergen: 'soy', risk: 'high' },
  { match: /참기름|sesame\s*oil|들깨/i, ko: '참기름·들깨', en: 'sesame oil / perilla', allergen: 'sesame', risk: 'high' },
  { match: /새우|shrimp|prawn/i, ko: '새우', en: 'shrimp', allergen: 'shrimp', risk: 'high' },
  { match: /새우젓|salted\s*shrimp/i, ko: '새우젓', en: 'salted shrimp', allergen: 'shrimp', risk: 'high' },
  { match: /게\b|게장|crab/i, ko: '게', en: 'crab', allergen: 'crab', risk: 'high' },
  { match: /조개|홍합|굴\b|바지락|shellfish|clam|mussel|oyster/i, ko: '조개류', en: 'shellfish (clams, oysters, mussels)', allergen: 'shellfish', risk: 'high' },
  { match: /오징어|squid/i, ko: '오징어', en: 'squid', allergen: 'squid', risk: 'high' },
  { match: /낙지|문어|주꾸미|octopus/i, ko: '낙지·문어', en: 'octopus', allergen: 'octopus', risk: 'high' },
  { match: /고등어|mackerel/i, ko: '고등어', en: 'mackerel', allergen: 'mackerel', risk: 'high' },
  { match: /계란|달걀|egg/i, ko: '계란', en: 'egg', allergen: 'egg', risk: 'high' },
  { match: /우유|치즈|버터|크림|milk|cheese|butter|cream/i, ko: '우유·치즈', en: 'milk / cheese', allergen: 'milk', risk: 'high' },
  { match: /땅콩|peanut/i, ko: '땅콩', en: 'peanut', allergen: 'peanut', risk: 'high' },
  { match: /호두|walnut/i, ko: '호두', en: 'walnut', allergen: 'walnut', risk: 'high' },
  { match: /생선|고등어|연어|참치|명태|fish|salmon|tuna|mackerel/i, ko: '생선', en: 'fish', allergen: 'fish', risk: 'high' },
  { match: /밀가루|면\b|국수|라면|우동|만두|빵|튀김|반죽|wheat|flour|noodle|bread|batter/i, ko: '밀가루·면', en: 'wheat flour / noodles', allergen: 'wheat', risk: 'high' },
]

const RISK_ORDER = { high: 3, medium: 2, low: 1 }

const QUESTION_TEMPLATES = {
  soy: {
    q_ko: (d) => `${d}에 간장이나 된장이 들어가나요?`,
    q_en: (d) => `Does this ${d} contain soy sauce or doenjang?`,
    f_ko: () => '국물이나 양념에 간장을 따로 넣으시나요?',
    f_en: () => 'Is soy sauce added separately to the broth or sauce?',
  },
  wheat: {
    q_ko: (d) => `${d}에 밀가루나 고추장이 들어가나요?`,
    q_en: (d) => `Does this ${d} contain wheat flour or gochujang?`,
    f_ko: () => '고추장 대신 다른 양념으로 주실 수 있나요?',
    f_en: () => 'Could you make it without gochujang and use another sauce?',
  },
  shrimp: {
    q_ko: (d) => `${d}에 새우가 들어가나요?`,
    q_en: (d) => `Does this ${d} contain shrimp?`,
    f_ko: () => '새우젓이나 해물 육수로 간을 하시나요?',
    f_en: () => 'Do you season it with salted shrimp or seafood broth?',
  },
  egg: {
    q_ko: (d) => `${d}에 계란이 들어가나요?`,
    q_en: (d) => `Does this ${d} contain egg?`,
    f_ko: () => '튀김옷이나 반죽에도 계란이 들어가나요?',
    f_en: () => 'Does the batter also contain egg?',
  },
  milk: {
    q_ko: (d) => `${d}에 우유나 버터가 들어가나요?`,
    q_en: (d) => `Does this ${d} contain milk or butter?`,
    f_ko: () => '조리할 때 버터 대신 식용유를 쓸 수 있나요?',
    f_en: () => 'Could you use oil instead of butter?',
  },
  peanut: {
    q_ko: (d) => `${d}에 땅콩이 들어가나요?`,
    q_en: (d) => `Does this ${d} contain peanut?`,
    f_ko: () => '소스나 고명에 땅콩이 들어가나요?',
    f_en: () => 'Is peanut used in the sauce or garnish?',
  },
  walnut: {
    q_ko: (d) => `${d}에 호두가 들어가나요?`,
    q_en: (d) => `Does this ${d} contain walnut?`,
    f_ko: () => '고명이나 양념에 견과류가 들어가나요?',
    f_en: () => 'Are nuts used in the garnish or seasoning?',
  },
  shellfish: {
    q_ko: (d) => `${d}에 조개류(굴·홍합)가 들어가나요?`,
    q_en: (d) => `Does this ${d} contain shellfish such as clams or oysters?`,
    f_ko: () => '육수에도 조개나 굴이 들어가나요?',
    f_en: () => 'Is shellfish such as clam or oyster also used in the broth?',
  },
  fish: {
    q_ko: (d) => `${d}에 생선이나 멸치가 들어가나요?`,
    q_en: (d) => `Does this ${d} contain fish or anchovy?`,
    f_ko: () => '국물을 멸치로 내시나요?',
    f_en: () => 'Do you make the broth with anchovy?',
  },
  sesame: {
    q_ko: (d) => `${d}에 참기름이나 들깨가 들어가나요?`,
    q_en: (d) => `Does this ${d} contain sesame oil or perilla?`,
    f_ko: () => '마지막에 참기름을 넣어 주시나요?',
    f_en: () => 'Do you add sesame oil at the end?',
  },
}

function cleanDishName(line) {
  return line
    .replace(/[0-9,.]+\s*(원|won|krw)?\s*$/i, '')
    .replace(/^[\s\-•·*]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseItems(menuText) {
  const lines = String(menuText || '')
    .split(/\r?\n|;/)
    .map(cleanDishName)
    .filter((l) => l.length >= 1)
  // If the whole menu was typed on one line separated by commas, split it.
  const expanded = lines.flatMap((l) => (l.includes(',') && !/[A-Za-z]{4,},/.test(l) ? l.split(',') : [l]))
  const seen = new Set()
  const items = []
  for (const raw of expanded) {
    const name = cleanDishName(raw)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    items.push(name)
  }
  return items.slice(0, 12)
}

function isKorean(text) {
  return /[가-힣]/.test(text)
}

/**
 * Analyze menu text locally against a diner's allergen list.
 *
 * @param {{ menuText?: string, allergens?: string[], lang?: string, imageOnly?: boolean }} input
 * @returns result object matching RESULT_SHAPE_HINT
 */
export function analyzeMenuText({ menuText, allergens = [], lang = 'ko', imageOnly = false } = {}) {
  const wanted = new Set((allergens || []).filter((a) => ALLERGENS.includes(a)))
  const usedDefault = !String(menuText || '').trim()
  const text = usedDefault ? DEFAULT_MENU_TEXT : menuText
  const items = parseItems(text)

  if (items.length === 0) {
    return {
      menu_confidence: 'low',
      candidates: [],
      alternatives: [],
      note_ko: '메뉴 글자를 읽지 못했어요. 메뉴 이름을 직접 입력하거나 밝은 곳에서 다시 찍어 주세요.',
      note_en: 'Could not read any menu items. Type the dish names or try again in better light.',
    }
  }

  const candidates = []
  const safePool = []
  const ledgerPool = []

  for (const raw of items) {
    // T-1: the 60-dish AskSauce ledger answers first (deterministic, no model).
    // Records are common-recipe possibilities, never a safety verdict.
    const ledgerDish = matchDish(raw)
    if (ledgerDish) {
      const lc = buildLedgerCandidate(ledgerDish, [...wanted], lang, raw)
      if (lc) candidates.push(lc)
      else ledgerPool.push({ raw, ko: ledgerDish.dish_ko, en: ledgerDish.dish_en.split(' (')[0], ledger: ledgerDish })
      continue
    }

    const ko = isKorean(raw)
    const dishKo = ko ? raw : null
    const dishEn = ko ? null : raw

    // Collect reasons from dish rules + ingredient words in the line.
    const collected = new Map() // allergen -> best reason
    let matchedDish = null

    for (const rule of DISH_RULES) {
      if (!rule.match.test(raw)) continue
      matchedDish = rule
      if (!dishKo && dishEn === null) {
        // Fall through: a Korean dish name typed with English menu text
      }
      for (const r of rule.reasons) {
        if (!wanted.has(r.allergen)) continue
        const prev = collected.get(r.allergen)
        if (!prev || RISK_ORDER[r.risk] > RISK_ORDER[prev.risk]) collected.set(r.allergen, { ...r })
      }
    }
    for (const r of INGREDIENT_RULES) {
      if (!r.match.test(raw) || !wanted.has(r.allergen)) continue
      const prev = collected.get(r.allergen)
      if (!prev || RISK_ORDER[r.risk] > RISK_ORDER[prev.risk]) {
        collected.set(r.allergen, { ingredient_ko: r.ko, ingredient_en: r.en, allergen: r.allergen, risk: r.risk })
      }
    }

    // Display names: prefer the known dish name when the rule matched.
    const displayKo = matchedDish?.ko ?? (dishKo || raw)
    const displayEn = matchedDish?.en ?? (dishEn || raw)

    if (collected.size === 0) {
      // Only offer known dishes with no high/medium matched allergen as alternatives.
      const hasHighOrMedium = [...collected.values()].some((r) => r.risk !== 'low')
      if (matchedDish && !hasHighOrMedium) {
        safePool.push({ raw, ko: displayKo, en: displayEn, matchedDish })
      }
      continue
    }

    const reasons = [...collected.values()]
    const top = reasons.reduce((a, b) => (RISK_ORDER[b.risk] > RISK_ORDER[a.risk] ? b : a))
    const topAllergen = top.allergen
    const tpl = QUESTION_TEMPLATES[topAllergen] ?? QUESTION_TEMPLATES.soy
    const dishNameKo = displayKo
    const dishNameEn = displayEn

    candidates.push({
      dish_ko: dishNameKo,
      dish_en: dishNameEn,
      risk: top.risk,
      allergens: reasons.map((r) => r.allergen),
      reasons: reasons.map((r) => ({
        ingredient_ko: r.ingredient_ko,
        ingredient_en: r.ingredient_en,
        allergen: r.allergen,
      })),
      evidence_ko: `메뉴에 '${raw}'로 표기`,
      evidence_en: `Menu lists '${raw}'`,
      question_ko: tpl.q_ko(dishNameKo),
      question_en: tpl.q_en(dishNameEn),
      followup_ko: tpl.f_ko(dishNameKo),
      followup_en: tpl.f_en(dishNameEn),
    })
  }

  // Sort candidates: high risk first, keep menu order inside the same risk.
  const sorted = candidates
    .map((c, i) => ({ c, i }))
    .sort((a, b) => RISK_ORDER[b.c.risk] - RISK_ORDER[a.c.risk] || a.i - b.i)
    .map((x) => x.c)

  const altPool = [
    ...ledgerPool.map((x) => ({ ...x, fromLedger: true })),
    ...safePool.map((x) => ({ ...x, fromLedger: false })),
  ]
  const alternatives = altPool.slice(0, 2).map(({ ko, en, raw, ledger, fromLedger }) => {
    const avoidKo = [...wanted].length
      ? [...wanted]
          .map((a) => ALLERGEN_KO[a] ?? a)
          .join('·')
      : ''
    const avoidEn = [...wanted].join(', ')
    if (fromLedger) {
      return {
        dish_ko: ko,
        dish_en: en,
        why_ko: `일반 조리법 기준으로 선택한 알레르기(${avoidKo}) 경로가 원장에 없어요. 양념·교차오염은 직원에게 한 번 더 확인하세요. (AskSauce 원장 ${ledger.id} · ${raw})`,
        why_en: `In the common-recipe ledger there is no path to ${avoidEn || 'your allergens'} — still confirm seasoning and cross-contact with staff. (AskSauce ledger ${ledger.id} · ${raw})`,
      }
    }
    return {
      dish_ko: ko,
      dish_en: en,
      why_ko: `일반 조리법 기준으로 ${avoidKo || '선택한 알레르기'} 경로가 없는 메뉴예요. 양념·교차오염은 직원에게 한 번 더 확인하세요. (참고: ${raw})`,
      why_en: `No ${avoidEn || 'selected allergens'} path in the common recipe — still confirm seasoning and cross-contact with staff. (Menu: ${raw})`,
    }
  })

  let note_ko
  let note_en
  if (usedDefault) {
    note_ko = imageOnly
      ? '로컬 데모 엔진이라 사진은 읽지 못해 샘플 메뉴(된장찌개·군만두·간장게장·비빔밥·해물파전·삼계탕)로 분석했어요. 메뉴 이름을 직접 입력하면 내 메뉴를 분석해 드려요.'
      : '로컬 데모 엔진이 샘플 메뉴로 분석했어요. 실제 메뉴 이름을 입력하거나 사진을 찍어 보세요.'
    note_en = imageOnly
      ? 'The local demo engine cannot read photos, so it analyzed the sample menu (doenjang stew, fried dumplings, soy crab, bibimbap, seafood pancake, ginseng chicken). Type the dish names to analyze your own menu.'
      : 'The local demo engine analyzed the sample menu. Type your own menu items or try a photo.'
  } else if (sorted.length === 0) {
    note_ko = '선택한 알레르기와 직접 겹치는 메뉴를 찾지 못했어요. 양념이나 육수에 숨은 성분은 직원에게 확인하세요.'
    note_en = 'No menu item directly matched your allergens. Hidden ingredients in sauces or broth still need a check with staff.'
  } else {
    note_ko = '로컬 데모 엔진이 메뉴 글자를 분석한 결과예요. 실제 식당 레시피는 직원에게 확인하세요.'
    note_en = 'Analyzed locally by the demo engine from the menu text. Confirm the actual recipe with staff.'
  }

  return {
    menu_confidence: sorted.length > 0 || safePool.length > 0 ? 'high' : 'medium',
    candidates: sorted,
    alternatives,
    note_ko,
    note_en,
  }
}

const ALLERGEN_KO = {
  egg: '알류', milk: '우유', buckwheat: '메밀', peanut: '땅콩', soy: '대두', wheat: '밀',
  mackerel: '고등어', crab: '게', shrimp: '새우', pork: '돼지고기', peach: '복숭아', tomato: '토마토',
  sulfites: '아황산류', walnut: '호두', chicken: '닭고기', beef: '쇠고기', squid: '오징어',
  shellfish: '조개류', pine_nut: '잣', fish: '생선류', octopus: '낙지·문어', sesame: '참깨',
  perilla: '들깨', almond: '아몬드', cashew: '캐슈너트',
}
