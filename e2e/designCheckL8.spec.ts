// Final design check, piece L8 — item 9 (Settings on a phone) checked in the real screen at a phone (390 x 844)
// and a laptop (1280 x 860). Only the world outside the browser is faked (fixtures/flow.ts); every name and title is
// invented.
//
// Item 9: on a phone the top bar's Sign out is hidden while Settings is the screen in front, because Account under
// it carries Sign out; leaving Settings brings the bar's Sign out back. On a laptop the bar keeps its Sign out and
// Account has none. Account and the two usage meters stand in one card like the cards below them, on both sizes.
import { expect, test, type Page } from '@playwright/test'
import { expectNoHorizontalScroll, fakeWorld, openSettings, signIn } from './fixtures/flow'

const PHONE = { width: 390, height: 844 } as const
const LAPTOP = { width: 1280, height: 860 } as const

interface SettingsCardMeasure {
  bodyScreen: string | null
  barSignOutVisible: boolean
  visibleSignOuts: number
  accountSignOutVisible: boolean
  accountSignOutHeight: number
  contentGap: number
  meterToDrive: number
  cardEdgeGap: number
  accountBackground: string
  meterBackground: string
  accountBorderBottom: string
  meterBorderTop: string
  accountTopRadius: string
  meterBottomRadius: string
  accountPaddingBottom: string
  accountPaddingLeft: string
  meterPaddingLeft: string
  meterPaddingBottom: string
}

const measureSettings = (page: Page): Promise<SettingsCardMeasure> => page.evaluate<SettingsCardMeasure>(`(() => {
  const account = document.querySelector('.settings-account');
  const meter = document.querySelector('.usage-meter');
  const drive = document.querySelector('.sync-status');
  const bar = document.querySelector('.app-layout__signout');
  const accountButton = account.querySelector('.settings-account__signout');
  const textOf = (el) => (el ? el.textContent.trim() : '');
  const visible = (el) => {
    if (!el) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
  };
  const rect = (el) => el.getBoundingClientRect();
  const last = account.lastElementChild;
  const firstMeter = meter.querySelector('.usage-meter__item');
  const accountStyle = getComputedStyle(account);
  const meterStyle = getComputedStyle(meter);
  const visibleSignOuts = Array.from(document.querySelectorAll('button'))
    .filter((b) => textOf(b) === 'Sign out' && visible(b)).length;
  return {
    bodyScreen: document.body.getAttribute('data-screen'),
    barSignOutVisible: visible(bar),
    visibleSignOuts,
    accountSignOutVisible: visible(accountButton),
    accountSignOutHeight: accountButton ? rect(accountButton).height : 0,
    contentGap: Math.round(rect(firstMeter).top - rect(last).bottom),
    meterToDrive: Math.round(rect(drive).top - rect(meter).bottom),
    cardEdgeGap: Math.round(rect(meter).top - rect(account).bottom),
    accountBackground: accountStyle.backgroundColor,
    meterBackground: meterStyle.backgroundColor,
    accountBorderBottom: accountStyle.borderBottomWidth,
    meterBorderTop: meterStyle.borderTopWidth,
    accountTopRadius: accountStyle.borderTopLeftRadius,
    meterBottomRadius: meterStyle.borderBottomLeftRadius,
    accountPaddingBottom: accountStyle.paddingBottom,
    accountPaddingLeft: accountStyle.paddingLeft,
    meterPaddingLeft: meterStyle.paddingLeft,
    meterPaddingBottom: meterStyle.paddingBottom,
  };
})()`)

const expectOneCard = (m: SettingsCardMeasure, label: string): void => {
  expect(m.contentGap, `${label}: 16 px inside the card between Account and the meter`).toBe(16)
  expect(m.meterToDrive, `${label}: 16 px between the usage card and the Google Drive card`).toBe(16)
  expect(m.cardEdgeGap, `${label}: the two halves meet with no gap`).toBe(0)
  expect(m.accountBackground, `${label}: Account has the white card ground`).toBe('rgb(255, 255, 255)')
  expect(m.meterBackground, `${label}: the usage meter has the same card ground`).toBe(m.accountBackground)
  expect(m.accountBorderBottom, `${label}: no hairline between the two halves`).toBe('0px')
  expect(m.meterBorderTop, `${label}: no double hairline at the seam`).toBe('0px')
  expect(m.accountTopRadius, `${label}: rounded top corners like a card`).toBe('10px')
  expect(m.meterBottomRadius, `${label}: rounded foot corners like a card`).toBe('10px')
  expect(m.accountPaddingBottom, `${label}: the card keeps its inside space under Account`).toBe('16px')
  expect(m.accountPaddingLeft, `${label}: Account sits 16 px in from the card edge`).toBe('16px')
  expect(m.meterPaddingLeft, `${label}: the meters sit 16 px in from the card edge`).toBe('16px')
  expect(m.meterPaddingBottom, `${label}: the card keeps its inside space under the meters`).toBe('16px')
}

test('item 9 on a phone (390x844): one Sign out, Account and the meters in one card', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize(PHONE)
  await fakeWorld(page)
  await page.goto('/')
  await signIn(page)
  await openSettings(page)

  const m = await measureSettings(page)
  expect(m.bodyScreen, 'the Settings screen marks the body').toBe('settings')
  expect(m.barSignOutVisible, 'the top bar Sign out is not drawn on a phone in Settings').toBe(false)
  expect(m.accountSignOutVisible, 'Sign out under Account is drawn').toBe(true)
  expect(m.visibleSignOuts, 'only one Sign out is in sight on a phone in Settings').toBe(1)
  expect(m.accountSignOutHeight, 'Sign out under Account keeps its 48 px target').toBeGreaterThanOrEqual(44)
  expectOneCard(m, 'phone')
  await expectNoHorizontalScroll(page, 390, 'settings')

  // Leaving Settings brings the bar's Sign out back and clears the mark.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Dates due', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true, level: 1 })).toBeVisible()
  await expect.poll(() => page.evaluate('document.body.getAttribute("data-screen")')).toBeNull()
  await expect(page.locator('.app-layout__signout')).toBeVisible()
})

test('item 9 on a laptop (1280x860): the bar keeps Sign out and Account has none, one card', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize(LAPTOP)
  await fakeWorld(page)
  await page.goto('/')
  await signIn(page)
  await openSettings(page)

  const m = await measureSettings(page)
  expect(m.bodyScreen, 'the Settings screen marks the body').toBe('settings')
  expect(m.barSignOutVisible, 'the laptop bar keeps its Sign out').toBe(true)
  expect(m.accountSignOutVisible, 'Account under Settings has no Sign out on a laptop').toBe(false)
  expect(m.visibleSignOuts, 'only one Sign out is in sight on a laptop in Settings').toBe(1)
  expectOneCard(m, 'laptop')
  await expectNoHorizontalScroll(page, 1280, 'settings')
})
