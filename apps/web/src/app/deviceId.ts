// One opaque id per browser and Google account. The key is derived from the
// account key (the session's sub), never from an email address.
import type { GetDeviceId } from '../contract';

const KEY_PREFIX = 'arzi-device-id:';

/**
 * The id stored for this account, or a new one. `storeIsEmpty` forces a new id: a
 * store that was cleared and then restored from a backup must not count again
 * under an id that Drive already knows.
 */
export const getDeviceId: GetDeviceId = (storage, accountKey, randomId, storeIsEmpty) => {
  const key = `${KEY_PREFIX}${accountKey}`;
  const stored = storage.getItem(key);
  if (!storeIsEmpty && typeof stored === 'string' && stored !== '') return stored;

  const created = randomId();
  if (typeof created !== 'string' || created === '') {
    throw new TypeError('getDeviceId needs a non-empty random id');
  }
  storage.setItem(key, created);
  return created;
};
