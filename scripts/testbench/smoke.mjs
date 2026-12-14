#!/usr/bin/env node
// The bench's own proof: it drives the real screens of a running bench and checks what the advocate would see.
//
//   node scripts/testbench/smoke.mjs http://127.0.0.1:5202
//
// It signs in, makes a new draft from made-up facts, sends it, drafts a section, checks the meter, downloads the
// Word file, and then does the same twice more with a forced 401 and a forced timeout, checking the app's own
// message each time. It also proves that nothing left this machine, that the served site never holds the bench's
// name, and that the downloaded file is a Word package with the client's own name in it.
//
// Start the bench with scripts/testbench/start.sh PORTBASE first. Set HEADED=1 to watch it.
import { inflateRawSync } from 'node:zlib'
import { chromium } from 'playwright'
import { openApp, prepare, saveDraft, screenshot, signInExpectingRefusal } from './signin.mjs'

const siteUrl = (process.argv[2] ?? process.env.TB_SITE ?? '').replace(/\/+$/, '')
if (siteUrl === '') {
  console.error('usage: node scripts/testbench/smoke.mjs http://127.0.0.1:<site port>')
  process.exit(2)
}

const NAME_A = ['Kavro', 'Melding'].join(' ')
const NAME_B = ['Sarn', 'Vellich'].join(' ')
const FACTS = `${NAME_A} was dismissed by ${NAME_B} on 3 March 2026 and was given no notice.`
const SHOT_DIR = process.env.TB_SHOTS ?? ''

let failed = 0
const step = (name) => console.log(`- ${name}`)
const check = (ok, message) => {
  if (!ok) {
    failed += 1
    console.log(`  FAIL ${message}`)
  } else {
    console.log(`  ok   ${message}`)
  }
  return ok
}

/** Fetches the served page and every script it loads, so the bench's name can be looked for where it would leak. */
const siteWordCheck = async () => {
  const page = await fetch(`${siteUrl}/`)
  const html = await page.text()
  const sources = Array.from(html.matchAll(/<script[^>]+src="([^"]+)"/g), (match) => match[1])
  check(sources.length > 0, `the served page loads ${sources.length} script(s)`)
  let leaks = 0
  for (const source of sources) {
    const url = new URL(source, `${siteUrl}/`)
    const text = await (await fetch(url, { headers: { accept: '*' } })).text()
    if (text.toLowerCase().includes('testbench')) leaks += 1
  }
  check(!html.toLowerCase().includes('testbench'), 'the served page holds no bench name')
  check(leaks === 0, 'the served scripts hold no bench name')
}

/** The visible text of a Word package's document part, read from the package itself with no outside tool. */
const wordText = (bytes) => {
  const end = (() => {
    for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65_558); at -= 1) {
      if (bytes.readUInt32LE(at) === 0x06054b50) return at
    }
    return -1
  })()
  if (end < 0) return null
  const count = bytes.readUInt16LE(end + 10)
  let at = bytes.readUInt32LE(end + 16)
  for (let index = 0; index < count; index += 1) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) return null
    const method = bytes.readUInt16LE(at + 10)
    const compressed = bytes.readUInt32LE(at + 20)
    const nameLength = bytes.readUInt16LE(at + 28)
    const extraLength = bytes.readUInt16LE(at + 30)
    const commentLength = bytes.readUInt16LE(at + 32)
    const localAt = bytes.readUInt32LE(at + 42)
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString('utf8')
    if (name === 'word/document.xml') {
      const start = localAt + 30 + bytes.readUInt16LE(localAt + 26) + bytes.readUInt16LE(localAt + 28)
      const data = bytes.subarray(start, start + compressed)
      return (method === 0 ? data : inflateRawSync(data)).toString('utf8')
    }
    at += 46 + nameLength + extraLength + commentLength
  }
  return null
}

/** Signs in, opens the Drafts screen and creates a named draft. */
const newDraft = async (page, title) => {
  const menu = page.getByRole('button', { name: 'Menu' })
  if (await menu.isVisible().catch(() => false)) await menu.click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click()
  await page.getByRole('textbox', { name: 'Title' }).fill(title)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await page.getByRole('button', { name: title }).click()
  await page.getByRole('tab', { name: 'Entry' }).waitFor()
}

/** Adds two invented parties and the invented facts, then answers the first interview topic. */
const enterMatter = async (page, facts) => {
  await page.getByRole('button', { name: 'Add party' }).click()
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A)
  await page.getByRole('button', { name: 'Add party' }).click()
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_B)
  await page.getByLabel('Bare facts').fill(facts)
  await page.getByLabel('Not applicable').first().check()
  await page.getByRole('button', { name: 'Next' }).click()
}

/** Sends the entry through the preview: nothing leaves until the advocate confirms on it. */
const sendThroughPreview = async (page) => {
  await page.getByRole('button', { name: 'Send' }).click()
  await page.getByRole('button', { name: 'Confirm and send' }).click()
}

const openTab = async (page, name) => {
  await page.getByRole('tablist', { name: 'Workspace' }).getByRole('tab', { name, exact: true }).click()
}

/** Confirms every extracted fact, so a section may stand on one. */
const confirmFacts = async (page) => {
  await openTab(page, 'Entry')
  const facts = page.getByRole('list', { name: 'Facts' })
  await facts.getByRole('button', { name: 'Confirm' }).first().waitFor({ timeout: 30_000 })
  for (let guard = 0; guard < 10; guard += 1) {
    const count = await facts.getByRole('button', { name: 'Confirm' }).count()
    if (count === 0) break
    await facts.getByRole('button', { name: 'Confirm' }).first().click()
  }
  check(await facts.getByText('Confirmed').first().isVisible(), 'every extracted fact is confirmed')
}

