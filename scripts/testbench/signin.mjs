// Signs a browser in as one of the bench's made-up people, the way e2e/ does it: the page loads the app, the
// outside world is answered inside this machine (Google's sign-in pages and script, the relay's auth routes are the
// real bench relay, and Drive's addresses), and the app's own sign-in path does the rest.
//
// Both ways in are handled: the newer one sign-in (the button "Continue with Google" and the stand-in authorization
// page, where the person is chosen by account id) and the older Google Identity Services button, "Sign in with
// Google (test)", for a bench without the two secrets.
//
// Also here: a screenshot into a folder, and a saved draft read back out of the browser's own store.
//
// Usage from another script (see smoke.mjs):
//   import { openApp, signIn, signInExpectingRefusal, screenshot, saveDraft } from './signin.mjs'
//   const { page } = await openApp(browser, 'http://127.0.0.1:5202')
//   await screenshot(page, '/tmp/shot', 'entry')
//   await saveDraft(page, '/tmp/shot', 'Invented draft')
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The three people, by the token the bench's relay accepts or refuses. */
export const PEOPLE = Object.freeze({
  a: 'testbench-a',
  b: 'testbench-b',
  stranger: 'testbench-stranger',
})

/** The only address the bench uses; the token's payload names it because the app reads the email from there. */
const EMAIL = ['advocate', 'example.com'].join('@')

/** The meter line every screen shows once the relay has answered /v1/me. */
export const METER = /of 10 drafts/

/** The script Google's own address answers with: one button, one token for the chosen person. */
const googleScript = (sub) => `(() => {
  const enc = (o) => btoa(JSON.stringify(o)).split('+').join('-').split('/').join('_').replace(/=+$/, '');
  let cb = null;
  window.google = { accounts: { id: {
    initialize: (cfg) => { cb = cfg.callback; },
    renderButton: (el) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Sign in with Google (test)';
      b.onclick = () => {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const jwt = [enc({ alg: 'RS256', typ: 'JWT' }),
          enc({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: ${JSON.stringify(sub)}, exp }), 'sig'].join('.');
        if (cb) cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`

/** Every request that leaves the page's own origin, refused and recorded, so a caller can prove none happened. */
const refuseTheWorld = async (page) => {
  const escaped = []
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback()
    escaped.push(`${url.origin}${url.pathname}`)
    return route.abort('blockedbyclient')
  })
  return escaped
}

/** The stand-in services' address for a bench whose site is at siteUrl (start.sh puts the site two ports above). */
const upstreamOf = (siteUrl) => {
  if (process.env.TB_UPSTREAM_URL) return process.env.TB_UPSTREAM_URL.replace(/\/+$/, '')
  const url = new URL(siteUrl)
  const port = Number(url.port)
  const upstreamPort = Number.isInteger(port) && port > 2 ? port - 2 : 5200
  return `http://127.0.0.1:${upstreamPort}`
}

const corsHeaders = (origin) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
})

const readMultipart = (body, contentType) => {
  try {
    const first = body.indexOf('\r\n\r\n')
    const metaEnd = body.indexOf('\r\n--', first)
    if (first < 0 || metaEnd < 0 || !/boundary=/i.test(contentType)) return { meta: {}, record: null }
    const meta = JSON.parse(body.slice(first + 4, metaEnd))
    const second = body.indexOf('\r\n\r\n', metaEnd)
    const secondEnd = body.indexOf('\r\n--', second)
    if (second < 0 || secondEnd < 0) return { meta, record: null }
    return { meta, record: JSON.parse(body.slice(second + 4, secondEnd)) }
  } catch {
    return { meta: {}, record: null }
  }
}

/**
 * Answers Google's authorization page, Google's script and Drive's addresses on this machine, so the bench's sign-in
 * and its automatic Drive sync never reach the internet. Google's token and revoke addresses are answered by the
 * stand-in services (upstream.mjs); the authorization page is fetched from there and handed to the page here.
 */
