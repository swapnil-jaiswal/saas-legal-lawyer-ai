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
7. When the sign-in has ended and can't be renewed, a small bar says so and offers **Sign in again**. The open draft is saved first.

## How it works

The browser leaves for Google's own page with the authorization code flow (PKCE S256 and a random state) and comes back to the site's root address. The site sends the code and the verifier to the relay. The relay swaps them for tokens with the client secret, checks the ID token and the approved list, seals the refresh token and stores it, and answers with the ID token and a short-lived Drive token. Every other relay route goes on taking the ID token as before.

Authorization address: `https://accounts.google.com/o/oauth2/v2/auth` with `client_id`, `redirect_uri` (site origin + `/`), `response_type=code`, `scope`, `state`, `code_challenge`, `code_challenge_method=S256`, `access_type=offline`, and `prompt` only for `select_account`, `consent` and `none`. `login_hint` carries the account id (`sub`) and never the email. `include_granted_scopes` is not sent.

Token address: `https://oauth2.googleapis.com/token`. Revoke address: `https://oauth2.googleapis.com/revoke`.

## Rules

**Relay**

- `/v1/auth/config`: `oneSignIn` is true only when the client secret, a valid grant key and the storage binding are all present. It names nothing that is missing.
- `/v1/auth/code`, `/renew`, `/signout` and `/disconnect` are POST only with a body of at most 8 KB and no unknown fields. An Origin header is required on `/code`, `/renew` and `/signout` and must be on the allowed list. All of this is checked before Google or the storage is called.
- `/code`: the redirect address is the origin + `/`, so a page can't choose another and the site must be at the root of its host. `code` is 1 to 2048 characters; `codeVerifier` is 43 to 128 characters of `A-Z a-z 0-9 - . _ ~`; `drive` is a boolean; `browser` is a random id of 22 to 64 characters of `A-Z a-z 0-9 _ -`. At most 30 calls a minute from one address (`CF-Connecting-IP`), counted in memory only, never stored or logged; more is 429 `rate_limited` if that code exists in `packages/core/src/api.ts`, else 503 `upstream_unavailable`.
- The ID token from Google is verified by the same `deps.verify` as everywhere. No ID token, or one that does not verify, gives no session.
- **The approved list is checked before anything is stored.** An account that is not approved gets 403 `not_allowed`. Its new tokens are withdrawn at Google, its stored grant and its sessions are deleted (best effort, through `waitUntil`) and nothing is returned.
- **The stored grant.** A refresh token that came with the code replaces the stored one, except that a grant with the Drive scope is never replaced by one without it: a sign-in for "this device only" must not stop Drive on the advocate's other computer. A refresh token that is not stored is dropped and NOT withdrawn at Google: withdrawing one ends the permission on every device.
- **The session.** When a usable grant is stored, `/code` makes a renewal key of 32 random bytes, stores its SHA-256 with the advocate's `drive` choice, the browser id and an end 7 days later, and returns the key once. Grant and session are written in one step (`signIn`), and only while the stored grant is still the one that was read: else the route reads again, up to 3 times. So a sign-in for "this device only" can't overwrite a Drive grant that came meanwhile, and no grant stays without a session. When Google sent no refresh token and none is stored that opens: `renewKey: null`, `needsConsent: true`. `needsConsent` is also true, beside a renewal key, when the session chose Drive, Google granted it without sending a refresh token and the stored grant lacks the Drive scope. When the storage failed: `renewKey: null`, `needsConsent: false`. A sign-in never fails because storing failed.
- `drive.state` is `granted` only when the scopes Google returned hold the Drive scope exactly AND this session chose Drive.
- `/renew` takes `sub` and `renewKey` and no ID token. The key's hash must be a stored, unended session of that account, else 401. The grant is opened and refreshed, the new ID token is verified, its `sub` must be the same and the account must still be approved (the list is read again with the email in the new token). Not approved: 403 `not_allowed`, and the grant and the sessions are deleted and withdrawn. No grant, one that does not open, or Google's `refused`: exactly the grant that was tried is removed (by id), the session is removed and the answer is 401. Google or the storage being down is 503 and removes nothing. No ID token in Google's answer is 503. The session is looked up again as the very last step before the answer, after the approved list: one that was signed out meanwhile gets 401 and no token. Renewing does not move the end of the session. A rotated refresh token is stored only while the stored grant still has the id that was tried; when storing it fails the answer is still 200.
- `/signout` removes that session and every other one of the same browser: each tab and each reload made one. When the account has no other session left that has not ended, the stored grant is deleted in the same step, so nothing of Google's is kept for an advocate who has signed out everywhere; the next sign-in asks for consent once. A key that names no session changes nothing. It withdraws nothing at Google. 200 whether or not the session was there; 503 when the storage is down.
- The daily clean-up is scheduled before a sign-in is written. When it can't be scheduled nothing is stored (`renewKey: null`).
- Once a day the storage drops ended sessions and deletes the grant of every account that has no session left, so a key never stays longer than about 8 days after the last sign-in.
- `/disconnect`: needs a signed-in account (`deps.authorize`). The stored refresh token is withdrawn at Google; when none is stored or it does not open, the `driveToken` in the body is withdrawn instead. Google confirmed: the stored value is deleted whether or not it opened, every session of the account is removed and the answer is `disconnected: true`, also when the storage fails after Google confirmed. "This token no longer exists" confirms it only for the stored refresh token: for the `driveToken` it just means that token has ended, and the answer is `disconnected: false`. Google could not be reached: 503 and nothing is deleted. Nothing to withdraw with: the stored value is deleted and the answer is `disconnected: false`.
- Statuses: a code that Google refuses, a token that does not verify and an unknown session are 401 `unauthenticated`; not approved is 403 `not_allowed`; an origin that is not allowed is 403 `origin_not_allowed`; Google, its keys, the approved list or the storage being down is 503 `upstream_unavailable`; missing settings are 503 `not_configured`.
- Answers carry `Cache-Control: no-store` like every relay answer. A code, a verifier, a token, a renewal key, an email or Google's own error text is never logged and never appears in an error answer.
- At rest the refresh token is sealed with AES-256-GCM, a fresh 12-byte IV for each seal, and the account id and version as additional data, so one account's seal can't be opened as another's.
- A stored grant that does not open (the key was changed) counts as nothing stored: the next visible sign-in asks for consent.

