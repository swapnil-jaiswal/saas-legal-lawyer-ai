// The vakalatnama walk with VITE_READY_PAPERS=vakalatnama: the paper offered by its own name in the ready-papers
// setting, as the guide says. An English draft with two clients, two advocates, the extra powers and a witness, saved
// and reopened; a Hindi draft; a State client whose signatory signs for it; long invented names and addresses with the
// rest of the panel left blank; an old draft (no paperLayout mark); every panel at 1280x720 and 390x844. Each Word file
// is downloaded and its document.xml text read back. Nothing is sent to the AI. Spec skips itself unless
// VITE_READY_PAPERS names vakalatnama. Invented names and words only; the only e-mail is advocate@example.com.
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { VAKALATNAMA_WORDING } from '../packages/core/src/vakalatnama/wording';
import { addParty, fakeWorld, readDocxPart, reopenDraft, showDrafts, signIn, wordText, type World } from './fixtures/flow';
import { AUDIT } from './fixtures/widthAudit';

const READY = (process.env.VITE_READY_PAPERS ?? '').trim().toLowerCase().split(/[\s,]+/);
const SKIP = !READY.includes('vakalatnama');
const DIR = process.env.VAKALATNAMA_WALK_DIR ?? '/tmp/vakalatnama-walk';
const LAPTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const LONG_A = 'Invented Longname Zorvanthal Quillfeatherstone Ambrewood Kestrelmoor Hallowmere';
const LONG_B = 'Invented Longname Mirelessa Tandakarovich Belgrandine Osterwynd Pellingstone';
const LONG_ADDR = 'House 17, Invented Lane 4, Kestrelmoor Colony, Hallowmere Ward, Zorvanthal District 000000';
const STATE = 'Invented State Board of Works';
const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const W = VAKALATNAMA_WORDING.en;

test.skip(SKIP, 'the vakalatnama walk runs only when VITE_READY_PAPERS names vakalatnama');
test.use({ deviceScaleFactor: 1 });
test.beforeAll(async () => { await mkdir(DIR, { recursive: true }); });

const panel = (page: Page) => page.locator('section.vakal');
const ROOT = "document.querySelector('section.vakal')";

// The fake relay of the draft opened last, so each test can check that nothing was asked of the AI.
let world: World | null = null;

const openDraft = async (page: Page, title: string, lang: 'en' | 'hi' = 'en'): Promise<void> => {
  if (lang === 'hi') await page.addInitScript("try { localStorage.setItem('arzi.draftLanguage', 'hi'); } catch {}");
  await page.setViewportSize(LAPTOP);
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  await fakeWorld(page).then((made) => { world = made; });
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
};

const openPanel = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: en('vakalatnama.open'), exact: true }).click();
  await expect(panel(page)).toBeVisible();
};

// Ticks exactly these parties in the "Who signs?" group and no other.
const tickOnly = async (page: Page, names: readonly string[]): Promise<void> => {
  const boxes = panel(page).locator('fieldset').first().getByRole('checkbox');
  const count = await boxes.count();
  for (let i = 0; i < count; i += 1) {
    const box = boxes.nth(i);
    const label = (await box.locator('xpath=..').innerText()).trim();
    const want = names.includes(label);
    if ((await box.isChecked()) !== want) await box.setChecked(want);
  }
  for (const name of names) await expect(panel(page).getByRole('checkbox', { name, exact: true })).toBeChecked();
};

