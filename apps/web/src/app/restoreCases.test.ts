// C2d-2: the cases of a backup are merged, never written over a newer register.
import { describe, expect, it } from 'vitest';
import { caseRecordOf, entryOf, versionOf } from '@arzi/core/caseFixtures';
import { openCaseStore } from '../storage/caseStore';
import { restoreCases } from './restoreCases';

const holding = (id: string) => caseRecordOf({ entries: [entryOf(id, versionOf(`${id}-v`))] });
let count = 0;
const fresh = () => openCaseStore(`invented-restore-${Date.now()}-${count++}`);

describe('restoreCases', () => {
  it('merges into the register on this device and counts', async () => {
    const store = await fresh();
    await store.update('d1', () => holding('e2'));
    expect(await restoreCases([holding('e1'), 'broken'], store, () => true)).toEqual({ restored: 1, deleted: 0, failed: 1 });
    expect((await store.get('d1'))?.entries.map((one) => one.id)).toEqual(['e1', 'e2']);
  });
  it('writes nothing once another account is open', async () => {
    const store = await fresh();
    expect(await restoreCases([holding('e1')], store, () => false)).toEqual({ restored: 0, deleted: 0, failed: 1 });
    expect(await store.all()).toEqual([]);
  });
});