**Site**

- ID tokens, Drive tokens, the renewal key and the code live in memory only. `sessionStorage` holds the state and the verifier of one request for at most 10 minutes and they are removed on return. When that storage refuses, the page is not left and the notice is `storage_blocked`. `localStorage` holds only what `contractAuth.ts` names; its failure never blocks a sign-in.
- On every kind of return the address is cleaned before anything else runs of exactly: `code`, `state`, `scope`, `error`, `error_description`, `error_subtype`, `error_uri`, `iss`, `authuser`, `hd`, `prompt`, `session_state`. Other parameters and the hash are kept. A load counts as a return only when it has `state`, or `code` together with one of `scope`, `iss`, `authuser`. An `iss` that is present and is not `https://accounts.google.com` is a `mismatch`.
- A silent try is `quiet` for `interaction_required`, `login_required`, `consent_required` and `account_selection_required`. Every other error is `refused`.
- A return whose state does not match, is too old or was never started here is a `mismatch`: no call to the relay.
- **Order of `init`:** finish the return first. A code goes to the relay. If this load is no return, and the relay offers one sign-in, the browser is online and `arzi.signin` names an account, try one silent redirect. A silent try that comes back `quiet` is not repeated on that load and shows no error. Never more than one redirect by itself per load, except that `needsConsent` starts one `consent` redirect, and never after a `consent` request, so there is no loop. While a redirect by itself is leaving the page, `init` stays pending.
- The silent try asks for Drive only when `arzi.signin` has `drive: true`, which is written from what Google granted, so it never asks for a permission Google can't give without a screen.
- The relay not answering `/config` means mode `button` is **not** chosen: `init` rejects, the notice is `unavailable` and the screen offers Try again, which runs `init` again. The app also runs it again when the connection returns. Only a clear `oneSignIn: false` chooses the older button. A captured return is kept for that next try, a code for at most 10 minutes.
- A relay that has lost one sign-in (404, or 503 `not_configured` on `/renew`) makes `needsSignIn()` true, and Sign in again then loads the page again, which brings the older button.
- Every sign-out also writes a new random mark to `arzi.signout`, which no sign-in ever changes. A request keeps the mark it left with, and a return whose mark is not the present one is dropped, its own new session signed out at the relay. So a sign-out in one tab also ends a sign-in that is on its way in another, even when somebody has signed in since.
- When the exchange of the code fails for the moment, the screen offers Try again or Continue with Google, and the next try asks `/config` again and starts a new request at Google. A code is never sent twice. `changed` asks `/config` again, so a relay that has lost the feature brings the older button.
- After every local change the drafts are sent to Drive by themselves, 20 seconds after the last change and at the latest 2 minutes after the first, and when the connection returns. Until then the line says that the newest change is on this device only. "Saved to Drive" is shown only when nothing is waiting; a draft that a run had to skip is still waiting. A first connection that fails for the moment is tried again when the connection returns and after 1, 2 and then every 5 minutes; a different Google account is not.
- A browser that refuses storage still gets the sign-in screen and cleans the address.
- A page that comes back from the browser's back/forward store loads again.
- `not_allowed` removes `arzi.signin`, so a later load does not go to Google by itself.
- Renewal runs 5 minutes before the ID token ends, and on wake when less than 5 minutes are left **or the token has already ended** (a laptop that slept). One at a time. `unavailable` is tried again after 30 seconds, then 60, then every 2 minutes, also after the token has ended, until the renewal key's 7 days are over. `refused`, `not_allowed`, no renewal key at the token's end and the end of the 7 days make `needsSignIn()` true. It never shows a pop-up, never redirects and never signs the advocate out by itself.
- In mode `redirect`, `current()` goes on answering the session after its token has ended, so the open draft stays on the screen; the relay refuses a dead token by itself.
- An answer of `/renew` whose ID token names another `sub` is dropped whole, its Drive token included, and counts as `refused`.
- `driveTokens().getAccessToken()` gives the token in hand until a minute before its end, then renews through the relay; calls that arrive together share one renewal. After sign-out it rejects and an answer still on its way is dropped.
- Sign out clears memory, tells `/signout` (best effort) and writes `{"choose":true}`, so the next press of the main button shows Google's account list: on a shared computer the next person must not walk in as the last one. Other tabs of the same browser see that value, or another account in it, at once or on their next wake or renewal, and sign themselves out too. It doesn't withdraw the permission at Google.
- Disconnect withdraws the whole permission of Arzi at Google, sign-in included, on every device; other devices ask to sign in again within the hour. This session stays until its token ends. On `false` the page says how to remove Arzi in the Google account; a call that failed rejects and the page offers Try again.
- Drive starts by itself only after the relay has approved the account and only when `driveGranted()` is true.
- An open draft is never lost to a redirect: the app only leaves the page by itself on the first load. Connect Google Drive and Sign in again first write the open draft (the workspace's own `flush`) and stay on the page when that fails.

Known limits: a reload without a connection can't sign in, as before. Changing `GRANT_KEY` asks every advocate for consent once. Every load, reload and Back makes a session. More than 20 of one account, or 10 of one browser, end the oldest. A relay rolled back to a version without this feature cleans nothing up until it returns. When another tab signs out while this browser refuses to store a draft, the last words typed here are lost. A browser without storage counts each load as a browser of its own. A dead Drive grant is kept over the fresh token of a "this device only" sign-in until its first renewal fails; that browser then signs in once more. A stored grant stays sealed at the relay until the last sign-out, Disconnect, removal from the approved list, a refused renewal or about 8 days after the last sign-in. A last sign-out at the same moment as a sign-in on another device can delete the new grant: that device asks to sign in again within the hour. The 30 calls a minute are counted in each running copy of the relay, so they are a brake and not an exact limit.

## The public pages

`/about` and `/privacy` are plain files in `apps/web/public`. Google's consent screen names them, so their addresses stay. The contact address for data requests is not in the repository: the build reads it from `ARZI_CONTACT_EMAIL`, and without it the page says to ask the person who gave access.

## Setting it up

The relay needs two secrets, `GOOGLE_CLIENT_SECRET` and `GRANT_KEY` (base64 of 32 random bytes). The Google client needs the site's root address, with its final slash, as an authorised redirect URI. While the Google app is in "Testing", Google ends refresh tokens after 7 days; "In production" ends that.

Without the secrets the site works as before with the older button.
