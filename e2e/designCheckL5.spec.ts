// Final design check, piece L5 — items 6, 8 and 12 checked in the real screen at a phone (390 x 844) and a laptop
// (1280 x 860). Only the world outside the browser is faked (fixtures/flow.ts); every name and title is invented.
//
// Item 6: every fold body starts 12 px under its header; in Brief the Hindi typing switch sits under the order box in
// the quiet "Typing in Hindi" fold, closed at first for an English draft, and inside it one line, "Type Hindi with
// English letters · Off", its hint and example behind "How it works"; on a phone the step status sits under the step
// name and the name stays on one line.
// Item 8: "Check what will be sent" and "Summarise a document" stand in one column 8 px apart; in Settings 16 px stand
// between the account, the usage meter and the Google Drive card; the sign-in note keeps 12 px of margin.
// Item 12: the sign-in card shows the "Arzi" word with its brass rule above the heading, the main sentence, then the
// button, then the masking note under the button, with equal top and foot padding.
import { expect, test, type Page } from '@playwright/test'
import { fakeWorld, openNewDraft, openSettings, openStep, signIn, showDrafts } from './fixtures/flow'

const PHONE = { width: 390, height: 844 } as const
const LAPTOP = { width: 1280, height: 860 } as const

interface SignInMeasure {
  brandText: string | null
  brandRule: { width: string; height: string; background: string }
  paddingTop: string
  paddingBottom: string
  order: {
    brandBeforeHeading: boolean
    headingBeforeSentence: boolean
    sentenceBeforeButton: boolean
    buttonBeforeNote: boolean
    noteBeforePages: boolean
    gapButtonToNote: number
    gapNoteToPages: number
  }
  noteMarginTop: string
  noteMarginBottom: string
}

/** The sign-in card, measured: order of the words, the mark and the padding. */
const measureSignIn = (page: Page): Promise<SignInMeasure> => page.evaluate<SignInMeasure>(`(() => {
  const card = document.querySelector('main.sign-in');
  const brand = card.querySelector('.sign-in__brand');
  const heading = card.querySelector('h1');
  const paragraphs = Array.from(card.querySelectorAll('p'));
  const sentence = paragraphs.find((p) => p.textContent === 'Arzi drafts court papers from your order and facts. You check every line, then download the Word file.');
  const note = paragraphs.find((p) => p.textContent === 'The party names you enter are hidden before anything goes to the AI. Arzi asks about other names it notices.');
  const pages = card.querySelector('.sign-in__pages');
  const button = card.querySelector('button');
  const style = getComputedStyle(card);
  const rule = getComputedStyle(brand, '::after');
  const noteStyle = getComputedStyle(note);
  const box = (el) => el.getBoundingClientRect();
  return {
    brandText: brand.textContent,
    brandRule: { width: rule.width, height: rule.height, background: rule.backgroundColor },
    paddingTop: style.paddingTop,
    paddingBottom: style.paddingBottom,
    order: {
      brandBeforeHeading: box(brand).bottom <= box(heading).top + 1,
      headingBeforeSentence: box(heading).bottom <= box(sentence).top + 1,
      sentenceBeforeButton: box(sentence).bottom <= box(button).top + 1,
      buttonBeforeNote: box(button).bottom <= box(note).top + 1,
      noteBeforePages: box(note).bottom <= box(pages).top + 1,
      gapButtonToNote: Math.round(box(note).top - box(button).bottom),
      gapNoteToPages: Math.round(box(pages).top - box(note).bottom),
    },
    noteMarginTop: noteStyle.marginTop,
    noteMarginBottom: noteStyle.marginBottom,
  };
})()`)

