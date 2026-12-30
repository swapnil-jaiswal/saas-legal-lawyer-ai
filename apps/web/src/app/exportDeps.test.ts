// P4-WEB-WIRING: the export dependency binding. apps/web/src/app/exportDeps.ts exports (chosen here, binding):
//   inflateRaw(b: Uint8Array): Promise<Uint8Array>   DecompressionStream('deflate-raw'); the ONLY place it is bound
//   unzipEntry: UnzipEntryFn                         readZipEntry(zip, entry, inflateRaw)
//   createExportDeps(browser: { createUrl(b: Blob): string; click(href: string, download: string): void;
//     revokeUrl(u: string): void }): Parameters<RunExport>[1]
//       gate = exportGate; buildDocument = buildCaseDocument with refs = resolveExportRefs, part = buildPart and
//       indexPlan = buildIndexPlan bound; parts = buildDocxParts; write = writeDocx over writeZipStore;
//       save = saveFile with the browser functions given
//   browserDownload: { createUrl, click, revokeUrl } bound to URL.createObjectURL, the click of an <a> whose href and
//     download are set, and URL.revokeObjectURL
// Everything is the REAL joined code; only the browser's save (object URL, anchor click) and fetch are faked.
// Court-format values asserted here come from the made-up template below, never from the shipped data.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1, Paragraph, SectionId } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { ExportGateInput } from '@arzi/core/export';
import { emptyMatter } from '@arzi/core/matterOps';
import { parseCourtTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { extractImportText } from '@arzi/core/importText';
import { crc32, readZipEntry, writeZipStore } from '../export/zip';
import { runExport } from '../export/runExport';
import { DOCX_MIME } from '../contract45';
import { browserDownload, createExportDeps, inflateRaw, unzipEntry } from './exportDeps';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const NOW = '2026-12-12T10:00:00.000Z';

// A made-up template: the shipped data gives only the shape; every value asserted below is set here.
const madeUpTemplate = (): CourtTemplateV1 => {
  const raw = structuredClone(COURT_TEMPLATE_DATA[0]) as Record<string, unknown> & {
    paper: { options: { size: string; widthMm: number; heightMm: number }[]; defaultSize: string };
    body: Record<string, unknown>; sectionTitles: Record<string, string>; annexures: Record<string, unknown>;
  };
  raw.id = 'tpl-zeta';
  raw.name = 'Zeta format (made up)';
  raw.revision = 7;
  raw.paper.options = raw.paper.options.map((o) => (o.size === 'A4' ? { ...o, widthMm: 201, heightMm: 287 } : { ...o, widthMm: 207, heightMm: 341 }));
  raw.body = { ...raw.body, fontFamily: 'Zeta Serif' };
  raw.sectionTitles = { ...raw.sectionTitles, facts: 'ZETA FACTS HEADING', grounds: 'ZETA GROUNDS HEADING' };
  raw.annexures = { ...raw.annexures, labelPattern: 'Zeta-{n}' };
  raw.index = { ...(raw.index as Record<string, unknown>), title: 'ZETA INDEX TITLE' };
  const parsed = parseCourtTemplate(raw);
  if (!parsed.ok) throw new Error(`made-up template invalid: ${parsed.errors.join('; ')}`);
  return parsed.template;
};
const twips = (mm: number) => Math.round((mm / 25.4) * 1440);

const para = (id: string, text: string, basis: Paragraph['basis'] = 'records'): Paragraph => ({ id, text, factIds: [], basis });
const section = (sectionId: SectionId, paragraphs: Paragraph[]) => ({
  sectionId, status: 'approved' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
    { id: 'p2', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
  ],
  sections: {
    facts: section('facts', [para('f1', `${NAME_A} served the respondent for ten years.`)]),
    grounds: section('grounds', [para('g1', 'As stated in paragraph {{para:f1}}, the order is void.')]),
  },
  caseDetails: { court: 'Invented Court' },
  ...over,
});

const decode = (b: Uint8Array | null) => (b === null ? null : new TextDecoder().decode(b));
// FileReader: jsdom's Blob has no stream(), so Response(blob) cannot read it.
const blobBytes = (b: Blob): Promise<Uint8Array> => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
  r.onerror = () => reject(r.error ?? new Error('read failed'));
  r.readAsArrayBuffer(b);
});