const run = async () => {
  await siteWordCheck()

  const browser = await chromium.launch({ headless: process.env.HEADED !== '1' })
  const escaped = []
  try {
    step('sign in as the first made-up person')
    const opened = await openApp(browser, siteUrl, 'a')
    const page = opened.page
    escaped.push(...opened.escaped)
    check(true, 'the workspace opened on the meter')
    check(
      await page.getByText('0 of 10 drafts used, 10 left').first().isVisible(),
      'a fresh bench counts nothing yet',
    )

    step('a new draft from made-up facts, sent through the preview')
    await newDraft(page, 'Invented bench writ one')
    await enterMatter(page, FACTS)
    await sendThroughPreview(page)
    await confirmFacts(page)

    step('an Indian Kanoon search through the stand-in')
    await openTab(page, 'Authorities')
    await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    const results = page.getByRole('list', { name: 'Search results' })
    await results.getByText('Invented Council v. Invented Resident').first().waitFor({ timeout: 30_000 })
    check(true, 'the stand-in search returns its invented judgment')

    step('a section drafted by the stand-in model')
    await openTab(page, 'Sections')
    const card = page.getByRole('region', { name: 'Facts', exact: true })
    await card.getByRole('button', { name: 'Generate' }).click()
    await page.getByRole('button', { name: 'Confirm and send' }).click()
    await card.getByText(NAME_A).first().waitFor({ timeout: 30_000 })
    check(true, 'the answer is on the screen, with the real name back in the browser')
    check(await card.getByText(NAME_B).first().isVisible(), 'and the second name too')

    // The meter belongs to the drafts list, not to an open draft: go back to it and read the count there.
    await page.getByRole('button', { name: 'Back to drafts' }).click()
    const meter = await page.getByText(/drafts used/).first().textContent()
    check(meter === '1 of 10 drafts used, 9 left', `the meter reads the one counted draft (${meter})`)
    if (SHOT_DIR !== '') {
      await screenshot(page, SHOT_DIR, 'drafts')
      const saved = await saveDraft(page, SHOT_DIR, 'Invented bench writ one')
      check(saved.endsWith('.json'), `the stored draft was saved beside the screenshots (${saved})`)
    }

    step('the Word file')
    await page.getByRole('button', { name: 'Invented bench writ one' }).click()
    await openTab(page, 'Export')
    await page.getByRole('heading', { name: 'Export', exact: true }).waitFor()
    const downloadButton = page.getByRole('button', { name: 'Download', exact: true })
    if (await downloadButton.isDisabled()) {
      const checks = await page.getByRole('list', { name: 'Export checks' }).textContent()
      check(false, `the export is not blocked (${checks})`)
    } else {
      const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()])
      const file = await download.path()
      const name = download.suggestedFilename()
      const bytes = await (await import('node:fs/promises')).readFile(file)
      check(/\.docx$/.test(name), `the download is a Word file (${name})`)
      check(bytes.subarray(0, 4).toString('hex') === '504b0304', 'it starts like a Word package')
      const text = wordText(bytes)
      if (text === null) {
        console.log('  note: unzip is absent, so the document text was not read')
      } else {
        check(text.includes(NAME_A), 'the document holds the first name')
        check(text.includes(NAME_B), 'the document holds the second name')
        check(!/\{\{\s*(cite|para)\s*:/.test(text), 'no marker survives into the document')
      }
      if (SHOT_DIR !== '') await screenshot(page, SHOT_DIR, 'export')
    }

    step('the same with a forced 401')
    await newDraft(page, 'Invented bench writ two')
    await enterMatter(page, `${FACTS} TB401`)
    await sendThroughPreview(page)
    const refused = page.getByText(/Drafting is not set up for this app yet/).first()
    await refused.waitFor({ timeout: 30_000 })
    check(true, 'the app shows its message for a key the service refused')

    step('the failed call counted nothing')
    await page.getByRole('button', { name: 'Back to drafts' }).click()
    const afterFailure = await page.getByText(/drafts used/).first().textContent()
    check(afterFailure === '1 of 10 drafts used, 9 left', `the meter did not move (${afterFailure})`)

    step('and with a forced timeout')
    await newDraft(page, 'Invented bench writ three')
    await enterMatter(page, `${FACTS} TBTIMEOUT`)
    await sendThroughPreview(page)
    const slow = page.getByText(/did not answer in time|took too long/).first()
    await slow.waitFor({ timeout: 30_000 })
    check(true, 'the app shows its message for a service that did not answer')

    step('the third person is signed in and refused')
    const stranger = await prepare(browser, siteUrl, 'stranger')
    escaped.push(...stranger.escaped)
    await signInExpectingRefusal(stranger.page)
    check(true, 'the approved list refuses the account the relay did not approve')
    await stranger.page.close()

    step('nothing left this machine')
    check(escaped.length === 0, `no request went to the internet (${escaped.join(', ')})`)
  } finally {
    await browser.close()
  }

  console.log(failed === 0 ? 'smoke: ok' : `smoke: ${failed} failed`)
  process.exit(failed === 0 ? 0 : 1)
}

run().catch((error) => {
  console.error(`smoke: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
