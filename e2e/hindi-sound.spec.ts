// End-to-end: Hindi typing by sound, on the real screens and with the real store. Only the outside world is faked
// (fixtures/flow.ts): Google, the relay and every off-origin request.
//
// What this file adds to the other specs:
//   1. the switch is off until it is ticked, and a word typed before that stays in English letters;
//   2. with the switch on, "nyayalaya" typed one letter at a time becomes न्यायालय only when the space finishes it, and
//      a mask in the same field is untouched;
//   3. the help panel is closed, opens from its own button and closes again;
//   4. Alt and H turns the switch off, and the next word stays in English letters;
//   5. the choice survives a reload, because it is kept in this browser;
//   6. a pasted text is left as it is until the switch's own button is pressed;
//   7. the words of court Hindi, typed letter by letter through the real field, give the spelling a reader expects.
//
// Every name is made up and the only email is advocate@example.com in the fixtures.
// Run it on port 5342:   ARZI_WEB_PORT=5342 npx playwright test e2e/hindi-sound.spec.ts --trace off --workers=1
import { expect, test } from '@playwright/test'
import { fakeWorld, openStep, openTab, signIn, showDrafts } from './fixtures/flow'

const TITLE = 'Invented sound switch draft'

/** The words of court Hindi a reader expects, and the letters an advocate types to get them. */
const COURT_WORDS: readonly (readonly [string, string])[] = [
  ['nyayalaya', 'न्यायालय'],
  ['nyaay', 'न्याय'],
  ['vaadee', 'वादी'],
  ['prativaadee', 'प्रतिवादी'],
  ['yaachikaa', 'याचिका'],
  ['aadesh', 'आदेश'],
  ['shapath', 'शपथ'],
  ['patra', 'पत्र'],
  ['adhivaktaa', 'अधिवक्ता'],
  ['adaalat', 'अदालत'],
  ['aavedan', 'आवेदन'],
  ['gavaah', 'गवाह'],
  ['saakshee', 'साक्षी'],
  ['dastaavej', 'दस्तावेज'],
  ['praarthanaa', 'प्रार्थना'],
  ['sunavaaee', 'सुनवाई'],
  ['phaisalaa', 'फैसला'],
  ['virodh', 'विरोध'],
  ['vivaad', 'विवाद'],
  ['sambandh', 'सम्बन्ध'],
  ['taareekh', 'तारीख'],
  ['din', 'दिन'],
  ['maah', 'माह'],
  ['saal', 'साल'],
  ['sthaan', 'स्थान'],
  ['nagar', 'नगर'],
  ['jilaa', 'जिला'],
  ['tahaseel', 'तहसील'],
  ['adhikaaree', 'अधिकारी'],
  ['adhikaar', 'अधिकार'],
  ['kaanoon', 'कानून'],
  ['khulaasaa', 'खुलासा'],
  ['bayaan', 'बयान'],
  ['sootra', 'सूत्र'],
  ['saakshya', 'साक्ष्य'],
  ['abhilekh', 'अभिलेख'],
  ['lekha', 'लेख'],
  ['anusaar', 'अनुसार'],
  ['adhyaay', 'अध्याय'],
  ['dhaaraa', 'धारा'],
  ['vidhi', 'विधि'],
  ['mantree', 'मन्त्री'],
  ['nyaayaadheesh', 'न्यायाधीश'],
  ['abhiyukta', 'अभियुक्त'],
  ['aaropee', 'आरोपी'],
  ['aarop', 'आरोप'],
  ['thaanaa', 'थाना'],
  ['chaukee', 'चौकी'],
  ['pulis', 'पुलिस'],
  ['raajya', 'राज्य'],
  ['kendreeya', 'केन्द्रीय'],
  ['vakaalat', 'वकालत'],
  ['muqadamaa', 'मुकदमा'],
  ['gavaahee', 'गवाही'],
  ['prastut', 'प्रस्तुत'],
  ['parivartita', 'परिवर्तित'],
  ['prabhaav', 'प्रभाव'],
  ['nibandhan', 'निबन्धन'],
  ['shapathapatra', 'शपथपत्र'],
  ['javaab', 'जवाब'],
  ['savaal', 'सवाल'],
  ['uttar', 'उत्तर'],
  ['prashn', 'प्रश्न'],
  ['saabit', 'साबित'],
  ['vakeel', 'वकील'],
  ['sthaayee', 'स्थायी'],
  ['nyaayik', 'न्यायिक'],
  ['pratinidhitva', 'प्रतिनिधित्व'],
  ['vidhaan', 'विधान'],
  ['kshamaa', 'क्षमा'],
  ['jabaanee', 'जबानी'],
  ['utprerak', 'उत्प्रेरक'],
  ['anurodh', 'अनुरोध'],
  ['niyukt', 'नियुक्त'],
  ['nivedan', 'निवेदन'],
  ['adhiveshan', 'अधिवेशन'],
  ['tathya', 'तथ्य'],
]

