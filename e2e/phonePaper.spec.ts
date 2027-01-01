// Phone layout, keyboard and accessibility checks for the joined-PDF panel's new parts at 375x812 and 412x915, in
// English and once in Hindi: the "Add an application paper" list and the added row with a long application name,
// the message for annexures with no principal paper with several long invented annexure titles, the message for an
// appeal whose ticked impugned order is filed with another application, and the disabled "Make the PDF" button with
// its reason. Every name, title and word of data here is invented.
//
// On each screen the same rules are measured, as e2e/phoneNewForms.spec.ts and e2e/a11y.spec.ts require: the page
// never scrolls sideways; no text is cut off and no control is covered; every control, the last one included, can be
// scrolled clear of the sticky bottom bar by bounding box and by elementFromPoint at its centre; every target is at
// least 44 by 44 px counting its label and free space; every control has an accessible name; a focused field is not
// hidden behind a bar; long labels wrap inside the screen; and the panel reflows at 200 per cent text on 375 px.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { fakeWorld, openMore, openStep } from './fixtures/flow';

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
    create: 'Create and open draft', stepAnnexures: 'Annexures',
    addAnnexure: 'Add annexure', description: 'Description', filedWith: 'Filed with',
    impugned: 'This is the impugned order or decree',
    pdfOpen: 'One PDF for e-filing', pdfPerApp: 'One PDF per application',
    addPaper: 'Add an application paper', addPlaceholder: 'Choose an application',
    mainFile: 'The finished Word file, saved as PDF',
    download: 'Make the PDF',
    makeMissing: 'The PDF is not made yet: choose the file of every annexure and of the main paper first.',
    appStay: 'Stay application', appEarly: 'Early hearing application',
    appCondonation: 'Condonation of delay', appInterim: 'Interim relief application',
    withoutPaperPrefix: 'The Early hearing application has annexures filed with it but no principal paper,',
    noPrincipalPrefix: 'This filing would make a PDF with annexures and no principal paper:',
    impugnedPhrase: 'is filed with another application. In one PDF per application, change Filed with for it to the application of the appeal\'s main paper.',
    checkImpugned: 'The ticked impugned order or decree is filed with another application, not with the appeal.',
    annexureFilePrefix: 'The file of ',
  },
  hi: {
    menu: 'मेन्यू', navMain: 'मुख्य', navDrafts: 'मसौदे',
    tabBrief: 'सार', tabExport: 'जाँच और डाउनलोड',
    caseTitle: 'मुकदमे का शीर्षक', otherType: 'अन्य प्रकार के दस्तावेज़', docType: 'दस्तावेज़ का प्रकार',
    create: 'मसौदा बनाकर खोलें', stepAnnexures: 'संलग्नक',
    addAnnexure: 'संलग्नक जोड़ें', description: 'विवरण', filedWith: 'किसके साथ दायर',
    impugned: 'यह आक्षेपित आदेश या डिक्री है',
    pdfOpen: 'ई फाइलिंग के लिए एक पीडीएफ', pdfPerApp: 'हर आवेदन के लिए एक पीडीएफ',
    addPaper: 'आवेदन का काग़ज़ जोड़ें', addPlaceholder: 'आवेदन चुनें',
    mainFile: 'तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई',
    download: 'पीडीएफ बनाएँ',
    makeMissing: 'पीडीएफ़ अभी नहीं बनी: पहले हर संलग्नक और मुख्य काग़ज़ की फ़ाइल चुनें।',
    appStay: 'स्थगन आवेदन', appEarly: 'शीघ्र सुनवाई आवेदन',
    appCondonation: 'विलंब की क्षमा', appInterim: 'अंतरिम राहत आवेदन',
    withoutPaperPrefix: 'शीघ्र सुनवाई आवेदन के साथ संलग्नक दर्ज हैं पर उसका मुख्य काग़ज़ नहीं है,',
    noPrincipalPrefix: 'इस फ़ाइलिंग से संलग्नकों की एक पीडीएफ़ बनेगी जिसका कोई मुख्य काग़ज़ नहीं होगा:',
    impugnedPhrase: 'किसी दूसरे आवेदन के साथ दायर है। हर आवेदन के लिए एक पीडीएफ़ में, उसका किसके साथ दायर विकल्प अपील के मुख्य काग़ज़ वाले आवेदन पर बदलें।',
    checkImpugned: 'आक्षेपित आदेश या डिक्री को टिक किया गया है और वह अपील के साथ नहीं, किसी दूसरे आवेदन के साथ दायर है।',
    annexureFilePrefix: '',
  },
} as const;

