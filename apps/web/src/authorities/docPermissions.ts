// The Indian Kanoon permissions belong to the fetched document: a missing permission is a no.
// The text may be kept in the session cache only when the service allows it, sent to the model only
// when it allows that. The permissions travel with the cached document, in the cache's own `meta`
// field (an envelope), so a second run in the same session does not lose them.
export interface DocPermissions {
  allowModelTransfer: boolean;
  allowSessionCache: boolean;
}

/** Missing or unreadable permissions mean no. */
export const NO_PERMISSIONS: DocPermissions = { allowModelTransfer: false, allowSessionCache: false };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const permissionsOf = (raw: unknown): DocPermissions => {
  if (!isRecord(raw)) return NO_PERMISSIONS;
  return {
    allowModelTransfer: raw.allowModelTransfer === true,
    allowSessionCache: raw.allowSessionCache === true,
  };
};

/** What the judgment cache holds in `meta`: the document's own meta and the permissions it came with. */
export interface CachedDocMeta {
  meta: unknown;
  permissions: DocPermissions;
}

export const envelope = (meta: unknown, permissions: DocPermissions): CachedDocMeta => ({ meta, permissions });

/** A stored meta without an envelope carries no permissions, so it is read as no. */
export const readEnvelope = (stored: unknown): CachedDocMeta =>
  isRecord(stored) && Object.hasOwn(stored, 'permissions')
    ? { meta: stored.meta, permissions: permissionsOf(stored.permissions) }
    : { meta: stored, permissions: NO_PERMISSIONS };