test('Hindi by sound is off at first, then turns English letters into Devanagari and back', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 860 })
  await fakeWorld(page)
  await page.goto('/')
  await signIn(page)

  await showDrafts(page)
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE)
  await page.getByRole('button', { name: 'Create and open draft' }).click()
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true')
  await openStep(page, 'The order and the facts')

  // 1. Off at first: the same letters stay as they were typed.
  const facts = page.getByLabel('Bare facts')
  await facts.fill('nyayalaya kal')
  await expect(facts).toHaveValue('nyayalaya kal')

  // 2. The switch lives beside the draft, on the settings screen, and it starts off.
  await page.getByRole('button', { name: 'Settings' }).click()
  // The dead Legacy font option and its fold are gone; the working switches stay.
  await expect(page.getByRole('checkbox', { name: 'Legacy font (Shusha)' })).toHaveCount(0)
  await expect(page.getByText('Legacy font (Shusha)')).toHaveCount(0)
  await expect(page.getByText('More typing options', { exact: true })).toHaveCount(0)
  // The switches now sit behind the quiet "Typing in Hindi" line, closed at first for an English draft.
  const typingLine = page.getByRole('button', { name: 'Typing in Hindi', exact: true })
  await expect(typingLine).toHaveAttribute('aria-expanded', 'false')
  await typingLine.click()
  await expect(typingLine).toHaveAttribute('aria-expanded', 'true')
  const sound = page.getByRole('checkbox', { name: 'Type Hindi with English letters' })
  await expect(sound).not.toBeChecked()
  await sound.check()
  await expect(sound).toBeChecked()
  await expect(page.getByText('On', { exact: true })).toBeVisible()

  // 3. The typing options fold holds the shortcut, the convert button and the help panel; it opens on a press.
  await expect(page.getByRole('table')).toHaveCount(0)
  await page.getByRole('button', { name: 'Typing options' }).click()
  await page.getByRole('button', { name: 'Sound key' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.getByRole('table')).toContainText('nyayalaya')
  await expect(page.getByRole('table')).toContainText('न्यायालय')
  await page.getByRole('button', { name: 'Close the sound key' }).click()
  await expect(page.getByRole('table')).toHaveCount(0)

  // 4. Back to the draft: the settings screen stands in front of it, and the draft is where the fields are.
  await page.getByRole('button', { name: 'Back to the draft' }).click()
  await openTab(page, 'Entry')
  await openStep(page, 'The order and the facts')
  await facts.fill('')
  await facts.click()
  // Typed letter by letter: the word stays as it is typed, and the space is what finishes it.
  await page.keyboard.type('nyayalaya')
  await expect(facts).toHaveValue('nyayalaya')
  await page.keyboard.type(' ')
  await expect(facts).toHaveValue('न्यायालय ')
  await page.keyboard.type('kal ')
  await expect(facts).toHaveValue('न्यायालय कल ')
  // A mask beside the words is never a word.
  await page.keyboard.type('[[PARTY_1]] ')
  await expect(facts).toHaveValue('न्यायालय कल [[PARTY_1]] ')

  // 5. A paste is left as it is until the switch's own button asks for it.
  await page.keyboard.press('Enter')
  // A real paste of the clipboard: the browser says the field changed through a paste, which is what the switch
  // reads to leave the text alone.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(`navigator.clipboard.writeText('aadesh ')`)
  await facts.click()
  await page.keyboard.press('Control+V')
  await expect(facts).toHaveValue(/aadesh $/)
  // Final design check, item 6: in the Brief the help folds behind "How it works", inside "Typing in Hindi".
  const typingInBrief = page.getByRole('button', { name: 'Typing in Hindi', exact: true });
  if ((await typingInBrief.getAttribute('aria-expanded')) !== 'true') await typingInBrief.click();
  await expect(typingInBrief).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'How it works' }).click();
  await page.getByRole('button', { name: 'Convert the pasted text', exact: true }).click();
  await expect(facts).toHaveValue(/आदेश $/)

  // 7. Alt and H turns the switch off, and the next word stays in English letters.
  await page.keyboard.press('Alt+h')
  await page.keyboard.type('ghar')
  const afterShortcut = await facts.inputValue()
  expect(afterShortcut.endsWith('ghar')).toBe(true)
  // The words already converted stay converted.
  expect(afterShortcut.startsWith('न्यायालय कल [[PARTY_1]]')).toBe(true)
  expect(afterShortcut).toContain('आदेश ')

  // 8. The choice is kept in this browser: it is turned on again here, and a reload finds it on.
  await page.keyboard.press('Alt+h')
  // A new line, so the word about to be typed does not run into the English word typed while the switch was off.
  await page.keyboard.press('Enter')
  await page.keyboard.type('nyayalaya ')
  await expect(facts).toHaveValue(/न्यायालय $/)
  await page.reload()
  // The made-up Google sign-in is not kept over a reload, so the test signs in again and reads the switch.
  await signIn(page)
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav).toBeVisible({ timeout: 20_000 })
  await nav.getByRole('button', { name: 'Settings' }).click()
  const typingLineAgain = page.getByRole('button', { name: 'Typing in Hindi', exact: true })
  await expect(typingLineAgain).toBeVisible()
  if ((await typingLineAgain.getAttribute('aria-expanded')) !== 'true') await typingLineAgain.click()
  await expect(page.getByRole('checkbox', { name: 'Type Hindi with English letters' })).toBeChecked()
})