/** Raw deflate with the platform's CompressionStream, as Word's own archives are packed. */
const deflateRaw = async (b: Uint8Array): Promise<Uint8Array> => {
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  void w.write(new Uint8Array(b));
  void w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
};

/** A ZIP whose entries are deflated (method 8), as Word writes it. */
const deflatedZip = async (entries: { name: string; text: string }[]): Promise<Uint8Array> => {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const plain = enc.encode(e.text);
    const packed = await deflateRaw(plain);
    const crc = crc32(plain);
    const local = new Uint8Array(30 + name.length + packed.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, 8, true);
    lv.setUint16(12, 0x21, true); lv.setUint32(14, crc, true); lv.setUint32(18, packed.length, true);
    lv.setUint32(22, plain.length, true); lv.setUint16(26, name.length, true);
    local.set(name, 30); local.set(packed, 30 + name.length);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(10, 8, true);
    cv.setUint16(14, 0x21, true); cv.setUint32(16, crc, true); cv.setUint32(20, packed.length, true);
    cv.setUint32(24, plain.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local); centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) { out.set(part, p); p += part.length; }
  return out;
};

/** One deflated entry whose headers claim `declared` bytes, as a hostile archive does. */
const lyingEntryZip = (name: string, packed: Uint8Array, declared: number): Uint8Array => {
  const n = new TextEncoder().encode(name);
  const local = new Uint8Array(30 + n.length + packed.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, 8, true);
  lv.setUint32(18, packed.length, true); lv.setUint32(22, declared, true);
  lv.setUint16(26, n.length, true);
  local.set(n, 30); local.set(packed, 30 + n.length);
  const central = new Uint8Array(46 + n.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(10, 8, true);
  cv.setUint32(20, packed.length, true); cv.setUint32(24, declared, true);
  cv.setUint16(28, n.length, true); cv.setUint32(42, 0, true);
  central.set(n, 46);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true); ev.setUint32(16, local.length, true);
  const out = new Uint8Array(local.length + central.length + end.length);
  out.set(local, 0); out.set(central, local.length); out.set(end, local.length + central.length);
  return out;
};