const LONG_TITLE_ONE = 'Notice of the Invented Qorvath Board dated 3 March 2031 with the complete schedule of '
  + 'correspondence and the verified list marked Qorvath-Exhibit-Zorvan-Quillfeather-2031-04-05-Long-Annexure-Title';
const LONG_TITLE_TWO = 'Reply of the Invented Qorvath Authority dated 9 March 2031 along with the inspection note '
  + 'and the typed statement marked Qorvath-Exhibit-Mirel-Tandakar-2031-04-09-Very-Long-Annexure-Title';
const LONG_TITLE_THREE = 'Order of the Invented Qorvath Tribunal dated 17 March 2031 with the certified copy and '
  + 'the annexure schedule marked Qorvath-Exhibit-Tandakar-Zorvan-2031-03-17-Another-Long-Annexure-Title';
const LONG_IMPUGNED = 'Certified decree of the Invented Qorvath Tribunal dated 21 March 2031 with the schedule '
  + 'marked Qorvath-Exhibit-Impugned-Quillfeather-2031-03-21-Very-Long-Impugned-Title';

const buildPdf = async (words: readonly string[]): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const word of words) doc.addPage([595.28, 841.89]).drawText(word, { x: 50, y: 700, size: 12, font });
  return Buffer.from(await doc.save());
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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

const openPanel = async (page: Page, lang: Lang): Promise<Locator> => {
  const w = WORDS[lang];
  // The joined-PDF panel sits under the one fold of the shorter check screen.
  await openMore(page);
  const open = page.getByRole('button', { name: w.pdfOpen });
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  const panel = page.getByRole('region', { name: w.pdfOpen });
  await expect(panel).toBeVisible();
  return panel;
};

const start = async (page: Page, width: number, height: number, lang: Lang): Promise<void> => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(`try { localStorage.setItem('arzi.uiLang', ${JSON.stringify(lang)}); } catch {}`);
  await fakeWorld(page);
  await page.goto('/');
  await signInLang(page, lang);
};

const annexureFilePattern = (lang: Lang): RegExp =>
  (lang === 'en' ? /^The file of / : / की फ़ाइल$/);

/** Opens the file chooser from the focused file button by keyboard; Enter is retried with Space if the event lags. */
const chooseFileByKeyboard = async (page: Page, payload: {
  name: string; mimeType: string; buffer: Buffer;
}): Promise<void> => {
  const keys = ['Enter', 'Space', 'Enter'] as const;
  for (let attempt = 0; attempt < keys.length; attempt += 1) {
    try {
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 5_000 }),
        page.keyboard.press(keys[attempt] ?? 'Enter'),
      ]);
      await chooser.setFiles(payload);
      return;
    } catch (error) {
      if (attempt === keys.length - 1) throw error;
    }
  }
};

