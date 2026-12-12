import { describe, expect, it } from 'vitest';
import { requestPersistentStorage } from './persist';

const nav = (storage: unknown) => ({ storage }) as unknown as Pick<Navigator, 'storage'>;

describe('requestPersistentStorage', () => {
  it('returns granted when persist() resolves true', async () => {
    await expect(requestPersistentStorage(nav({ persist: async () => true }))).resolves.toBe('granted');
  });

  it('returns denied when persist() resolves false', async () => {
    await expect(requestPersistentStorage(nav({ persist: async () => false }))).resolves.toBe('denied');
  });

  it('returns unsupported when storage.persist is missing', async () => {
    await expect(requestPersistentStorage(nav({}))).resolves.toBe('unsupported');
  });
});
