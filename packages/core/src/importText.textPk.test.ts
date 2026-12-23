// A text file whose first two letters are "PK" is text, not a Word archive: the ZIP signature is the four-byte
// local file header, not its first two bytes. Invented names and data only.
import { describe, expect, it } from 'vitest';
import { classifyImport, extractImportText } from './importText';

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const txt = (text: string) => ({ fileName: 'note.txt', mime: 'text/plain', bytes: enc(text), pasted: null });

describe('a text file that opens with PK', () => {
  it('is classified as text, not as a Word archive', () => {
    expect(classifyImport(txt('PK Sharma filed the petition.'))).toBe('txt');
  });

  it('is read as its own words instead of reported unreadable', async () => {
    const result = await extractImportText(txt('PK Sharma filed the petition.'), { unzip: async () => null });
    expect({ key: result.messageKey, text: result.text }).toEqual({
      key: 'imported', text: 'PK Sharma filed the petition.',
    });
  });
});
