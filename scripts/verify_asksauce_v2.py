#!/usr/bin/env python3
"""AskSauce 60-dish dataset v2 — full assertion verifier (2026-12-29).

Usage:
    python3 downloads/asksauce-verify-json-v2.py [path-to-json]
    (default: downloads/asksauce-korean-hidden-allergens-60-v2-2026-12-29.json)

Exit code 0 only when EVERY check passes with 0 violations.
Optional: --report out.json writes the full machine-readable result.
"""
import json, re, sys, hashlib, collections, argparse

DEFAULT = 'downloads/asksauce-korean-hidden-allergens-60-v2-2026-12-29.json'
ap = argparse.ArgumentParser()
ap.add_argument('path', nargs='?', default=DEFAULT)
ap.add_argument('--report', default=None)
args = ap.parse_args()

raw = open(args.path, 'rb').read()
data = json.loads(raw.decode('utf-8'))
meta = data['meta']
tax = data['allergen_taxonomy']
dishes = data['dishes']
codes = {t['code']: t for t in tax}
OFF = {t['code'] for t in tax if t['official_19']}
EXT = {t['code'] for t in tax if not t['official_19']}
ADDED_2028 = {'sesame', 'perilla', 'almond', 'cashew'}
violations = collections.defaultdict(list)   # rule -> [evidence]
checks = []                                  # (name, ok, detail)


def check(name, cond, detail=''):
    checks.append({'check': name, 'ok': bool(cond), 'detail': detail})
    if not cond:
        violations[name].append(detail if detail else 'failed')


def add(rule, item):
    violations[rule].append(item)


# ---------------------------------------------------------------------------
# 0. file & schema
# ---------------------------------------------------------------------------
check('dishes_count_60', len(dishes) == 60, f'{len(dishes)} dishes')
check('ids_sequential_unique', [d['id'] for d in dishes] == [f'AL60-{i:02d}' for i in range(1, 61)] and len({d['id'] for d in dishes}) == 60)
check('taxonomy_25_official19_ext6', len(tax) == 25 and len(OFF) == 19 and len(EXT) == 6, f'{len(tax)}/{len(OFF)}/{len(EXT)}')

base_keys = ['id', 'dish_ko', 'dish_en', 'category', 'visible_allergens', 'hidden_allergens',
             'hidden_source_ingredient', 'cross_contamination_risk', 'cross_contamination_note_ko',
             'cross_contamination_note_en', 'cross_contamination_by_allergen', 'staff_question_ko',
             'staff_question_en', 'question_focus_allergens', 'severity_note', 'severity_note_en',
             'for_severity', 'caution_note_ko', 'caution_note_en', 'variable_by_recipe',
             'extended_allergen_codes', 'basis_note_ko', 'basis_note_en', 'disclaimer_ko', 'disclaimer_en',
             'review_status', 'reviewed_by', 'reviewed_at', 'data_version', 'updated_at']
str_keys = ['dish_ko', 'dish_en', 'category', 'cross_contamination_note_ko', 'cross_contamination_note_en',
            'staff_question_ko', 'staff_question_en', 'severity_note', 'severity_note_en',
            'caution_note_ko', 'caution_note_en', 'basis_note_ko', 'basis_note_en', 'disclaimer_ko', 'disclaimer_en']
for d in dishes:
    for k in base_keys:
        if k not in d:
            add('missing_required_key', (d.get('id'), k))
    for k in str_keys:
        if not isinstance(d.get(k), str) or not d[k].strip():
            add('empty_required_string', (d.get('id'), k))
check('all_required_keys_present', not violations['missing_required_key'] and not violations['empty_required_string'],
      f"missing={len(violations['missing_required_key'])} empty={len(violations['empty_required_string'])}")

