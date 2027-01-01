// What release 1.56.0 brought, held to the guide pages that describe it.
// Each check reads the app source for the rule and the guide page for the words that state it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const read = (file: string): string => readFileSync(join(HERE, file), 'utf8');
const source = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const flatten = (text: string): string => text.replace(/\s+/g, ' ');

describe('what 1.56.0 brought, in the guide', () => {
  it('says a required date left empty blocks a new draft, and names the message', () => {
    const message = 'A required date for this document type is empty. Fill in the dates named here. A date of the paper itself prints as a line to fill in by hand.';
    expect(source('packages/core/src/messages.ts')).toContain(message);
    const text = flatten(read('18-document-types.md'));
    expect(text).toContain(`"${message}"`);
    expect(text).toContain('required date');
    expect(text).toContain('old draft');
  });

  it('says the app prints the opening of a new notice: date line, addressees, salutation and opening sentence', () => {
    const opening = source('packages/core/src/noticeParties.ts');
    expect(opening).toContain("hindi ? 'महोदय/महोदया,' : 'Sir/Madam,'");
    expect(opening).toContain('noticeOpening');
    expect(opening).toContain('isNewPaperLayout');
    const text = flatten(read('18-document-types.md'));
    expect(text).toContain('Sir/Madam,');
    expect(text).toContain('date line');
    expect(text).toContain('addressee');
    expect(text).toContain('opening sentence');
  });

  it('describes the notes before the download and their buttons', () => {
    const panel = source('apps/web/src/features/export/NotesBeforeDownloadPanel.tsx');
    expect(panel).toContain("'polish_q2.notes.edit'");
    expect(panel).toContain("'polish_q2.notes.leave_blank'");
    expect(panel).toContain("'notes_before_download.restore'");
    expect(panel).toContain("'notes_before_download.show_left'");
    const text = flatten(read('10-the-word-file.md'));
    expect(text).not.toContain('Notes before the download');
    expect(text).toContain('1 item to review · You can still download');
    expect(text).toContain('"Edit"');
    expect(text).toContain('"Leave blank"');
    expect(text).toContain('"Show the notes you left"');
    expect(text).toContain('"Show it again"');
    expect(text).toContain('nothing holds the download back');
  });

  it('says the impleadment application also starts with a provision in its box', () => {
    const app = source('packages/core/src/doctypes/caseApplications.ts');
    expect(app).toContain('defaultAnswer: IMPLEADMENT_FILED_UNDER_DEFAULT');
    const filed = flatten(read('23-filed-under.md'));
    expect(filed).toContain('application for temporary injunction and the application for impleadment');
    expect(filed).toContain('"Application for impleadment"');
    const types = flatten(read('18-document-types.md'));
    expect(types).not.toContain('the app never supplies a provision itself');
  });

  it('says the impleadment provision starts prefilled and can be edited or cleared', () => {
    const app = source('packages/core/src/doctypes/caseApplications.ts');
    expect(app).toContain("Order I Rule __ of the Code of Civil Procedure, 1908");
    const text = flatten(read('35-new-papers.md'));
    expect(text).toContain('Order I Rule __ of the Code of Civil Procedure, 1908');
    expect(text).toContain('edit or clear');
    expect(text).not.toContain('which is yours to fill in');
  });

  it('says the vakalatnama is ready by its own name in the ready-papers setting', () => {
    const text = flatten(read('35-new-papers.md'));
    const intro = text.slice(0, text.indexOf('## The vakalatnama'));
    expect(intro).not.toContain('Coming soon. This is switched off for now.');
    expect(intro).toContain('Four of these papers are coming soon. They are switched off for now.');
    const section = text.slice(text.indexOf('## The vakalatnama'), text.indexOf('## Application for impleadment'));
    expect(section).not.toContain('Coming soon. This is switched off for now.');
    expect(section).toContain('The vakalatnama is ready.');
    expect(section).toContain('no other new paper comes on with it');
    const setting = source('apps/web/src/features/vakalatnama/vakalatnamaSetting.ts');
    expect(setting).toContain("'vakalatnama'");
    expect(flatten(read('README.md'))).toContain('The vakalatnama is ready');
  });

  it('says the sample case is made in the language of the screen', () => {
    expect(source('apps/web/src/app/App.tsx')).toContain("uiLang === 'hi' ? 'hi' : 'en'");
    const text = flatten(read('37-sample-case.md'));
    expect(text).toContain('language of the screen');
    expect(text).toContain('नमूना, दाखिल करने के लिए नहीं');
  });
});
