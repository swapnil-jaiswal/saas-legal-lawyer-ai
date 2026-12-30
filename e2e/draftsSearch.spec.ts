// End-to-end: the one search field and the three filters of the drafts list (piece N6), on the real screens and with
// the real store. Only the outside world is faked (fixtures/flow.ts): Google, the relay and every off-origin request.
//
// What this file adds to the other specs:
//   1. a party name, a case number and a court written inside a draft are found by the search of the list;
//   2. the case number answers to the digits of both scripts, and the party name to any case;
//   3. the type, the next date and finished-or-not narrow the list on their own and together;
//   4. the words typed into the search are stored nowhere and sent nowhere;
//   5. the field, the three filters and the clear control are 44 px high on a 375 px phone, with no sideways scroll.
//
// Every name is made up and the only email is advocate@example.com, assembled in the fixtures. Labels come from the
// real screens: "Title", "Document type", "Create and open draft", "Back to drafts", "Party register"/"Name", "Case details",
// "Court", "Case number", the list row's "Status" and "Next date", and this piece's own "Search",
// "What kind of document", "When is the next date", "Finished or not" and "Clear search and filters".
//
// Run it on port 5560:   ARZI_WEB_PORT=5560 npx playwright test e2e/draftsSearch.spec.ts --trace off --workers=1
import { expect, test, type Page } from '@playwright/test'
import {
  ACCOUNT_SUB, addParty, fakeWorld, NAME_A, openNewDraft, openStep, setCaseDetail, signIn, type World,
} from './fixtures/flow'

const NOTICE = 'notice_tpa_106'
const WRIT = 'Invented search writ'
const NOTICE_TITLE = 'Invented search notice'
const CASE_NUMBER = '1024 of 2023'
const COURT = 'Invented High Court'
const PAST_DATE = '2020-01-01'
// The search and the filters come only from 8 drafts (Fable 12, SEARCH_FROM in DraftsSearch.tsx): six spare drafts,
// bare writs with no word of the two drafts under test, bring the list to eight. Every list a check expects names
// them where they truly belong (open, with no next date) and the order of the rows is not what is checked.
const SPARES = Array.from({ length: 6 }, (_, index) => `Spare draft ${index + 1}`)

/** Every stored draft of the fake account, as the store holds it (the same read the other specs make). */
const storedDrafts = (page: Page): Promise<string> =>
  page.evaluate<string>(`(async (dbName) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const records = await new Promise((resolve, reject) => {
      const all = db.transaction('drafts', 'readonly').objectStore('drafts').getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    db.close();
    return JSON.stringify(records);
  })(${JSON.stringify(`arzi-${ACCOUNT_SUB}`)})`)

const rowOf = (page: Page, title: string) => page.locator('li').filter({ hasText: title })
const titles = (page: Page): Promise<string[]> =>
  page.locator('li button.draft-row__open').evaluateAll((buttons) =>
    buttons.map((button) => (button.getAttribute('aria-label') ?? '').trim()))
/** The shown titles in a fixed order, for a check of which drafts are shown and no others. */
const sortedTitles = async (page: Page): Promise<string[]> => [...(await titles(page))].sort()
const sorted = (list: string[]): string[] => [...list].sort()
/** Opens the Edit dates fold of one row, where the five fields of a draft sit. */
const editDatesOf = async (page: Page, title: string): Promise<void> => {
  await rowOf(page, title).getByRole('button', { name: 'Dates' }).click()
}