# taxonomy fields
for t in tax:
    c = t['code']
    if t['official_19']:
        if not (t.get('official_label_en') or '').strip():
            add('taxonomy_official_label_en_missing', c)
    else:
        if not (t.get('note_en') or '').strip() or not (t.get('note_ko') or '').strip():
            add('taxonomy_extended_note_en_missing', c)
    if c in ADDED_2028:
        if t.get('effective_from') != '2028-01-01' or t.get('is_2028_addition') is not True:
            add('taxonomy_2028_effective_from_missing', c)
    else:
        if t.get('is_2028_addition') is not False:
            add('taxonomy_2028_flag_stray', c)
check('taxonomy_v2_fields', not (violations['taxonomy_official_label_en_missing'] or violations['taxonomy_extended_note_en_missing']
                                or violations['taxonomy_2028_effective_from_missing'] or violations['taxonomy_2028_flag_stray']))

# ---------------------------------------------------------------------------
# 1. structural integrity (v1 audit level)
# ---------------------------------------------------------------------------
enum_bad = []
src_count, all_count = [], []
used_any, used_hidden, used_visible = collections.Counter(), collections.Counter(), collections.Counter()
empty_source, dup_source, dup_inner, unknown_code = [], [], [], []
hidden_mismatch, ext_mismatch, overlap = [], [], []
for d in dishes:
    did = d['id']
    V, H = d['visible_allergens'], d['hidden_allergens']
    for a in list(V) + list(H):
        if a not in codes:
            unknown_code.append((did, a))
    if set(V) & set(H):
        overlap.append((did, sorted(set(V) & set(H))))
    for a in V:
        used_visible[a] += 1; used_any[a] += 1
    for a in H:
        used_hidden[a] += 1; used_any[a] += 1
    union = set()
    seen_src = set()
    for s in d['hidden_source_ingredient']:
        al = s.get('allergens')
        if not isinstance(al, list) or len(al) == 0:
            empty_source.append((did, s.get('source_ko'))); continue
        if len(al) != len(set(al)):
            dup_inner.append((did, s['source_ko']))
        for a in al:
            if a not in codes:
                unknown_code.append((did, a))
            union.add(a)
        if s.get('commonness') not in ('common', 'varies'):
            enum_bad.append((did, 'commonness', s.get('commonness')))
        if not str(s.get('source_ko', '')).strip() or not str(s.get('source_en', '')).strip():
            enum_bad.append((did, 'empty_source_text', s.get('source_ko')))
        if s.get('source_ko') in seen_src:
            dup_source.append((did, s.get('source_ko')))
        seen_src.add(s.get('source_ko'))
    if set(H) != (union - set(V)):
        hidden_mismatch.append((did, sorted(set(H) ^ (union - set(V)))))
    exp_ext = sorted((set(V) | set(H)) & EXT)
    if sorted(d['extended_allergen_codes']) != exp_ext:
        ext_mismatch.append((did, d['extended_allergen_codes'], exp_ext))
    if d['cross_contamination_risk'] not in ('low', 'medium', 'high'):
        enum_bad.append((did, 'cross_risk', d['cross_contamination_risk']))
    if not isinstance(d['variable_by_recipe'], bool):
        enum_bad.append((did, 'variable_by_recipe', d['variable_by_recipe']))
    src_count.append(len(d['hidden_source_ingredient']))
    all_count.append(len(set(V) | set(H)))

for name, items in [('unknown_code', unknown_code), ('visible_hidden_overlap', overlap), ('empty_source_allergens', empty_source),
                    ('duplicate_allergen_in_source', dup_inner), ('duplicate_source_in_dish', dup_source),
                    ('hidden_not_union_minus_visible', hidden_mismatch), ('extended_codes_mismatch', ext_mismatch),
                    ('enum_errors', enum_bad)]:
    check(name + '_zero', len(items) == 0, f'{len(items)} issues' + (f' e.g. {items[:3]}' if items else ''))

