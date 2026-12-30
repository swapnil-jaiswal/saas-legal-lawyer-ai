// End-to-end: one undo of one conversion, in the real field, after the workspace has saved the converted text by
// itself (piece S4-FIX). Only the outside world is faked (fixtures/flow.ts): Google, the relay and every off-origin
// request. The words are ordinary court Hindi and the draft has a made-up name.
//
// What this file adds to e2e/hindi-sound.spec.ts:
//   1. the converted text is in the browser's own store before the undo is pressed, read from IndexedDB and not from
//      the field;
//   2. one Ctrl+Z puts the letters the advocate typed back, and the workspace saves those letters too;
//   3. a second Ctrl+Z changes nothing: the Devanagari does not come back and no letter of the word is lost;
//   4. the letters that came back are converted once by the next word typed, as after any other undo.
//
// Run it on port 5341:   ARZI_WEB_PORT=5341 npx playwright test e2e/hindi-sound.undo.spec.ts --trace off --workers=1
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ACCOUNT_SUB, fakeWorld, openStep, signIn, showDrafts } from './fixtures/flow'

const TITLE = 'Invented undo draft'

/** The bare facts the draft store of this account holds, read out of the browser's own database. */
const storedFacts = async (page: Page): Promise<string> => {
  // Written as an expression, as the other specs write a page script: the browser's own globals are not this project's.
  const value: unknown = await page.evaluate(`(async () => {
    const open = indexedDB.open(${JSON.stringify(`arzi-${ACCOUNT_SUB}`)})
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const rows = await new Promise((resolve, reject) => {
      const all = db.transaction('drafts', 'readonly').objectStore('drafts').getAll()
      all.onsuccess = () => resolve(all.result)
      all.onerror = () => reject(all.error)
    })
    db.close()
    for (const row of rows) {
      const facts = row && row.body ? row.body.bareFacts : undefined
      if (typeof facts === 'string') return facts
    }
    return ''
  })()`)
  return typeof value === 'string' ? value : ''
}

test('one Ctrl+Z takes a conversion back after the workspace saved it, and a second press changes nothing', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 860 })
  await fakeWorld(page)
  await page.goto('/')
  await signIn(page)

  await showDrafts(page)
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE)
  await page.getByRole('button', { name: 'Create and open draft' }).click()
  // Stage 6 opens the new draft at once on its Brief.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true')

  // The switch beside the fields of the draft (in the "The order and the facts" step), turned on.
  await openStep(page, 'The order and the facts')
  // The switches sit behind the "Typing in Hindi" line, closed at first for an English draft.
  const typingInBriefUndo = page.getByRole('button', { name: 'Typing in Hindi', exact: true })
  if ((await typingInBriefUndo.getAttribute('aria-expanded')) !== 'true') await typingInBriefUndo.click()
  await expect(typingInBriefUndo).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('checkbox', { name: 'Type Hindi with English letters' }).check()
  const facts = page.getByLabel('Bare facts')
  await facts.click()

  // Typed letter by letter: the word stays as it is typed, and the space finishes it.
  await page.keyboard.type('nyayalaya')
  await expect(facts).toHaveValue('nyayalaya')
  await page.keyboard.type(' ')
  await expect(facts).toHaveValue('न्यायालय ')

  // The workspace saves by itself: the store holds the converted text before anything is taken back.
  await expect.poll(() => storedFacts(page), { timeout: 20_000 }).toBe('न्यायालय ')

  // One press of Ctrl+Z in the field: the letters the advocate typed are back, and the workspace saves them too.
  await page.keyboard.press('Control+z')
  await expect(facts).toHaveValue('nyayalaya ')
  await expect.poll(() => storedFacts(page), { timeout: 20_000 }).toBe('nyayalaya ')

  // A second press changes nothing: the Devanagari does not come back and no letter of the word is lost.
  await page.keyboard.press('Control+z')
  await expect(facts).toHaveValue('nyayalaya ')

  // The letters that came back are the advocate's own, so the next word typed converts them with it, once.
  await page.keyboard.type('kal ')
  await expect(facts).toHaveValue('न्यायालय कल ')
  await expect.poll(() => storedFacts(page), { timeout: 20_000 }).toBe('न्यायालय कल ')
})
