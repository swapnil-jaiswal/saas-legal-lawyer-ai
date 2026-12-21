// Phone layout checks for the new forms and export panels at 375x812 and 412x915, in English and once in Hindi.
// Screens: the "Filed under" question, the export screen's margins with a stored out-of-range note, the joined-PDF
// panel's per-application controls with long invented annexure titles, the counter affidavit questions form and the
// interim relief application questions form. Only the outside world is faked (fixtures/flow.ts); every name, value
// and title here is invented.
//
// On each screen the same rules are measured: the page never scrolls sideways (scrollWidth <= clientWidth); no text
// is cut off and no control is covered; every control, the last one included, can be scrolled clear of the sticky
// bottom bar and any top bar by bounding box and by elementFromPoint at its centre; every target is at least 44 by
// 44 px counting its label and free space, as e2e/phone.spec.ts and e2e/a11y.spec.ts require; a focused field is not
// hidden behind a bar; and selects and long labels wrap inside the screen.
import { expect, test, type Page } from '@playwright/test';
import { ACCOUNT_SUB, fakeWorld, openStep } from './fixtures/flow';

type Lang = 'en' | 'hi';
const VIEWPORTS = [
  { width: 375, height: 812, label: '375x812' },
  { width: 412, height: 915, label: '412x915' },
] as const;

const WORDS = {
  en: {
    menu: 'Menu', navMain: 'Main', navDrafts: 'Drafts',
    tabBrief: 'Brief', tabExport: 'Check and download',
    caseTitle: 'Case title', otherType: 'Other document types', docType: 'Document type',
    create: 'Create and open draft', stepQuestions: 'Questions about the case', stepAnnexures: 'Annexures',
    addAnnexure: 'Add annexure', description: 'Description', filedWith: 'Filed with',
    questionsHeading: 'Questions this document type asks',
    filedUnder: 'Filed under (section, order or rule, and the Act)',
    counterReply: 'Which writ petition this answers',
    interimCase: 'In which pending case is this application filed?',
    interimRelief: 'What interim relief is sought?',
    margins: 'Margins (inches)', resetMargins: 'Reset to court default',
    outNote: 'A saved margin of 3.15 in was outside 0.25 to 3 in, so the court default is used.',
    pdfOpen: 'One PDF for e-filing', pdfFiledWith: 'Filed with', pdfPerApp: 'One PDF per application',
  },
  hi: {
    menu: 'मेन्यू', navMain: 'मुख्य', navDrafts: 'मसौदे',
    tabBrief: 'सार', tabExport: 'जाँच और डाउनलोड',
    caseTitle: 'मुकदमे का शीर्षक', otherType: 'अन्य दस्तावेज़', docType: 'दस्तावेज़ का प्रकार',
    create: 'मसौदा बनाकर खोलें', stepQuestions: 'मामले के प्रश्न', stepAnnexures: 'संलग्नक',
    addAnnexure: 'अनुलग्नक जोड़ें', description: 'विवरण', filedWith: 'किसके साथ दायर',
    questionsHeading: 'इस दस्तावेज़ के प्रकार के प्रश्न',
    filedUnder: 'किस धारा, आदेश या नियम और अधिनियम के अंतर्गत दायर',
    counterReply: 'यह किस रिट याचिका का जवाब है (Which writ petition this answers)',
    interimCase: 'यह आवेदन किस लंबित वाद में दायर है? (In which pending case is this application filed?)',
    interimRelief: 'क्या अंतरिम राहत माँगी गई है? (What interim relief is sought?)',
    margins: 'हाशिए (इंच)', resetMargins: 'न्यायालय के डिफ़ॉल्ट पर लौटें',
    outNote: 'सहेजा गया हाशिया 3.15 इंच था, जो 0.25 से 3 इंच के बाहर है, इसलिए अदालत का डिफ़ॉल्ट उपयोग होता है।',
    pdfOpen: 'ई फाइलिंग के लिए एक पीडीएफ', pdfFiledWith: 'किसके साथ दायर', pdfPerApp: 'हर आवेदन के लिए एक पीडीएफ',
  },
} as const;

const LONG_TITLE_ONE = 'Notice of the Invented Qorvath Board dated 3 March 2031 with the complete schedule of '
  + 'correspondence and the verified list marked Qorvath-Exhibit-Zorvan-Quillfeather-2031-04-05-Long-Annexure-Title';
