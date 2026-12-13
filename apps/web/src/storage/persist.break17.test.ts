import { describe, expect, it } from 'vitest';
import { requestPersistentStorage } from './persist';

const nav = (storage: unknown) => ({ storage }) as unknown as Pick<Navigator, 'storage'>;

describe('requestPersistentStorage in a browser that will not answer', () => {
  it('a persist() that throws gives unknown, not denied', async () => {
    // Input: a browser whose storage.persist() rejects, as a private window or a restricted profile can do.
    // Result today: 'unknown'. Expected: 'unknown' - a browser that refused is a different answer from one
    //   that could not be asked, and only 'unknown' and 'denied' keep the request button on screen
    //   (BackupPanel.tsx:88). No present test covers the throwing case.
    await expect(
      requestPersistentStorage(
        nav({
          persist: async () => {
            throw new DOMException('Not allowed.', 'SecurityError');
          },
        }),
      ),
    ).resolves.toBe('unknown');
  });
});
