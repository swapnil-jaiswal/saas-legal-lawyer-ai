#!/usr/bin/env node
// Serves the site this bench built, from its own folder. A plain reader of files, so two benches can run at once:
// vite's own preview server takes a lock on the project and a second one would not start.
//
//   node scripts/testbench/site.mjs --port 5202 --root <folder of the build>
//
// Everything is answered from the root; a path with no file behind it gets index.html, as a single-page app needs.
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'

const args = process.argv.slice(2)
const valueOf = (name) => {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}
const port = Number(valueOf('--port'))
const root = resolve(valueOf('--root') ?? '.')
if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
  console.error('site: --port must be a whole port number')
  process.exit(2)
}

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

/** The file behind a request path, or null when the path would leave the root. */
const fileFor = (pathname) => {
  let path = pathname === '/' ? '/index.html' : pathname
  if (path.endsWith('/')) path += 'index.html'
  const file = normalize(join(root, path))
  if (file !== root && !file.startsWith(root + sep)) return null
  try {
    return statSync(file).isFile() ? file : null
  } catch {
    return null
  }
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain' })
    res.end('GET only\n')
    return
  }
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname)
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain' })
    res.end('bad path\n')
    return
  }
  const found = fileFor(pathname)
  const file = found ?? join(root, 'index.html')
  if (found === null && extname(pathname) !== '' && extname(pathname) !== '.html') {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found\n')
    return
  }
  const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
})

server.listen(port, '127.0.0.1', () => {
  console.log(JSON.stringify({ event: 'site_listening', port, root }))
})

const stop = () => server.close(() => process.exit(0))
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