# ---------------------------------------------------------------------------
# 2. v2 rule: one deciding question
# ---------------------------------------------------------------------------
ING_WORDS = ['고추장', '간장', '된장', '쌈장', '춘장', '굴소스', '새우젓', '멸치액젓', '액젓', '멸치', '다시마', '복합조미료', '다시다',
             '치즈', '버터', '우유', '계란', '지단', '참기름', '참깨', '깨', '들깨', '소면', '라면', '우동', '떡', '어묵', '게맛살', '크래미',
             '햄', '스팸', '베이컨', '소시지', '소고기', '쇠고기', '돼지고기', '닭고기', '편육', '굴', '바지락', '홍합', '조개', '오징어',
             '새우', '게', '참치', '땅콩', '아몬드', '호두', '잣', '김치', '두부', '만두', '다대기', '고춧가루', '케첩', '카레', '우스터소스',
             '타르타르소스', '빵가루', '부침가루', '튀김가루', '밀가루', '김말이', '해물', '찹쌀', '버섯', '양파', '마늘']
qko = [d['staff_question_ko'] for d in dishes]
qen = [d['staff_question_en'] for d in dishes]
for d in dishes:
    did = d['id']
    nko, nen = d['staff_question_ko'].count('?'), d['staff_question_en'].count('?')
    if nko != 1: add('question_must_have_exactly_one_qmark_ko', (did, nko, d['staff_question_ko']))
    if nen != 1: add('question_must_have_exactly_one_qmark_en', (did, nen, d['staff_question_en']))
    if nko != nen: add('question_qmark_ko_en_diff', (did, nko, nen))
    if len(d['staff_question_ko']) > 40: add('question_ko_too_long', (did, len(d['staff_question_ko']), d['staff_question_ko']))
    if d['dish_ko'] not in d['staff_question_ko']: add('question_ko_missing_dish_name', (did, d['dish_ko']))
    src_text = ' '.join(s['source_ko'] for s in d['hidden_source_ingredient']) + ' ' + ' '.join(s['source_en'] for s in d['hidden_source_ingredient'])
    name_text = d['dish_ko'] + ' ' + d['dish_en']
    miss = sorted({w for w in ING_WORDS if w in d['staff_question_ko'] and w not in src_text and w not in name_text})
    if miss: add('question_mentions_ingredient_not_in_chain', (did, d['dish_ko'], miss, d['staff_question_ko']))
    # question focus allergens must exist in V ∪ H
    for a in d['question_focus_allergens']:
        if a not in set(d['visible_allergens']) | set(d['hidden_allergens']):
            add('question_focus_allergen_not_in_dish', (did, a))
for q, n in collections.Counter(qko).items():
    if n > 1: add('duplicate_question_ko', [x['id'] for x in dishes if x['staff_question_ko'] == q])
for q, n in collections.Counter(qen).items():
    if n > 1: add('duplicate_question_en', [x['id'] for x in dishes if x['staff_question_en'] == q])
for r in ['question_must_have_exactly_one_qmark_ko', 'question_must_have_exactly_one_qmark_en', 'question_qmark_ko_en_diff',
          'question_ko_too_long', 'question_ko_missing_dish_name', 'question_mentions_ingredient_not_in_chain',
          'question_focus_allergen_not_in_dish', 'duplicate_question_ko', 'duplicate_question_en']:
    check(r + '_zero', len(violations[r]) == 0, f'{len(violations[r])} issues' + (f' e.g. {violations[r][:2]}' if violations[r] else ''))

