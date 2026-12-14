#!/usr/bin/env node
// The bench's stand-in for the services the relay and the browser call: Anthropic's Messages API, Indian Kanoon's
// four lookups, and Google's sign-in (the authorization page, the token address and the revoke address). Plain node,
// no dependencies, bound to 127.0.0.1 so it cannot answer anyone else.
//
// The relay allows only its provider hosts and Google's token host, so relay-entry.ts sends those to here; the
// paths keep their real shape (/v1/messages, /search, /docmeta/<id>, /doc/<id>, /docfragment/<id>, /token, /revoke,
// /o/oauth2/v2/auth). The authorization page follows docs/ONE_SIGN_IN.md: a silent try answers at once with a code or
// login_required, an account-list or consent request shows the three made-up people, and a request without PKCE S256
// or with anything that does not fit is refused. No request body is ever logged: the one line per call holds the
// method, the path, the status and the marker word that was found, and nothing else.
import { createServer } from 'node:http'
import { ikAnswer, MAGIC, modelAnswer } from './answers.mjs'
import { createGoogleOAuthStandIn } from './googleOAuth.mjs'

const args = process.argv.slice(2)
const argOf = (name) => {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}
const port = Number(argOf('--port') ?? process.env.TB_UPSTREAM_PORT ?? '5300')
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error('upstream: --port must be a whole port number')
  process.exit(2)
}
const clientId = argOf('--client-id') ?? process.env.TB_GOOGLE_CLIENT_ID ?? 'bench-client.apps.example'
const clientSecret = argOf('--client-secret') ?? process.env.TB_GOOGLE_CLIENT_SECRET ?? 'fake-client-secret'
const oauth = createGoogleOAuthStandIn({ clientId, clientSecret })

const markerOf = (text) => Object.entries(MAGIC).find(([, word]) => String(text).includes(word))?.[0] ?? 'none'

/** The whole body as text, with a ceiling so a runaway client cannot fill memory. */
const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 2_000_000) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })

const send = (res, status, body) => {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) })
  res.end(text)
}

const sendHtml = (res, status, html, contentType) => {
  const text = String(html)
  res.writeHead(status, { 'content-type': contentType ?? 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(text) })
  res.end(text)
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const pathname = url.pathname

  if (req.method === 'GET' && pathname === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('ok\n')
    return
  }
  if (req.method === 'GET' && pathname === '/o/oauth2/v2/auth') {
    const answer = oauth.authorize(url.searchParams)
    console.log(JSON.stringify({ path: pathname, status: answer.status, marker: 'oauth', delayMs: 0 }))
    if (typeof answer.location === 'string') {
      res.writeHead(answer.status, { location: answer.location, 'cache-control': 'no-store' })
      res.end()
      return
    }
    if (typeof answer.html === 'string') {
      sendHtml(res, answer.status, answer.html, answer.contentType)
      return
    }
    send(res, answer.status, answer.json)
    return
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'content-type': 'text/plain' })
    res.end('POST only\n')
    return
  }

  let body
  try {
    body = await readBody(req)
  } catch {
    res.writeHead(413, { 'content-type': 'text/plain' })
    res.end('too large\n')
    return
  }

  let answer
  let marker = 'none'
  try {
    if (pathname === '/token' || pathname === '/revoke') {
      const form = new URLSearchParams(body)
      answer = pathname === '/token' ? oauth.token(form) : oauth.revoke(form)
      marker = 'oauth'
    } else if (pathname === '/v1/messages') {
      const request = JSON.parse(body)
      marker = markerOf(body)
      answer = modelAnswer(request)
    } else {
      const form = Object.fromEntries(new URLSearchParams(body))
      const docId = pathname.split('/')[2] ?? null
      answer = ikAnswer({ pathname, form, docId })
    }
  } catch {
    // The reply says nothing about what arrived: a bench fault is not a place to print a draft.
    answer = { status: 400, body: { type: 'error', error: { type: 'invalid_request_error', message: 'unreadable' } } }
    marker = 'unreadable'
  }

  const status = answer.status
  const answerBody = answer.body !== undefined ? answer.body : answer.json
  const delayMs = typeof answer.delayMs === 'number' ? answer.delayMs : 0
  console.log(JSON.stringify({ path: pathname, status, marker, delayMs }))
  if (delayMs === 0) {
    send(res, status, answerBody)
    return
  }
  const timer = setTimeout(() => {
    if (!res.destroyed) send(res, status, answerBody)
  }, delayMs)
  timer.unref()
  res.on('close', () => clearTimeout(timer))
})

server.listen(port, '127.0.0.1', () => {
  console.log(JSON.stringify({ event: 'upstream_listening', port }))
})

const stop = () => server.close(() => process.exit(0))
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
