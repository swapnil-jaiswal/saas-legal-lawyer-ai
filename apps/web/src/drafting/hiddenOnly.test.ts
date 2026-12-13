// A register that holds only hidden words has no party in it, so no text is sent: the names in it are still unknown.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { toPromptMatter } from '@arzi/core/sections';
import { addHiddenWord } from '@arzi/core/hiddenWords';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { runExtract } from './runExtract';

describe('a register with only hidden words', () => {
  it('sends nothing and says that no party is registered', async () => {
    const matter = { ...emptyMatter(), bareFacts: 'Zorvan Quillfeather left the Zentapur school.',
      parties: [{ id: 'h', role: 'other_person' as const, order: 1, name: 'Zentapur school', aliases: [], description: '', hidden: true as const }] };
    const never = (): never => { throw new Error('nothing may be built or sent'); };
    const deps = { build: never, client: { call: never }, core: { buildMaskMapFromParties, maskDeep: never } };
    const answer = await runExtract({ matterId: 'm', matter }, deps as unknown as Parameters<typeof runExtract>[1]);
    expect(answer).toMatchObject({ ok: false, code: 'unmasked_name' });
    expect(JSON.stringify(answer)).toContain('No party name is in the register yet');
  });
});

// Every text of a request is masked, so a hidden word that is also a fixed word of the request would break it.
describe('the fixed words of a request', () => {
  it('cannot be hidden', () => {
    const row = { id: 'p', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
    const words = new Set<string>(['extract', 'draft_section', 'revise_section', 'support_check', 'maskedText', 'proposition', 'passage',
      'query', 'page', 'docId', 'language', 'hi', 'docType', 'current', 'instruction', 'context', 'authorities', 'title', 'citation',
      'passages', 'paragraphs', 'factIds', 'basis', 'sectionId', 'matterId', 'requestId', 'task', 'matter',
      'chronology', 'dateText', 'event', 'annexure', 'label', 'interview', 'key', 'answer', 'question', 'impugnedOrder', 'authority',
      'personal_knowledge', 'records', 'legal_advice']);
    const keysOf = (value: unknown): void => {
      if (Array.isArray(value)) { value.forEach(keysOf); return; }
      if (value === null || typeof value !== 'object') return;
      for (const [key, item] of Object.entries(value)) { words.add(key); keysOf(item); }
    };
    keysOf(toPromptMatter({ ...emptyMatter(), parties: [row] }));
    for (const definition of ALL_DEFINITIONS) {
      words.add(definition.id);
      for (const section of definition.sections) words.add(section.key);
    }
    const accepted = [...words].filter((word) => addHiddenWord([row], word, () => 'h').ok);
    expect(accepted).toEqual([]);
  });
});
