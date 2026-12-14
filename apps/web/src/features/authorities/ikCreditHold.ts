/**
 * Whether a stored draft already holds Indian Kanoon data: an authority the advocate added from a search or from a
 * pasted link, with the document id the service gave it. Their terms ask for a credit only where their data is used, so
 * this is the second way a screen may know the service is in use, beside the relay's own answer. A damaged or empty
 * body holds nothing and never blocks a screen; nothing here throws.
 */
export const holdsIkData = (body: Record<string, unknown> | undefined): boolean => {
  const list = body === undefined ? undefined : body['authorities'];
  if (!Array.isArray(list)) return false;
  return list.some((entry) => {
    if (typeof entry !== 'object' || entry === null) return false;
    const authority = (entry as { authority?: unknown }).authority;
    if (typeof authority !== 'object' || authority === null) return false;
    const docId = (authority as { ikDocId?: unknown }).ikDocId;
    return typeof docId === 'string' && docId.trim() !== '';
  });
};

/** Whether any draft of this device holds it. A store read that fails counts as none. */
export const anyDraftHoldsIkData = (bodies: readonly (Record<string, unknown> | undefined)[]): boolean =>
  bodies.some((body) => holdsIkData(body));
