// The note under the Export panel about the index page column: it names the column only where the file really prints
// an index with a page column, and says nothing at all for a file with no index or an index with no page column.
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { indexNoteFor, useExport } from './useExport';
import { definitionFor } from '@arzi/core/buildDocument';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { DocumentId } from '@arzi/core/matter';

// The shipped format, as the app loads it, with the two page-column answers a template may carry.
const shipped = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const withoutPageColumn = (t: CourtTemplateV1): CourtTemplateV1 => ({
  ...t, index: { ...t.index, columns: t.index.columns.filter((column) => column.key !== 'page') } });

describe('the note on the page column of the index', () => {
  it('asks for the F9 words only where the file prints an index with a field page column', () => {
    const field = shipped();
    expect(field.index.pageSource).toBe('field');
    expect(indexNoteFor(definitionFor('petition'), field)).toBe('index_pages_by_field');
  });

  it('uses the blank words where that column is left blank', () => {
    const blank: CourtTemplateV1 = { ...shipped(), index: { ...shipped().index, pageSource: 'blank' } };
    expect(indexNoteFor(definitionFor('petition'), blank)).toBe('index_blank');
  });

  it('says nothing where the template prints no page column', () => {
    expect(indexNoteFor(definitionFor('petition'), withoutPageColumn(shipped()))).toBeNull();
  });

  it('says nothing for a document type that prints no index', () => {
    const field = shipped();
    expect(indexNoteFor(definitionFor('notice_ni_138'), field)).toBeNull();
    expect(indexNoteFor(definitionFor('replication'), field)).toBeNull();
    expect(indexNoteFor(null, field)).toBeNull();
  });

  it('reaches the Export state as one sentence for a petition, and as nothing where the file has no index', () => {
    const state = (documentId: DocumentId): string => renderHook(() => useExport({
      matter: { ...emptyMatter(), docTypeId: documentId },
      title: 'Invented filing', labels: new Map(), documentId, onDocument: () => {},
      paperSize: 'A4', onPaperSize: () => {},
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => '2031-04-05T09:00:00.000Z', newId: () => 'id-1', onBackup: () => {},
    })).result.current.indexNote;
    expect(state('petition')).toContain('Ctrl+A');
    expect(state('notice_ni_138')).toBe('');
  });
});