# ---------------------------------------------------------------------------
# 3. v2 rule: severity notes name every allergen (KO tokens / EN tokens)
# ---------------------------------------------------------------------------
sev_tok_ko = {
    'egg': r'계란|달걀|알류', 'milk': r'우유|치즈|버터|분유|연유|아이스크림|슈크림',
    'buckwheat': r'메밀', 'peanut': r'땅콩', 'soy': r'대두|두부|된장|간장|고추장|쌈장|춘장|콩고물|콩',
    'wheat': r'밀|면|빵|떡|어묵|튀김옷|만두피|부침|라면|우동|소면|당면|춘장|고추장|간장',
    'mackerel': r'고등어', 'crab': r'게(?!맛)', 'shrimp': r'새우', 'pork': r'돼지|햄|스팸|베이컨|소시지|편육|순대',
    'peach': r'복숭아', 'tomato': r'토마토|케첩|베이크드빈스', 'sulfites': r'아황산', 'walnut': r'호두',
    'chicken': r'닭|치킨', 'beef': r'쇠고기|소고기|사골|소갈비|차돌|불고기|우스터',
    'squid': r'오징어', 'shellfish': r'조개|굴|홍합|바지락|전복|굴소스|굴젓',
    'pine_nut': r'잣', 'fish': r'생선|멸치|액젓|어묵|게맛살|참치|다시마|까나리|우스터|명태|대구|해물',
    'octopus': r'낙지|문어|주꾸미', 'sesame': r'참깨|참기름|깨|들깨', 'perilla': r'들깨',
    'almond': r'아몬드', 'cashew': r'캐슈',
}
sev_tok_en = {
    'egg': r'\begg', 'milk': r'milk|cheese|butter|cream|custard|yogurt', 'buckwheat': r'buckwheat',
    'peanut': r'peanut', 'soy': r'\bsoy|tofu|doenjang|gochujang|ganjang|ssamjang|chunjang|bean',
    'wheat': r'wheat|flour|noodle|bread|dumpling|batter|panko|ramyeon|ramen|udon|tteok|rice cake|eomuk|fish cake|pancake',
    'mackerel': r'mackerel', 'crab': r'\bcrab', 'shrimp': r'shrimp', 'pork': r'pork|ham|spam|bacon|sausage|sundae',
    'peach': r'peach', 'tomato': r'tomato|ketchup|baked bean', 'sulfites': r'sulfite', 'walnut': r'walnut',
    'chicken': r'chicken', 'beef': r'beef|brisket|short rib|ox bone|galbi',
    'squid': r'squid', 'shellfish': r'shellfish|clam|oyster|mussel|abalone',
    'pine_nut': r'pine nut', 'fish': r'fish|anchovy|fish sauce|fish cake|crab stick|tuna|kelp|worcestershire',
    'octopus': r'octopus|nakji', 'sesame': r'sesame|perilla', 'perilla': r'perilla',
    'almond': r'almond', 'cashew': r'cashew',
}
for d in dishes:
    did = d['id']
    alls = sorted(set(d['visible_allergens']) | set(d['hidden_allergens']))
    mk = [a for a in alls if not re.search(sev_tok_ko[a], d['severity_note'])]
    me = [a for a in alls if not re.search(sev_tok_en[a], d['severity_note_en'], flags=re.I)]
    if mk: add('severity_note_ko_missing_allergen', (did, d['dish_ko'], mk))
    if me: add('severity_note_en_missing_allergen', (did, d['dish_ko'], me))
    if '중증' not in d['severity_note']: add('severity_note_ko_missing_중증', did)
    if not re.search(r'주문하지 마세요|주문 금지|먹지 마세요|마시지 마세요', d['severity_note']):
        add('severity_note_ko_missing_action', did)
    if not re.search(r'do not order|avoid', d['severity_note_en'], flags=re.I):
        add('severity_note_en_missing_action', did)
    if d.get('for_severity') != 'severe': add('for_severity_not_severe', did)
    ca = [a for a in alls if not re.search(sev_tok_ko[a], d['caution_note_ko'])]
    if ca: add('caution_note_ko_missing_allergen', (did, ca))
check('severity_note_full_allergen_coverage', not any(violations[k] for k in
      ['severity_note_ko_missing_allergen', 'severity_note_en_missing_allergen', 'severity_note_ko_missing_중증',
       'severity_note_ko_missing_action', 'severity_note_en_missing_action', 'for_severity_not_severe',
       'caution_note_ko_missing_allergen']))

