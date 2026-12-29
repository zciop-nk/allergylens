# Submission evidence — capture slots

Screenshots for the **AWS Amplify Your Ideas Hackathon 2027** Ship Gate and the
required **AWS Agent Toolkit `aws-amplify` skill** evidence go in this folder
with the exact file names below. Empty slots are still ⬜ — replace the file and
flip the status when captured. Do not put account numbers, secrets, emails or
other people's data in a screenshot.

| Status | File name | What must be visible | How |
|---|---|---|---|
| ⬜ | `01_amplify_skill_install.png` | Terminal running `aws agent-toolkit add-skill --skill-name aws-amplify` and its success output | Run the command from README §4.1; screenshot the terminal |
| ⬜ | `02_amplify_skill_list.png` | The installed skill listed (`aws agent-toolkit skills list` or the output the CLI gives), with `aws-amplify` and its version | Run the list command after install |
| ⬜ | `03_amplify_skill_used.png` | The skill **actually in use** during this build/deploy — the command or doc/output it produced for AllergyLens (for example an `aws amplifygen3` step or the Gen 3 guidance it returned) | Screenshot while using the skill; keep the AllergyLens command line visible |
| ⬜ | `04_amplifygen3_deploy.png` | `aws amplifygen3 deploy --env production` succeeding | Terminal after deploy |
| ⬜ | `05_live_url.png` | The public URL loading the app with 200 | Browser address bar + app screen |
| ⬜ | `06_github_repo_license.png` | Public `zciop-nk/allergylens` repo with README and the MIT `LICENSE` | Repo top page |
| ⬜ | `07_youtube_description.png` | YouTube description whose **first line** is `#AWSAmplifyCompetition` | Video settings / description box |
| ⬜ | `08_article_published.png` | Builder Center article (≥ 500 words) published under the hackathon | Article page |
| ⬜ | `09_category_selected.png` | The single chosen category tag on the submission form | Submission form |
| ⬜ | `10_tts_question_card.png` | Staff Question Card showing the read-aloud button (and its speaking state if possible) | Open a scenario preset → tap a candidate |
| ⬜ | `11_scenario_presets.png` | The three menu scenario presets on the Scan screen (한정식·된장찌개 / 분식·김밥 / 해산물·칼국수) | Scan tab, before scanning |
| ⬜ | `12_cost_footnote.png` | Result footnote: per-scan ₩/$ + tokens and the 1,000-scans/month estimate | After a scan or preset result |
| ⬜ | `13_kitchen_answer_card.png` | Kitchen Answer Card after a 3-button staff answer — red contradiction warning + `unconfirmed · 재사용 금지` locks | Demo scan → candidate → `아니요, 없어요` → capture `.kitchen-card` (local copy: `docs/captures/v3/05-kitchen-answer-card.png`) |

## Notes for the submission text

- The rules require evidence that the **Amplify skill** was installed *and used* — both `01`/`02` (install)
  and `03` (used) are required; an install screenshot alone is not enough.
- The demo video must keep its first description line as `#AWSAmplifyCompetition` and say
  **"AWS Amplify Your Ideas"** aloud.
- Category choice guide: README §8 (`Daily life enhancement` vs `Social good` vs `Commercial potential`).