const signInChecks = async (page: Page): Promise<void> => {
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible()
  // The fake Google button is drawn once the identity script has answered.
  await expect(page.getByRole('button', { name: 'Sign in with Google (test)' })).toBeVisible()
  const m = await measureSignIn(page)
  expect(m.brandText).toBe('Arzi')
  expect(m.brandRule).toEqual({ width: '24px', height: '2px', background: 'rgb(138, 90, 0)' })
  expect(m.paddingTop).toBe('32px')
  expect(m.paddingBottom).toBe('32px')
  expect(m.order.brandBeforeHeading).toBe(true)
  expect(m.order.headingBeforeSentence).toBe(true)
  expect(m.order.sentenceBeforeButton).toBe(true)
  expect(m.order.buttonBeforeNote).toBe(true)
  expect(m.order.noteBeforePages).toBe(true)
  expect(m.order.gapButtonToNote).toBeGreaterThanOrEqual(12)
  expect(m.order.gapNoteToPages).toBeGreaterThanOrEqual(12)
  expect(m.noteMarginTop).toBe('12px')
  expect(m.noteMarginBottom).toBe('12px')
}

interface OrderMeasure {
  columnGap: string
  columnDirection: string
  sameColumn: boolean
  buttonGap: number
  toggleUnderOrderBox: boolean
  toggleInOrderCard: boolean
  toggleInOrderStep: boolean
  toggleDirectUnderOrder: boolean
  factsUnderToggle: boolean
  toggleBeforeFacts: boolean
  toggleBeforeButtons: boolean
  lineText: string | null
  lineHeight: number
  stateText: string | null
  hintVisible: boolean
  exampleVisible: boolean
  bodyPaddingTop: string
  bodyPaddingBottom: string
  foldBodyPaddingTop: string
  foldBodyPaddingBottom: string
}

interface OrderHeadMeasure {
  nameText: string | null
  nameLines: number
  statusText: string | null
  statusUnderName: boolean
  sameColumn: boolean
  direction: string
}