# ---------------------------------------------------------------------------
# 4. v2 rule: cross-contamination per allergen, dish risk = max
# ---------------------------------------------------------------------------
RISK_ORDER = {'low': 1, 'medium': 2, 'high': 3}
VEH = r'튀김기|철판|불판|웍|국자|솥|양념 통|양념통|칼|도마|접시|그릇|뚝배기|기름|팬|렌지|공용|같은|공유|재사용|나눠|섞|위험|혼입'
xnote_ko = []
for d in dishes:
    did = d['id']
    alls = set(d['visible_allergens']) | set(d['hidden_allergens'])
    per = d['cross_contamination_by_allergen']
    if set(per.keys()) != alls:
        add('cross_contamination_by_allergen_coverage', (did, sorted(alls - set(per.keys())), sorted(set(per.keys()) - alls)))
    for c, v in per.items():
        if v.get('risk') not in RISK_ORDER: add('cross_by_allergen_bad_risk', (did, c, v.get('risk')))
        for f in ('via_ko', 'via_en', 'note_ko', 'note_en'):
            if not str(v.get(f, '')).strip(): add('cross_by_allergen_empty_field', (did, c, f))
        if c in sev_tok_ko and not re.search(sev_tok_ko[c], v.get('note_ko', '')): add('cross_by_allergen_note_ko_missing_allergen', (did, c))
    if per:
        mx = max(RISK_ORDER[v['risk']] for v in per.values())
        if mx != RISK_ORDER[d['cross_contamination_risk']]: add('dish_cross_risk_not_max_of_per_allergen', (did, d['cross_contamination_risk'], mx))
    if not re.search(VEH, d['cross_contamination_note_ko']): add('cross_note_ko_no_vehicle_keyword', did)
    if not re.search(r'shar|same|common|fryer|grill|griddle|wok|ladle|utensil|pot|cross|stock|contamin|shared|reuse|mix', d['cross_contamination_note_en'], flags=re.I):
        add('cross_note_en_no_keyword', did)
    if not any(re.search(sev_tok_ko[a], d['cross_contamination_note_ko']) for a in alls): add('cross_note_ko_names_zero_allergen', did)
    xnote_ko.append(d['cross_contamination_note_ko'])
for q, n in collections.Counter(xnote_ko).items():
    if n > 1: add('cross_note_ko_duplicate', [x['id'] for x in dishes if x['cross_contamination_note_ko'] == q])
for r in ['cross_contamination_by_allergen_coverage', 'cross_by_allergen_bad_risk', 'cross_by_allergen_empty_field',
          'cross_by_allergen_note_ko_missing_allergen', 'dish_cross_risk_not_max_of_per_allergen', 'cross_note_ko_no_vehicle_keyword',
          'cross_note_en_no_keyword', 'cross_note_ko_names_zero_allergen', 'cross_note_ko_duplicate']:
    check(r + '_zero', len(violations[r]) == 0, f'{len(violations[r])} issues' + (f' e.g. {violations[r][:2]}' if violations[r] else ''))

# ---------------------------------------------------------------------------
# 5. v2 rule: variable_by_recipe derived, coverage, 2028 / 19 notes, wording
# ---------------------------------------------------------------------------
for d in dishes:
    did = d['id']
    any_var = any(s['commonness'] == 'varies' for s in d['hidden_source_ingredient'])
    if d['variable_by_recipe'] != any_var:
        add('variable_by_recipe_mismatch', (did, d['variable_by_recipe'], any_var))

used = set(used_any)
missing_off = sorted(OFF - used)
missing_2028 = sorted(ADDED_2028 - used)
if missing_off: add('official_19_uncovered', missing_off)
if missing_2028: add('added_2028_uncovered', missing_2028)
cov = meta.get('coverage', {})
if cov.get('official_19_covered') != 19 or cov.get('official_19_missing') != []: add('meta_coverage_official_mismatch', cov)
if cov.get('added_2028_covered') != 4 or cov.get('added_2028_missing') != []: add('meta_coverage_2028_mismatch', cov)

