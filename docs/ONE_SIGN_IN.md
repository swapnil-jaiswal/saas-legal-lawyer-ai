# One sign-in

One Google button signs the advocate in and, unless they choose otherwise, turns on saving to their own Google Drive.
Before this, Arzi asked Google twice: once for who they are and once for Drive.

## What the advocate sees

1. **Continue with Google.** Under it: "Arzi can see and save only its own files in your Google Drive."
2. A quieter second button: **Save on this device only**. It asks Google for the sign-in and nothing else.
3. Google shows one consent the first time. Later visits need no consent.
4. After sign-in, Drive saving starts by itself. A small line says "Saved to Drive", "Saving to Drive", "Offline, will sync", "Saved on this device only" with a Connect button, or "Could not save to Drive" with Try again. Nothing pops up.
5. Reloading the page signs the same person in again without a screen, when Google allows it.
6. Settings holds **Disconnect Google Drive**. It withdraws the permission on every device. Sign out does not: it only ends this browser's session.

## How it works

The browser leaves for Google's own page with the authorization code flow (PKCE S256 and a random state) and comes back to the site's root address. The site sends the code and the verifier to the relay. The relay swaps them for tokens with the client secret, checks the ID token and the approved list, seals the refresh token and stores it, and answers with the ID token and a short-lived Drive token. Every other relay route goes on taking the ID token as before.

Authorization address: `https://accounts.google.com/o/oauth2/v2/auth` with `client_id`, `redirect_uri` (site origin + `/`), `response_type=code`, `scope`, `state`, `code_challenge`, `code_challenge_method=S256`, `access_type=offline`, and `prompt` only for `select_account`, `consent` and `none`. `login_hint` carries the account id (`sub`) and never the email. `include_granted_scopes` is not sent.

Token address: `https://oauth2.googleapis.com/token`. Revoke address: `https://oauth2.googleapis.com/revoke`.

## Rules

**Relay**

- `/v1/auth/config`: `oneSignIn` is true only when the client secret, a valid grant key and the storage binding are all present. It names nothing that is missing.
- `/v1/auth/code`: POST only. An Origin header is required and must be on the allowed list. The redirect address is that origin + `/`, so a page can't choose another. `code` is 1 to 2048 characters; `codeVerifier` is 43 to 128 characters of `A-Z a-z 0-9 - . _ ~`; unknown fields are refused. All of this is checked before Google is called.
- The ID token from Google is verified by the same `deps.verify` as everywhere. No ID token, or one that does not verify, gives no session.
- **The approved list is checked before anything is stored.** An account that is not approved gets 403 `not_allowed`, its new tokens are withdrawn at Google (best effort, through `waitUntil`) and nothing is stored or returned.
- A refresh token that came with the code replaces the stored one. When none came, the stored one is kept if it opens and `needsConsent` is false; otherwise `needsConsent` is true. A sign-in never fails because storing failed: it answers with `needsConsent: true`.
- `drive.state` is `granted` only when the scopes Google returned hold the Drive scope exactly.
- `/v1/auth/renew`: needs a valid, unexpired ID token of an approved account, like every route (`deps.authorize`). The refresh token of that same account is used. A new ID token is verified and its `sub` must equal the caller's; otherwise 401 and nothing is returned. Google's `refused` removes exactly the grant that was tried (by id) and answers 200 with `idToken: null`, drive `off` and `needsConsent: true`. Google being down is 503 and removes nothing. A rotated refresh token is stored.
- `/v1/auth/disconnect`: needs a signed-in account. Withdraw at Google, then delete the stored grant. When Google could not be reached, 503 and the grant stays, so the advocate can try again. Nothing stored: 200.
- Answers carry `Cache-Control: no-store` like every relay answer. A code, a verifier, a token, a key, an email or Google's own error text is never logged and never appears in an error answer.
- At rest the refresh token is sealed with AES-256-GCM, a fresh 12-byte IV for each seal, and the account id and version as additional data, so one account's seal can't be opened as another's.
- A stored grant that does not open (the key was changed) counts as nothing stored.

**Site**

- ID tokens, Drive tokens and the code live in memory only. `sessionStorage` holds the state and the verifier of one request for at most 10 minutes and they are removed on return. `localStorage` holds `{sub, drive}` and nothing else.
- The address is cleaned of `code`, `state`, `scope`, `error` and the like before anything else runs, on every kind of return. Other parameters and the hash are kept.
- A return whose state does not match, is too old or was never started here is a `mismatch`: no call to the relay.
- **Order of `init`:** finish the return first. A code goes to the relay. If this load is no return, and the relay offers one sign-in, the browser is online and `arzi.signin` is present, try one silent redirect. A silent try that comes back `quiet` is not repeated on that load and shows no error. Never more than one redirect by itself per load, except that `needsConsent` after a `normal` or `silent` request starts one `consent` redirect, and never after a `consent` request, so there is no loop.
- The relay not answering `/config` means mode `button` is **not** chosen: the screen says the service can't be reached and offers Try again. Only a clear `oneSignIn: false` chooses the older button.
- Renewal runs 5 minutes before the ID token ends, and on wake when less than 5 minutes are left. One at a time. A failed renewal is tried again after 30 seconds, then 60, then every 2 minutes until the token ends. It never shows a pop-up, never redirects and never signs the advocate out by itself.
- A renewed token of another account (`sub`) is dropped.
- `driveTokens().getAccessToken()` gives the token in hand until a minute before its end, then renews through the relay; calls that arrive together share one renewal. After sign-out it rejects and an answer still on its way is dropped.
- Sign out clears memory and `arzi.signin`. It doesn't withdraw the permission at Google.
- Drive starts by itself only after the relay has approved the account and only when `driveGranted()` is true.
- An open draft is never lost to a redirect: the app only leaves the page by itself on the first load. Connect Google Drive, pressed later, saves the open draft first and stays on the page when saving fails.

## Setting it up

The relay needs two secrets, `GOOGLE_CLIENT_SECRET` and `GRANT_KEY` (base64 of 32 random bytes). The Google client needs the site's root address, with its final slash, as an authorised redirect URI. While the Google app is in "Testing", Google ends refresh tokens after 7 days; "In production" ends that.

Without the secrets the site works as before with the older button.
