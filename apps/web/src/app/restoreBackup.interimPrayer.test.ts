// A backup made before the interim relief prayer key rename restores the draft with its prayer text, and opening it
// gives the prayer its new key so the screen, the Word file and the export gate all find it.
import { describe, expect, it } from 'vitest';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { mergeDrafts } from '@arzi/core/drafts';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import type { DraftRecord } from '@arzi/core/types';
import { restoreBackup } from './restoreBackup';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const PASSWORD = ['invented', 'password', 'for', 'test'].join('-');
const AT = '2031-04-05T09:00:00.000Z';

const oldBody = (): Record<string, unknown> => ({
  ...emptyMatter(),
  docTypeId: 'interim_relief_application',
  sections: {
    prayer: {
      sectionId: 'prayer', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [
          { id: 'pr1', text: 'Invented first backup prayer.', factIds: [], basis: 'records' },
          { id: 'pr2', text: 'Invented second backup prayer.', factIds: [], basis: 'records' },
          { id: 'pr3', text: 'Invented third backup prayer.', factIds: [], basis: 'records' },
        ] }],
    },
  },
});

describe('restoring a backup of an interim relief draft saved with sections.prayer', () => {
  it('keeps the prayer text through encryption, restore and opening', async () => {
    const backup: DraftRecord = record(
      { id: 'd-old', title: 'Invented old interim relief', versions: { [DEVICE]: 1 }, revision: 1 },
      oldBody(),
    );
    const file = await encryptBackup(
      { schemaVersion: 1, exportedAt: NOW, drafts: [backup] }, PASSWORD, { iterations: 1000 },
    );
    const payload = await decryptBackup(file, PASSWORD);
    expect(JSON.stringify(payload.drafts)).toContain('Invented first backup prayer.');

    const { store, rows } = fakeStore();
    const outcome = await restoreBackup(payload.drafts, {
      store, merge: mergeDrafts, now: () => NOW, newId: () => 'copy-1', isCurrent: () => true, deviceId: DEVICE,
    });
    expect(outcome).toEqual({ imported: 1, conflictCopies: 0, failed: 0 });

    const restored = rows.get('d-old');
    if (restored === undefined) throw new Error('the restored draft is not there');
    const parsed = parseMatterBody(restored.body);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.matter.sections.interim_prayer?.revisions[0]?.paragraphs.map((p) => p.text)).toEqual([
      'Invented first backup prayer.', 'Invented second backup prayer.', 'Invented third backup prayer.',
    ]);
    expect(parsed.matter.sections.prayer).toBeUndefined();
  });
});