for d in dishes:
    did = d['id']
    codes_set = set(d['visible_allergens']) | set(d['hidden_allergens'])
    if codes_set & ADDED_2028:
        if '2028' not in d['basis_note_ko']: add('basis_note_ko_missing_2028_text', did)
        if '2028' not in d['basis_note_en']: add('basis_note_en_missing_2028_text', did)
    if codes_set & {'fish', 'octopus'}:
        if '19종' not in d['basis_note_ko']: add('basis_note_ko_missing_19_text', did)
        if '19' not in d['basis_note_en']: add('basis_note_en_missing_19_text', did)
    if d.get('review_status') != 'unreviewed': add('review_status_invalid', (did, d.get('review_status')))
    if d.get('discriminator'): add('unexpected', did)

safe_re = re.compile(r'\bsafe\b|안전해요|안전합니다|안전하게|위험 없음|allergen-free|guaranteed|Safe places|Safer picks', re.I)
for d in dishes:
    blob = json.dumps(d, ensure_ascii=False)
    for m in safe_re.finditer(blob):
        add('misleading_safe_wording_in_dish', (d['id'], m.group(0)))
    if '유발물질이 없' in blob: add('no_allergen_wording', d['id'])
    if re.search(r'\)이(?!\()', d['severity_note'] + d['caution_note_ko'] + d['cross_contamination_note_ko']): add('korean_particle_typo', d['id'])
check('variable_by_recipe_consistent', len(violations['variable_by_recipe_mismatch']) == 0)
check('coverage_official_19_of_19', len(missing_off) == 0, f'missing={missing_off}')
check('coverage_added_2028_4_of_4', len(missing_2028) == 0, f'missing={missing_2028}')
check('meta_coverage_matches', not violations['meta_coverage_official_mismatch'] and not violations['meta_coverage_2028_mismatch'])
check('2028_and_19_basis_text', not any(violations[k] for k in ['basis_note_ko_missing_2028_text', 'basis_note_en_missing_2028_text',
                                                               'basis_note_ko_missing_19_text', 'basis_note_en_missing_19_text']))
check('review_status_all_unreviewed', len(violations['review_status_invalid']) == 0)
check('misleading_safe_wording_zero', not violations['misleading_safe_wording_in_dish'] and not violations['no_allergen_wording'],
      f"{len(violations['misleading_safe_wording_in_dish'])} hits")
check('korean_particle_typo_zero', len(violations['korean_particle_typo']) == 0)

# ---------------------------------------------------------------------------
# 6. meta.stats recomputation
# ---------------------------------------------------------------------------
recomputed = {
    'total_dishes': len(dishes),
    'by_category': dict(collections.Counter(d['category'] for d in dishes)),
    'hidden_allergen_mentions': dict(used_hidden.most_common()),
    'visible_allergen_mentions': dict(used_visible.most_common()),
    'cross_contamination_risk_counts': dict(collections.Counter(d['cross_contamination_risk'] for d in dishes)),
    'variable_by_recipe_counts': {'true': sum(1 for d in dishes if d['variable_by_recipe']), 'false': sum(1 for d in dishes if not d['variable_by_recipe'])},
    'dishes_with_extended_codes': sum(1 for d in dishes if d['extended_allergen_codes']),
    'extended_code_mentions': dict(collections.Counter(a for d in dishes for a in d['extended_allergen_codes']).most_common()),
    'top_hidden_source_ingredients': dict(collections.Counter(s['source_ko'] for d in dishes for s in d['hidden_source_ingredient']).most_common(15)),
    'dishes_whose_hidden_allergens_include_soy': used_hidden['soy'],
    'dishes_whose_hidden_allergens_include_wheat': used_hidden['wheat'],
    'dishes_whose_hidden_allergens_include_shrimp': used_hidden['shrimp'],
    'dishes_whose_hidden_allergens_include_fish': used_hidden['fish'],
    'dishes_whose_hidden_allergens_include_milk': used_hidden['milk'],
    'dishes_whose_hidden_allergens_include_egg': used_hidden['egg'],
    'dishes_whose_hidden_allergens_include_peanut': used_hidden['peanut'],
    'dishes_whose_hidden_allergens_include_mackerel': used_hidden['mackerel'],
    'dishes_whose_hidden_allergens_include_sulfites': used_hidden['sulfites'],
    'dishes_whose_hidden_allergens_include_cashew': used_hidden['cashew'],
}
stats_mismatch = []
for k, v in recomputed.items():
    if meta['stats'].get(k) != v:
        stats_mismatch.append((k, meta['stats'].get(k), v))
