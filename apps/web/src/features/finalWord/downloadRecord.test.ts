// The download record of the full final Word check: kept in this page's memory only and judged by a digest of the
// text parts, with no text kept.
import { beforeEach, describe, expect, it } from 'vitest';
import { writeZipStore } from '../../export/zip';
import { downloadKey, forgetDownloads, noteDownload, sinceDownload } from './downloadRecord';

const encoder = new TextEncoder();
const AT = '2030-12-12T10:00:00.000Z';
const doc = (text: string): Uint8Array => encoder.encode(
  `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>`
  + `<w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
);
const entriesFor = (text: string, styles: string) => [
  { name: 'word/document.xml', data: doc(text) },
  { name: 'word/styles.xml', data: encoder.encode(styles) },
  { name: 'docProps/core.xml', data: encoder.encode('<core/>') },
];
const mapFor = (entries: readonly { name: string; data: Uint8Array }[]): Map<string, Uint8Array> =>
  new Map(entries.map((entry) => [entry.name, entry.data]));

describe('downloadRecord', () => {
  beforeEach(() => { forgetDownloads(); });

  it('says same when the draft would write the same text parts as the download', async () => {
    const key = downloadKey('draft-1', 'petition');
    const entries = entriesFor('The shop was sealed.', '<w:styles/>');
    await noteDownload(key, writeZipStore(entries), AT);
    expect(await sinceDownload(key, mapFor(entries))).toEqual({ kind: 'same', at: AT });
  });

  it('says changed when a text part changed, and same when only another part changed', async () => {
    const key = downloadKey('draft-1', 'petition');
    const entries = entriesFor('The shop was sealed.', '<w:styles/>');
    await noteDownload(key, writeZipStore(entries), AT);
    const other = mapFor(entriesFor('The shop was sealed.', '<w:styles><w:style/></w:styles>'));
    expect(await sinceDownload(key, other)).toEqual({ kind: 'same', at: AT });
    const changed = mapFor(entriesFor('The shop was opened.', '<w:styles/>'));
    expect(await sinceDownload(key, changed)).toEqual({ kind: 'changed', at: AT });
  });

  it('says no_record for a draft never downloaded here, or for another draft or document', async () => {
    const key = downloadKey('draft-1', 'petition');
    const entries = entriesFor('The shop was sealed.', '<w:styles/>');
    expect(await sinceDownload(key, mapFor(entries))).toEqual({ kind: 'no_record' });
    await noteDownload(key, writeZipStore(entries), AT);
    expect(await sinceDownload(downloadKey('draft-2', 'petition'), mapFor(entries))).toEqual({ kind: 'no_record' });
    expect(await sinceDownload(downloadKey('draft-1', 'stay'), mapFor(entries))).toEqual({ kind: 'no_record' });
    forgetDownloads();
    expect(await sinceDownload(key, mapFor(entries))).toEqual({ kind: 'no_record' });
  });
});
