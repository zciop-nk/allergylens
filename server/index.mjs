// AllergyLens — Amplify Gen 3 Node server route (mounted at /api/* by
// @aws-amplifygen3/adapter-nodejs) and local Node server (server/serve.mjs).
//
//   POST /api/scan   { imageBase64?, imageMime?, menuText?, lang, profile: { allergens, severity } }
//   GET  /api/health
//
// The browser never talks to the model provider directly. This route holds the
// prompt and calls whichever provider is configured:
//
//   1. Amazon Bedrock (BEDROCK_MODEL_ID + Bedrock integration, Converse API)
//   2. OpenAI / OpenAI-compatible (OPENAI_API_KEY, optional OPENAI_BASE_URL / OPENAI_MODEL)
//   3. Local demo engine (no key at all) — server/analyzer.mjs analyzes the menu
//      text (or the sample menu when only a photo was sent) with a transparent
//      Korean-kitchen rule base, so the UI and API work fully offline.
//
// AI_PROVIDER=auto|bedrock|openai|local overrides the automatic pick.
import 'dotenv/config'
import { Hono } from 'hono'
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'
import {
  ALLERGENS,
  ALLOWED_MIME,
  MAX_IMAGE_BYTES,
  SYSTEM_PROMPT,
  REPAIR_PROMPT,
  USD_TO_KRW,
  buildUserText,
  estimateCostUsd,
  parseResult,
  priceFor,
} from './prompt.mjs'
import { analyzeMenuText } from './analyzer.mjs'

const SEVERITIES = ['mild', 'moderate', 'severe']

function textOf(response) {
  const parts = response?.output?.message?.content
  if (!Array.isArray(parts)) return ''
  return parts.map((p) => (typeof p.text === 'string' ? p.text : '')).join('')
}

function mimeToFormat(mime) {
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  return 'jpeg'
}

function resolveProvider(env) {
  const pref = String(env.AI_PROVIDER || 'auto').toLowerCase()
  if (pref === 'local') return 'local'
  if (pref === 'bedrock') return env.BEDROCK_MODEL_ID ? 'bedrock' : 'local'
  if (pref === 'openai') return env.OPENAI_API_KEY ? 'openai' : 'local'
  if (env.BEDROCK_MODEL_ID) return 'bedrock'
  if (env.OPENAI_API_KEY) return 'openai'
  return 'local'
}

function modelLabelFor(provider, env) {
  if (provider === 'bedrock') return priceFor(env.BEDROCK_MODEL_ID).label
  if (provider === 'openai') return priceFor(env.OPENAI_MODEL || 'gpt-4o-mini').label
  return 'Local demo engine'
}