test('the words of court Hindi, typed letter by letter through the real field', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1280, height: 860 })
  await fakeWorld(page)
  await page.goto('/')
  await signIn(page)

  await showDrafts(page)
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE)
  await page.getByRole('button', { name: 'Create and open draft' }).click()
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true')
  await openStep(page, 'The order and the facts')

  // The switch is turned on beside the fields of the draft, inside the "Typing in Hindi" line closed for an English draft.
  const typingInBrief2 = page.getByRole('button', { name: 'Typing in Hindi', exact: true });
  if ((await typingInBrief2.getAttribute('aria-expanded')) !== 'true') await typingInBrief2.click();
  await expect(typingInBrief2).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('checkbox', { name: 'Type Hindi with English letters' }).check()
  const facts = page.getByLabel('Bare facts')
  await facts.click()

  let typed = ''
  let wanted = ''
  for (const [roman, devanagari] of COURT_WORDS) {
    // One key at a time, as an advocate types: the field is read after the space that finishes the word.
    await page.keyboard.type(`${roman} `)
    typed += `${roman} `
    wanted += `${devanagari} `
    const value = await facts.inputValue()
    expect(value, roman).toBe(wanted)
  }
  // No English letter of the list is left in the field.
  expect(wanted).not.toBe(typed)
  expect(typed.length).toBeGreaterThan(300)
})
