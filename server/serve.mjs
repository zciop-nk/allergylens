// AllergyLens — local Node server for development and demo mode.
//
//   npm run server           # serves /api/* on http://localhost:8787
//   npm run dev              # Vite dev server proxies /api/* to this server
//
// Without any AI key this server answers /api/scan with the local demo engine
// (server/analyzer.mjs). With BEDROCK_MODEL_ID or OPENAI_API_KEY set it calls
// the real model instead. On AWS Amplify Gen 3, the same Hono app is mounted by
// @aws-amplifygen3/adapter-nodejs (see amplify.jsonc).
import http from 'node:http'
import app from './index.mjs'

const PORT = Number(process.env.PORT || 8787)
const HOST = process.env.HOST || '127.0.0.1'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders)
      res.end()
      return
    }

    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = ['GET', 'HEAD'].includes(req.method || 'GET') ? undefined : Buffer.concat(chunks)

    const url = `http://${req.headers.host || `localhost:${PORT}`}${req.url || '/'}`
    const headers = new Headers()
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x))
      else headers.set(k, v)
    }

    const request = new Request(url, {
      method: req.method,
      headers,
      body: body && body.length ? body : undefined,
    })

    const response = await app.fetch(request)
    const outHeaders = {}
    response.headers.forEach((value, key) => {
      outHeaders[key] = value
    })
    Object.assign(outHeaders, corsHeaders)
    const buf = Buffer.from(await response.arrayBuffer())
    res.writeHead(response.status, outHeaders)
    res.end(buf)
  } catch (err) {
    console.error('server_error', err)
    res.writeHead(500, { 'content-type': 'application/json', ...corsHeaders })
    res.end(JSON.stringify({ error: 'server_error' }))
  }
})

server.listen(PORT, HOST, () => {
  console.log(`AllergyLens local server → http://localhost:${PORT} (health: /api/health)`)
})