const fits = async (page: Page, at: string): Promise<void> => {
  const width = page.viewportSize()?.width ?? 0;
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${at}: no sideways scroll`).toBeLessThanOrEqual(width);
  const faults = await page.evaluate<string[]>(AUDIT(ROOT));
  expect(faults.filter((f) => !f.startsWith('tap target')), `${at}: layout`).toEqual([]);
};

const panelWords = async (page: Page): Promise<string> =>
  page.evaluate<string>(`(${ROOT}).innerText.replace(/\\\\s+/g, ' ').trim()`);

const download = async (page: Page, name: string): Promise<string> => {
  const waiting = page.waitForEvent('download');
  await panel(page).getByRole('button', { name: en('vakalatnama.download') }).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toMatch(/vakalatnama\.docx$/);
  const path = `${DIR}/${name}.docx`;
  await file.saveAs(path);
  await expect(panel(page).getByRole('status')).toHaveText(en('vakalatnama.downloaded'));
  const xml = await readDocxPart(await readFile(path), 'word/document.xml');
  expect(xml).not.toBeNull();
  return wordText(xml as string);
};

const noModelCall = (): void => {
  const calls = (world?.sent ?? []).filter((s) => s.path === '/v1/model').length;
  expect(calls, 'nothing was asked of the AI').toBe(0);
};

test('English draft: two clients, two advocates, extra powers, witness, saved and reopened, both widths', async ({ page }) => {
  test.setTimeout(300_000);
  await openDraft(page, 'Invented vakalatnama walk');
  await addParty(page, 'Invented Vaidehi', 'Petitioner', { parentage: 'daughter of Invented Rao', address: '11 Invented Street' });
  await addParty(page, 'Invented Board of Clerks', 'Respondent', { address: '4 Invented Road' });
  await openPanel(page);
  await tickOnly(page, ['Invented Vaidehi', 'Invented Board of Clerks']);
  await panel(page).getByLabel(en('vakalatnama.advocates')).fill('Invented Mira, UP 0000/2020\nInvented Dev, UP 0001/2021');
  await panel(page).getByLabel(en('vakalatnama.address')).fill('9 Invented Chambers, Hallowmere');
  await panel(page).getByLabel(en('vakalatnama.mobile')).fill('00000 00000');
  await panel(page).getByLabel(en('vakalatnama.email')).fill('advocate@example.com');
  await panel(page).getByLabel(en('vakalatnama.place')).fill('Invented Town');
  await panel(page).getByLabel(en('vakalatnama.date')).fill('2026-12-01');
  await panel(page).getByLabel(en('vakalatnama.settle')).check();
  await panel(page).getByLabel(en('vakalatnama.money')).check();
  await panel(page).getByLabel(en('vakalatnama.witness')).check();

  const seen: string[] = [];
  for (const vp of [LAPTOP, PHONE]) {
    await page.setViewportSize(vp);
    await expect(panel(page)).toBeVisible();
    await fits(page, `the filled panel at ${vp.width}x${vp.height}`);
    seen.push(await panelWords(page));
  }
  expect(seen[1], 'the same words at 1280x720 and 390x844').toBe(seen[0]);

  const text = await download(page, 'en-full');
  noModelCall();
  for (const line of [W.heading, ...W.powers, W.settle, W.money, W.closingMany, W.accepted, W.witness, W.advocateSigns]) {
    expect(text, `prints: ${line}`).toContain(line);
  }
  expect(text).toContain('We, (1) Invented Vaidehi, daughter of Invented Rao, 11 Invented Street and (2) Invented Board of Clerks, 4 Invented Road, the petitioner and the respondent in the above case, appoint Invented Mira, UP 0000/2020 and Invented Dev, UP 0001/2021 as counsel to act for us in this case');
  expect(text).toMatch(/Signed at Invented Town on 1 December 2026\./);
  expect(text).toContain('Signature of the client: ____________________Invented Vaidehi');
  expect(text).toContain('Signature of the client: ____________________Invented Board of Clerks');
  expect(text).toContain('Signature of the advocate, with date: ____________________Invented Mira, UP 0000/2020');
  expect(text).toContain('Signature of the advocate, with date: ____________________Invented Dev, UP 0001/2021');
  expect(text).toContain('Address for service: 9 Invented Chambers, Hallowmere');
  expect(text).toContain('Mobile: 00000 00000');
  expect(text).toContain('E-mail: advocate@example.com');
  // Order of the page: heading, appointment, powers, closing, signed at, clients, witness, Accepted, advocates.
  const at = (needle: string): number => text.indexOf(needle);
  expect(at(W.heading)).toBeLessThan(at('We, (1) Invented Vaidehi'));
  expect(at(W.powers[3] as string)).toBeLessThan(at(W.settle));
  expect(at(W.settle)).toBeLessThan(at(W.money));
  expect(at(W.money)).toBeLessThan(at(W.closingMany));
  expect(at(W.closingMany)).toBeLessThan(at('Signed at Invented Town'));
  expect(at('Signed at Invented Town')).toBeLessThan(at(W.clientSigns));
  expect(at(W.witness)).toBeLessThan(at(W.accepted));
  expect(at(W.accepted)).toBeLessThan(at(W.advocateSigns));
  expect(at(W.email)).toBeLessThan(text.length);

  await page.setViewportSize(LAPTOP);
  await page.reload();
  await signIn(page);
  await reopenDraft(page, 'Invented vakalatnama walk');
  await openPanel(page);
  await expect(panel(page).getByLabel(en('vakalatnama.advocates'))).toHaveValue('Invented Mira, UP 0000/2020\nInvented Dev, UP 0001/2021');
  await expect(panel(page).getByLabel(en('vakalatnama.settle'))).toBeChecked();
  await expect(panel(page).getByLabel(en('vakalatnama.money'))).toBeChecked();
  await expect(panel(page).getByLabel(en('vakalatnama.witness'))).toBeChecked();
  await expect(panel(page).getByLabel(en('vakalatnama.email'))).toHaveValue('advocate@example.com');
  await expect(panel(page).getByRole('checkbox', { name: 'Invented Vaidehi', exact: true })).toBeChecked();
  await expect(panel(page).getByRole('checkbox', { name: 'Invented Board of Clerks', exact: true })).toBeChecked();
});

test('Hindi draft: the fixed lines and sides print in Hindi', async ({ page }) => {
  test.setTimeout(300_000);
  await openDraft(page, 'काल्पनिक वकालतनामा', 'hi');
  await addParty(page, 'काल्पनिक रामलाल', 'Petitioner');
  await addParty(page, 'काल्पनिक श्यामलाल', 'Respondent');
  await openPanel(page);
  await tickOnly(page, ['काल्पनिक रामलाल']);
  await panel(page).getByLabel(en('vakalatnama.advocates')).fill('काल्पनिक अधिवक्ता');
  await panel(page).getByLabel(en('vakalatnama.address')).fill('काल्पनिक पता');
  await panel(page).getByLabel(en('vakalatnama.mobile')).fill('00000 00000');
  await panel(page).getByLabel(en('vakalatnama.place')).fill('काल्पनिक नगर');
  await panel(page).getByLabel(en('vakalatnama.date')).fill('2026-12-01');
  const H = VAKALATNAMA_WORDING.hi;
  for (const vp of [LAPTOP, PHONE]) {
    await page.setViewportSize(vp);
    await fits(page, `the Hindi panel at ${vp.width}x${vp.height}`);
  }
  const text = await download(page, 'hi-single');
  noModelCall();
  for (const line of [H.heading, ...H.powers, H.closingOne, H.clientSigns, H.accepted, H.advocateSigns]) {
    expect(text, `prints: ${line}`).toContain(line);
  }
  expect(text).not.toContain('VAKALATNAMA');
  expect(text).not.toContain(W.closingOne);
  expect(text).toContain('मैं, काल्पनिक रामलाल, उपर्युक्त मामले में');
  expect(text).toContain('इस मामले में काल्पनिक अधिवक्ता को');
  expect(text).toContain(H.clientSigns);
});

test('a State client with a signatory: the paper names the signatory, only for that client', async ({ page }) => {
  test.setTimeout(300_000);
  await openDraft(page, 'Invented vakalatnama state');
  await addParty(page, 'Invented Vaidehi', 'Petitioner');
  await addParty(page, STATE, 'Respondent');
  await openPanel(page);
  await tickOnly(page, ['Invented Vaidehi', STATE]);
  await panel(page).getByLabel(en('vakalatnama.signatory')).fill('Invented Director of Works');
  // The choice of client appears once a signatory is typed and two clients are ticked.
  await panel(page).getByLabel(en('vakalatnama.signatory_for')).selectOption({ label: STATE });
  await panel(page).getByLabel(en('vakalatnama.advocates')).fill('Invented Mira, UP 0000/2020');
  await panel(page).getByLabel(en('vakalatnama.place')).fill('Invented Town');
  await panel(page).getByLabel(en('vakalatnama.date')).fill('2026-12-01');
  await fits(page, 'the State client panel at 1280x720');
  const text = await download(page, 'en-state-signatory');
  noModelCall();
  expect(text).toContain(`We, (1) Invented Vaidehi and (2) ${STATE}, through Invented Director of Works, the petitioner and the respondent in the above case`);
  expect(text).toContain(`Signature of the client: ____________________Invented Vaidehi`);
  expect(text).toContain(`Signature of the client: ____________________${STATE}, through Invented Director of Works`);
});

test('long names and an almost empty panel: whole text, blanks printed, no cut at either width', async ({ page }) => {
  test.setTimeout(300_000);
  await openDraft(page, 'Invented vakalatnama long');
  await addParty(page, LONG_A, 'Petitioner', { address: LONG_ADDR });
  await addParty(page, LONG_B, 'Respondent', { address: `${LONG_ADDR}, Extension` });
  await openPanel(page);
  await tickOnly(page, [LONG_A]);
  for (const vp of [LAPTOP, PHONE]) {
    await page.setViewportSize(vp);
    await fits(page, `the long-name blank panel at ${vp.width}x${vp.height}`);
  }
  const text = await download(page, 'en-long-blank');
  noModelCall();
  expect(text).toContain(`I, ${LONG_A}, ${LONG_ADDR}, the petitioner in the above case, appoint __________ as counsel`);
  expect(text).toContain('Signed at __________ on __________.');
  expect(text).toContain(`Signature of the client: ____________________${LONG_A}`);
  expect(text).toContain('Signature of the advocate, with date: ____________________');
  expect(text).toContain('Accepted');
  expect(text).toContain('Address for service: __________');
  expect(text).toContain('Mobile: __________');
  expect(text).not.toContain('E-mail:');
  // The unticked respondent is in the cause title only, never in the appointing sentence or a signature line.
  expect(text).toContain(LONG_B);
  expect(text.indexOf(LONG_B)).toBeLessThan(text.indexOf(W.heading));
});

test('an old draft (no paperLayout mark) prints the paper and never asks the AI', async ({ page }) => {
  test.setTimeout(300_000);
  await openDraft(page, 'Invented vakalatnama old');
  // Drop the mark straight in the stored draft, as an old draft in this browser has none.
  const dropped = await page.evaluate<boolean>(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('arzi-sub-e2e-0001');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    const record = records.find((r) => r.meta.title === 'Invented vakalatnama old');
    if (record === undefined) return false;
    const { paperLayout: _dropped, ...body } = record.body;
    store.put({ ...record, body }, record.meta.id);
    await new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
    return true;
  })()`);
  expect(dropped, 'the stored draft was found').toBe(true);
  await page.reload();
  await signIn(page);
  await reopenDraft(page, 'Invented vakalatnama old');
  await addParty(page, 'Invented Vaidehi', 'Petitioner');
  await openPanel(page);
  await tickOnly(page, ['Invented Vaidehi']);
  await panel(page).getByLabel(en('vakalatnama.advocates')).fill('Invented Mira, UP 0000/2020');
  await panel(page).getByLabel(en('vakalatnama.place')).fill('Invented Town');
  await panel(page).getByLabel(en('vakalatnama.date')).fill('2026-12-01');
  const text = await download(page, 'en-old-draft');
  noModelCall();
  for (const line of [W.heading, ...W.powers, W.closingOne, W.accepted]) expect(text).toContain(line);
  expect(text).toContain('I, Invented Vaidehi, the petitioner in the above case, appoint Invented Mira, UP 0000/2020');
});