const LONG_TITLE_TWO = 'Reply of the Invented Qorvath Authority dated 9 March 2031 along with the inspection note '
  + 'and the typed statement marked Qorvath-Exhibit-Mirel-Tandakar-2031-04-09-Very-Long-Annexure-Title';
const LONG_FILED_UNDER = 'Section 19 of the Invented Qorvath Relief Act, 2031 read with Order XI Rule 4 of the '
  + 'Invented Procedure Code, 2032';
const COUNTER_REPLY = 'Writ Petition No. 7 of 2031 between Zorvan Quillfeather and Mirel Tandakar';
const INTERIM_CASE = 'Writ Petition No. 11 of 2031 between Zorvan Quillfeather and Mirel Tandakar';
const INTERIM_RELIEF = 'Stay the felling of the invented avenue trees until the writ petition is decided.';

const signInLang = async (page: Page, lang: Lang): Promise<void> => {
  const w = WORDS[lang];
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await expect(page.getByRole('navigation', { name: w.navMain })).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
};

const showDraftsLang = async (page: Page, lang: Lang): Promise<void> => {
  const w = WORDS[lang];
  const menu = page.getByRole('button', { name: w.menu, exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: w.navMain }).getByRole('button', { name: w.navDrafts, exact: true }).click();
};

const openNewDraftLang = async (page: Page, lang: Lang, title: string, docType?: string): Promise<void> => {
  const w = WORDS[lang];
  await showDraftsLang(page, lang);
  await page.getByRole('textbox', { name: w.caseTitle }).fill(title);
  if (docType !== undefined) {
    await page.getByRole('radio', { name: w.otherType, exact: true }).check();
    await page.getByLabel(w.docType, { exact: true }).selectOption(docType);
  }
  await page.getByRole('button', { name: w.create }).click();
  await expect(page.getByRole('tab', { name: w.tabBrief, exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^(Overview|एक नज़र में)/ }).first()).toBeVisible({ timeout: 10_000 });
};

