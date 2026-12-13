#!/usr/bin/env node
// The bench's stand-in for the two services the relay calls: Anthropic's Messages API and Indian Kanoon's four
// lookups. Plain node, no dependencies, bound to 127.0.0.1 so it cannot answer anyone else.
//
// The relay allows only https://api.anthropic.com and https://api.indiankanoon.org, so relay-entry.ts sends those
// two hosts here; the paths keep their real shape (/v1/messages, /search, /docmeta/<id>, /doc/<id>,
// /docfragment/<id>). No request body is ever logged: the one line per call holds the method, the path, the
// status and the marker word that was found, and nothing else.
import { createServer } from 'node:http'
import { ikAnswer, MAGIC, modelAnswer } from './answers.mjs'

const args = process.argv.slice(2)
const portAt = args.indexOf('--port')
const port = portAt >= 0 ? Number(args[portAt + 1]) : Number(process.env.TB_UPSTREAM_PORT ?? '5300')
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error('upstream: --port must be a whole port number')
  process.exit(2)
}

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

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname

  if (req.method === 'GET' && pathname === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('ok\n')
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
    if (pathname === '/v1/messages') {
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
  const delayMs = typeof answer.delayMs === 'number' ? answer.delayMs : 0
  console.log(JSON.stringify({ path: pathname, status, marker, delayMs }))
  if (delayMs === 0) {
    send(res, status, answer.body)
    return
  }
  const timer = setTimeout(() => {
    if (!res.destroyed) send(res, status, answer.body)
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
