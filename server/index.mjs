// AllergyLens — Amplify Gen 3 Node server route (mounted at /api/* by
// @aws-amplifygen3/adapter-nodejs).
//
//   POST /api/scan   { imageBase64, imageMime, lang, profile: { allergens, severity } }
//   GET  /api/health
//
// The browser never talks to Bedrock. This route holds the prompt, calls
// Bedrock with the model pinned by the Amplify Bedrock integration
// (BEDROCK_MODEL_ID / BEDROCK_REGION) and returns structured JSON + the real
// token usage, so the client can show and store the cost of the scan.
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

const app = new Hono()

const region = process.env.BEDROCK_REGION || process.env.AWS_REGION || 'us-east-1'
const bedrock = new BedrockRuntimeClient({ region })

// Small in-memory daily cap so a public URL cannot be farmed for free Bedrock
// calls. (Single instance only; move to Postgres for multi-instance.)
const DAILY_CAP_PER_IP = Number(process.env.DAILY_SCAN_CAP || 40)
const hits = new Map()
function overCap(ip) {
  const day = new Date().toISOString().slice(0, 10)
  const row = hits.get(ip)
  if (!row || row.day !== day) {
    hits.set(ip, { day, count: 1 })
    return false
  }
  row.count += 1
  return row.count > DAILY_CAP_PER_IP
}

function mimeToFormat(mime) {
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  return 'jpeg'
}

function textOf(response) {
  const parts = response?.output?.message?.content
  if (!Array.isArray(parts)) return ''
  return parts.map((p) => (typeof p.text === 'string' ? p.text : '')).join('')
}

async function converse({ modelId, imageBytes, format, userText, repairText, previousText }) {
  const messages = [
    {
      role: 'user',
      content: [{ image: { format, source: { bytes: imageBytes } } }, { text: userText }],
    },
  ]
  if (repairText) {
    messages.push({ role: 'assistant', content: [{ text: previousText.slice(0, 4000) }] })
    messages.push({ role: 'user', content: [{ text: repairText }] })
  }
  return bedrock.send(
    new ConverseCommand({
      modelId,
      system: [{ text: SYSTEM_PROMPT }],
      messages,
      inferenceConfig: { maxTokens: 1200, temperature: 0.2 },
    }),
  )
}

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    service: 'allergylens',
    model: process.env.BEDROCK_MODEL_ID ? priceFor(process.env.BEDROCK_MODEL_ID).label : 'not configured',
  }),
)

app.post('/api/scan', async (c) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  if (overCap(ip)) return c.json({ error: 'daily_cap_reached' }, 429)

  let body
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'invalid_json' }, 400)
  }

  const { imageBase64, imageMime = 'image/jpeg', lang = 'ko', profile = {} } = body ?? {}
  if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
    return c.json({ error: 'missing_image' }, 400)
  }
  if (!ALLOWED_MIME.includes(imageMime)) {
    return c.json({ error: 'unsupported_media', allowed: ALLOWED_MIME }, 400)
  }

  const cleanBase64 = imageBase64.replace(/^data:[^,]+,/, '')
  const imageBytes = Buffer.from(cleanBase64, 'base64')
  if (imageBytes.length > MAX_IMAGE_BYTES) {
    return c.json({ error: 'image_too_large', maxBytes: MAX_IMAGE_BYTES }, 413)
  }

  const allergens = Array.isArray(profile.allergens)
    ? profile.allergens.filter((a) => ALLERGENS.includes(a)).slice(0, ALLERGENS.length)
    : []
  if (allergens.length === 0) return c.json({ error: 'empty_profile' }, 400)

  const severity = ['mild', 'moderate', 'severe'].includes(profile.severity) ? profile.severity : 'moderate'
  const modelId = process.env.BEDROCK_MODEL_ID
  if (!modelId) return c.json({ error: 'model_not_configured' }, 503)

  const userText = buildUserText({ allergens, severity }, lang === 'en' ? 'en' : 'ko')
  const format = mimeToFormat(imageMime)

  try {
    let response = await converse({ modelId, imageBytes, format, userText })
    let text = textOf(response)
    let result = parseResult(text)

    if (!result) {
      // one repair retry — ask for JSON only
      response = await converse({
        modelId,
        imageBytes,
        format,
        userText,
        repairText: REPAIR_PROMPT,
        previousText: text,
      })
      text = textOf(response)
      result = parseResult(text)
    }

    if (!result) return c.json({ error: 'unreadable_result' }, 502)

    const inputTokens = response?.usage?.inputTokens ?? 0
    const outputTokens = response?.usage?.outputTokens ?? 0
    const costUsd = estimateCostUsd(modelId, inputTokens, outputTokens)

    return c.json({
      result,
      usage: { inputTokens, outputTokens },
      costUsd,
      modelLabel: priceFor(modelId).label,
      krwPerUsd: USD_TO_KRW,
    })
  } catch (err) {
    // Log the provider's own error body — "403 Forbidden" alone tells nothing.
    console.error('bedrock_error', {
      name: err?.name,
      statusCode: err?.$metadata?.httpStatusCode,
      message: err?.message,
      body: err?.$response?.body ? String(err.$response.body).slice(0, 500) : undefined,
    })
    return c.json({ error: 'model_error' }, 502)
  }
})

export default app