test('the search and the filters find a draft by what is written inside it, and keep the words on this device', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 375, height: 860 })
  const world: World = await fakeWorld(page)
  await page.goto('/')
  await signIn(page)

  // Two drafts: a writ whose party, court and case number are written into its own body, and a notice left bare.
  await openNewDraft(page, WRIT)
  await addParty(page, NAME_A)
  // Case details (court and case number) sit in the Court and counsel step of the Brief.
  await openStep(page, 'Court and counsel')
  const details = page.getByRole('region', { name: 'Case details' })
  await setCaseDetail(page, 'Court', COURT, details)
  await details.getByLabel('Case number').fill(CASE_NUMBER)
  await expect.poll(() => storedDrafts(page), { message: 'the case number is stored' }).toContain(CASE_NUMBER)
  await page.getByRole('button', { name: 'Back to drafts' }).click()

  // The spare drafts, each made and left the same way, made before the notice so the form still offers
  // the writ (it keeps the last type chosen); with the notice the list holds the 8 drafts the search needs.
  for (const spare of SPARES) {
    const titleBox = page.getByRole('textbox', { name: 'Case title' })
    // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
    await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible()
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click()
    await titleBox.fill(spare)
    await page.getByRole('button', { name: 'Create and open draft' }).click()
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('button', { name: 'Back to drafts' }).click()
  }
  await expect(page.locator('li.draft-row')).toHaveCount(1 + SPARES.length)

  // Once a draft exists the new-draft form folds behind "+ New draft" (design stage 3); it is opened when hidden.
  const noticeTitleBox = page.getByRole('textbox', { name: 'Case title' })
  // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
  await expect(noticeTitleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible()
  if (!(await noticeTitleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click()
  await noticeTitleBox.fill(NOTICE_TITLE)
  // Design stage 6: the common types are radio rows; any other type opens the picker of all types.
  await page.getByRole('radio', { name: 'Other document types' }).check()
  await page.getByRole('combobox', { name: 'Document type' }).selectOption(NOTICE)
  await page.getByRole('button', { name: 'Create and open draft' }).click()
  // The new draft opens itself; go back to the list for the next steps on the rows.
  await page.getByRole('button', { name: 'Back to drafts' }).click()

  // A next date of the past on the writ, typed into its row of the list, so the next-date filter has something to find.
  await editDatesOf(page, WRIT)
  await rowOf(page, WRIT).getByLabel('Next date').fill(PAST_DATE)
  await expect.poll(() => storedDrafts(page), { message: 'the next date is stored' }).toContain(PAST_DATE)
  await expect(page.locator('li')).toHaveCount(2 + SPARES.length)

  // The bar of this piece, so a label that a list row also carries ("Next date") is the bar's own.
  const bar = page.getByRole('search')
  const search = bar.getByLabel('Search')
  // The party name is found in any case, and only in the draft that holds it.
  await search.fill('quillfeather')
  await expect.poll(() => titles(page)).toEqual([WRIT])
  await search.fill('QUILLFEATHER')
  await expect.poll(() => titles(page)).toEqual([WRIT])
  // The court too.
  await search.fill('high court')
  await expect.poll(() => titles(page)).toEqual([WRIT])
  // The case number answers to the digits of both scripts.
  await search.fill('1024')
  await expect.poll(() => titles(page)).toEqual([WRIT])
  await search.fill('१०२४')
  await expect.poll(() => titles(page)).toEqual([WRIT])
  // A word that is in no draft says so, and two words must both be found.
  await search.fill('invented nothing')
  await expect(page.getByText('No draft matches the search and the filters.')).toBeVisible()
  await search.fill('invented')
  await expect.poll(() => titles(page)).toHaveLength(2)

  // The type of document on its own: one notice among two drafts of different types.
  await page.getByRole('button', { name: 'Clear search and filters' }).click()
  await expect(search).toHaveValue('')
  // The filters sit inside the "Filters (n)" fold (design stage 3); it is opened before its controls are used.
  const filtersFold = page.getByRole('button', { name: /^Filters \(\d+\)$/ })
  if ((await filtersFold.getAttribute('aria-expanded')) !== 'true') await filtersFold.click()
  const filters = page.getByRole('region', { name: /^Filters/ })
  await filters.getByLabel('What kind of document').selectOption(NOTICE)
  await expect.poll(() => titles(page)).toEqual([NOTICE_TITLE])
  // A type and a word that disagree leave nothing.
  await search.fill('quillfeather')
  await expect(page.getByText('No draft matches the search and the filters.')).toBeVisible()

  // Finished or not: both drafts are open, then the notice is filed from its own row.
  await bar.getByRole('button', { name: 'Clear search and filters' }).click()
  await filters.getByLabel('Finished or not').selectOption('finished')
  await expect(page.getByText('No draft matches the search and the filters.')).toBeVisible()
  await bar.getByRole('button', { name: 'Clear search and filters' }).click()
  await editDatesOf(page, NOTICE_TITLE)
  await rowOf(page, NOTICE_TITLE).getByLabel('Status').selectOption('filed')
  await filters.getByLabel('Finished or not').selectOption('finished')
  await expect.poll(() => titles(page)).toEqual([NOTICE_TITLE])
  await filters.getByLabel('Finished or not').selectOption('open')
  await expect.poll(() => sortedTitles(page)).toEqual(sorted([WRIT, ...SPARES]))

  // The next date: the past holds the writ, and a draft with no next date is found by its own choice.
  await bar.getByRole('button', { name: 'Clear search and filters' }).click()
  await filters.getByLabel('When is the next date').selectOption('past')
  await expect.poll(() => titles(page)).toEqual([WRIT])
  await filters.getByLabel('When is the next date').selectOption('none')
  await expect.poll(() => sortedTitles(page)).toEqual(sorted([NOTICE_TITLE, ...SPARES]))

  // Nothing of the search is stored and nothing is sent: no draft holds the word, and the relay was never called
  // after the sign-in's own account check.
  await bar.getByRole('button', { name: 'Clear search and filters' }).click()
  await search.fill('wordthatisnowhere')
  await expect(page.getByText('No draft matches the search and the filters.')).toBeVisible()
  const held = await storedDrafts(page)
  expect(held).not.toContain('wordthatisnowhere')
  expect(world.sent, 'the search sent the relay nothing').toEqual([])
  expect(world.escaped, 'no request left the fakes').toEqual([])

  // The phone: no sideways scroll, and the field, the selects and the clear control are 44 px high.
  await bar.getByRole('button', { name: 'Clear search and filters' }).click()
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth')
  expect(scrollWidth, 'no sideways scroll at 375 px').toBeLessThanOrEqual(375)
  // The filters sit inside the "Filters (n)" fold region (design stage 3), beside the search bar, so the same
  // measure covers the bar's own controls and the three selects of the fold: five controls, each at least 44 px.
  const heights = await page.evaluate<string[]>(`Array.from(
    document.querySelectorAll('[role="search"] input, [role="search"] select, [role="search"] button, [role="region"]:not([hidden]) select'))
    .map((el) => {
      const label = el.id === '' ? el.textContent : (document.querySelector('label[for="' + CSS.escape(el.id) + '"]') || el).textContent;
      return (label || '').trim().slice(0, 40) + ':' + Math.round(el.getBoundingClientRect().height);
    })`)
  expect(heights.length).toBeGreaterThanOrEqual(5)
  for (const measured of heights) {
    const height = Number(measured.slice(measured.lastIndexOf(':') + 1))
    expect(height, `${measured} is at least 44 px`).toBeGreaterThanOrEqual(44)
  }
})
