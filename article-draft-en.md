# The question is the product: building AllergyLens with AWS Amplify Gen 3

**Category:** Daily life enhancement (default — see *Category choice guide* below for `Social good` and `Commercial potential`)
**Repository:** https://github.com/zciop-nk/allergylens
**Live app:** https://allergylens.amplify.app (add after `aws amplifygen3 deploy --env production`)
**Tags:** `#AWSAmplifyCompetition` · `#AWSAmplify` · `#AmazonBedrock` · `#BuildOnAWS`

> Builder Center draft (~1,500 words; the requirement is 500+). Written for the **AWS Amplify Your Ideas** hackathon article requirement:
> problem & build overview · the "aha" moment · tips that helped · what I learned and what I would do differently ·
> running costs · category · links.

---

## The three-second problem

You sit down at a restaurant with a food allergy. The menu is a wall of stews, pastes and fried things, and none of
it says "soy" — it says *doenjang*, *gochujang*, *ganjang*, which are all soy, and *tumyeong* batter, which is wheat.
Meanwhile the server is already walking toward you. You have about three seconds before you have to say something.

I am a design-engineering student, and I have watched this exact moment many times. The usual advice — "just ask the
staff" — is right, but it is missing the tool. What do you ask? How do you ask it without a ten-minute lecture on
Korean fermented pastes? And what do you order if the answer is "I'm not sure"?

That gap is **AllergyLens**.

## What I built

AllergyLens is a mobile-first web app. You set your allergen profile once (soy, wheat, shrimp, egg, milk, peanut,
walnut, shellfish) and how severe each is. At a restaurant you photograph the menu. The app comes back with three
things — and deliberately not a fourth:

1. **Risk candidates with reasons.** Not a verdict, a short list: *doenjang stew — high risk — doenjang (soy),
   gochujang (wheat)*. Three real Korean menu scenarios — a hanjeongsik table (된장찌개), a bunsik counter
   (김밥·떡볶이) and a seafood kalguksu house (바지락칼국수) — open with one tap so a visitor can compare the whole
   result without photographing anything first, each with its own allergen profile and expected API cost.
2. **A Staff Question Card.** One large, calm screen you can hand to the person behind the counter: "Does this sauce
   contain sesame oil or soy sauce?" — with three big buttons they can point to: **Contains it / Does not / Not
   sure**. A **one-tap read-aloud button** uses the browser's built-in Web Speech API (`ko-KR` / `en-US`) to speak
   the question so staff can hear it over a noisy dining room; on a browser without speech synthesis the card shows a
   plain fallback line instead of a dead button.
3. **Two safer alternatives from the same menu**, with the reason each is safer.

The fourth thing AllergyLens refuses to be is a safety oracle. No photo can prove what is in a restaurant kitchen, so
the app never prints "safe". Every screen carries the same line: *this does not decide whether the food is safe; it
gives you the candidates and the question.*

## The "aha" moment: from verdict to question

The first version I sketched was a classifier: photo in, red/green verdict out. It demoed beautifully for about two
minutes — until I tried to write down what a green "safe" badge would actually mean. The model had never seen the
kitchen. The safest honest output was "I don't know", which is useless to a hungry person.

So I flipped the product. Instead of asking the model *"is this dish safe?"*, I ask it *"which dishes probably
contain one of these allergens, and what is the most useful single question to ask a human about each one?"* The
answer becomes a card you can hold up across a table.

The detail that made the whole thing click was the **"Not sure" button**. Early on I treated "not sure" as an error
state. Then I realised it is the most common answer a busy server gives — and it is actually useful information:
"not sure about the sauce" means *ask about the sauce specifically*. Tapping "Not sure" on the card swaps in a
second, more concrete question ("Is soy sauce or sesame oil added to the sauce at the end?"). That one interaction
turned the question card into a small state machine — a guest, a server, and three honest states — and that, not the
model, is the product.

## How it works

The whole app runs on **AWS Amplify Gen 3** — the new `aws amplifygen3` CLI and the Gen 3 backend (managed hosting,
PostgreSQL 17, Better Auth sign-in, a PostgREST-compatible Data API, and service integrations):

