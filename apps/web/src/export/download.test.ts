import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportFileName, saveFile } from './download';
import { DOCX_MIME } from '../contract45';

const FORBIDDEN = { test: (s: string) => /[/\\:*?"<>|]/.test(s) || [...s].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) };
afterEach(() => vi.restoreAllMocks());

describe('exportFileName', () => {
  it('removes characters a file system refuses and ends .docx', () => {
    const name = exportFileName('Zorvan/Quill\\feather: v. <Mirel>* "Tandakar"? |\u0001\n\t', 'petition', '2026-03-04');
    expect(name.endsWith('.docx')).toBe(true);
    expect(FORBIDDEN.test(name.slice(0, -'.docx'.length)), name).toBe(false);
    expect(name).toContain('Zorvan');
  });

  it('a blank title gives a default name that tells the stay application from the petition', () => {
    expect(exportFileName('', 'petition', '2026-03-04')).toBe('draft-2026-03-04.docx');
    expect(exportFileName('   \t ', 'stay', '2026-11-30')).toBe('draft-stay-application-2026-11-30.docx');
  });

  it('a title made only of forbidden characters falls back like a blank one', () => {
    expect(exportFileName('/:*?<>|', 'stay', '2026-11-30')).toBe('draft-stay-application-2026-11-30.docx');
  });

  it('the stay application of a case says what it is beside its petition, once', () => {
    expect(exportFileName('Quillfeather writ', 'petition', '2026-03-04'))
      .toBe('Quillfeather-writ-2026-03-04.docx');
    expect(exportFileName('Quillfeather writ', 'stay', '2026-03-04'))
      .toBe('Quillfeather-writ-stay-application-2026-03-04.docx');
    expect(exportFileName('Quillfeather stay', 'stay', '2026-03-04'))
      .toBe('Quillfeather-stay-stay-application-2026-03-04.docx');
    expect(exportFileName('Stay of eviction', 'stay', '2026-12-15'))
      .toBe('Stay-of-eviction-stay-application-2026-12-15.docx');
    expect(exportFileName('Quillfeather stay application', 'stay', '2026-03-04'))
      .toBe('Quillfeather-stay-application-stay-application-2026-03-04.docx');
    expect(exportFileName('Quillfeather stay-application', 'stay', '2026-03-04'))
      .toBe('Quillfeather-stay-application-stay-application-2026-03-04.docx');
    expect(exportFileName('Stay application', 'stay', '2026-03-04'))
      .toBe('Stay-application-stay-application-2026-03-04.docx');
    expect(exportFileName('Eviction stay application', 'petition', '2026-12-15'))
      .toBe('Eviction-stay-application-2026-12-15.docx');
    expect(exportFileName('Eviction stay application', 'stay', '2026-12-15'))
      .toBe('Eviction-stay-application-stay-application-2026-12-15.docx');
    const long = exportFileName('Mirel Tandakar '.repeat(30), 'stay', '2026-03-04');
    expect(long.endsWith('-stay-application-2026-03-04.docx')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(85);
  });

  it('is at most 80 characters before the suffix, however long the title', () => {
    const name = exportFileName('Mirel Tandakar '.repeat(30), 'petition', '2026-03-04');
    expect(name.endsWith('.docx')).toBe(true);
    expect(name.length - '.docx'.length).toBeLessThanOrEqual(80);
    expect(name.length - '.docx'.length).toBeGreaterThan(0);
  });

  it('carries the date so files sort, and is the same for the same input', () => {
    const a = exportFileName('Quillfeather writ', 'petition', '2026-03-04');
    expect(a).toContain('2026-03-04');
    expect(exportFileName('Quillfeather writ', 'petition', '2026-03-04')).toBe(a);
  });

  it('keeps a Hindi party name readable, safe and at most 150 characters', () => {
    const name = exportFileName('मीरल तंदाकर बनाम जोरवन', 'petition', '2026-03-04');
    expect(name).toBe('मीरल-तंदाकर-बनाम-जोरवन-2026-03-04.docx');
    expect(name.length).toBeLessThanOrEqual(150);
    expect(FORBIDDEN.test(name.slice(0, -'.docx'.length))).toBe(false);
    const long = exportFileName('मीरल तंदाकर '.repeat(40), 'stay', '2026-03-04');
    expect(long.length).toBeLessThanOrEqual(150);
    expect(long.endsWith('-stay-application-2026-03-04.docx')).toBe(true);
    expect(long).toMatch(/^[\u0900-\u097F a-z-]/);
  });

  it('cleans odd names: dots, slashes, colons, quotes, trailing spaces and emoji', () => {
    const odd = '  Zorvan. Quill/feather: "Tandakar"  ';
    const name = exportFileName(odd, 'petition', '2026-03-04');
    expect(name).toBe('Zorvan-Quill-feather-Tandakar-2026-03-04.docx');
    expect(name.endsWith(' .docx') || name.endsWith('..docx')).toBe(false);
    const emoji = exportFileName('Mirel 😀 Tandakar ✨', 'petition', '2026-03-04');
    expect(emoji).toContain('😀');
    expect(emoji.length).toBeLessThanOrEqual(150);
    const cut = exportFileName(`${'a'.repeat(68)}${'😀'.repeat(10)}`, 'petition', '2026-03-04');
    expect(cut.length).toBeLessThanOrEqual(150);
    expect(cut).toBe(cut.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, ''));
    expect(cut.endsWith('.docx')).toBe(true);
  });

  it('never produces a reserved Windows device name', () => {
    for (const title of ['CON', 'PRN', 'AUX', 'NUL', 'COM1', 'COM9', 'LPT1', 'LPT9', 'con', 'nul']) {
      const name = exportFileName(title, 'petition', '');
      const head = name.slice(0, name.indexOf('.')).toLowerCase();
      expect(['con', 'prn', 'aux', 'nul', 'com1', 'com9', 'lpt1', 'lpt9']).not.toContain(head);
      expect(name.toLowerCase()).not.toBe(`${title.toLowerCase()}.docx`);
      expect(name.length).toBeLessThanOrEqual(150);
      expect(name.endsWith('.docx')).toBe(true);
    }
  });

  it('cuts a long title on a whole emoji, accent and Hindi syllable', () => {
    expect(exportFileName(`${'x'.repeat(67)}🇮🇳`, 'petition', '2026-03-04'))
      .toBe(`${'x'.repeat(67)}-2026-03-04.docx`);
    expect(exportFileName(`${'x'.repeat(67)}👨‍👩‍👧`, 'petition', '2026-03-04'))
      .toBe(`${'x'.repeat(67)}-2026-03-04.docx`);
    expect(exportFileName(`${'x'.repeat(67)}👍🏽`, 'petition', '2026-03-04'))
      .toBe(`${'x'.repeat(67)}-2026-03-04.docx`);
    expect(exportFileName(`${'x'.repeat(68)}e\u0301`, 'petition', '2026-03-04'))
      .toBe(`${'x'.repeat(68)}-2026-03-04.docx`);
    expect(exportFileName('कि'.repeat(50), 'petition', '2026-03-04'))
      .toBe(`${'कि'.repeat(34)}-2026-03-04.docx`);
  });

  it('keeps the whole name at most 150 characters even when the date is long', () => {
    const a = exportFileName('Title', 'petition', 'a'.repeat(200));
    expect(a.length).toBeLessThanOrEqual(150);
    expect(a.endsWith('.docx')).toBe(true);
    const b = exportFileName('x'.repeat(80), 'stay', '2026-03-04 '.repeat(20));
    expect(b.length).toBeLessThanOrEqual(150);
    expect(b.endsWith('.docx')).toBe(true);
  });

  it('names a reserved device title plainly when the date is there, without taking a longer title name', () => {
    expect(exportFileName('CON', 'petition', '2026-03-04')).toBe('CON-2026-03-04.docx');
    expect(exportFileName('CON-draft', 'petition', '2026-03-04')).toBe('CON-draft-2026-03-04.docx');
    expect(exportFileName('NUL', 'petition', '2026-03-04')).toBe('NUL-2026-03-04.docx');
    expect(exportFileName('NUL-draft', 'petition', '2026-03-04')).toBe('NUL-draft-2026-03-04.docx');
  });

  it('leaves no unpaired surrogate from the title', () => {
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
    const name = exportFileName('\uD83D', 'petition', '2026-03-04');
    expect(name).toBe('draft-2026-03-04.docx');
    expect(name).toBe(name.replace(lone, ''));
  });

  it('calms the console aliases and superscript device names too', () => {
    for (const title of ['CONIN$', 'CONOUT$', 'COM¹', 'LPT²']) {
      const name = exportFileName(title, 'petition', '');
      const head = name.slice(0, name.indexOf('.')).toLowerCase();
      expect(['conin$', 'conout$', 'com¹', 'lpt²']).not.toContain(head);
      expect(name.toLowerCase()).not.toBe(`${title.toLowerCase()}.docx`);
    }
  });

  it('gives two downloads of one draft the same stable name', () => {
    const first = exportFileName('मीरल तंदाकर', 'stay', '2026-03-04');
    expect(first).toBe('मीरल-तंदाकर-stay-application-2026-03-04.docx');
    expect(FORBIDDEN.test(first.slice(0, -'.docx'.length))).toBe(false);
    const second = exportFileName('मीरल तंदाकर', 'stay', '2026-03-04');
    expect(second).toBe(first);
    expect(first.length).toBeLessThanOrEqual(150);
  });
});

describe('saveFile', () => {
  const effects = (log: string[], over: { click?: () => void } = {}) => ({
    createUrl: vi.fn((b: Blob) => { log.push(`create:${b.size}:${b.type}`); return 'blob:made-up-1'; }),
    click: vi.fn((href: string, download: string) => { log.push(`click:${href}:${download}`); over.click?.(); }),
    revokeUrl: vi.fn((u: string) => { log.push(`revoke:${u}`); }),
  });

  it('creates a URL for the bytes, clicks once with the file name, then revokes the URL', () => {
    const log: string[] = [];
    const d = effects(log);
    saveFile({ bytes: Uint8Array.of(1, 2, 3, 4, 5), fileName: 'zorvan-writ.docx', mime: DOCX_MIME }, d);
    expect(log).toEqual([`create:5:${DOCX_MIME}`, 'click:blob:made-up-1:zorvan-writ.docx', 'revoke:blob:made-up-1']);
    expect(d.click).toHaveBeenCalledTimes(1);
  });

  it('revokes the URL even when the click throws, and does not hide the error', () => {
    const log: string[] = [];
    const d = effects(log, { click: () => { throw new Error('blocked'); } });
    expect(() => saveFile({ bytes: Uint8Array.of(1), fileName: 'a.docx', mime: DOCX_MIME }, d)).toThrow();
    expect(d.revokeUrl).toHaveBeenCalledWith('blob:made-up-1');
    expect(log.at(-1)).toBe('revoke:blob:made-up-1');
  });

  it('never logs the file name and never uses the network', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const name = exportFileName('Mirel Tandakar secret title', 'petition', '2026-03-04');
      saveFile({ bytes: Uint8Array.of(1), fileName: name, mime: DOCX_MIME }, effects([]));
      try { saveFile({ bytes: Uint8Array.of(1), fileName: name, mime: DOCX_MIME }, effects([], { click: () => { throw new Error('x'); } })); } catch { /* expected */ }
      for (const s of spies) for (const call of s.mock.calls) expect(JSON.stringify(call.map(String))).not.toContain('Tandakar');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
