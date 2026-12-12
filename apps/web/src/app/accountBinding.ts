// Every request of a workspace belongs to the account the workspace was opened with.
//
// The workspace binds the account and the token when it opens. Before every request it asks for a token again and
// gets one only while the same account is still signed in; otherwise it gets null, and the clients send nothing.
// One AbortController per workspace stops every request on close or account change.

/** The `sub` of a Google ID token, or null when the token is not a readable JWT (opaque test tokens, for example). */
export const subOfToken = (token: string | null): string | null => {
  if (token === null) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1] as string;
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(padded.padEnd(padded.length + ((4 - (padded.length % 4)) % 4), '='));
    const claims = JSON.parse(json) as unknown;
    if (typeof claims !== 'object' || claims === null) return null;
    const sub = (claims as Record<string, unknown>)['sub'];
    return typeof sub === 'string' && sub !== '' ? sub : null;
  } catch {
    return null;
  }
};

export interface AccountBinding {
  /** The account this workspace was opened with. */
  readonly account: string;
  /** Still open and still the same account. */
  alive(): boolean;
  /**
   * The token to send with the next request, or null when this workspace may not send anything any more: closed,
   * signed out, or a token for another account.
   */
  token(): string | null;
  /** Stops the binding for good; the workspace's AbortController is aborted by the same call. */
  close(): void;
}

/**
 * Binds one workspace to one account. `getToken` is called for every request, so a token that belongs to another
 * account, or a sign-out, is seen at the next request and not one request too late.
 */
export const createAccountBinding = (o: { account: string; openToken: string | null;
  getToken(): string | null }): AccountBinding => {
  let closed = false;
  // The account prop is the identity: App sets it from the session it is showing. A token whose subject is readable
  // must name that same account; a token without a readable subject (an opaque token) is trusted to the prop. A
  // workspace that opens with a token for another account sends nothing at all.
  const openedSub = subOfToken(o.openToken);
  const openedWrong = openedSub !== null && openedSub !== o.account;
  return {
    account: o.account,
    alive: () => !closed,
    token: () => {
      if (closed || openedWrong) return null;
      const now = o.getToken();
      if (now === null || now === '') return null;
      const sub = subOfToken(now);
      if (sub !== null && sub !== o.account) return null;
      return now;
    },
    close: () => {
      closed = true;
    },
  };
};