/** The texts of the elements named by a control's aria-describedby, in order. */
const describedByTexts = async (page: Page, control: Locator): Promise<string[]> => {
  const raw = await control.getAttribute('aria-describedby');
  expect(raw, 'the control names its description').toBeTruthy();
  const ids = (raw ?? '').split(/\s+/).filter((id) => id !== '');
  return page.evaluate<string[]>(`((ids) => ids.map((id) => {
    const node = document.getElementById(id);
    return node === null ? '' : (node.textContent || '');
  }))(${JSON.stringify(ids)})`);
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
 * as in e2e/phone.spec.ts and e2e/phoneNewForms.spec.ts.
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
      // A title-row control of the draft header carries scroll-margin-top: 10000px below 1024 px (557a6ff9f): the
      // header is pinned above the viewport with only its stage strip showing, so a programmatic scroll to such a
      // control goes to the top of the page, where the whole header lies in flow. Scroll there for it, as the app does.
      const titleRow = el.closest('.draft-header') !== null && el.closest('.stage-stepper') === null;
      if (titleRow) window.scrollTo(0, 0);
      else el.scrollIntoView({ block: 'center', inline: 'nearest' });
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

// ---- the accessibility helpers from e2e/a11y.spec.ts -------------------------------------------------------------

const CONTROLS = 'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]';

/** Every visible control on the page (or inside `scope`) has a non-empty accessible name, computed by Playwright. */
const expectNamedControls = async (page: Page, view: string, scope?: Locator): Promise<void> => {
  const controls = (scope ?? page.locator('body')).locator(CONTROLS);
  const count = await controls.count();
  for (let i = 0; i < count; i += 1) {
    const control = controls.nth(i);
    if (!(await control.isVisible())) continue;
    const hidden = await control.evaluate((el) => el.closest('[aria-hidden="true"]') !== null);
    if (hidden) continue;
    const html = await control.evaluate((el) => el.outerHTML.slice(0, 120));
    await expect(control, `${view}: ${html}`).toHaveAccessibleName(/\S/);
  }
};

/** The focused element shows a focus indicator: an outline or a box shadow that is not none. */
const expectVisibleFocus = async (page: Page, view: string): Promise<void> => {
  const indicator = await page.evaluate<{ focused: boolean; outline: string; shadow: string }>(`(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return { focused: false, outline: '', shadow: '' };
    const style = getComputedStyle(el);
    return { focused: true, outline: style.outlineStyle + ' ' + style.outlineWidth, shadow: style.boxShadow };
  })()`);
  expect(indicator.focused, `${view}: something has focus`).toBe(true);
  const hasOutline = !indicator.outline.startsWith('none') && !/\b0px\b/.test(indicator.outline);
  expect(hasOutline || indicator.shadow !== 'none', `${view}: visible focus (${indicator.outline}; ${indicator.shadow})`)
    .toBe(true);
};

/** Presses Tab until the focused control's accessible name matches `name`; returns the names passed on the way. */
const tabUntil = async (page: Page, name: RegExp, max = 120): Promise<string[]> => {
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate<string>(`(() => {
      const el = document.activeElement;
      if (el === null) return '';
      const labelled = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      return (el.getAttribute('aria-label') || (labelled && labelled.textContent) || el.textContent || '').trim();
    })()`);
    seen.push(label);
    if (name.test(label)) return seen;
  }
  throw new Error(`Tab never reached ${String(name)}; passed: ${seen.join(' | ')}`);
};

/** Doubles every element's computed text size (text-only zoom, not page zoom), measured before any change. */
const doubleText = async (page: Page): Promise<void> => {
  await page.evaluate(`(() => {
    const all = Array.from(document.querySelectorAll('html, body, body *'));
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
  })()`);
};

const expectReflowAt200 = async (page: Page, view: string): Promise<void> => {
  await doubleText(page);
  const width = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(width, `${view}: no horizontal scroll at 200% text on 375px`).toBeLessThanOrEqual(375);
};

/** The focused control's tag and accessible name, for focus checks after add and remove. */
const focusedControl = (page: Page): Promise<{ tag: string; name: string }> =>
  page.evaluate<{ tag: string; name: string }>(`(() => {
    const el = document.activeElement;
    if (el === null) return { tag: 'null', name: '' };
    const labelled = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    const name = (el.getAttribute('aria-label') || (labelled && labelled.textContent) || el.textContent || '').trim();
    return { tag: el.tagName.toLowerCase(), name: name.replace(/\\s+/g, ' ') };
  })()`);

