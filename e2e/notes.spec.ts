// N13: the notes an advocate reads before the download. The main path, on the real screens: a draft with a party that
// has no address, an empty verification and an empty list of dates shows the calm list on the Export tab; the file is
// still free to download; one note is left and the list loses it; the place link opens the place it names; and a
// reload proves the left note is remembered on the draft itself, not in the tab.
// The outside world is faked, as in the other browser tests: nothing of this screen leaves the browser.
import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, fakeWorld, fillRequiredSections, NAME_A, NAME_B, openNewDraft, openStep, openTab, reopenDraft, signIn } from './fixtures/flow'

/** A party with the role the cause title prints, so the file really names it: the form rebuilds the row on a change,
 *  so the name is typed last. */
const addParty = async (page: Parameters<typeof openNewDraft>[0], name: string,
  role: 'Petitioner' | 'Respondent'): Promise<void> => {
  await openStep(page, 'Parties')
  await page.getByRole('button', { name: 'Add party' }).click()
  await page.getByLabel('Choose the role').last().selectOption({ label: role })
  await page.getByLabel('Name', { exact: true }).last().fill(name)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
}

test('a note before the download is read, left, remembered and linked to its place', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 860 })
  const world = await fakeWorld(page)
  await page.goto('/')
  await signIn(page)
  const title = 'Invented notes draft'
  await openNewDraft(page, title)
  // A party the register holds with no address: the note this test leaves.
  await addParty(page, NAME_A, 'Petitioner')
  await addParty(page, NAME_B, 'Respondent')
  await openStep(page, 'The order and the facts')
  await page.getByLabel('Bare facts').fill(`${NAME_A} asked the invented authority for the licence (invented).`)
  await page.getByLabel('Bare facts').blur()
  // The notes list this test checks (an empty Verification, an empty list of dates) belongs to a paper that does not
  // stop on its empty required sections: an old draft (rule 5) keeps that screen.
  await fillRequiredSections(page, title, { oldDraft: true })

  await openTab(page, 'Export')
  await expectNoHorizontalScroll(page, 375, 'Export')

  // The verdict says the paper is not ready, and names the empty parts in the open list below it, without a word
  // about the text. Nothing here holds the file back: the download is offered as before.
  await expect(page.locator('.check-verdict')).toContainText('Not ready. Look at these first:')
  await expect(page.getByRole('list', { name: 'What needs a look first' }).getByText(/^These parts are empty: /))
    .toBeVisible()
  await expect(page.getByRole('heading', { name: 'Notes before the download', exact: true })).toBeVisible()
  await expect(page.getByText(/items? to review/)).toHaveCount(0)
  await expect(page.getByText('This part is empty: Verification.')).toBeVisible()
  await expect(page.getByText('This part is empty: List of dates.')).toBeVisible()
  await expect(page.getByText('This party has no address in the register.').first()).toBeVisible()
  // Nothing here holds the file back: the download is offered exactly as it was.
  // Open points make the download ask once ("Download anyway"); it is offered all the same.
  await expect(page.getByRole('button', { name: 'Download anyway' })).toBeEnabled()

  // Every control of the list is at least 44 px high, on a phone as on a laptop. Final design polish: the two
  // actions read "Edit <place>" and "Leave blank".
  for (const button of [page.getByRole('button', { name: /^Edit / }).first(),
    page.getByRole('button', { name: 'Leave blank' }).first()]) {
    const box = await button.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
  }

  // The place link opens the tab the place is edited at, and puts the reader at it.
  await page.getByRole('list', { name: 'Notes', exact: true }).locator('li')
    .filter({ hasText: 'This part is empty: Verification.' }).first()
    .getByRole('button', { name: /^Edit / }).click()
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#section-verification')).toBeInViewport()

  // Leave the note about party 1: it leaves the list, and the quiet line counts it.
  await openTab(page, 'Export')
  const partyNote = page.getByRole('list', { name: 'Notes', exact: true }).locator('li')
    .filter({ hasText: 'This party has no address in the register.' }).first()
  await expect(partyNote).toBeVisible()
  await partyNote.getByRole('button', { name: 'Leave blank' }).click()
  await expect(page.getByRole('button', { name: 'Show the notes you left (1)' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Notes', exact: true }).locator('li')
    .filter({ hasText: 'This party has no address in the register.' })).toHaveCount(1)

  // A reload: the record lives on the draft's own body, so the note is still left after the browser is asked again.
  // The save is settled before the browser is asked again, so the reload reads the stored body and not a pending one.
  await page.waitForTimeout(1000)
  await page.reload()
  await signIn(page)
  // The Drafts row resumes the stage the draft was left on.
  await reopenDraft(page, title, 'Check and download')
  await openTab(page, 'Export')
  const folded = page.getByRole('button', { name: 'Show the notes you left (1)' })
  await expect(folded).toBeVisible()
  await folded.click()
  const leftList = page.getByRole('list', { name: 'Notes you left', exact: true })
  await expect(leftList.getByText('This party has no address in the register.')).toBeVisible()
  // One note of the two parties is left, so the live list still names the other party.
  await expect(page.getByRole('list', { name: 'Notes', exact: true }).getByText('This party has no address in the register.'))
    .toHaveCount(1)
  await leftList.getByRole('button', { name: 'Show it again' }).click()
  await expect(page.getByRole('list', { name: 'Notes', exact: true }).getByText('This party has no address in the register.'))
    .toHaveCount(2)

  // Nothing of this screen left the browser.
  expect(world.escaped).toEqual([])
  expect(world.sent).toEqual([])
})
