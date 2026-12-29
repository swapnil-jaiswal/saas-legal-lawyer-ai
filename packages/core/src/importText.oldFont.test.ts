// Hindi typed in an old font comes out as Latin letters: the import says so instead of only "The text was imported".
import { describe, expect, it } from 'vitest';
import { extractImportText } from './importText';

const KRUTI = ';g fd ;kph mDr irs dk LFkk;h fuoklh gS vkSj Hkkjr dk ukxfjd gS';
const read = (text: string) => extractImportText({ fileName: 'notes.txt', mime: 'text/plain', pasted: null,
  bytes: new TextEncoder().encode(text) }, { unzip: async () => null });

describe('import of old font Hindi', () => {
  it('warns, and keeps every word, for a whole file and for one such paragraph among English ones', async () => {
    for (const text of [KRUTI, `The petitioner states as follows.\n${KRUTI}\nPrayed accordingly.`,
      'foi{kh la[;k 1 }kjk fnukad 12-03-2024 dks vkns\'k ikfjr fd;k x;k']) {
      const result = await read(text);
      expect(result.messageKey).toBe('imported_old_font');
      expect(result.text).toBe(text);
    }
  });

  it('says nothing about English with abbreviations and lists, or about Unicode Hindi', async () => {
    for (const text of ['(i) Anr., SCC, LtCol, TDS, Anr., SoS, kWh, NoC', 'MoU, DoPT, GoI, MoEF, DoT, PoA',
      'List of parties: NHAI, PSUs, LLPs and MoUs of the DoPT and GoI', 'आवेदक ने न्यायालय में आवेदन किया']) {
      expect((await read(text)).messageKey).toBe('imported');
    }
  });
});