- **Auth:** email + password through Amplify's managed auth. Every row in the database carries
  `owner_id text not null default auth.uid()`.
- **Data:** three Postgres tables — `allergy_profiles`, `safe_places` (the "I ate safely here" journal) and
  `scan_events` (tokens and cost per scan). Row-level security policies of the form
  `((select auth.uid()) = owner_id)` mean the browser can only ever see the signed-in user's rows. The schema lives
  in `migrations/0001_init.sql`, committed to the repo.
- **Server route:** one Node.js route, `/api/scan`, written as a small Hono app and served by Amplify's Node.js
  adapter. It validates the upload, builds the prompt, calls Bedrock and returns structured JSON plus the token
  usage.
- **Bedrock:** connected as a Gen 3 **integration** —
  `aws amplifygen3 integration connect bedrock --name allergy-vision --arn …/us.amazon.nova-2-lite-v1:0`.
  Amplify injects `BEDROCK_MODEL_ID` and `BEDROCK_REGION` and grants the deployment access to exactly that model.
  No API keys anywhere in the app.
- **Model call:** the Converse API with an image block (the compressed menu photo) and a text block (the system
  prompt + the user's allergen list), `temperature: 0.2`, `maxTokens: 1200`. Amazon Nova 2 Lite handles text and
  image, and a menu photo is billed as a flat 230 tokens.

One design decision I would defend in any review: the model is asked for **Korean and English text in the same
response** — the question for the staff, the dish name, the evidence. A translation step later would add latency to
the one moment where latency matters.

## Tips that helped

- **Make the schema your prompt.** The JSON contract in `server/prompt.mjs` mirrors the UI card exactly: `dish_ko`,
  `dish_en`, `risk`, `allergens[]`, `reasons[]`, `evidence`, `question_ko/en`, `followup_ko/en`, plus two
  alternatives. When the output shape is the card, there is no glue code and no hallucinated fields.
- **Keep the profile small and yours.** The prompt only receives the user's allergen list and severity from their
  own profile row — never anyone else's data.
- **Use `aws amplifygen3 local run`.** A real Postgres, auth and Data API in Docker on my laptop, with the Vite dev
  server wired to it. It made the RLS policies testable in minutes rather than after a deploy.
- **Log the provider's error body.** When Bedrock says "403", the error's `message` says nothing; the response body
  says which permission or model. `aws amplifygen3 logs get --env preview --deployment-id <id>` shows it.
- **Treat cost as a UI element.** The token usage returned by Converse goes straight into the result screen and into
  `scan_events`, so the cost footnote is computed, not typed.
- **Design the card to be held up, not tapped.** The Staff Question Card uses 32–40 px text, high contrast and
  three giant states, because the person reading it is standing a metre away with a tray.

## What I learned — and what I would do differently

- **A multimodal model is confidently wrong about hidden ingredients.** It knows that doenjang is soy; it cannot know
  whether the house dressing has soy sauce. That is why the language everywhere is "candidate" and "likely", and why
  the answer options include "not sure".
- **Gen 3 documentation is new.** The Gen 2 AI Kit routes (`a.generation()`, `a.conversation()`) do not exist in Gen
  3; on Gen 3 the AI story is the Bedrock integration plus a server route. Reading the Gen 3 user guide first saved
  me from porting Gen 2 snippets that would never build.
- **I would ship the question card first.** I spent too long on the profile screen. The question card alone, with a
  typed dish name, is already useful — build the smallest useful loop, then add the photo.
- **Test menus in bad light.** Menu boards at night, laminated reflections, handwritten specials — the first demo
  only worked on my flat white-background test page. Real photos forced a "could not read this menu" state, and that
  state is now one of the nicer screens in the app.

## Running costs

Everything below is measured or from the list prices checked on 18 December 2026 (us-east-1, USD).

| Item | Rate | What one scan uses | Cost |
|---|---|---|---|
| Amazon Bedrock — Nova 2 Lite input | $0.33 / 1M tokens | ~1,150 tokens (incl. 230-token image) | $0.00038 |
| Amazon Bedrock — Nova 2 Lite output | $2.75 / 1M tokens | ~500 tokens of JSON | $0.00138 |
| **One scan, total** | | | **≈ $0.0018 (about ₩2.5)** |
| AWS Amplify Gen 3 — Basic plan | **$0 / month** | hosting, auth, Postgres, Data API | $0 within allowances |
| Amazon S3 (optional photo history) | ~$0.023 / GB-month | not used in the MVP | — |

The Amplify Basic plan includes 5 vCPU-hours of compute (including builds), 400 GB-hours of memory, 1 million CDN
requests, 100 GB of data transfer, 100 BCU-hours of backend compute per backend and 2 GB-months of database
storage — far more than a hackathon prototype touches. A month of home use (30 scans) costs about **$0.05**. Three
hundred scans cost about **$0.53**. Three thousand scans — a busy public prototype — cost about **$5.30**, still on
the free Amplify plan. If I wanted it cheaper, switching the same prompt to Nova Lite ($0.06 in / $0.24 out per 1M)
would bring one scan to roughly **$0.0002**, at some cost in reasoning quality on messy menus.

On the result screen the footnote shows **tokens, USD and KRW for this scan** and, on the next line, the **1,000-scan
monthly estimate** (≈ ₩2,457 / $1.76 for Nova 2 Lite). The one line I did not expect to be proud of: the app shows this
number to the user on every result ("this scan: ≈ ₩2.5 ($0.0018) · 1,150 in / 500 out tokens"). Running costs are part
of the product, not a footnote in a spreadsheet.

## Category choice guide

Only one category tag can be submitted. Which one fits AllergyLens:

| Category | What it rewards | Fit for AllergyLens |
|---|---|---|
| **Daily life enhancement** (default) | A consumer tool that makes an everyday task easier for one person | Strongest — a diner with an allergy at the table, mobile-first screens, ko/en toggle |
| **Social good** | Public benefit, access or safety impact beyond the paying user | Real — allergy safety for diners who cannot read Korean, ₩0 per scan on the free tier, MIT-licensed question card others can reuse. Pick it only if Daily life is crowded and the impact story (named user, free access, open-source share) is written out |
| **Commercial potential** | A believable market and business | Weaker today — a per-table restaurant "guest mode" is a roadmap idea, not a shipped feature |

**Chosen category:** Daily life enhancement. I will check the Builder Center gallery in early January, count entries per
category and keep this tag unless Daily life is visibly crowded and the Social good story is stronger.

## Submission checklist (Ship Gate)

- [ ] ① **Amplify skill (required evidence):** `aws agent-toolkit add-skill --skill-name aws-amplify` installed and
      **used** — screenshots in `docs/submission-evidence/`:
      `01_amplify_skill_install.png` (install command + output), `02_amplify_skill_list.png` (skill listed),
      `03_amplify_skill_used.png` (skill in use during the build/deploy)
- [ ] ② Deployed with AWS Amplify **Gen 3** (`aws amplifygen3 deploy --env production`) — `04_amplifygen3_deploy.png`
- [ ] ③ Public URL alive for the judging period — `05_live_url.png`
- [ ] ④ Public GitHub repo with README + OSI license (MIT) — `06_github_repo_license.png`
- [ ] ⑤ Video < 3 min, competition name spoken, YouTube description line 1 = `#AWSAmplifyCompetition` —
      `07_youtube_description.png`
- [ ] ⑥ This Builder Center article ≥ 500 words, pinned under the hackathon — `08_article_published.png`
- [ ] ⑦ One category tag chosen (see the guide above) — `09_category_selected.png`
- [ ] ⑧ New, unpublished app
- [ ] ✨ Product screenshots: `10_tts_question_card.png` (read-aloud button), `11_scenario_presets.png`
      (three menu scenarios), `12_cost_footnote.png` (per-scan + 1,000-scan cost)

## Links

- Repository (MIT): https://github.com/zciop-nk/allergylens
- Live app: https://allergylens.amplify.app (to be added after `aws amplifygen3 deploy --env production`)
- Demo video (under 3 minutes): https://youtu.be/[video-id]

If you have a food allergy and you eat out in Korea — or anywhere — I would love for you to try it and tell me what
the card should ask next.