const typedDocx = (paragraphs: string[]): Promise<Uint8Array> => deflatedZip([
  { name: '[Content_Types].xml', text: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
  { name: 'word/document.xml', text: `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${
    paragraphs.map((t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`).join('')}</w:body></w:document>` },
]);

/** The text of each w:p, its w:t runs joined. */
const paragraphTexts = (xml: string): string[] =>
  [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => [...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(''));

const fakeBrowser = () => {
  const blobs: Blob[] = [];
  const clicks: { href: string; download: string }[] = [];
  const revoked: string[] = [];
  return {
    blobs, clicks, revoked,
    browser: {
      createUrl: vi.fn((b: Blob) => { blobs.push(b); return `blob:fake-${blobs.length}`; }),
      click: vi.fn((href: string, download: string) => { clicks.push({ href, download }); }),
      revokeUrl: vi.fn((u: string) => { revoked.push(u); }),
    },
  };
};

const exportInput = (t: CourtTemplateV1, m: MatterBodyV1, over: Partial<ExportGateInput> = {}) => {
  const unconfirmed = unconfirmedPaths(t);
  const gateInput: ExportGateInput = {
    matter: m, template: t, unconfirmed, citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [], ...over,
  };
  let n = 0;
  return {
    gateInput,
    fileName: 'Invented-writ-2026-12-12.docx',
    build: { matter: m, document: 'petition' as const, template: t, usedFallback: false, unconfirmed, paperSize: 'legal' as const,
      title: 'Invented writ', labels: new Map([['f1', 'Z-1'], ['g1', 'Z-2']]),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: NOW, newId: () => `n${++n}` },
  };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('exportDeps: inflate and unzip', () => {
  it('inflateRaw undoes raw deflate through DecompressionStream("deflate-raw")', async () => {
    const formats: string[] = [];
    const Real = globalThis.DecompressionStream;
    class Spy extends Real {
      constructor(format: CompressionFormat) { formats.push(format); super(format); }
    }
    vi.stubGlobal('DecompressionStream', Spy);
    const plain = new TextEncoder().encode('Invented order text. '.repeat(40));
    const out = await inflateRaw(await deflateRaw(plain), 1 << 20);
    expect(decode(out)).toBe(decode(plain));
    expect(formats).toEqual(['deflate-raw']);
  });

  it('unzipEntry reads a deflated entry, a stored entry, and gives null for an absent one', async () => {
    const deflated = await deflatedZip([{ name: 'word/document.xml', text: '<w:t>deflated entry</w:t>' }]);
    expect(decode(await unzipEntry(deflated, 'word/document.xml'))).toBe('<w:t>deflated entry</w:t>');
    expect(await unzipEntry(deflated, 'word/missing.xml')).toBeNull();
    const stored = writeZipStore([{ name: 'a.txt', data: new TextEncoder().encode('stored entry') }]);
    expect(decode(await unzipEntry(stored, 'a.txt'))).toBe('stored entry');
  });

  it('a corrupted deflated entry gives null, never a throw', async () => {
    const zip = await deflatedZip([{ name: 'word/document.xml', text: 'x'.repeat(200) }]);
    const dataStart = 30 + 'word/document.xml'.length;
    zip[dataStart + 1] = (zip[dataStart + 1] ?? 0) ^ 0xff;
    await expect(unzipEntry(zip, 'word/document.xml')).resolves.toBeNull();
  });

  // A few kilobytes of deflate that expand to megabytes of zeros, with a header that claims 10 bytes: the shape of
  // the file the review inflated to 209,715,200 bytes before it gave up. The stream must stop at the claim.
  it('stops the inflate at the declared size, so a small file that expands to gigabytes never gets there', async () => {
    const zeros = new Uint8Array(8 * 1024 * 1024);
    const packed = await deflateRaw(zeros);
    expect(packed.length).toBeLessThan(64 * 1024);
    const zip = lyingEntryZip('word/document.xml', packed, 10);
    let produced = 0;
    const out = await readZipEntry(zip, 'word/document.xml', (b: Uint8Array, limit: number) =>
      inflateRaw(b, limit, (n) => { produced = n; }));
    expect(out).toBeNull();
    expect(produced).toBeGreaterThan(0);
    // The whole expansion is 8 MB; what was actually produced is the claim plus at most one chunk.
    expect(produced).toBeLessThan(200_000);
  });

  it('refuses an entry that declares more than the cap without inflating a byte', async () => {
    const packed = await deflateRaw(new TextEncoder().encode('tiny'));
    const zip = lyingEntryZip('word/document.xml', packed, 21 * 1024 * 1024);
    let produced = 0;
    const out = await readZipEntry(zip, 'word/document.xml', (b: Uint8Array, limit: number) =>
      inflateRaw(b, limit, (n) => { produced = n; }));
    expect(out).toBeNull();
    expect(produced).toBe(0);
  });

  it('with the real core, a typed .docx Word deflated is read into text, locally', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const bytes = await typedDocx(['First invented paragraph.', `${NAME_A} was dismissed.`]);
    const r = await extractImportText({ fileName: 'order.docx', mime: null, bytes, pasted: null }, { unzip: unzipEntry });
    expect(r.kind).toBe('docx');
    expect(r.messageKey).toBe('imported');
    expect(r.text).toContain('First invented paragraph.');
    expect(r.text).toContain(`${NAME_A} was dismissed.`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('exportDeps: createExportDeps with the real runExport', () => {
  it('writes a complete .docx that opens: content types, relations and the body with labels and cross references', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const t = madeUpTemplate();
    const fb = fakeBrowser();
    const i = exportInput(t, matter());
    const out = await runExport(i, createExportDeps(fb.browser));
    expect(out.ok).toBe(true);
    expect(fb.blobs).toHaveLength(1);
    expect(fb.blobs[0]!.type).toBe(DOCX_MIME);
    expect(fb.clicks).toEqual([{ href: 'blob:fake-1', download: 'Invented-writ-2026-12-12.docx' }]);
    expect(fb.revoked).toEqual(['blob:fake-1']);

    const zip = await blobBytes(fb.blobs[0]!);
    expect(out.ok && out.byteLength).toBe(zip.length);
    const types = decode(await readZipEntry(zip, '[Content_Types].xml', inflateRaw));
    expect(types).toContain('/word/document.xml');
    expect(types).toContain('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml');
    const rootRels = decode(await readZipEntry(zip, '_rels/.rels', inflateRaw));
    expect(rootRels).toContain('word/document.xml');
    const docRels = decode(await readZipEntry(zip, 'word/_rels/document.xml.rels', inflateRaw)) ?? '';
    // every relation target is a part that is really in the archive
    for (const m of docRels.matchAll(/Target="([^"]+)"/g)) {
      if (/^https?:/.test(m[1]!)) continue;
      expect(await readZipEntry(zip, `word/${m[1]!.replace(/^\.\//, '')}`, inflateRaw), m[1]).not.toBeNull();
    }
    // every content-type override names a part that is in the archive
    for (const m of (types ?? '').matchAll(/PartName="\/([^"]+)"/g)) {
      expect(await readZipEntry(zip, m[1]!, inflateRaw), m[1]).not.toBeNull();
    }

    const doc = decode(await readZipEntry(zip, 'word/document.xml', inflateRaw)) ?? '';
    const paras = paragraphTexts(doc);
    expect(paras.some((p) => p.includes('ZETA FACTS HEADING'))).toBe(true);
    expect(paras.some((p) => p.includes('ZETA GROUNDS HEADING'))).toBe(true);
    const f1 = paras.find((p) => p.includes('served the respondent for ten years'));
    const g1 = paras.find((p) => p.includes('the order is void'));
    expect(f1?.startsWith('Z-1')).toBe(true);
    expect(g1?.startsWith('Z-2')).toBe(true);
    expect(g1).toContain('As stated in paragraph Z-1, the order is void.');
    // every reference is resolved; template placeholders without a value may stay (P4-CORE-PARTS), refs may not
    expect(doc).not.toMatch(/\{\{(para|cite):/);
    expect(doc).not.toContain('[[');
    expect(f1).toContain(NAME_A);   // the file is the advocate's own: real names stay in it
    // paper choice from the made-up template, in twips
    const legal = t.paper.options.find((o) => o.size === 'legal')!;
    expect(doc).toMatch(new RegExp(`<w:pgSz[^>]*w:w="${twips(legal.widthMm)}"`));
    expect(doc).toMatch(new RegExp(`<w:pgSz[^>]*w:h="${twips(legal.heightMm)}"`));
    const all = `${doc}${decode(await readZipEntry(zip, 'word/styles.xml', inflateRaw)) ?? ''}`;
    expect(all).toContain('Zeta Serif');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the index is printed once, with its rows (no second, empty index)', async () => {
    const t = madeUpTemplate();
    const fb = fakeBrowser();
    await runExport(exportInput(t, matter()), createExportDeps(fb.browser));
    const doc = decode(await readZipEntry(await blobBytes(fb.blobs[0]!), 'word/document.xml', inflateRaw)) ?? '';
    expect(paragraphTexts(doc).filter((p) => p === 'ZETA INDEX TITLE')).toHaveLength(1);
  });

  it('equal input writes byte-identical files', async () => {
    const t = madeUpTemplate();
    const a = fakeBrowser();
    const b = fakeBrowser();
    await runExport(exportInput(t, matter()), createExportDeps(a.browser));
    await runExport(exportInput(t, matter()), createExportDeps(b.browser));
    expect(await blobBytes(a.blobs[0]!)).toEqual(await blobBytes(b.blobs[0]!));
  });

  it('an unconfirmed citation blocks: nothing is built, no URL is made, nothing is clicked', async () => {
    const t = madeUpTemplate();
    const fb = fakeBrowser();
    const out = await runExport(exportInput(t, matter(), {
      citationGate: { allowed: false, blocking: [{ key: 'g1:a1#ps1:0', reason: 'missing' }], unlisted: 0 },
    }), createExportDeps(fb.browser));
    expect(out).toMatchObject({ ok: false, reason: 'gate_blocked' });
    expect(out.ok ? [] : out.blockedBy).toContain('citations');
    expect(fb.browser.createUrl).not.toHaveBeenCalled();
    expect(fb.browser.click).not.toHaveBeenCalled();
  });

  it('a sworn paragraph without basis and a pending import block through the real gate', async () => {
    const t = madeUpTemplate();
    const fb = fakeBrowser();
    const m = matter({ sections: { ...matter().sections, affidavit: section('affidavit', [para('af1', 'Invented oath.', null)]) } });
    const out = await runExport(exportInput(t, m, { importPending: true }), createExportDeps(fb.browser));
    expect(out.ok).toBe(false);
    // The affidavit swears to nothing and prints no closing verification (the decided rule), and the import is
    // pending: all three block.
    expect(out.ok ? [] : out.blockedBy).toEqual(['sworn_basis', 'verification_missing', 'import_pending']);
    expect(fb.browser.click).not.toHaveBeenCalled();
  });

  it('a missing template blocks as template_invalid', async () => {
    const t = madeUpTemplate();
    const fb = fakeBrowser();
    const out = await runExport(exportInput(t, matter(), { template: null }), createExportDeps(fb.browser));
    expect(out.ok ? [] : out.blockedBy).toContain('template_invalid');
    expect(fb.browser.createUrl).not.toHaveBeenCalled();
  });
});