const addAnnexure = async (page: Page, lang: Lang, description: string, application: string): Promise<void> => {
  const w = WORDS[lang];
  await page.getByRole('button', { name: w.addAnnexure }).click();
  await page.getByLabel(w.description, { exact: true }).last().fill(description);
  await page.getByLabel(w.filedWith, { exact: true }).last().selectOption(application);
};

const uploadAnnexureFiles = async (page: Page, panel: Locator, lang: Lang, count: number): Promise<void> => {
  const inputs = panel.getByLabel(annexureFilePattern(lang));
  await expect(inputs).toHaveCount(count);
  for (let i = 0; i < count; i += 1) {
    await inputs.nth(i).setInputFiles({
      name: `annexure-${i + 1}.pdf`, mimeType: 'application/pdf', buffer: await buildPdf([`annexure-${i + 1}`]),
    });
  }
};

for (const size of VIEWPORTS) {
  for (const lang of ['en', 'hi'] as const) {
    const w = WORDS[lang];
    const at = `${size.label} ${lang}`;

    test(`${at}: Add an application paper list, long added row, file box and Remove fit`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented added paper ${at}`);
      await openTabLang(page, lang, 'export');
      const panel = await openPanel(page, lang);

      // The disabled Make button is tied to its reason before anything is added.
      const make = panel.getByRole('button', { name: w.download });
      await expect(make).toBeDisabled();
      await expect(panel.getByText(w.makeMissing, { exact: true })).toBeVisible();
      expect(await describedByTexts(page, make), `${at}: Make names the missing-file reason`)
        .toContain(w.makeMissing);

      await panel.getByLabel(w.pdfPerApp).check();
      await expect(panel.getByLabel(w.pdfPerApp)).toBeChecked();

      // The Add list offers the placeholder and the application papers in this language.
      const add = panel.getByLabel(w.addPaper, { exact: true });
      await expect(add).toBeVisible();
      await expect(add).toHaveValue('');
      const options = await add.locator('option').allTextContents();
      expect(options, `${at}: Add list speaks the placeholder`).toContain(w.addPlaceholder);
      expect(options, `${at}: Add list offers the long application name in this language`).toContain(w.appInterim);
      // The placeholder and the eight application types, the temporary injunction application among them.
      expect(new Set(options).size, `${at}: no application is offered twice`).toBe(options.length);
      expect(options.length, `${at}: every application is offered once`).toBe(9);

      // Choosing the long application name adds its row, its own file box and its Remove button.
      await add.selectOption('interim_relief_application');
      await expect(panel.getByRole('heading', { level: 3, name: w.appInterim, exact: true })).toBeVisible();
      // The principal paper label is built from the application's own name in the language.
      const principalLabel = lang === 'en'
        ? `The principal paper of the ${w.appInterim}, saved as PDF`
        : `${w.appInterim} का मुख्य काग़ज़, पीडीएफ में सहेजा हुआ`;
      const removeLabel = lang === 'en'
        ? `Remove the ${w.appInterim} paper`
        : `${w.appInterim} का काग़ज़ हटाएँ`;
      const principalInput = panel.getByLabel(principalLabel);
      await expect(principalInput).toBeVisible();
      const remove = panel.getByRole('button', { name: removeLabel, exact: true });
      await expect(remove).toBeVisible();
      await expect(add).toHaveValue('');
      expect(await add.locator('option').allTextContents(), `${at}: the added paper leaves the Add list`)
        .not.toContain(w.appInterim);

      // Its file box takes a PDF; with the main paper chosen, Make turns on.
      await panel.getByLabel(w.mainFile).setInputFiles({
        name: 'matter.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['alphaone']),
      });
      await principalInput.setInputFiles({
        name: 'paper.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['paperone']),
      });
      await expect(make).toBeEnabled({ timeout: 20_000 });

      await expectScreenFits(page, {
        view: `Add paper ${at}`, width: size.width, height: size.height, mustContain: 'select',
      });
      await expectNamedControls(page, `Add paper ${at}`, panel);
      if (size.width === 375) await expectReflowAt200(page, `Add paper ${at}`);
    });

    test(`${at}: orphan annexures message names long titles and fits`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented orphan annexures ${at}`);
      await openStep(page, w.stepAnnexures);
      for (const title of [LONG_TITLE_ONE, LONG_TITLE_TWO, LONG_TITLE_THREE]) {
        await addAnnexure(page, lang, title, 'early_hearing_application');
      }
      await openTabLang(page, lang, 'export');
      const panel = await openPanel(page, lang);
      await panel.getByLabel(w.pdfPerApp).check();
      await expect(panel.getByLabel(w.pdfPerApp)).toBeChecked();

      // With every annexure file chosen but no main paper, Make is off and names every orphan annexure.
      await uploadAnnexureFiles(page, panel, lang, 3);
      // The settings section warns about the application with annexures and no principal paper.
      const withoutWarning = panel.getByText(new RegExp(escapeRegExp(w.withoutPaperPrefix)));
      await expect(withoutWarning).toBeVisible({ timeout: 20_000 });
      expect(await withoutWarning.getAttribute('role'), `${at}: the no-paper warning is an alert`).toBe('alert');

      const make = panel.getByRole('button', { name: w.download });
      await expect(make).toBeDisabled();
      const reasonNode = panel.getByText(new RegExp(escapeRegExp(w.noPrincipalPrefix)));
      await expect(reasonNode).toBeVisible();
      const reasonText = (await reasonNode.textContent()) ?? '';
      for (const title of [LONG_TITLE_ONE, LONG_TITLE_TWO, LONG_TITLE_THREE]) {
        expect(reasonText, `${at}: the orphan message names the long annexure title`).toContain(title);
      }
      const described = await describedByTexts(page, make);
      expect(described.some((text) => text.includes(w.noPrincipalPrefix) && text.includes(LONG_TITLE_ONE)),
        `${at}: Make names the orphan reason`).toBe(true);

      await expectScreenFits(page, {
        view: `Orphan annexures ${at}`, width: size.width, height: size.height, mustContain: 'select',
      });
      await expectNamedControls(page, `Orphan annexures ${at}`, panel);
      if (size.width === 375) await expectReflowAt200(page, `Orphan annexures ${at}`);
    });

    test(`${at}: appeal ticked impugned order filed elsewhere message and disabled Make fit`, async ({ page }) => {
      test.setTimeout(120_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented appeal elsewhere ${at}`, 'first_appeal');
      await openStep(page, w.stepAnnexures);
      await page.getByRole('button', { name: w.addAnnexure }).click();
      await page.getByLabel(w.description, { exact: true }).last().fill(LONG_IMPUGNED);
      await page.getByLabel(w.impugned, { exact: true }).check();
      await page.getByLabel(w.filedWith, { exact: true }).last().selectOption('condonation_application');
      await openTabLang(page, lang, 'export');
      const panel = await openPanel(page, lang);
      await panel.getByLabel(w.pdfPerApp).check();
      await expect(panel.getByLabel(w.pdfPerApp)).toBeChecked();

      const elsewhere = panel.getByText(new RegExp(escapeRegExp(w.impugnedPhrase)));
      await expect(elsewhere).toBeVisible();
      expect(await elsewhere.textContent(), `${at}: the impugned message names the long annexure title`)
        .toContain(LONG_IMPUGNED);
      await expect(panel.getByText(w.checkImpugned, { exact: true })).toBeVisible();
      const make = panel.getByRole('button', { name: w.download });
      await expect(make).toBeDisabled();
      const described = await describedByTexts(page, make);
      expect(described.some((text) => text.includes(w.impugnedPhrase) && text.includes(LONG_IMPUGNED)),
        `${at}: Make names the impugned-elsewhere reason`).toBe(true);

      await expectScreenFits(page, {
        view: `Appeal elsewhere ${at}`, width: size.width, height: size.height, mustContain: 'select',
      });
      await expectNamedControls(page, `Appeal elsewhere ${at}`, panel);
      if (size.width === 375) await expectReflowAt200(page, `Appeal elsewhere ${at}`);
    });

    test(`${at}: the joined-PDF panel works by keyboard alone and focus stays sensible after adding`, async ({ page }) => {
      test.setTimeout(150_000);
      await start(page, size.width, size.height, lang);
      await openNewDraftLang(page, lang, `Invented keyboard paper ${at}`);
      await openTabLang(page, lang, 'export');

      // Reach the panel toggle and open it with the keyboard only: the one fold of the shorter check screen
      // ("More checks and settings") comes first and is opened with Enter.
      await tabUntil(page, /^(More checks and settings|और जाँचें और सेटिंग)$/);
      await page.keyboard.press('Enter');
      await tabUntil(page, new RegExp(`^${escapeRegExp(w.pdfOpen)}$`));
      await page.keyboard.press('Enter');
      const panel = page.getByRole('region', { name: w.pdfOpen });
      await expect(panel).toBeVisible();

      // Tick One PDF per application with Space.
      await tabUntil(page, new RegExp(`^${escapeRegExp(w.pdfPerApp)}$`));
      await page.keyboard.press('Space');
      await expect(panel.getByLabel(w.pdfPerApp)).toBeChecked();

      // Back to the Add list (one-file tick is between it and the tick box) and choose the first application.
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Shift+Tab');
      const focusedBefore = await focusedControl(page);
      expect(focusedBefore.name, `${at}: the Add list has focus before choosing`).toContain(w.addPaper);
      await page.keyboard.press('ArrowDown');
      await expect(panel.getByRole('heading', { level: 3, name: w.appStay, exact: true })).toBeVisible();

      // Focus after adding stays on a visible control inside the panel, not on the page body.
      const focusedAfterAdd = await focusedControl(page);
      expect(focusedAfterAdd.tag, `${at}: focus stays on a control after adding`).not.toBe('body');
      expect(focusedAfterAdd.name, `${at}: focus stays on the Add list after adding`).toContain(w.addPaper);
      await expectVisibleFocus(page, `${at}: after adding a paper`);

      // Shift+Tab reaches the Remove button, then the added paper's file box; Enter opens the file chooser.
      await page.keyboard.press('Shift+Tab');
      const removeFocused = await focusedControl(page);
      const removeLabel = lang === 'en'
        ? `Remove the ${w.appStay} paper`
        : `${w.appStay} का काग़ज़ हटाएँ`;
      expect(removeFocused.name, `${at}: the Remove button is reached by keyboard`).toBe(removeLabel);
      await expectVisibleFocus(page, `${at}: Remove button`);

      await page.keyboard.press('Shift+Tab');
      const principalLabel = lang === 'en'
        ? `The principal paper of the ${w.appStay}, saved as PDF`
        : `${w.appStay} का मुख्य काग़ज़, पीडीएफ में सहेजा हुआ`;
      expect((await focusedControl(page)).name, `${at}: the paper file box is reached by keyboard`)
        .toBe(principalLabel);
      await chooseFileByKeyboard(page, {
        name: 'paper.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['paperone']),
      });

      // One more Shift+Tab reaches the main paper file box; choose its file the same way.
      await page.keyboard.press('Shift+Tab');
      expect((await focusedControl(page)).name, `${at}: the main file box is reached by keyboard`)
        .toBe(w.mainFile);
      await chooseFileByKeyboard(page, {
        name: 'matter.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['alphaone']),
      });

      const make = panel.getByRole('button', { name: w.download });
      await expect(make).toBeEnabled({ timeout: 20_000 });
      await tabUntil(page, new RegExp(`^${escapeRegExp(w.download)}$`));
      await expectVisibleFocus(page, `${at}: Make the PDF`);

      const downloads: string[] = [];
      page.on('download', (download) => { downloads.push(download.suggestedFilename()); });
      await page.keyboard.press('Enter');
      await expect.poll(() => downloads.length, { timeout: 30_000 }).toBe(2);
    });
  }
}

// ---- real problems, one expected failure each ----------------------------------------------------------------

test('375x812 en: a changed Make reason is announced', async ({ page }) => {
  test.setTimeout(120_000);
  const w = WORDS.en;
  await start(page, 375, 812, 'en');
  await openNewDraftLang(page, 'en', 'Invented reason announcement');
  await openStep(page, w.stepAnnexures);
  await addAnnexure(page, 'en', LONG_TITLE_ONE, 'early_hearing_application');
  await openTabLang(page, 'en', 'export');
  const panel = await openPanel(page, 'en');
  await panel.getByLabel(w.pdfPerApp).check();
  const make = panel.getByRole('button', { name: w.download });
  await expect(panel.getByText(w.makeMissing, { exact: true })).toBeVisible();

  // Choosing every annexure file without the main paper changes the reason to the orphan-annexures line.
  await uploadAnnexureFiles(page, panel, 'en', 1);
  await expect(panel.getByText(new RegExp(escapeRegExp(w.noPrincipalPrefix)))).toBeVisible({ timeout: 20_000 });

  const raw = (await make.getAttribute('aria-describedby')) ?? '';
  const ids = raw.split(/\s+/).filter((id) => id !== '');
  const reasonId = await page.evaluate<string>(`((ids) => {
    for (const id of ids) {
      const node = document.getElementById(id);
      if (node !== null && (node.textContent || '').includes(${JSON.stringify(w.noPrincipalPrefix)})) return id;
    }
    return '';
  })(${JSON.stringify(ids)})`);
  expect(reasonId, 'the Make button names the changed reason').not.toBe('');
  const announcement = await page.evaluate<string>(`((id) => {
    const el = document.getElementById(id);
    if (el === null) return 'missing';
    const kind = (node) => {
      const role = node.getAttribute('role');
      if (role === 'alert' || role === 'status' || role === 'log') return 'role=' + role;
      const live = node.getAttribute('aria-live');
      if (live === 'polite' || live === 'assertive') return 'aria-live=' + live;
      return '';
    };
    for (let node = el; node !== null; node = node.parentElement) {
      const found = kind(node);
      if (found !== '') return found;
    }
    const liveNodes = document.querySelectorAll(
      '[role="alert"], [role="status"], [role="log"], [aria-live="polite"], [aria-live="assertive"]');
    for (const node of Array.from(liveNodes)) {
      if ((node.textContent || '').includes((el.textContent || '').trim())) return 'live-region-contains';
    }
    return 'none';
  })(${JSON.stringify(reasonId)})`);
  expect(announcement, 'the changed reason sits in a live region').not.toBe('none');
});

test('375x812 en: removing an added paper keeps focus off the page body', async ({ page }) => {
  test.setTimeout(120_000);
  const w = WORDS.en;
  await start(page, 375, 812, 'en');
  await openNewDraftLang(page, 'en', 'Invented remove focus');
  await openTabLang(page, 'en', 'export');
  const panel = await openPanel(page, 'en');
  await panel.getByLabel(w.pdfPerApp).check();
  await panel.getByLabel(w.addPaper, { exact: true }).selectOption('stay');
  const removeLabel = `Remove the ${w.appStay} paper`;
  const remove = panel.getByRole('button', { name: removeLabel, exact: true });
  await expect(remove).toBeVisible();
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(remove).toHaveCount(0);
  const focused = await focusedControl(page);
  expect(focused.tag, 'focus stays off the page body after removing a paper').not.toBe('body');
  expect(focused.name, 'focus lands on a named control after removing a paper').not.toBe('');
});