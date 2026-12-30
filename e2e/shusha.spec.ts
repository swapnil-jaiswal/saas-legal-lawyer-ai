// End-to-end: Shusha typing in the middle of a saved paragraph, on the real screen and store.
// Only the outside world is faked (fixtures/flow.ts). Every name, number and word here is invented.
// Run on your own port:   ARZI_WEB_PORT=<port> npx playwright test e2e/shusha.spec.ts --workers=1 --trace off
import { expect, test } from '@playwright/test'
import { fakeWorld, openStep, showDrafts, signIn } from './fixtures/flow'

test('Shusha keys typed in the middle of a saved paragraph convert only the typed word', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 860 })
  await fakeWorld(page)
  await page.goto('/')
  await signIn(page)

  await showDrafts(page)
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented Shusha middle draft')
  await page.getByRole('button', { name: 'Create and open draft' }).click()
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true')
  await openStep(page, 'The order and the facts')

  const saved = 'पक्षकार ने अदालत में यह कहा।'
  const facts = page.getByLabel('Bare facts')
  await facts.fill(saved)
  await facts.blur()
  // Leave the step and come back: the paragraph is read back from the saved draft.
  await openStep(page, 'Parties')
  await openStep(page, 'The order and the facts')
  await expect(facts).toHaveValue(saved)

  // The two Hindi typing switches sit behind the quiet "Typing in Hindi" line, open at first only for a Hindi draft.
  const typingLine = page.getByRole('button', { name: 'Typing in Hindi' });
  if (await typingLine.getAttribute('aria-expanded') === 'false') await typingLine.click();
  await page.getByRole('checkbox', { name: 'Type Hindi with Shusha keys' }).check()
  const at = saved.indexOf('अदालत')
  await facts.click()
  await facts.evaluate((el, pos) => {
    const box = el as unknown as { focus(): void; setSelectionRange(start: number, end: number): void }
    box.focus()
    box.setSelectionRange(pos, pos)
  }, at)

  // One key at a time: the typed word stays as keys until its own space, and neither side changes.
  let typed = ''
  for (const key of Array.from('iktaba')) {
    typed += key
    await page.keyboard.type(key)
    await expect(facts).toHaveValue(saved.slice(0, at) + typed + saved.slice(at))
  }
  await page.keyboard.type(' ')
  const expected = saved.slice(0, at) + 'किताब ' + saved.slice(at)
  await expect(facts).toHaveValue(expected)
  await facts.blur()
  await expect(facts).toHaveValue(expected)
})