const openTabLang = async (page: Page, lang: Lang, which: 'brief' | 'export'): Promise<void> => {
  const w = WORDS[lang];
  const name = which === 'brief' ? w.tabBrief : w.tabExport;
  await page.getByRole('tab', { name, exact: true }).click({ timeout: 10_000 });
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

/** Stores an out-of-range top margin on the draft, so the export screen names it instead of dropping it silently. */
const setStoredOutOfRangeMargin = async (page: Page, title: string): Promise<void> => {
  const done = await page.evaluate<boolean>(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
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
    const record = records.find((r) => r.meta.title === title);
    if (record === undefined) return false;
    store.put({
      ...record,
      meta: { ...record.meta, marginsByDoc: { petition: { topIn: 3.15, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 } } },
    }, record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  })(${JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title })})`);
  expect(done, 'the stored draft was found').toBe(true);
};

const closeDraft = async (page: Page): Promise<void> => {
  await page.locator('.draft-header__back').click();
  await expect(page.locator('.draft-header')).toHaveCount(0);
};

const reopenDraft = async (page: Page, lang: Lang, title: string): Promise<void> => {
  const w = WORDS[lang];
  await page.getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByRole('tab', { name: w.tabBrief, exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^(Overview|एक नज़र में)/ }).first()).toBeVisible({ timeout: 10_000 });
};

interface ScreenAudit {
  scrollWidth: number;
  clientWidth: number;
  bottomBarTop: number;
  topBarBottom: number;
  controls: string[];
  lastControl: string;
  lastClear: boolean;
  lastMeasured: { top: number; bottom: number; barTop: number; hit: boolean } | null;
  cut: string[];
  covered: string[];
  offScreen: string[];
  underBar: string[];
  small: string[];
  selects: string[];
  wrap: string[];
  focus: string[];
}

/**
 * Measures one screen as it stands. Browser code is a string: the e2e programme has no DOM types (tsconfig.json),
 * as in e2e/phone.spec.ts and e2e/phoneNewScreens.spec.ts.
 */
const auditScreen = (page: Page, width: number, height: number): Promise<ScreenAudit> =>
  page.evaluate<ScreenAudit>(`((width, height) => {
    const MIN = 44;
    const CONTROLS = 'button, a[href], input, select, textarea, [role="button"], [role="tab"]';
    const SQUEEZE = (text) => text.replace(/\\s+/g, ' ').trim().slice(0, 70);
    const desc = (el) => {
      const label = el.getAttribute('aria-label') || el.textContent || el.getAttribute('value') || '';
      const kind = el.tagName.toLowerCase() + (el.id === '' ? '' : '#' + el.id);
      const text = SQUEEZE(label);
      return text === '' ? kind : kind + ' "' + text + '"';
    };
    const shown = (el) => {
      if (el.closest('[hidden]') !== null) return false;
      if (el.closest('.visually-hidden') !== null) return false;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false;
      const box = el.getBoundingClientRect();
      return box.width >= 1 && box.height >= 1;
    };
    const bars = () => {
      let bottomBarTop = height;
      let topBarBottom = 0;
      for (const el of document.querySelectorAll('body *')) {
        if (!shown(el)) continue;
        const style = getComputedStyle(el);
        if (style.position !== 'sticky' && style.position !== 'fixed') continue;
        const box = el.getBoundingClientRect();
        if (box.width < width * 0.5 || box.height < 20 || box.height > height * 0.5) continue;
        if (box.bottom >= height - 1 && box.top > height / 2) bottomBarTop = Math.min(bottomBarTop, box.top);
        if (box.top <= 1 && box.bottom > 1 && box.bottom < height / 2) topBarBottom = Math.max(topBarBottom, box.bottom);
      }
      const nav = document.querySelector('.app-layout__nav');
      if (nav !== null && shown(nav)) {
        const style = getComputedStyle(nav);
        const box = nav.getBoundingClientRect();
        if ((style.position === 'sticky' || style.position === 'fixed') && box.bottom >= height - 1) {
          bottomBarTop = Math.min(bottomBarTop, box.top);
        }
      }
      return { bottomBarTop, topBarBottom };
    };
    const barsOnce = bars();
    const cut = [];
    for (const el of document.querySelectorAll('body *')) {
      const kind = el.tagName.toLowerCase();
      if (kind === 'input' || kind === 'textarea' || kind === 'select') continue;
      if (!shown(el)) continue;
      const style = getComputedStyle(el);
      const clipsX = style.overflowX === 'hidden' || style.overflowX === 'clip';
      const clipsY = style.overflowY === 'hidden' || style.overflowY === 'clip';
      if ((clipsX && el.scrollWidth > el.clientWidth + 1) || (clipsY && el.scrollHeight > el.clientHeight + 1)) {
        cut.push(desc(el));
      }
    }

    const inBar = (el) => {
      for (let p = el; p !== null && p !== document.body; p = p.parentElement) {
        const style = getComputedStyle(p);
        if ((style.position === 'sticky' || style.position === 'fixed') &&
          (p.classList.contains('app-layout__nav') || p.getBoundingClientRect().width >= width * 0.5)) return true;
      }
      return false;
    };
    const controls = Array.from(document.querySelectorAll(CONTROLS)).filter(shown);
    const covered = [];
    const offScreen = [];
    const underBar = [];
    const startScroll = window.scrollY;
    let lastControl = 'none';
    let lastMeasured = null;
    let lastClear = false;
    for (const el of controls) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      const box = el.getBoundingClientRect();
      const currentBars = bars();
      const name = desc(el);
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const hitSelf = hit !== null && (el.contains(hit) || hit.contains(el));
      lastControl = name + ' at bottom ' + Math.round(box.bottom) + ' bar ' + Math.round(currentBars.bottomBarTop);
      lastMeasured = { top: box.top, bottom: box.bottom, barTop: currentBars.bottomBarTop, hit: hitSelf };
      lastClear = hitSelf && box.top >= -1 && box.bottom <= height + 1 && box.left >= -1 && box.right <= width + 1 &&
        (inBar(el) || (box.bottom <= currentBars.bottomBarTop + 1 && box.top >= currentBars.topBarBottom - 1));
      if (box.left < -1 || box.right > width + 1 || box.top < -1 || box.bottom > height + 1) {
        offScreen.push(name + ' is ' + Math.round(box.left) + ',' + Math.round(box.top) + ' ' +
          Math.round(box.width) + 'x' + Math.round(box.height));
      }
      if (!inBar(el) && (box.bottom > currentBars.bottomBarTop + 1 || box.top < currentBars.topBarBottom - 1)) {
        underBar.push(name + ' box ' + Math.round(box.top) + '-' + Math.round(box.bottom) +
          ' bars ' + Math.round(currentBars.topBarBottom) + '-' + Math.round(currentBars.bottomBarTop));
      }
      if (hit === null || !(el.contains(hit) || hit.contains(el))) {
        covered.push(name + ' centre is under ' + (hit === null ? 'nothing' : desc(hit)));
      }
    }
    window.scrollTo(0, startScroll);

    // 44 by 44 target, counting the label and the free space around the control, as e2e/phone.spec.ts does.
    const small = [];
    const boxes = controls.map((el) => ({ el, box: el.getBoundingClientRect() }));
    const union = (a, b) => ({
      left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
      top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom),
      width: Math.max(a.right, b.right) - Math.min(a.left, b.left),
      height: Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top),
    });
    const inSentence = (el) => {
      if (el.tagName.toLowerCase() !== 'a') return false;
      const around = el.closest('p, li, td, span');
      if (around === null) return false;
      return (around.textContent || '').length > (el.textContent || '').length + 10;
    };
    for (const { el, box } of boxes) {
      if (inSentence(el)) continue;
      let own = { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
      if (el.id !== '') {
        const label = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (label !== null && shown(label)) own = union(own, label.getBoundingClientRect());
      }
      const wrapping = el.closest('label');
      if (wrapping !== null && shown(wrapping)) own = union(own, wrapping.getBoundingClientRect());
      if (own.width >= MIN && own.height >= MIN) continue;
      const pageBottom = box.top + window.scrollY + box.height;
      let left = own.left;
      let right = window.innerWidth - own.right;
      let up = own.top + window.scrollY;
      let down = document.documentElement.scrollHeight - pageBottom;
      for (const other of boxes) {
        if (other.el === el || el.contains(other.el) || other.el.contains(el)) continue;
        const o = other.box;
        const vOverlap = o.top < own.bottom && o.bottom > own.top;
        const hOverlap = o.left < own.right && o.right > own.left;
        if (vOverlap) {
          if (o.right <= own.left) left = Math.min(left, own.left - o.right);
          if (o.left >= own.right) right = Math.min(right, o.left - own.right);
        }
        if (hOverlap) {
          if (o.bottom <= own.top) up = Math.min(up, own.top - o.bottom);
          if (o.top >= own.bottom) down = Math.min(down, o.top - own.bottom);
        }
      }
      const wide = own.width >= MIN || own.width + left + right >= MIN;
      const tall = own.height >= MIN || own.height + up + down >= MIN;
      if (!wide || !tall) {
        small.push(desc(el) + ' is ' + Math.round(own.width) + 'x' + Math.round(own.height) + ' px');
      }
    }

    const selects = [];
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    for (const el of document.querySelectorAll('select')) {
      if (!shown(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.right > width + 1 || el.scrollWidth > el.clientWidth + 1) {
        selects.push(desc(el) + ' at ' + Math.round(box.left) + '-' + Math.round(box.right) +
          ' scroll ' + el.scrollWidth + '/' + el.clientWidth);
      }
      if (context !== null) {
        const style = getComputedStyle(el);
        context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
        for (const option of Array.from(el.options)) {
          const textWidth = context.measureText(option.textContent || '').width;
          if (textWidth > width - 16) {
            selects.push(desc(el) + ' option "' + SQUEEZE(option.textContent || '') + '" is ' +
              Math.round(textWidth) + ' px wide');
          }
        }
      }
    }

    const wrap = [];
    for (const el of document.querySelectorAll('label, legend, p, h1, h2, h3, h4, li')) {
      if (!shown(el)) continue;
      if ((el.textContent || '').trim() === '') continue;
      if (el.closest('option') !== null) continue;
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.right > width + 1) {
        wrap.push(desc(el) + ' spans ' + Math.round(box.left) + '-' + Math.round(box.right));
        continue;
      }
      const style = getComputedStyle(el);
      if (style.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1) {
        wrap.push(desc(el) + ' overflows ' + el.scrollWidth + '/' + el.clientWidth);
      }
    }

    const focus = [];
    const fields = Array.from(document.querySelectorAll(
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea')).filter(shown);
    for (const el of fields) {
      el.focus();
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const box = el.getBoundingClientRect();
      const currentBars = bars();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const name = desc(el);
      const clearTop = box.top >= currentBars.topBarBottom - 1;
      const clearBottom = box.bottom <= currentBars.bottomBarTop + 1;
      const onScreen = box.top >= -1 && box.bottom <= height + 1;
      const uncovered = hit !== null && (el.contains(hit) || hit.contains(el));
      if (!clearTop || !clearBottom || !onScreen || !uncovered) {
        focus.push(name + ' box ' + Math.round(box.top) + '-' + Math.round(box.bottom) +
          ' bars ' + Math.round(currentBars.topBarBottom) + '-' + Math.round(currentBars.bottomBarTop) +
          (uncovered ? '' : ' covered'));
      }
    }
    window.scrollTo(0, startScroll);

    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bottomBarTop: barsOnce.bottomBarTop,
      topBarBottom: barsOnce.topBarBottom,
      controls: controls.map(desc),
      lastControl, lastClear, lastMeasured,
      cut, covered, offScreen, underBar, small, selects, wrap, focus,
    };
  })(${width}, ${height})`);

interface ExpectScreenOptions {
  view: string;
  width: number;
  height: number;
  mustContain?: string;
}

const expectScreenFits = async (page: Page, opts: ExpectScreenOptions): Promise<ScreenAudit> => {
  const audit = await auditScreen(page, opts.width, opts.height);
  expect(audit.scrollWidth, `${opts.view}: page scrollWidth is not above clientWidth`).toBeLessThanOrEqual(audit.clientWidth);
  expect(audit.scrollWidth, `${opts.view}: no sideways scroll at ${opts.width}px`).toBeLessThanOrEqual(opts.width);
  expect(audit.controls.length, `${opts.view}: controls measured`).toBeGreaterThan(0);
  expect(audit.lastControl, `${opts.view}: the last control was measured`).not.toBe('none');
  expect(audit.lastMeasured, `${opts.view}: the last control has a measurement`).not.toBeNull();
  expect(audit.lastClear, `${opts.view}: the last control scrolls clear of the bars (${audit.lastControl})`).toBe(true);
  const needle = opts.mustContain;
  if (needle !== undefined) {
    expect(audit.controls.some((name) => name.includes(needle)), `${opts.view}: ${needle} measured`).toBe(true);
  }
  expect(audit.cut, `${opts.view}: no text cut off by a clip box`).toEqual([]);
  expect(audit.covered, `${opts.view}: no control covered at its centre`).toEqual([]);
  expect(audit.offScreen, `${opts.view}: every control stays inside the screen`).toEqual([]);
  expect(audit.underBar, `${opts.view}: every control scrolls clear of the bars`).toEqual([]);
  expect(audit.small, `${opts.view}: every tap target is at least 44 by 44 px`).toEqual([]);
  expect(audit.selects, `${opts.view}: selects wrap inside the screen`).toEqual([]);
  expect(audit.wrap, `${opts.view}: long labels wrap inside the screen`).toEqual([]);
  expect(audit.focus, `${opts.view}: a focused field stays clear of the bars`).toEqual([]);
  return audit;
};

/** Starts the page in the chosen interface language, signed in. */
const start = async (page: Page, width: number, height: number, lang: Lang): Promise<void> => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(`try { localStorage.setItem('arzi.uiLang', ${JSON.stringify(lang)}); } catch {}`);
  await fakeWorld(page);
  await page.goto('/');
  await signInLang(page, lang);
};

const openQuestionsPanel = async (page: Page, lang: Lang) => {
  const w = WORDS[lang];
  await openStep(page, w.stepQuestions);
  const panel = page.getByRole('region', { name: w.questionsHeading });
  await expect(panel).toBeVisible();
  return panel;
};

for (const size of VIEWPORTS) {
  for (const lang of ['en', 'hi'] as const) {
    const w = WORDS[lang];
    const at = `${size.label} ${lang}`;

    test(`${at}: the Filed under question wraps and its control clears the bars`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented filed under ${at}`, 'interim_relief_application');
      const panel = await openQuestionsPanel(page, lang);
      const field = panel.getByLabel(w.filedUnder, { exact: false });
      await expect(field).toBeVisible();
      await field.fill(LONG_FILED_UNDER);
      await expect(field).toHaveValue(LONG_FILED_UNDER);
      await expect(panel.getByText(w.filedUnder, { exact: true })).toBeVisible();
      await expectScreenFits(page, { view: `Filed under ${at}`, width: size.width, height: size.height, mustContain: 'textarea' });
    });

    test(`${at}: export margins and the stored out-of-range note fit the phone`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      const title = `Invented margins ${at}`;
      await openNewDraftLang(page, lang, title);
      await closeDraft(page);
      await setStoredOutOfRangeMargin(page, title);
      await reopenDraft(page, lang, title);
      await openTabLang(page, lang, 'export');
      const margins = page.getByRole('group', { name: w.margins });
      await expect(margins).toBeVisible();
      const note = margins.getByText(w.outNote, { exact: true });
      await expect(note).toBeVisible();
      const noteBox = await note.boundingBox();
      expect(noteBox, 'the out-of-range note has a box').not.toBeNull();
      expect((noteBox?.x ?? 0) + (noteBox?.width ?? 0), 'the note ends inside the screen')
        .toBeLessThanOrEqual(size.width + 1);
      for (const label of lang === 'en' ? ['Top', 'Bottom', 'Left', 'Right'] : ['ऊपर', 'नीचे', 'बाएँ', 'दाएँ']) {
        await expect(margins.getByLabel(label, { exact: true })).toBeVisible();
      }
      await expect(margins.getByRole('button', { name: w.resetMargins })).toBeVisible();
      await expectScreenFits(page, { view: `Export margins ${at}`, width: size.width, height: size.height, mustContain: 'button' });
    });

    test(`${at}: joined-PDF per-application controls fit with long annexure titles`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented joined pdf ${at}`);
      await openStep(page, w.stepAnnexures);
      for (const [index, description] of [LONG_TITLE_ONE, LONG_TITLE_TWO].entries()) {
        await page.getByRole('button', { name: w.addAnnexure }).click();
        await page.getByLabel(w.description, { exact: true }).last().fill(description);
        const selects = page.getByLabel(w.filedWith, { exact: true });
        await selects.last().selectOption(index === 0 ? 'stay' : 'interim_relief_application');
      }
      await openTabLang(page, lang, 'export');
      const open = page.getByRole('button', { name: w.pdfOpen });
      await open.click();
      await expect(open).toHaveAttribute('aria-expanded', 'true');
      const panel = page.getByRole('region', { name: w.pdfOpen });
      await expect(panel).toBeVisible();
      await expect(panel.getByText(LONG_TITLE_ONE, { exact: false })).toBeVisible();
      await expect(panel.getByText(LONG_TITLE_TWO, { exact: false })).toBeVisible();
      await panel.getByLabel(w.pdfPerApp).check();
      await expect(panel.getByLabel(w.pdfPerApp)).toBeChecked();
      const selects = panel.getByRole('combobox', { name: w.pdfFiledWith });
      expect(await selects.count(), 'a Filed with select on each part').toBeGreaterThanOrEqual(3);
      await expect(panel.getByLabel(w.pdfFiledWith, { exact: true }).first()).toBeVisible();
      await expectScreenFits(page, { view: `Joined PDF ${at}`, width: size.width, height: size.height, mustContain: 'select' });
    });

    test(`${at}: the counter affidavit questions form fits the phone`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented counter form ${at}`, 'counter_affidavit');
      const panel = await openQuestionsPanel(page, lang);
      const reply = panel.getByLabel(w.counterReply, { exact: false });
      await expect(reply).toBeVisible();
      await reply.fill(COUNTER_REPLY);
      await expect(reply).toHaveValue(COUNTER_REPLY);
      await expect(panel.getByText(w.counterReply, { exact: true })).toBeVisible();
      await expectScreenFits(page, { view: `Counter affidavit form ${at}`, width: size.width, height: size.height, mustContain: 'textarea' });
    });

    test(`${at}: the interim relief application questions form fits the phone`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented interim form ${at}`, 'interim_relief_application');
      const panel = await openQuestionsPanel(page, lang);
      const filedUnder = panel.getByLabel(w.filedUnder, { exact: false });
      const pending = panel.getByLabel(w.interimCase, { exact: false });
      const relief = panel.getByLabel(w.interimRelief, { exact: false });
      await expect(filedUnder).toBeVisible();
      await expect(pending).toBeVisible();
      await expect(relief).toBeVisible();
      await filedUnder.fill(LONG_FILED_UNDER);
      await pending.fill(INTERIM_CASE);
      await relief.fill(INTERIM_RELIEF);
      await expect(panel.getByText(w.interimCase, { exact: true })).toBeVisible();
      await expect(panel.getByText(w.interimRelief, { exact: true })).toBeVisible();
      await expectScreenFits(page, { view: `Interim relief form ${at}`, width: size.width, height: size.height, mustContain: 'textarea' });
    });
  }
}