/** The order step: the two buttons' gap, the toggle line, its help and the fold padding. */
const orderChecks = async (page: Page, phone: boolean): Promise<void> => {
  // The quiet "Typing in Hindi" line stands under the order box, closed at first for an English draft; open it to
  // reach the switch inside.
  const typing = page.locator('#step-order').getByRole('button', { name: 'Typing in Hindi' });
  await expect(typing, 'the Typing in Hindi line is closed at first').toHaveAttribute('aria-expanded', 'false');
  await typing.click();
  await expect(typing).toHaveAttribute('aria-expanded', 'true');
  const m = await page.evaluate<OrderMeasure>(`(() => {
    const buttons = Array.from(document.querySelectorAll('#step-order button'));
    const check = buttons.find((b) => b.textContent.trim() === 'Check what will be sent');
    const read = buttons.find((b) => b.textContent.trim() === 'Summarise a document');
    const column = check.parentElement;
    const card = document.querySelector('#step-order .entry-flush-phone');
    const typingButton = buttons.find((b) => b.textContent.trim() === 'Typing in Hindi');
    const toggleSection = typingButton.closest('section');
    const box = document.querySelector('#step-order input[type="checkbox"]');
    const line = box.parentElement;
    const state = document.getElementById(box.getAttribute('aria-describedby'));
    const paragraphs = Array.from(document.querySelectorAll('#step-order p'));
    const hint = paragraphs.find((p) => p.textContent.includes('Type a Hindi word in English letters'));
    const example = paragraphs.find((p) => p.textContent.includes('nyayalaya'));
    const orderBox = document.querySelector('#step-order .paste-entry__order-box');
    const factsLabel = Array.from(document.querySelectorAll('#step-order label'))
      .find((label) => label.textContent.trim() === 'Bare facts');
    const factsBox = factsLabel ? document.getElementById(factsLabel.htmlFor) : null;
    const body = document.getElementById('step-order');
    const foldBody = document.querySelector('#step-order .fold__body');
    const rect = (el) => el.getBoundingClientRect();
    return {
      columnGap: getComputedStyle(column).gap,
      columnDirection: getComputedStyle(column).flexDirection,
      sameColumn: check.parentElement === read.parentElement,
      buttonGap: Math.round(rect(read).top - rect(check).bottom),
      // Review 24, Sol 3: the switch sits inside the order card, immediately under the order box, before the bare
      // facts and both buttons. The order field is the previous block and the bare facts the next one.
      toggleUnderOrderBox: rect(toggleSection).top >= rect(orderBox).bottom - 1,
      toggleInOrderCard: card.contains(toggleSection),
      toggleInOrderStep: document.querySelector('#step-order').contains(toggleSection),
      toggleDirectUnderOrder: toggleSection.parentElement.previousElementSibling.contains(orderBox),
      factsUnderToggle: toggleSection.parentElement.nextElementSibling.contains(factsBox),
      toggleBeforeFacts: rect(toggleSection).bottom <= rect(factsBox).top + 1,
      toggleBeforeButtons: rect(toggleSection).bottom <= rect(check).top + 1,
      lineText: line.textContent.replace(/\\s+/g, ' ').trim(),
      lineHeight: Math.round(rect(line).height),
      stateText: state ? state.textContent.replace(/\\s+/g, ' ').trim() : null,
      hintVisible: hint !== undefined && hint.getClientRects().length > 0,
      exampleVisible: example !== undefined && example.getClientRects().length > 0,
      bodyPaddingTop: getComputedStyle(body).paddingTop,
      bodyPaddingBottom: getComputedStyle(body).paddingBottom,
      foldBodyPaddingTop: getComputedStyle(foldBody).paddingTop,
      foldBodyPaddingBottom: getComputedStyle(foldBody).paddingBottom,
    };
  })()`)
  expect(m.sameColumn, 'the two Brief buttons stand in one column').toBe(true)
  expect(m.columnDirection).toBe('column')
  expect(m.columnGap).toBe('8px')
  expect(m.buttonGap, '8 px between "Check what will be sent" and "Summarise a document"').toBe(8)
  expect(m.toggleInOrderStep).toBe(true)
  expect(m.toggleInOrderCard, 'the switch sits inside the order card').toBe(true)
  expect(m.toggleUnderOrderBox, 'the switch sits under the order box').toBe(true)
  expect(m.toggleDirectUnderOrder, 'the switch is the next block under the order field').toBe(true)
  expect(m.factsUnderToggle, 'the bare facts follow the switch').toBe(true)
  expect(m.toggleBeforeFacts, 'the switch stands before the bare facts').toBe(true)
  expect(m.toggleBeforeButtons, 'the switch stands before Check what will be sent').toBe(true)
  expect(m.lineText, 'one line: the switch and its state').toContain('Type Hindi with English letters · Off')
  expect(m.lineHeight, 'the switch line stays one line').toBeLessThanOrEqual(34)
  expect(m.stateText).toBe('· Off')
  expect(m.hintVisible, 'the hint hides behind How it works').toBe(false)
  expect(m.exampleVisible).toBe(false)
  // Every fold body starts 12px under its header: the nested "How it works" fold here, and the step folds on a phone.
  expect(m.foldBodyPaddingTop).toBe('12px')
  expect(m.foldBodyPaddingBottom).toBe('16px')
  if (phone) expect(m.bodyPaddingTop).toBe('12px')
  expect(m.bodyPaddingBottom).toBe('16px')

  // Open "How it works": the hint, the example and the sound key come into sight.
  await page.locator('#step-order').getByRole('button', { name: 'How it works' }).click()
  await expect(page.locator('#step-order').getByText(/Type a Hindi word in English letters/)).toBeVisible()
  await expect(page.locator('#step-order').getByText('Example: nyayalaya → न्यायालय')).toBeVisible()
  await expect(page.locator('#step-order').getByRole('button', { name: 'Sound key' })).toBeVisible()

  if (phone) {
    const head = await page.evaluate<OrderHeadMeasure>(`(() => {
      const body = document.getElementById('step-order');
      const button = body.closest('section.fold').querySelector('button.fold__button');
      const name = button.querySelector('.entry-steps__fold-name');
      const status = button.querySelector('.entry-steps__fold-status');
      const range = document.createRange();
      range.selectNodeContents(name);
      const rect = (el) => el.getBoundingClientRect();
      return {
        nameText: name.textContent,
        nameLines: range.getClientRects().length,
        statusText: status ? status.textContent.trim() : null,
        statusUnderName: rect(status).top >= rect(name).bottom - 1,
        sameColumn: name.parentElement === status.parentElement,
        direction: getComputedStyle(name.parentElement).flexDirection,
      };
    })()`)
    expect(head.nameText).toBe('The order and the facts')
    expect(head.nameLines, 'the step name stays on one line on a phone').toBe(1)
    expect(head.statusText).toBe('Needed for drafting')
    expect(head.statusUnderName, 'the status sits under the step name').toBe(true)
    expect(head.sameColumn).toBe(true)
    expect(head.direction).toBe('column')
  }
}

