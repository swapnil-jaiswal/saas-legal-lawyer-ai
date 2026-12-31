// The 14 px phone floor on the reading view and the check-and-download screen: below 640 px no text there is 13 px.
// The small labels take var(--small-text, 13px), and --small-text is 14 px inside the phone rule of global.css, so a
// wider screen keeps its 13 px and a phone reads 14 px. An inline 13 cannot be raised by a class, so none is left.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => fs.readFileSync(`${process.cwd()}/apps/web/src/${path}`, 'utf8');

/** The declarations of one rule of a style sheet, by its exact selector line. */
const ruleOf = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};

/** The body of the phone rule (max-width: 639.98px) of a style sheet. */
const phoneBlockOf = (css: string): string => {
  const start = css.indexOf('@media (max-width: 639.98px)');
  if (start < 0) throw new Error('no phone rule');
  let depth = 0;
  for (let index = css.indexOf('{', start); index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(start, index + 1);
    }
  }
  throw new Error('phone rule not closed');
};

describe('no 13 px text on a phone: reading view and check and download', () => {
  it('sets --small-text to 14 px in the phone rule of global.css', () => {
    expect(phoneBlockOf(read('app/global.css'))).toMatch(/--small-text:\s*0\.875rem;/);
  });

  it('gives every small label of the reading view --small-text, and states 14 px in its phone rule', () => {
    const css = read('features/sections/paperSheet.css');
    for (const selector of ['.paper-sheet__dates th', '.paper-sheet__label', '.paper-sheet__para-label',
      '.paper-sheet__outline-status']) {
      expect(ruleOf(css, selector), selector).toMatch(/font-size: var\(--small-text, 13px\);/);
    }
    const phone = phoneBlockOf(css);
    for (const selector of ['.paper-sheet__dates th', '.paper-sheet__label', '.paper-sheet__para-label',
      '.paper-sheet__outline-status']) {
      expect(phone, selector).toContain(selector);
    }
    expect(phone).toMatch(/font-size: var\(--small-text, 14px\);/);
    expect(css).not.toMatch(/font-size:\s*13px/);
  });

  it('gives the download file name --small-text in checkDownload.css', () => {
    const css = read('features/export/checkDownload.css');
    expect(ruleOf(css, '.download-file-name')).toMatch(/font-size: var\(--small-text, 13px\);/);
    expect(css).not.toMatch(/font-size:\s*13px/);
  });

  it('leaves no inline 13 px in the export panel and the checks', () => {
    for (const path of ['features/export/ExportPanel.tsx', 'features/export/ExportChecks.tsx']) {
      const source = read(path);
      expect(source, path).not.toMatch(/fontSize:\s*13\b/);
      expect(source, path).not.toMatch(/fontSize:\s*'13px'/);
    }
    expect(read('features/export/ExportPanel.tsx')).toContain(
      "const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4 };");
    expect(read('features/export/ExportChecks.tsx')).toContain(
      "const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4 };");
  });

  // Review 17 major 4: the paragraph editor, the export sub-panels, the cards and the send sheet still had an
  // inline 13. Each one now takes --small-text (13 px on a laptop, 14 px under the phone rule of global.css).
  it('gives the paragraph editor, export sub-panels, cards and send sheet --small-text, never a bare 13', () => {
    const files = [
      'features/sections/ParagraphEditor.tsx',
      'features/export/PdfJoinPanel.tsx',
      'features/export/AnnexureCheckPanel.tsx',
      'features/export/NotesBeforeDownloadPanel.tsx',
      'features/export/AnnexureRuleSettings.tsx',
      'features/sections/SectionCard.tsx',
      'features/sections/SectionsScreen.tsx',
      'features/sections/DetailGaps.tsx',
      'features/sections/SendPreview.tsx',
      'features/sections/SentContent.tsx',
    ];
    for (const path of files) {
      const source = read(path);
      expect(source, path).not.toMatch(/fontSize:\s*13\b/);
      expect(source, path).not.toMatch(/fontSize:\s*'13px'/);
      expect(source, path).toContain("fontSize: 'var(--small-text, 13px)'");
    }
  });

  it('leaves no literal 13 px or 13 px rem in the shell CSS, so the phone rule raises it to 14 px', () => {
    for (const path of ['app/workspace/draftHeader.css', 'ui/layout.css']) {
      const css = read(path);
      expect(css, path).not.toMatch(/font-size:\s*13px/);
      expect(css, path).not.toMatch(/font-size:\s*0\.8125rem/);
      expect(css, path).not.toMatch(/font-size:\s*0\.75rem/);
    }
    expect(ruleOf(read('app/workspace/draftHeader.css'), '.draft-header .draft-header__back'))
      .toMatch(/font-size: var\(--small-text, 13px\);/);
  });
});
