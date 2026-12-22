import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';

// Tests for scripts/translator-list.mjs. Each case writes small invented
// catalogue sources into a temporary folder and reads the document back.
// Nothing here reads the committed catalogues, so no test fails when the
// committed document is older than the catalogues.

interface TranslatorListModule {
  buildTranslatorCheck: (root: string) => string;
}

// A non-literal specifier keeps TypeScript from resolving the untyped .mjs module.
const moduleSpecifier: string = './translator-list.mjs';

let buildTranslatorCheck: TranslatorListModule['buildTranslatorCheck'];

beforeAll(async () => {
  const mod = (await import(moduleSpecifier)) as TranslatorListModule;
  buildTranslatorCheck = mod.buildTranslatorCheck;
});

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

// Writes files under packages/core/src in a new temporary repository root.
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'translator-list-'));
  roots.push(root);
  for (const [rel, text] of Object.entries(files)) {
    const path = join(root, 'packages', 'core', 'src', rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  return root;
}

const SRC = 'packages/core/src';

describe('translator-list document', () => {
  test('lists a key with its own mark, the key directly below it and a wrapped mark, and leaves out an unmarked key', () => {
    const root = fixture({
      'i18n-areas/sample.ts': [
        "import type { UiCatalogue } from '../signaturesNext'",
        '',
        'export const sampleWords: UiCatalogue = {',
        "  'sample.plain': { en: 'Plain key', hi: 'सादा' },",
        '',
        '  // translator: check',
        "  'sample.marked': { en: 'Marked key', hi: 'चिह्नित' },",
        "  'sample.next': { en: 'Next key', hi: 'अगला' },",
        '',
        '  // The Hindi waits for a check by',
        '  // a native speaker.',
        "  'sample.wrapped': { en: 'Wrapped', hi: 'लपेटा' },",
        '}',
        '',
      ].join('\n'),
    });
    const doc = buildTranslatorCheck(root);

    expect(doc).toContain('## Keys marked on their own\n\nCount: 3.');
    expect(doc).toContain('| sample.marked | Marked key | चिह्नित |  |');
    expect(doc).toContain('| sample.next | Next key | अगला |  |');
    expect(doc).toContain('| sample.wrapped | Wrapped | लपेटा |  |');
    expect(doc).not.toContain('sample.plain');
    expect(doc).not.toContain(`## ${SRC}/i18n-areas/sample.ts`);
  });

  test('lists every key of a file marked as a whole, with split strings, escapes and a pipe', () => {
    const root = fixture({
      'i18n-areas/whole.ts': [
        '// Interface words of a test area. The Hindi text waits for a check by a practising advocate.',
        "import type { UiCatalogue } from '../signaturesNext'",
        '',
        'export const wholeWords: UiCatalogue = {',
        "  'whole.split': { en: 'Hello ' + 'there ' + 'friend', hi: 'नमस्ते ' + 'मित्र' },",
        "  'whole.escape': { en: 'It\\'s A\\u0042', hi: 'न\\u092E\\u0938\\u094D\\u0924\\u0947' },",
        "  'whole.pipe': { en: 'A | B', hi: 'अ | ब' },",
        '}',
        '',
      ].join('\n'),
    });
    const doc = buildTranslatorCheck(root);

    expect(doc).toContain(`## ${SRC}/i18n-areas/whole.ts\n\nCount: 3.`);
    expect(doc).toContain('| whole.split | Hello there friend | नमस्ते मित्र |  |');
    expect(doc).toContain("| whole.escape | It's AB | नमस्ते |  |");
    expect(doc).toContain('| whole.pipe | A \\| B | अ \\| ब |  |');
  });

  test('takes the English of a one-language messages file from its pair', () => {
    const root = fixture({
      'messages.ts': [
        'const TEXTS: Readonly<Record<string, string>> = {',
        "  bad_request: 'The request could not be understood.',",
        '}',
        '',
      ].join('\n'),
      'messagesHi.ts': [
        '// The Hindi text waits for a check by a native speaker.',
        'const TEXTS: Readonly<Record<string, string>> = {',
        "  bad_request: 'अनुरोध समझ नहीं आया।',",
        '}',
        '',
      ].join('\n'),
    });
    const doc = buildTranslatorCheck(root);

    expect(doc).toContain(`## ${SRC}/messagesHi.ts\n\nCount: 1.`);
    expect(doc).toContain('| bad_request | The request could not be understood. | अनुरोध समझ नहीं आया। |  |');
    expect(doc).not.toContain(`## ${SRC}/messages.ts`);
  });

  test('follows a value taken from a constant the file imports', () => {
    const root = fixture({
      'shared/words.ts': "export const SHARED_WORDS = { en: 'Shared English', hi: 'साझा हिंदी' } as const\n",
      'i18n-areas/imported.ts': [
        '// Words that take a constant from another file. The Hindi waits for a check by a translator.',
        "import { SHARED_WORDS } from '../shared/words'",
        '',
        'export const importedWords = {',
        "  'imported.shared': { en: SHARED_WORDS.en, hi: SHARED_WORDS.hi },",
        '}',
        '',
      ].join('\n'),
    });
    const doc = buildTranslatorCheck(root);

    expect(doc).toContain('| imported.shared | Shared English | साझा हिंदी |  |');
  });

  test('leaves out an unmarked file, and writes the same bytes on a second run', () => {
    const root = fixture({
      'i18n-areas/plain.ts': [
        'export const plainWords = {',
        "  'plain.only': { en: 'Only English here', hi: 'केवल यहाँ' },",
        '}',
        '',
      ].join('\n'),
      'i18n-areas/whole.ts': [
        '// The Hindi text waits for a check by a native speaker.',
        'export const wholeWords = {',
        "  'whole.one': { en: 'One', hi: 'एक' },",
        '}',
        '',
      ].join('\n'),
    });
    const first = buildTranslatorCheck(root);
    const second = buildTranslatorCheck(root);

    expect(first).not.toContain('plain.only');
    expect(first).not.toContain('plain.ts');
    expect(first).toContain('| whole.one | One | एक |  |');
    expect(second).toBe(first);
    expect(first).not.toContain(root);
  });

  test('names the separate court-paper list and gives the total of the sections', () => {
    const root = fixture({
      'i18n-areas/a.ts': [
        '// The Hindi text waits for a check by a native speaker.',
        'export const aWords = {',
        "  'a.one': { en: 'One', hi: 'एक' },",
        "  'a.two': { en: 'Two', hi: 'दो' },",
        '}',
        '',
      ].join('\n'),
      'i18n-areas/b.ts': [
        '// The Hindi text waits for a check by a practising advocate.',
        'export const bWords = {',
        "  'b.one': { en: 'One', hi: 'एक' },",
        '}',
        '',
      ].join('\n'),
    });
    const doc = buildTranslatorCheck(root);

    expect(doc).toContain('docs/hindi-translator-questions.md');
    expect(doc).toContain('Total rows: 3.');
    expect(doc).toContain(`## ${SRC}/i18n-areas/a.ts\n\nCount: 2.`);
    expect(doc).toContain(`## ${SRC}/i18n-areas/b.ts\n\nCount: 1.`);
  });
});
