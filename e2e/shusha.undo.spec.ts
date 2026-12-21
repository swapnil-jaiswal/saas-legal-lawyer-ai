// End-to-end: two Shusha conversions typed in the real field, and Ctrl+Z twice steps the text back twice.
// The conversions go through the browser's own insertText, so each one is its own native undo step.
// Only the outside world is faked (fixtures/flow.ts). Every name and word here is invented.
// Run on your own port:   ARZI_WEB_PORT=<port> npx playwright test e2e/shusha.undo.spec.ts --workers=1 --trace off
import { expect, test } from '@playwright/test'
import { fakeWorld, openStep, showDrafts, signIn } from './fixtures/flow'

test('Ctrl+Z twice steps back two Shusha conversions in the field', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 860 })
  await fakeWorld(page)
  await page.goto('/')
  await signIn(page)

  await showDrafts(page)
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented Shusha undo draft')
  await page.getByRole('button', { name: 'Create and open draft' }).click()
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true')
  await openStep(page, 'The order and the facts')

  await page.getByRole('checkbox', { name: 'Type Hindi with Shusha keys' }).check()
  const facts = page.getByLabel('Bare facts')
  await facts.click()

  await page.keyboard.type('iktaba ')
  await expect(facts).toHaveValue('किताब ')
  await page.keyboard.type('rama ')
  await expect(facts).toHaveValue('किताब राम ')

  // First Ctrl+Z steps the second conversion back to the keys the advocate typed; the second walks
  // the browser's own undo stack one step further (the space typed after that word).
  await page.keyboard.press('Control+z')
  await expect(facts).toHaveValue('किताब rama ')
  await page.keyboard.press('Control+z')
  await expect(facts).toHaveValue('किताब rama')
})
