// AskSauce — sample scan result used by demo mode and prototype/index.html.
// The candidates come from the 60-dish ledger v2 (T-1), so the offline demo
// shows the same records / hidden chains / one deciding question as the
// local server. The shape matches server/prompt.mjs RESULT_SHAPE_HINT.
import { buildLedgerResult } from './ledger.js'

export const DEMO_PROFILE = { allergens: ['soy', 'wheat', 'shrimp'], severity: 'moderate' }

// Menu text typed into the scan panel's text box for the demo (also used by the
// server's local demo engine when a photo is sent without a vision model).
// Every line is a dish id in the ledger: AL60-01, AL60-33, AL60-54, AL60-11, AL60-36, AL60-05.
export const DEMO_MENU_TEXT = [
  '된장찌개 9,000',
  '군만두 8,000',
  '간장게장 15,000',
  '비빔밥 10,000',
  '해물파전 14,000',
  '삼계탕 16,000',
].join('\n')

const RISK_ORDER = { high: 3, medium: 2, low: 1 }

function buildMockResult() {
  const { candidates } = buildLedgerResult({
    menuText: DEMO_MENU_TEXT,
    allergens: DEMO_PROFILE.allergens,
    lang: 'ko',
  })
  const sorted = candidates
    .map((c, i) => ({ c, i }))
    .sort((a, b) => RISK_ORDER[b.c.risk] - RISK_ORDER[a.c.risk] || a.i - b.i)
    .map((x) => x.c)
  return {
    menu_confidence: 'medium',
    candidates: sorted,
    alternatives: [
      {
        dish_ko: '삼계탕 · 곁들임 빼고',
        dish_en: 'Samgyetang without the side dishes',
        why_ko: '닭·찹쌀 중심이라 대두·밀·새우는 곁들임 간장·새우젓에서 주로 들어와요. 곁들임을 빼고 직원에게 확인하세요. (원장 AL60-05)',
        why_en: 'Chicken and glutinous rice — soy, wheat and shrimp mostly come from the soy sauce and salted shrimp on the side. Skip the sides and confirm with staff. (ledger AL60-05)',
      },
      {
        dish_ko: '비빔밥 · 고추장 따로',
        dish_en: 'Bibimbap with gochujang on the side',
        why_ko: '고추장(대두·밀)을 따로 받으면 경로가 줄어요. 계란과 나물 양념은 직원에게 확인하세요. (원장 AL60-11)',
        why_en: 'Ask for gochujang (soy, wheat) on the side to remove that path. Still check the egg and seasoned vegetables with staff. (ledger AL60-11)',
      },
    ],
    note_ko: '데모 메뉴판으로 AskSauce 원장 v2에서 만든 결과예요. 실제 메뉴판 사진으로 확인해 주세요.',
    note_en: 'This result was built from the demo menu with the AskSauce ledger v2. Try a real menu photo to check it.',
  }
}

export const MOCK_RESULT = buildMockResult()

export const MOCK_USAGE = { inputTokens: 1150, outputTokens: 486 }
export const MOCK_COST_USD = 0.00171
export const MOCK_MODEL_LABEL = 'Nova 2 Lite'

// A small, self-contained "menu photo" (data-URI SVG) for the demo button.
const menuSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="#2b2a28"/>
  <rect x="40" y="36" width="720" height="528" rx="10" fill="#f7f1e3" stroke="#d8cdb4" stroke-width="4"/>
  <text x="400" y="100" text-anchor="middle" font-family="sans-serif" font-size="42" font-weight="700" fill="#1e2a3a">서울식당 · 점심 메뉴</text>
  <line x1="90" y1="124" x2="710" y2="124" stroke="#c9bda3" stroke-width="3"/>
  <g font-family="sans-serif" font-size="30" fill="#2a2a2a">
    <text x="100" y="196">된장찌개</text><text x="700" y="196" text-anchor="end">9,000</text>
    <text x="100" y="262">군만두</text><text x="700" y="262" text-anchor="end">8,000</text>
    <text x="100" y="328">간장게장</text><text x="700" y="328" text-anchor="end">15,000</text>
    <text x="100" y="394">비빔밥</text><text x="700" y="394" text-anchor="end">10,000</text>
    <text x="100" y="460">해물파전</text><text x="700" y="460" text-anchor="end">14,000</text>
    <text x="100" y="526">삼계탕</text><text x="700" y="526" text-anchor="end">16,000</text>
  </g>
</svg>`.trim()

export const MOCK_MENU_PHOTO = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(menuSvg)}`
