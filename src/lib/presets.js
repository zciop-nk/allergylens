// AllergyLens — real Korean menu scenario presets.
//
// Three one-tap demo scenarios for comparing the full result flow without
// typing a menu: a hanjeongsik table, a bunsik counter and a seafood kalguksu
// house. Each preset carries its own allergen profile and a complete result
// in the same shape the model returns (candidates with reason chains, questions
// and "Not sure" follow-ups, two alternatives), plus the expected API cost for
// the Nova 2 Lite token usage it was written around.
//
// These are scenario presets — the note on each result says so, and the app
// never treats them as a verdict about a real kitchen.

import { USD_TO_KRW, estimateCostUsd, priceFor } from '../../server/prompt.mjs'

export const PRESET_MODEL_ID = 'us.amazon.nova-2-lite-v1:0'

const RAW_PRESETS = [
  {
    id: 'hanjeongsik',
    emoji: '🍲',
    title_ko: '한정식 · 된장찌개',
    title_en: 'Hanjeongsik · Doenjang stew',
    desc_ko: '된장·간장·해물이 한 상에 겹치는 집밥 메뉴판',
    desc_en: 'A home-style table where doenjang, ganjang and seafood overlap',
    menuText: ['된장찌개 9,000', '간장게장 15,000', '비빔밥 10,000', '해물파전 14,000', '삼계탕 16,000', '보리밥 8,000'].join('\n'),
    allergens: ['soy', 'wheat', 'shrimp'],
    severity: 'moderate',
    usage: { inputTokens: 1150, outputTokens: 512 },
    result: {
      menu_confidence: 'high',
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
          evidence_ko: "메뉴판에 '된장찌개'로 표기 · 찌개류",
          evidence_en: "Menu lists 'Doenjang jjigae' · stew",
          question_ko: '이 된장찌개에 간장이나 고추장이 더 들어가나요?',
          question_en: 'Is soy sauce or extra gochujang added to this doenjang stew?',
          followup_ko: '국물을 낼 때 멸치·다시마 외에 간장을 따로 넣으시나요?',
          followup_en: 'Do you add soy sauce to the broth, besides anchovy and kelp?',
        },
        {
          dish_ko: '간장게장',
          dish_en: 'Soy-marinated crab',
          risk: 'high',
          allergens: ['soy', 'wheat'],
          reasons: [
            { ingredient_ko: '간장 양념', ingredient_en: 'soy sauce marinade', allergen: 'soy' },
            { ingredient_ko: '양조간장', ingredient_en: 'brewed soy sauce', allergen: 'wheat' },
          ],
          evidence_ko: "메뉴판에 '간장게장'으로 표기",
          evidence_en: "Menu lists 'Ganjang gejang'",
          question_ko: '간장 양념에 밀도 들어간 양조간장을 쓰시나요?',
          question_en: 'Does the soy marinade use brewed soy sauce that contains wheat?',
          followup_ko: '양념에 매실청이나 물엿 대신 다른 재료가 들어가나요?',
          followup_en: 'Does the marinade contain anything besides plum syrup or starch syrup?',
        },
        {
          dish_ko: '비빔밥',
          dish_en: 'Bibimbap',
          risk: 'medium',
          allergens: ['soy', 'wheat'],
          reasons: [
            { ingredient_ko: '고추장', ingredient_en: 'gochujang (chili paste)', allergen: 'wheat' },
            { ingredient_ko: '고추장', ingredient_en: 'gochujang (chili paste)', allergen: 'soy' },
          ],
          evidence_ko: "메뉴판에 '비빔밥'으로 표기 · 고추장 곁들임",
          evidence_en: "Menu lists 'Bibimbap' · served with gochujang",
          question_ko: '고추장을 따로 주실 수 있나요? 고추장에 대두와 밀이 들어가나요?',
          question_en: 'Can you serve the gochujang on the side? Does it contain soy and wheat?',
          followup_ko: '나물 양념에 간장이나 참기름이 들어가나요?',
          followup_en: 'Is soy sauce or sesame oil used on the seasoned vegetables?',
        },
      ],
      alternatives: [
        {
          dish_ko: '삼계탕',
          dish_en: 'Ginseng chicken soup',
          why_ko: '닭·찹쌀·대추 중심 구성이라 대두·밀·새우가 기본에 없어요. 육수에 간장이 들어가는지만 확인하세요.',
          why_en: 'Chicken, glutinous rice and jujube — no soy, wheat or shrimp in the base. Just confirm there is no soy sauce in the broth.',
        },
        {
          dish_ko: '보리밥 · 나물',
          dish_en: 'Barley rice with seasoned vegetables',
          why_ko: '밥과 나물 중심이라 대두·밀·새우가 기본에 없어요. 나물 양념에 간장이 들어가는지 확인하세요.',
          why_en: 'Rice and vegetables only — no soy, wheat or shrimp in the base. Check whether soy sauce is used on the vegetables.',
        },
      ],
      note_ko: '한정식 메뉴판 시나리오 프리셋 결과예요. 실제 식당 레시피는 직원에게 확인하세요.',
      note_en: 'Scenario preset result for a hanjeongsik menu. Confirm the actual recipe with staff.',
    },
  },
  {
    id: 'bunsik',
    emoji: '🍙',
    title_ko: '분식 · 김밥',
    title_en: 'Bunsik · Gimbap',
    desc_ko: '튀김·어묵·계란말이가 한 줄에 올라오는 분식집 메뉴판',
    desc_en: 'A snack-counter menu where fried batter, fish cake and egg roll overlap',
    menuText: ['김밥 3,500', '떡볶이 4,500', '튀김만두 5,000', '라면 4,500', '우동 5,500', '주먹밥 3,000'].join('\n'),
    allergens: ['wheat', 'egg', 'fish', 'shrimp'],
    severity: 'moderate',
    usage: { inputTokens: 1150, outputTokens: 498 },
    result: {
      menu_confidence: 'high',
      candidates: [
        {
          dish_ko: '튀김만두',
          dish_en: 'Fried dumplings',
          risk: 'high',
          allergens: ['wheat', 'egg', 'shrimp'],
          reasons: [
            { ingredient_ko: '만두피 · 튀김옷', ingredient_en: 'wrapper & frying batter', allergen: 'wheat' },
            { ingredient_ko: '튀김옷', ingredient_en: 'frying batter', allergen: 'egg' },
            { ingredient_ko: '만두소', ingredient_en: 'dumpling filling', allergen: 'shrimp' },
          ],
          evidence_ko: "메뉴판에 '튀김만두'로 표기 · 튀김 메뉴",
          evidence_en: "Menu lists 'Fried dumplings' · fried item",
          question_ko: '만두소에 새우가 들어가나요? 만두피와 튀김옷은 밀가루인가요?',
          question_en: 'Is there shrimp in the filling? Are the wrapper and batter made with wheat flour?',
          followup_ko: '튀김옷에 계란도 들어가나요?',
          followup_en: 'Does the batter also contain egg?',
        },
        {
          dish_ko: '떡볶이',
          dish_en: 'Tteokbokki',
          risk: 'high',
          allergens: ['wheat', 'fish'],
          reasons: [
            { ingredient_ko: '고추장 양념', ingredient_en: 'gochujang sauce', allergen: 'wheat' },
            { ingredient_ko: '어묵', ingredient_en: 'fish cake', allergen: 'fish' },
          ],
          evidence_ko: "메뉴판에 '떡볶이'로 표기 · 고추장 양념",
          evidence_en: "Menu lists 'Tteokbokki' · gochujang sauce",
          question_ko: '떡볶이 양념에 고추장이 들어가나요? 어묵도 같이 삶으시나요?',
          question_en: 'Does the tteokbokki sauce contain gochujang? Is fish cake cooked in it too?',
          followup_ko: '어묵을 빼고 떡만 주문할 수 있나요?',
          followup_en: 'Can I order it with rice cakes only, without the fish cake?',
        },
        {
          dish_ko: '김밥',
          dish_en: 'Gimbap',
          risk: 'medium',
          allergens: ['egg', 'fish'],
          reasons: [
            { ingredient_ko: '계란말이', ingredient_en: 'rolled omelette', allergen: 'egg' },
            { ingredient_ko: '맛살', ingredient_en: 'imitation crab stick', allergen: 'fish' },
          ],
          evidence_ko: "메뉴판에 '김밥'으로 표기 · 계란말이·맛살 포함",
          evidence_en: "Menu lists 'Gimbap' · includes omelette and crab stick",
          question_ko: '김밥에 계란말이와 맛살이 들어가나요? 빼고 주실 수 있나요?',
          question_en: 'Does the gimbap include egg and imitation crab? Can you leave them out?',
          followup_ko: '우엉·단무지 양념에 밀가루나 생선 육수가 들어가나요?',
          followup_en: 'Is wheat flour or fish broth used in the burdock and radish seasoning?',
        },
      ],
      alternatives: [
        {
          dish_ko: '주먹밥',
          dish_en: 'Rice ball',
          why_ko: '밥·김가루·참기름 중심이라 밀·계란·생선·새우가 기본에 없어요. 양념에 멸치액젓이나 간장이 들어가는지만 확인하세요.',
          why_en: 'Rice, seaweed and sesame oil — no wheat, egg, fish or shrimp in the base. Just check for anchovy sauce or soy sauce in the seasoning.',
        },
        {
          dish_ko: '김밥 · 계란말이·맛살 빼고',
          dish_en: 'Gimbap without omelette and crab stick',
          why_ko: '계란말이와 맛살(어묵)을 빼고 주문할 수 있어요. 단무지·채소·밥은 밀·계란·생선·새우가 기본에 없어요.',
          why_en: 'You can order it without the omelette and crab stick. Radish, vegetables and rice have no wheat, egg, fish or shrimp in the base.',
        },
      ],
      note_ko: '분식집 메뉴판 시나리오 프리셋 결과예요. 실제 식당 레시피는 직원에게 확인하세요.',
      note_en: 'Scenario preset result for a bunsik menu. Confirm the actual recipe with staff.',
    },
  },
  {
    id: 'seafood-kalguksu',
    emoji: '🍜',
    title_ko: '해산물 · 칼국수',
    title_en: 'Seafood · Kalguksu',
    desc_ko: '조개 육수와 밀면, 튀김이 겹치는 해안가 메뉴판',
    desc_en: 'A coastal menu where shellfish broth, wheat noodles and fried shrimp overlap',
    menuText: ['바지락칼국수 11,000', '해물찜 32,000', '새우튀김 9,000', '생선구이 15,000', '계란찜 8,000', '공기밥 1,000'].join('\n'),
    allergens: ['wheat', 'shrimp', 'shellfish'],
    severity: 'severe',
    usage: { inputTokens: 1150, outputTokens: 530 },
    result: {
      menu_confidence: 'high',
      candidates: [
        {
          dish_ko: '바지락칼국수',
          dish_en: 'Clam knife-cut noodles',
          risk: 'high',
          allergens: ['wheat', 'shellfish'],
          reasons: [
            { ingredient_ko: '칼국수 면', ingredient_en: 'knife-cut wheat noodles', allergen: 'wheat' },
            { ingredient_ko: '바지락', ingredient_en: 'clams', allergen: 'shellfish' },
          ],
          evidence_ko: "메뉴판에 '바지락칼국수'로 표기 · 조개 육수",
          evidence_en: "Menu lists 'Bajirak kalguksu' · clam broth",
          question_ko: '면이 밀가루인가요? 국물에 바지락이나 다른 조개가 들어가나요?',
          question_en: 'Are the noodles made with wheat flour? Does the broth contain clams or other shellfish?',
          followup_ko: '국물은 바지락만으로 내시나요, 멸치나 게도 들어가나요?',
          followup_en: 'Is the broth made with clams alone, or are anchovy or crab added?',
        },
        {
          dish_ko: '해물찜',
          dish_en: 'Spicy braised seafood',
          risk: 'high',
          allergens: ['shellfish', 'shrimp', 'wheat'],
          reasons: [
            { ingredient_ko: '새우', ingredient_en: 'shrimp', allergen: 'shrimp' },
            { ingredient_ko: '게 · 홍합', ingredient_en: 'crab & mussel', allergen: 'shellfish' },
            { ingredient_ko: '고추장 양념', ingredient_en: 'gochujang sauce', allergen: 'wheat' },
          ],
          evidence_ko: "메뉴판에 '해물찜'으로 표기 · 해산물 + 고추장 양념",
          evidence_en: "Menu lists 'Haemul jjim' · seafood with gochujang sauce",
          question_ko: '해물찜에 새우나 게가 들어가나요? 고추장 양념에 밀가루가 들어가나요?',
          question_en: 'Does the seafood braise include shrimp or crab? Does the gochujang sauce contain wheat?',
          followup_ko: '양념에 밀가루나 전분을 따로 넣으시나요?',
          followup_en: 'Do you add wheat flour or starch to the sauce?',
        },
        {
          dish_ko: '새우튀김',
          dish_en: 'Fried shrimp',
          risk: 'high',
          allergens: ['shrimp', 'wheat'],
          reasons: [
            { ingredient_ko: '새우', ingredient_en: 'shrimp', allergen: 'shrimp' },
            { ingredient_ko: '튀김옷', ingredient_en: 'frying batter', allergen: 'wheat' },
          ],
          evidence_ko: "메뉴판에 '새우튀김'으로 표기 · 튀김 메뉴",
          evidence_en: "Menu lists 'Fried shrimp' · fried item",
          question_ko: '새우튀김 옷이 밀가루인가요? 다른 해물 튀김과 같은 기름을 쓰시나요?',
          question_en: 'Is the shrimp batter made with wheat flour? Is it fried in the same oil as other seafood?',
          followup_ko: '튀김옷에 계란이나 빵가루를 쓰시나요?',
          followup_en: 'Does the batter use egg or breadcrumbs?',
        },
      ],
      alternatives: [
        {
          dish_ko: '생선구이',
          dish_en: 'Grilled fish',
          why_ko: '생선을 구운 요리라 밀·새우·갑각류가 기본에 없어요. 같은 불판의 교차 오염과 간장 양념만 확인하세요.',
          why_en: 'Simply grilled fish — no wheat, shrimp or shellfish in the base. Check cross-contact on the grill and any soy marinade.',
        },
        {
          dish_ko: '계란찜',
          dish_en: 'Steamed egg',
          why_ko: '계란과 육수 중심이라 밀·새우·갑각류가 기본에 없어요. 새우젓·간장이나 해물 육수가 들어가는지 확인하세요.',
          why_en: 'Egg and broth — no wheat, shrimp or shellfish in the base. Check for salted shrimp, soy sauce or seafood broth.',
        },
      ],
      note_ko: '해산물 식당 메뉴판 시나리오 프리셋 결과예요. 실제 식당 레시피는 직원에게 확인하세요.',
      note_en: 'Scenario preset result for a seafood restaurant menu. Confirm the actual recipe with staff.',
    },
  },
]

export const MENU_PRESETS = RAW_PRESETS.map((p) => ({
  ...p,
  profile: { allergens: p.allergens, severity: p.severity },
  costUsd: estimateCostUsd(PRESET_MODEL_ID, p.usage.inputTokens, p.usage.outputTokens),
  krwPerUsd: USD_TO_KRW,
  modelLabel: priceFor(PRESET_MODEL_ID).label,
}))

export function findPreset(id) {
  return MENU_PRESETS.find((p) => p.id === id) ?? null
}
