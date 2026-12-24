// The guard with the case's saved name choices and this paper's leaves, over the four kinds of request a paper
// sends: a draft, a search, a support check and a preview. Invented names only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { matterOf, personOf, stampOf } from '@arzi/core/caseFixtures';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import { emptyNameChoices, withWordChoice } from '@arzi/core/nameChoices';
import { withLeave, sentenceKeyOf, type PaperLeaves } from '@arzi/core/caseNameDecisions';
import { buildMaskMapFromParties, findUnmasked, mask } from '@arzi/core/masking';
import { guardLinkedRequest, withLeaveSkip } from './caseGuardRequest';

const visible = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const people = [personOf('p1', 'Mirel Tandakar'), personOf('p2', 'Quenby Sorvath')];
const linked = () => matterOf({
  docTypeId: 'petition', parties: [{ ...visible }],
  caseLink: { root: 'c1', sourceDraftId: 'c1' }, caseRegister: { version: 1, state: 'in', links: [] },
} as unknown as Partial<MatterBodyV1>);
const AT = '2026-12-24T00:00:00.000Z';
const newId = () => stampOf('g').newId();

const hideTandakar = (): CaseNameChoices => withWordChoice(emptyNameChoices('c1'), 'p1', 'tandakar', 'hide', AT);

describe('guardLinkedRequest with saved name choices', () => {
  it('holds a draft, a search, a support check and a preview while a word is open, and sends each after Hide', () => {
    const text = 'Tandakar signed the deed.';
    const builds = {
      draft: () => ({ section: text }),
      search: () => ({ query: text }),
      support: () => ({ task: 'support_check', proposition: 'The deed was signed.', passage: text }),
      preview: () => ({ maskedText: text }),
    } as const;
    for (const [kind, build] of Object.entries(builds)) {
      const open = guardLinkedRequest({ matter: linked(), people, build: build as () => unknown, newId,
        names: { choices: null, leaves: {} } });
      expect(open.open.some((row) => row.word === 'tandakar'), kind).toBe(true);
      const answered = guardLinkedRequest({ matter: linked(), people, build: build as () => unknown, newId,
        names: { choices: hideTandakar(), leaves: {} } });
      expect(answered.open, kind).toEqual([]);
    }
  });

  it('lets masking and the last check skip the exact words left, and masks the hidden word as usual', () => {
    const text = 'Tandakar signed the deed.';
    const first = guardLinkedRequest({ matter: linked(), people, build: () => ({ text }), newId,
      names: { choices: null, leaves: {} } });
    const row = first.open.find((one) => one.word === 'tandakar')!;
    const leaves: PaperLeaves = withLeave({}, row);
    expect(leaves.tandakar).toContain(sentenceKeyOf(row.sentences[0]!));
    const second = guardLinkedRequest({ matter: linked(), people, build: () => ({ text }), newId,
      names: { choices: null, leaves } });
    expect(second.open).toEqual([]);
    expect(second.leave).toContain('Tandakar');
    const map = withLeaveSkip(buildMaskMapFromParties(second.matter.parties), second.leave);
    expect(mask(text, map)).toBe(text);
    expect(findUnmasked(text, map)).toEqual([]);
    // A hidden word still hides.
    const hidden = guardLinkedRequest({ matter: linked(), people, build: () => ({ text }), newId,
      names: { choices: hideTandakar(), leaves } });
    const hiddenMap = withLeaveSkip(buildMaskMapFromParties(hidden.matter.parties), hidden.leave);
    expect(mask(text, hiddenMap)).not.toContain('Tandakar');
  });

  it('with the switch off the request equals the one without this change', () => {
    const matter = linked();
    const built = { body: 'Tandakar signed the deed.' };
    const before = guardLinkedRequest({ matter, people: null, build: () => built, newId });
    const after = guardLinkedRequest({ matter, people: null, build: () => built, newId,
      names: { choices: hideTandakar(), leaves: { tandakar: ['abcdef01'] } } });
    expect(after.request).toBe(before.request);
    expect(after.matter).toBe(before.matter);
    expect(after.added).toEqual([]);
    expect(after.open).toEqual([]);
    expect(after.leave).toEqual([]);
  });

  it('a paper of no case, for which no people are handed over, keeps its request byte for byte', () => {
    const matter = matterOf({ docTypeId: 'petition', parties: [{ ...visible }],
      reliefSought: 'Direct Mirel Tandakar to open.' } as unknown as Partial<MatterBodyV1>);
    const built = { text: 'Direct Mirel Tandakar to open.' };
    const guarded = guardLinkedRequest({ matter, people: null, build: () => built, newId,
      names: { choices: hideTandakar(), leaves: {} } });
    expect(guarded.request).toBe(built);
    expect(guarded.matter).toBe(matter);
    expect(guarded.open).toEqual([]);
  });
});