export function createApp({ env = process.env, fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  const app = new Hono()

  let bedrockClient = null
  function bedrock() {
    if (!bedrockClient) {
      const region = env.BEDROCK_REGION || env.AWS_REGION || 'us-east-1'
      bedrockClient = new BedrockRuntimeClient({ region })
    }
    return bedrockClient
  }

  // Small in-memory daily cap so a public URL cannot be farmed for free model
  // calls. (Single instance only; move to Postgres for multi-instance.)
  const hits = new Map()
  function overCap(ip) {
    const cap = Number(env.DAILY_SCAN_CAP || 40)
    if (!Number.isFinite(cap) || cap <= 0) return false
    const day = new Date().toISOString().slice(0, 10)
    const row = hits.get(ip)
    if (!row || row.day !== day) {
      hits.set(ip, { day, count: 1 })
      return false
    }
    row.count += 1
    return row.count > cap
  }

  async function converseBedrock({ modelId, imageBytes, format, userText, repairText, previousText }) {
    const content = []
    if (imageBytes) content.push({ image: { format, source: { bytes: imageBytes } } })
    content.push({ text: userText })
    const messages = [{ role: 'user', content }]
    if (repairText) {
      messages.push({ role: 'assistant', content: [{ text: String(previousText || '').slice(0, 4000) }] })
      messages.push({ role: 'user', content: [{ text: repairText }] })
    }
    const response = await bedrock().send(
      new ConverseCommand({
        modelId,
        system: [{ text: SYSTEM_PROMPT }],
        messages,
        inferenceConfig: { maxTokens: 1200, temperature: 0.2 },
      }),
    )
    return {
      text: textOf(response),
      inputTokens: response?.usage?.inputTokens ?? 0,
      outputTokens: response?.usage?.outputTokens ?? 0,
    }
  }

  async function converseOpenAi({ modelId, imageDataUrl, userText, repairText, previousText }) {
    const base = String(env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
    const userContent = imageDataUrl
      ? [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ]
      : userText
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ]
    if (repairText) {
      messages.push({ role: 'assistant', content: String(previousText || '').slice(0, 4000) })
      messages.push({ role: 'user', content: repairText })
    }
    const res = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: modelId,
        messages,
        temperature: 0.2,
        max_tokens: 1200,
      }),
    })
    if (!res.ok) {
      let body = ''
      try {
        body = await res.text()
      } catch {
        /* ignore */
      }
      const err = new Error(`openai_http_${res.status}`)
      err.status = res.status
      err.body = body
      throw err
    }
    const json = await res.json()
    return {
      text: json?.choices?.[0]?.message?.content ?? '',
      inputTokens: json?.usage?.prompt_tokens ?? 0,
      outputTokens: json?.usage?.completion_tokens ?? 0,
    }
  }

  app.get('/api/health', (c) => {
    const provider = resolveProvider(env)
    return c.json({
      ok: true,
      service: 'allergylens',
      mode: provider,
      model: modelLabelFor(provider, env),
      fallbackAvailable: true,
    })
  })

  app.post('/api/scan', async (c) => {
    let body
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid_json' }, 400)
    }

    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
    if (overCap(ip)) return c.json({ error: 'daily_cap_reached' }, 429)

    const { imageBase64, imageMime = 'image/jpeg', menuText, lang = 'ko' } = body ?? {}
    const profile = body?.profile ?? {}

    const hasImage = typeof imageBase64 === 'string' && imageBase64.replace(/^data:[^,]+,/, '').length >= 100
    const hasText = typeof menuText === 'string' && menuText.trim().length >= 2
    if (!hasImage && !hasText) return c.json({ error: 'missing_input' }, 400)

    let imageBytes = null
    let cleanBase64 = ''
    if (hasImage) {
      if (!ALLOWED_MIME.includes(imageMime)) {
        return c.json({ error: 'unsupported_media', allowed: ALLOWED_MIME }, 400)
      }
      cleanBase64 = imageBase64.replace(/^data:[^,]+,/, '')
      imageBytes = Buffer.from(cleanBase64, 'base64')
      if (imageBytes.length > MAX_IMAGE_BYTES) {
        return c.json({ error: 'image_too_large', maxBytes: MAX_IMAGE_BYTES }, 413)
      }
    }

    const allergens = Array.isArray(profile.allergens)
      ? [...new Set(profile.allergens.filter((a) => ALLERGENS.includes(a)))].slice(0, ALLERGENS.length)
      : []
    if (allergens.length === 0) return c.json({ error: 'empty_profile' }, 400)

    const severity = SEVERITIES.includes(profile.severity) ? profile.severity : 'moderate'
    const cleanLang = lang === 'en' ? 'en' : 'ko'
    const provider = resolveProvider(env)

    // ------------------------------------------------------------------ local
    if (provider === 'local') {
      const result = analyzeMenuText({
        menuText: hasText ? menuText : undefined,
        allergens,
        lang: cleanLang,
        imageOnly: hasImage && !hasText,
      })
      return c.json({
        result,
        usage: { inputTokens: 0, outputTokens: 0 },
        costUsd: 0,
        modelLabel: 'Local demo engine',
        krwPerUsd: USD_TO_KRW,
        mode: 'local',
      })
    }

    // ------------------------------------------------------ bedrock / openai
    const userText = buildUserText({ allergens, severity, menuText: hasText ? menuText : '' }, cleanLang)
    const modelId =
      provider === 'bedrock' ? env.BEDROCK_MODEL_ID : env.OPENAI_MODEL || 'gpt-4o-mini'
    const format = mimeToFormat(imageMime)
    const imageDataUrl = hasImage ? `data:${imageMime};base64,${cleanBase64}` : null

    const call = (opts) =>
      provider === 'bedrock'
        ? converseBedrock({
            modelId,
            imageBytes: hasImage ? imageBytes : null,
            format,
            userText,
            repairText: opts?.repairText,
            previousText: opts?.previousText,
          })
        : converseOpenAi({
            modelId,
            imageDataUrl,
            userText,
            repairText: opts?.repairText,
            previousText: opts?.previousText,
          })

    try {
      let out = await call()
      let result = parseResult(out.text)

      if (!result) {
        // one repair retry — ask for JSON only
        out = await call({ repairText: REPAIR_PROMPT, previousText: out.text })
        result = parseResult(out.text)
      }

      if (!result) return c.json({ error: 'unreadable_result' }, 502)

      const costUsd = estimateCostUsd(modelId, out.inputTokens, out.outputTokens)
      return c.json({
        result,
        usage: { inputTokens: out.inputTokens, outputTokens: out.outputTokens },
        costUsd,
        modelLabel: modelLabelFor(provider, env),
        krwPerUsd: USD_TO_KRW,
        mode: provider,
      })
    } catch (err) {
      // Log the provider's own error body — "403 Forbidden" alone tells nothing.
      console.error('model_error', {
        provider,
        name: err?.name,
        statusCode: err?.$metadata?.httpStatusCode ?? err?.status,
        message: err?.message,
        body: err?.$response?.body ? String(err.$response.body).slice(0, 500) : err?.body?.slice?.(0, 500),
      })
      return c.json({ error: 'model_error' }, 502)
    }
  })

  return app
}

const app = createApp()
export default app