describe('exportDeps: the draft language reaches the file (Part B finding 5)', () => {
  // The defect: languageSettingsFor was computed on the screen and never handed to the writer, so a Hindi draft's
  // file carried the Hindi text but not the Hindi language tag or the Devanagari font the writer emits for it.
  const stylesOf = async (fb: ReturnType<typeof fakeBrowser>): Promise<string> =>
    decode(await readZipEntry(await blobBytes(fb.blobs[0]!), 'word/styles.xml', inflateRaw)) ?? '';

  it('a Hindi draft writes the Hindi language tag and the Devanagari font', async () => {
    const t = madeUpTemplate();
    const fb = fakeBrowser();
    const out = await runExport(exportInput(t, matter({ draftLanguage: 'hi' })), createExportDeps(fb.browser));
    expect(out.ok).toBe(true);
    const styles = await stylesOf(fb);
    expect(styles).toContain('w:bidi="hi-IN"');
    expect(styles).toContain('w:cs="Mangal"');
    // The template's own body font stays the Latin font of the file.
    expect(styles).toContain('w:ascii="Zeta Serif"');
  });

  it('an English draft, and a draft that chose nothing, write the same file with the Devanagari font set and the Latin font unchanged', async () => {
    const t = madeUpTemplate();
    const none = fakeBrowser();
    const english = fakeBrowser();
    await runExport(exportInput(t, matter()), createExportDeps(none.browser));
    await runExport(exportInput(t, matter({ draftLanguage: 'en' })), createExportDeps(english.browser));
    expect(await blobBytes(english.blobs[0]!)).toEqual(await blobBytes(none.blobs[0]!));
    const styles = await stylesOf(none);
    // The complex-script font and the bidi mark are in an English file too, so a Hindi name in it prints well.
    expect(styles).toContain('w:bidi="hi-IN"');
    expect(styles).toContain('w:cs="Mangal"');
    expect(styles).toContain('w:ascii="Zeta Serif"');
  });
});

describe('exportDeps: browserDownload', () => {
  it('makes an object URL, clicks an <a> with href and download, and revokes the URL', () => {
    const create = vi.fn(() => 'blob:fake-url');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }));
    const clicked: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.getAttribute('href') ?? '', download: this.download });
    });
    const blob = new Blob(['x'], { type: DOCX_MIME });
    const url = browserDownload.createUrl(blob);
    expect(url).toBe('blob:fake-url');
    expect(create).toHaveBeenCalledWith(blob);
    browserDownload.click(url, 'Invented-writ.docx');
    expect(clicked).toEqual([{ href: 'blob:fake-url', download: 'Invented-writ.docx' }]);
    browserDownload.revokeUrl(url);
    expect(revoke).toHaveBeenCalledWith('blob:fake-url');
  });
});