for k, v in recomputed.items():
    if k not in meta['stats']:
        stats_mismatch.append((k, None, v))
if stats_mismatch: add('meta_stats_mismatch', stats_mismatch)
check('meta_stats_recomputed_match', len(stats_mismatch) == 0, f'{len(stats_mismatch)} mismatches')

check('meta_safety_rules_8', len(meta.get('safety_rules') or []) == 8, f"{len(meta.get('safety_rules') or [])}")
check('meta_disclaimer_present', bool(meta.get('disclaimer_ko')) and bool(meta.get('disclaimer_en')))
check('meta_version_2', meta.get('version') == '2.0.0')
check('meta_changelog_present', bool(meta.get('changelog')))
check('meta_methodology_present', bool(meta.get('methodology')) and meta['methodology'].get('review_status') == 'unreviewed')
check('meta_visible_rule_notes', len((meta.get('visible_rule_notes') or {}).get('exceptions', [])) == 10)

# ---------------------------------------------------------------------------
# summary
# ---------------------------------------------------------------------------
total_violations = sum(len(v) for v in violations.values())
result = {
    'file': args.path,
    'bytes': len(raw),
    'sha256': hashlib.sha256(raw).hexdigest(),
    'checks_total': len(checks),
    'checks_passed': sum(1 for c in checks if c['ok']),
    'violations_total': total_violations,
    'violations': {k: v for k, v in violations.items() if v},
    'stats': {
        'dishes': len(dishes),
        'official_19_covered': len(OFF & used),
        'added_2028_covered': len(ADDED_2028 & used),
        'question_qmark_ko_total': sum(q.count('?') for q in qko),
        'distinct_questions_ko': len(set(qko)),
        'distinct_questions_en': len(set(qen)),
        'severity_ko_all_named': 60 - len(violations['severity_note_ko_missing_allergen']),
        'severity_en_all_named': 60 - len(violations['severity_note_en_missing_allergen']),
        'per_allergen_cross_covered_dishes': sum(1 for d in dishes if set(d['cross_contamination_by_allergen'].keys()) == set(d['visible_allergens']) | set(d['hidden_allergens'])),
        'variable_true': sum(1 for d in dishes if d['variable_by_recipe']),
        'variable_false': sum(1 for d in dishes if not d['variable_by_recipe']),
        'cross_risk_counts': dict(collections.Counter(d['cross_contamination_risk'] for d in dishes)),
        'dishes_with_2028_code': sum(1 for d in dishes if set(d['extended_allergen_codes']) & ADDED_2028),
        'dishes_with_ext19_code': sum(1 for d in dishes if set(d['extended_allergen_codes']) & {'fish', 'octopus'}),
    },
    'checks': checks,
}
txt = json.dumps(result, ensure_ascii=False, indent=1)
if args.report:
    open(args.report, 'w', encoding='utf-8').write(txt + '\n')
print(f"AskSauce v2 verify — {args.path}")
print(f"SHA256 {result['sha256']} · {result['bytes']} bytes")
print(f"checks passed {result['checks_passed']}/{result['checks_total']} · violations {result['violations_total']}")
for k, v in result['violations'].items():
    print(f"  ✗ {k}: {len(v)} → {v[:3]}")
print(json.dumps(result['stats'], ensure_ascii=False, indent=1))
sys.exit(0 if total_violations == 0 else 1)
