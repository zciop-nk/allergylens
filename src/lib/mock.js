// AllergyLens — sample scan result used by demo mode and prototype/index.html.
// Shape matches server/prompt.mjs RESULT_SHAPE_HINT exactly.

export const DEMO_PROFILE = { allergens: ['soy', 'wheat', 'shrimp'], severity: 'moderate' }

// Menu text typed into the scan panel's text box for the demo (also used by the
// server's local demo engine when a photo is sent without a vision model).
export const DEMO_MENU_TEXT = [
  '된장찌개 9,000',
  '옛날 튀김만두 8,000',
  '간장게장 15,000',
  '비빔밥 10,000',
  '해물파전 14,000',
  '삼계탕 16,000',
].join('\n')

export const MOCK_RESULT = {
  menu_confidence: 'medium',
  candidates: [
    {
      dish_ko: '된장찌개',
      dish_en: 'Doenjang stew',
      risk: 'high',
      allergens: ['soy', 'wheat'],
      reasons: [
        { ingredient_ko: '된장', ingredient_en: 'doenjang (soybean paste)', allergen: 'soy' },
        { ingredient_ko: '고추장', ingredient_en: 'gochujang (chili paste)', allergen: 'wheat' },
      ],
      evidence_ko: "메뉴판에 '된장찌개'로 표기",
      evidence_en: "Menu lists 'Doenjang jjigae'",
      question_ko: '이 된장찌개에 간장이나 고추장이 더 들어가나요?',
      question_en: 'Is soy sauce or extra gochujang added to this doenjang stew?',
      followup_ko: '국물을 낼 때 멸치·다시마 외에 간장을 따로 넣으시나요?',
      followup_en: 'Do you add soy sauce to the broth, besides anchovy and kelp?',
    },
    {
      dish_ko: '옛날 튀김만두',
      dish_en: 'Old-style fried dumplings',
      risk: 'high',
      allergens: ['wheat', 'shrimp'],
      reasons: [
        { ingredient_ko: '만두피 · 튀김옷', ingredient_en: 'wrapper & frying batter', allergen: 'wheat' },
        { ingredient_ko: '만두소', ingredient_en: 'dumpling filling', allergen: 'shrimp' },
      ],
      evidence_ko: "메뉴판에 '옛날 튀김만두'로 표기, 튀김 메뉴",
      evidence_en: "Menu lists 'fried dumplings'",
      question_ko: '만두소에 새우가 들어가나요? 튀김옷은 밀가루인가요?',
      question_en: 'Is there shrimp in the filling? Is the batter made with wheat flour?',
      followup_ko: '튀김옷에 계란도 들어가나요?',
      followup_en: 'Does the batter also contain egg?',
    },
    {
      dish_ko: '간장게장',
      dish_en: 'Soy-marinated crab',
      risk: 'high',
      allergens: ['soy', 'shellfish'],
      reasons: [
        { ingredient_ko: '간장 양념', ingredient_en: 'soy sauce marinade', allergen: 'soy' },
        { ingredient_ko: '게', ingredient_en: 'crab', allergen: 'shellfish' },
      ],
      evidence_ko: "메뉴판에 '간장게장'으로 표기",
      evidence_en: "Menu lists 'ganjang gejang'",
      question_ko: '간장 양념에 밀도 들어간 양조간장을 쓰시나요?',
      question_en: 'Does the soy marinade use brewed soy sauce that contains wheat?',
      followup_ko: '양념에 매실청이나 물엿 대신 다른 재료가 들어가나요?',
      followup_en: 'Does the marinade contain anything besides plum syrup or starch syrup?',
    },
    {
      dish_ko: '비빔밥',
      dish_en: 'Bibimbap',
      risk: 'medium',
      allergens: ['soy', 'wheat', 'egg'],
      reasons: [
        { ingredient_ko: '고추장', ingredient_en: 'gochujang (chili paste)', allergen: 'wheat' },
        { ingredient_ko: '계란', ingredient_en: 'egg topping', allergen: 'egg' },
      ],
      evidence_ko: "메뉴판에 '비빔밥'으로 표기",
      evidence_en: "Menu lists 'Bibimbap'",
      question_ko: '고추장을 따로 주실 수 있나요? 고추장에 대두와 밀이 들어가나요?',
      question_en: 'Can you serve the gochujang on the side? Does it contain soy and wheat?',
      followup_ko: '나물 양념에 간장이나 참기름이 들어가나요?',
      followup_en: 'Is soy sauce or sesame oil used on the seasoned vegetables?',
    },
    {
      dish_ko: '해물파전',
      dish_en: 'Seafood scallion pancake',
      risk: 'medium',
      allergens: ['wheat', 'shrimp', 'egg'],
      reasons: [
        { ingredient_ko: '밀가루 반죽', ingredient_en: 'wheat-flour batter', allergen: 'wheat' },
        { ingredient_ko: '해물', ingredient_en: 'seafood mix', allergen: 'shrimp' },
      ],
      evidence_ko: "메뉴판에 '해물파전'으로 표기",
      evidence_en: "Menu lists 'Haemul pajeon'",
      question_ko: '파전 반죽이 밀가루인가요? 해물에 새우가 들어가나요?',
      question_en: 'Is the pancake batter wheat flour? Does the seafood mix include shrimp?',
      followup_ko: '반죽에 계란도 들어가나요?',
      followup_en: 'Does the batter also contain egg?',
    },
  ],
  alternatives: [
    {
      dish_ko: '삼계탕',
      dish_en: 'Ginseng chicken soup',
      why_ko: '닭·찹쌀·대추 중심 구성이라 대두·밀·새우가 없어요. 육수에 간장이 들어가는지만 확인하세요.',
      why_en: 'Chicken, glutinous rice and jujube — no soy, wheat or shrimp in the base. Just confirm there is no soy sauce in the broth.',
    },
    {
      dish_ko: '비빔밥 · 고추장 따로',
      dish_en: 'Bibimbap with gochujang on the side',
      why_ko: '고추장(대두·밀)을 빼고 주문할 수 있어요. 계란과 나물 양념은 확인이 필요해요.',
      why_en: 'You can order it without gochujang (soy, wheat). Check the egg and the seasoned vegetables.',
    },
  ],
  note_ko: '데모 메뉴판으로 만든 결과예요. 실제 메뉴판 사진으로 확인해 주세요.',
  note_en: 'This result was built from the demo menu. Try a real menu photo to check it.',
}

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
    <text x="100" y="262">옛날 튀김만두</text><text x="700" y="262" text-anchor="end">8,000</text>
    <text x="100" y="328">간장게장</text><text x="700" y="328" text-anchor="end">15,000</text>
    <text x="100" y="394">비빔밥</text><text x="700" y="394" text-anchor="end">10,000</text>
    <text x="100" y="460">해물파전</text><text x="700" y="460" text-anchor="end">14,000</text>
    <text x="100" y="526">삼계탕</text><text x="700" y="526" text-anchor="end">16,000</text>
  </g>
</svg>`.trim()

export const MOCK_MENU_PHOTO = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(menuSvg)}`
