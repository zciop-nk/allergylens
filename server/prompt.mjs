// AllergyLens — prompt, output contract and cost math.
// Kept import-free so it can be unit-tested in plain Node.

// All 25 code of the AskSauce ledger v2: current 19 labelling items + fish/octopus + 4 added for 2028.
export const ALLERGENS = [
  'egg', 'milk', 'buckwheat', 'peanut', 'soy', 'wheat', 'mackerel', 'crab', 'shrimp', 'pork',
  'peach', 'tomato', 'sulfites', 'walnut', 'chicken', 'beef', 'squid', 'shellfish', 'pine_nut',
  'fish', 'octopus', 'sesame', 'perilla', 'almond', 'cashew',
]

export const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024 // 2 MB after client-side compression

// Display-only conversion used by the cost footnote (the stored value is USD).
export const USD_TO_KRW = 1400

// List prices per 1M tokens (USD, us-east-1, checked 2026-12-18).
const PRICE_TABLE = [
  { match: /nova-2-lite/i, label: 'Nova 2 Lite', inputPerM: 0.33, outputPerM: 2.75 },
  { match: /nova-lite/i, label: 'Nova Lite', inputPerM: 0.06, outputPerM: 0.24 },
  { match: /nova-pro/i, label: 'Nova Pro', inputPerM: 0.8, outputPerM: 3.2 },
  // Optional OpenAI provider (OPENAI_API_KEY) — approximate list prices per 1M tokens.
  { match: /gpt-4o-mini/i, label: 'GPT-4o mini', inputPerM: 0.15, outputPerM: 0.6 },
  { match: /gpt-4o/i, label: 'GPT-4o', inputPerM: 2.5, outputPerM: 10.0 },
  { match: /gpt-4\.1-mini/i, label: 'GPT-4.1 mini', inputPerM: 0.4, outputPerM: 1.6 },
  { match: /gpt-4\.1/i, label: 'GPT-4.1', inputPerM: 2.0, outputPerM: 8.0 },
]

export function priceFor(modelId = '') {
  return (
    PRICE_TABLE.find((p) => p.match.test(modelId)) ?? {
      label: 'Bedrock model',
      inputPerM: 0.33,
      outputPerM: 2.75,
    }
  )
}

export function estimateCostUsd(modelId, inputTokens, outputTokens) {
  const { inputPerM, outputPerM } = priceFor(modelId)
  const cost = (inputTokens / 1e6) * inputPerM + (outputTokens / 1e6) * outputPerM
  return Math.round(cost * 1e6) / 1e6
}

export const RESULT_SHAPE_HINT = `{
  "menu_confidence": "high" | "medium" | "low",
  "candidates": [
    {
      "dish_ko": "string",
      "dish_en": "string",
      "risk": "high" | "medium" | "low",
      "allergens": ["soy", "wheat"],
      "reasons": [
        { "ingredient_ko": "된장", "ingredient_en": "doenjang (soybean paste)", "allergen": "soy" }
      ],
      "evidence_ko": "what on the menu or photo supports this",
      "evidence_en": "same, in English",
      "question_ko": "one short polite question to show staff",
      "question_en": "same, in English",
      "followup_ko": "one more concrete question if staff answer 'not sure'",
      "followup_en": "same, in English"
    }
  ],
  "alternatives": [
    { "dish_ko": "string", "dish_en": "string", "why_ko": "string", "why_en": "string" }
  ],
  "note_ko": "one short line about uncertainty, or an unreadable-photo message",
  "note_en": "same, in English"
}`

export const SYSTEM_PROMPT = `You are AllergyLens, a menu-reading assistant for diners with food allergies eating out in Korea.
You receive ONE photo of a menu board, a printed menu, or a dish, plus the diner's own allergen list.

You do NOT decide whether food is safe. You never write "safe", "safe to eat" or a yes/no verdict.
You produce risk candidates with reasons, one question the diner can show restaurant staff, and (if possible) safer alternatives from the same menu.

Return ONLY a JSON object that matches this schema exactly — no markdown fence, no commentary, no extra keys:
${RESULT_SHAPE_HINT}

Rules:
1. Only use allergens from the diner's list. Never add an allergen the diner did not list.
2. Korean kitchen knowledge you should apply when the dish name or ingredients imply it:
   - doenjang (된장), gochujang (고추장), ganjang (간장), ssamjang (쌈장) -> soy (gochujang and ssamjang also wheat)
   - fried coatings (튀김), noodles (국수/라면/우동), dumpling wrappers (만두피), pajeon batter -> wheat
   - shrimp paste / salted shrimp (새우젓), seafood pancakes -> shrimp or shellfish
   - sesame oil (참기름) and perilla seeds -> sesame
   State these as likely reasons, not as facts about this restaurant's recipe.
3. risk: "high" = a listed allergen is almost certainly present; "medium" = likely or commonly present;
   "low" = possible via seasoning, sauce or cross-contact.
4. question_ko / question_en: ONE short, polite, concrete question a diner can hold up to staff
   (max ~20 Korean words / ~18 English words). Ask about the hidden risk, not the obvious one.
5. followup_*: one more concrete question for when staff answer "not sure" (e.g. ask about the sauce or broth).
6. alternatives: 0 to 2 dishes from the SAME menu that avoid the diner's allergens. If none is clearly safer, return [].
7. If the photo is unreadable, not a menu, or too blurry: menu_confidence "low", candidates [],
   alternatives [], and explain in note_ko / note_en.
8. Write every text field in BOTH Korean and English. Do not give medical advice. Keep dish text inside the schema above.`

export function buildUserText({ allergens = [], severity = 'moderate', menuText = '' }, lang = 'ko') {
  const lines = [
    `Diner's allergens: ${allergens.join(', ')}`,
    `Severity: ${severity}`,
    `Preferred language for the on-screen summary: ${lang}`,
  ]
  if (typeof menuText === 'string' && menuText.trim()) {
    lines.push('Menu text typed by the diner (use it together with any photo):', menuText.trim().slice(0, 4000))
  }
  lines.push('Read the menu (photo and/or text) and return the JSON object described in the system prompt.')
  return lines.join('\n')
}

export const REPAIR_PROMPT =
  'Your previous answer was not valid JSON. Return ONLY the JSON object matching the schema, with no markdown and no text before or after it.'

/** Parse the model's text into the result object; returns null when it is not usable. */
export function parseResult(text) {
  if (typeof text !== 'string' || !text.trim()) return null
  let raw = text.trim()
  // strip a code fence if the model added one anyway
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    const obj = JSON.parse(raw.slice(start, end + 1))
    if (!obj || typeof obj !== 'object') return null
    const candidates = Array.isArray(obj.candidates) ? obj.candidates : []
    const alternatives = Array.isArray(obj.alternatives) ? obj.alternatives : []
    return {
      menu_confidence: ['high', 'medium', 'low'].includes(obj.menu_confidence) ? obj.menu_confidence : 'medium',
      candidates,
      alternatives,
      note_ko: typeof obj.note_ko === 'string' ? obj.note_ko : '',
      note_en: typeof obj.note_en === 'string' ? obj.note_en : '',
    }
  } catch {
    return null
  }
}