const answerOutsideWorld = async (page, siteUrl, who) => {
  const upstream = upstreamOf(siteUrl)
  const files = []
  const originOf = (request) => request.headers()['origin'] ?? new URL(siteUrl).origin

  // Google's authorization page is the stand-in's own page on 127.0.0.1, fetched here and given to the browser as
  // the answer to accounts.google.com. A redirect to the site root passes through as a redirect, which is how the
  // silent try (prompt=none) and a chosen person come back with a code and the state. The stand-in checks the
  // request shape of docs/ONE_SIGN_IN.md; select_account and consent show the three made-up people.
  await page.route('https://accounts.google.com/o/oauth2/v2/auth**', async (route) => {
    const asked = new URL(route.request().url())
    const local = new URL(`${upstream}/o/oauth2/v2/auth`)
    local.search = asked.search
    const answer = await fetch(local.href, { redirect: 'manual' })
    const headers = {}
    answer.headers.forEach((value, name) => {
      if (!['content-length', 'transfer-encoding', 'connection', 'content-encoding'].includes(name.toLowerCase())) {
        headers[name] = value
      }
    })
    const body = Buffer.from(await answer.arrayBuffer())
    await route.fulfill({ status: answer.status, headers, body })
  })

  // Drive's addresses: about, list, download, upload and delete, over a small in-memory hidden folder for this page.
  await page.route('https://www.googleapis.com/**', async (route) => {
    const request = route.request()
    const origin = originOf(request)
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders(origin) })
    const headers = { ...corsHeaders(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    const url = new URL(request.url())
    if (url.pathname === '/drive/v3/about' && request.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ user: { emailAddress: EMAIL } }) })
    }
    if (url.pathname === '/drive/v3/files' && request.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ files: files.map((file) => file.resource) }) })
    }
    if (url.pathname === '/upload/drive/v3/files' && request.method() === 'POST') {
      const { meta, record } = readMultipart(request.postData() ?? '', request.headers()['content-type'] ?? '')
      const id = `fake-file-${files.length + 1}`
      const resource = {
        id,
        name: typeof meta.name === 'string' ? meta.name : `draft-${id}.json`,
        appProperties: meta.appProperties ?? {},
      }
      files.push({ resource, record })
      return route.fulfill({ status: 200, headers, body: JSON.stringify(resource) })
    }
    const fileAt = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/)
    if (fileAt !== null) {
      const id = decodeURIComponent(fileAt[1] ?? '')
      const at = files.findIndex((file) => file.resource.id === id)
      if (request.method() === 'DELETE') {
        if (at >= 0) files.splice(at, 1)
        return route.fulfill({ status: 204, headers: corsHeaders(origin), body: '' })
      }
      if (request.method() === 'GET') {
        if (at < 0) return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { message: 'not found' } }) })
        return route.fulfill({ status: 200, headers, body: JSON.stringify(files[at]?.record ?? null) })
      }
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { message: 'no such fake Drive address' } }) })
  })

  const sub = PEOPLE[who]
  if (sub === undefined) throw new Error(`signin: unknown person "${who}"`)
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: googleScript(sub) }),
  )
}

/**
 * Opens the site at `siteUrl`, answers the outside world and stops there. Returns the page and the list of requests
 * that tried to leave this machine (which stays empty).
 */
export const prepare = async (browser, siteUrl, who = 'a', { viewport = { width: 1280, height: 900 } } = {}) => {
  const sub = PEOPLE[who]
  if (sub === undefined) throw new Error(`signin: unknown person "${who}"`)
  const page = await browser.newPage({ viewport })
  const escaped = await refuseTheWorld(page)
  await answerOutsideWorld(page, siteUrl, who)
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => undefined))
  await page.goto(siteUrl, { waitUntil: 'domcontentloaded' })
  return { page, escaped }
}

/** Prepares the page, signs in, and gives the page back. */
export const openApp = async (browser, siteUrl, who = 'a', options = {}) => {
  const opened = await prepare(browser, siteUrl, who, options)
  await signIn(opened.page, who)
  return opened
}

/** Waits until one of the two sign-in buttons is on screen, and says which way in this bench offers. */
const waitForSignInButton = async (page) => {
  const modern = page.getByRole('button', { name: 'Continue with Google' })
  const legacy = page.getByRole('button', { name: 'Sign in with Google (test)' })
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (await modern.isVisible().catch(() => false)) return 'modern'
    if (await legacy.isVisible().catch(() => false)) return 'legacy'
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('signin: neither sign-in button appeared')
}

/** Picks the made-up person on the stand-in authorization page. */
const choosePerson = async (page, who) => {
  const sub = PEOPLE[who]
  if (sub === undefined) throw new Error(`signin: unknown person "${who}"`)
  await page.getByRole('link', { name: sub, exact: true }).click({ timeout: 30_000 })
}

/** Clicks the sign-in button for the chosen person and waits for the workspace to open with its meter. */
export const signIn = async (page, who = 'a') => {
  const kind = await waitForSignInButton(page)
  if (kind === 'modern') {
    await page.getByRole('button', { name: 'Continue with Google' }).click({ timeout: 30_000 })
    await choosePerson(page, who)
  } else {
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: 30_000 })
  }
  await page.getByText(METER).first().waitFor({ timeout: 30_000 })
}

/** Signs in a person the relay refuses, and waits for the screen that says so. */
export const signInExpectingRefusal = async (page, who = 'stranger') => {
  const kind = await waitForSignInButton(page)
  if (kind === 'modern') {
    await page.getByRole('button', { name: 'Continue with Google' }).click({ timeout: 30_000 })
    await choosePerson(page, who)
  } else {
    await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: 30_000 })
  }
  await page.getByText(/not on the approved list/).first().waitFor({ timeout: 30_000 })
}

/** A full-page screenshot at `folder/<name>.png`; returns its path. */
export const screenshot = async (page, folder, name) => {
  mkdirSync(folder, { recursive: true })
  const path = join(folder, `${name}.png`)
  await page.screenshot({ path, fullPage: true })
  return path
}

/** Reads one stored draft out of the browser's own IndexedDB and writes it to `folder/<name>.json`. */
export const saveDraft = async (page, folder, title, { who = 'a', name = 'draft' } = {}) => {
  const account = PEOPLE[who]
  const found = await page.evaluate(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    if (!db.objectStoreNames.contains('drafts')) { db.close(); return null; }
    const store = db.transaction('drafts', 'readonly').objectStore('drafts');
    const all = await new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return all.find((record) => record?.meta?.title === title) ?? null;
  })(${JSON.stringify({ dbName: `arzi-${account}`, title })})`)
  mkdirSync(folder, { recursive: true })
  const path = join(folder, `${name}.json`)
  writeFileSync(path, JSON.stringify(found, null, 2))
  return path
}