interface SettingsMeasure {
  contentGap: number
  meterToDrive: number
  driveMarginTop: string
  accountBackground: string
  meterBackground: string
  accountBorderBottom: string
  meterBorderTop: string
  accountTopRadius: string
  meterBottomRadius: string
  cardEdgeGap: number
}

// Final design check, item 9 (changed on purpose): Account and the two usage meters now stand in one card, the same
// white card as the ones below them, with 16 px inside between the account's words and the meters. The Drive card
// still stands 16 px under that card.
const settingsChecks = async (page: Page): Promise<void> => {
  await openSettings(page)
  const m = await page.evaluate<SettingsMeasure>(`(() => {
    const account = document.querySelector('.settings-account');
    const meter = document.querySelector('.usage-meter');
    const drive = document.querySelector('.sync-status');
    const last = account.lastElementChild;
    const firstMeter = meter.querySelector('.usage-meter__item');
    const rect = (el) => el.getBoundingClientRect();
    const accountStyle = getComputedStyle(account);
    const meterStyle = getComputedStyle(meter);
    return {
      contentGap: Math.round(rect(firstMeter).top - rect(last).bottom),
      meterToDrive: Math.round(rect(drive).top - rect(meter).bottom),
      driveMarginTop: getComputedStyle(drive).marginTop,
      accountBackground: accountStyle.backgroundColor,
      meterBackground: meterStyle.backgroundColor,
      accountBorderBottom: accountStyle.borderBottomWidth,
      meterBorderTop: meterStyle.borderTopWidth,
      accountTopRadius: accountStyle.borderTopLeftRadius,
      meterBottomRadius: meterStyle.borderBottomLeftRadius,
      cardEdgeGap: Math.round(rect(meter).top - rect(account).bottom),
    };
  })()`)
  expect(m.contentGap, '16 px inside the card between the account and the usage meter').toBe(16)
  expect(m.meterToDrive, '16 px between the usage card and the Google Drive card').toBe(16)
  expect(m.driveMarginTop).toBe('16px')
  expect(m.accountBackground).toBe(m.meterBackground)
  expect(m.meterBackground).toBe('rgb(255, 255, 255)')
  expect(m.accountBorderBottom).toBe('0px')
  expect(m.meterBorderTop).toBe('0px')
  expect(m.accountTopRadius).toBe('10px')
  expect(m.meterBottomRadius).toBe('10px')
  expect(m.cardEdgeGap, 'the two halves meet with no gap').toBe(0)
}

test('final design check on a phone (390x844): items 6, 8 and 12', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize(PHONE)
  await fakeWorld(page)
  await page.goto('/')
  await signInChecks(page)
  await signIn(page)
  await settingsChecks(page)

  await showDrafts(page)
  await openNewDraft(page, 'Invented final check phone')
  await openStep(page, 'The order and the facts')
  await orderChecks(page, true)
})

test('final design check on a laptop (1280x860): items 6, 8 and 12', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize(LAPTOP)
  await fakeWorld(page)
  await page.goto('/')
  await signInChecks(page)
  await signIn(page)
  await settingsChecks(page)

  await showDrafts(page)
  await openNewDraft(page, 'Invented final check laptop')
  await openStep(page, 'The order and the facts')
  await orderChecks(page, false)
})
