# Setting up the relay

This page is for the owner. It sets up the relay Worker (the small server that holds the API keys) on
Cloudflare. It uses placeholders only. Your own values go in on your machine and stay there.

Two rules before you start:

- Never put a key, token or secret in this repository, an issue, a chat or an email. Keys go into
  Cloudflare's secret settings only.
- You deploy. The build session does not log in to Cloudflare and does not deploy.

Cloudflare changes its screens from time to time. Each step below says which page of the current Cloudflare
documentation to check, so you read the current wording rather than an old screen name.

## 1. Account and tools

You need a Cloudflare account and Node.js 22 or newer. The Cloudflare sign-up page and the Node.js download
page are linked from the Workers getting started guide:
https://developers.cloudflare.com/workers/get-started/guide/

In a terminal, from the top folder of this repository, install the packages once:

    npm install

After that, every command below is run from the relay folder:

    cd apps/relay

`npx wrangler` is the Cloudflare command line tool, installed by the step above. Run `npx wrangler login`
once on your own machine. Check the current commands on the Wrangler commands page:
https://developers.cloudflare.com/workers/wrangler/commands/

## 2. Create the two KV namespaces

The relay uses two key-value stores: one for the approved email list, one for the drafting prompts.

    npx wrangler kv namespace create ARZI_KV
    npx wrangler kv namespace create ARZI_PROMPTS

Each command prints an id. Open `apps/relay/wrangler.toml` and replace the two placeholder ids
(`placeholder-arzi-kv-id` and `placeholder-arzi-prompts-id`) with the real ones. Keep that change on your
machine only and do not commit it: the repository keeps placeholders, because the repository is public.

Verify against the KV command reference: https://developers.cloudflare.com/kv/reference/kv-commands/

## 3. Approve an email

Only approved emails may use the relay, and each approval belongs to one Google account. The key is `allow:`
followed by the address in lower case, and the value can be any short word.

Every command below carries `--remote`, because without it the installed Wrangler works on a local copy of the
namespace and the change never reaches the deployed relay.

    npx wrangler kv key put --binding ARZI_KV --remote "allow:advocate@example.com" "approved"

Use each person's own address in place of the placeholder.

The first time that address signs in, the relay writes a second key, `bind:` followed by the same address,
whose value is the account's Google id:

    bind:advocate@example.com  ->  {"sub":"…"}

That is the binding. The relay never writes the `allow:` key itself, only the `bind:` one, which is why
removing an approval cannot be undone by a later sign-in.

An address is allowed when its `allow:` key exists and one of these is true:

- the binding names the same Google account that is signing in, or
- nothing is bound yet, and this sign-in writes the binding.

A different account that signs in with the same address gets the same answer as an address that is not on the
list. This matters because Google can keep saying an address is verified after its owner has changed, so the
address alone is not proof of who is calling. The first sign-in has to happen with the person at the keyboard:
whoever signs in first becomes the bound account.

An `allow:` value may be a JSON record instead of a word, and a `sub` inside it still counts: it is read as the
bound account and wins over the `bind:` key, which is how an approval is provisioned for a known account from
the start.

To see who is approved, and what each approval is bound to:

    npx wrangler kv key list --binding ARZI_KV --prefix "allow:" --remote
    npx wrangler kv key list --binding ARZI_KV --prefix "bind:" --remote

The prompts namespace is read the same way:

    npx wrangler kv key list --binding ARZI_PROMPTS --remote

To remove someone, delete the approval. That is all: the relay never writes it back, so access ends even if a
cached read of the old value is still being served when the deletion lands.

    npx wrangler kv key delete --binding ARZI_KV --remote "allow:advocate@example.com"

The list command then proves the removal, on the deployed namespace:

    npx wrangler kv key list --binding ARZI_KV --prefix "allow:" --remote

To hand an address to another Google account, the order matters. A relay that is still serving the old approval
while the binding is already gone would bind the address to the next account that signs in. So the approval goes
first, and the binding waits until no relay can still see that approval. First, delete the approval, then wait
five minutes:

    npx wrangler kv key delete --binding ARZI_KV --remote "allow:advocate@example.com"

Second, delete the binding:

    npx wrangler kv key delete --binding ARZI_KV --remote "bind:advocate@example.com"

Third, list both prefixes and check that neither key is there:

    npx wrangler kv key list --binding ARZI_KV --prefix "allow:" --remote
    npx wrangler kv key list --binding ARZI_KV --prefix "bind:" --remote

Fourth, approve the address again with the new account's Google id in the record, so that no sign-in can choose
the account:

    npx wrangler kv key put --binding ARZI_KV --remote "allow:advocate@example.com" "{\"sub\":\"<Google account id>\"}"

Never restore a plain approval for an address that has moved: the previous account could sign in first and become
the bound account again. If the new account's Google id is not known, leave the old address without approval and
approve another address of the new person instead.

Deleting only the binding, and leaving a plain approval, lets the next person who signs in become the bound
account. Do that only for the same person, for example after they made a new Google account with the same address,
and while they are signing in.

Verify against the same KV command reference: https://developers.cloudflare.com/kv/reference/kv-commands/

## 4. The Durable Object

The usage counters and the spend ledger live in one Durable Object named `UsageLedgerDO`. Its database is
created by the first deploy. There is nothing to click and nothing to create by hand: the `[[migrations]]`
block in `apps/relay/wrangler.toml` declares it, and Cloudflare applies that block when the Worker is
deployed.

Verify against the Durable Objects page on class exports and migrations:
https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/
That page also describes a newer `exports` field. Both ways work, and this repository uses the
`[[migrations]]` block.

## 5. Secrets

Secrets are the API keys. They are encrypted, and they can never be read back, so keep your own copy
somewhere safe. Use the secret command for each name the relay needs:

    npx wrangler secret put ANTHROPIC_API_KEY
    npx wrangler secret put INDIAN_KANOON_API_TOKEN
    npx wrangler secret put PRICES_JSON

The command asks for the value and hides it as you type. Never put the value on the command line, and never
paste it into this repository.

Stage 1 (sign-in, health and the usage meter) needs none of these. `ANTHROPIC_API_KEY` is needed when
drafting is switched on in stage 2. `INDIAN_KANOON_API_TOKEN` and `PRICES_JSON` are needed when citation
checks are switched on later.

Verify against the Secrets page, which covers both the command and the dashboard:
https://developers.cloudflare.com/workers/configuration/secrets/

## 6. Allowed origins

The site may only call the relay from addresses on the allowed list. `ALLOWED_ORIGINS` in
`apps/relay/wrangler.toml` is a comma-separated list of full origins, scheme included, with no trailing
slash. The file already allows the local development addresses. Add your site address, for example:

    ALLOWED_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173,https://app.example.com"

A request from any other origin gets a 403 and no permission header, so the browser blocks the answer.

Verify how variables are set: https://developers.cloudflare.com/workers/configuration/environment-variables/

## 7. Limits

`LIMITS_JSON` in `apps/relay/wrangler.toml` holds every limit. It must be valid JSON, and all seven fields
must be present. The relay has no built-in defaults: if this value is broken, every route except the health
check answers 500, which is deliberate, so a limit is never silently wrong.

- `draftsPerMonth`: new drafts one account may start each month.
- `summaryReviewPerMonth`: summary and review calls one account may make each month.
- `pagesPerDocument`: longest document, in pages, that one draft may use.
- `followUpsPerDocument`: follow-up edits allowed on one document.
- `followUpWarnRemaining`: when the site starts warning about follow-ups running low.
- `modelSpendCeilingMicroUsd`: the monthly ceiling for all model spend together, in millionths of a US
  dollar, so 20000000 is 20 US dollars.
- `ikSpendCapMicroUsdPerAccount`: the monthly ceiling for Indian Kanoon per account. `0` means no lookups
  at all, which is where it starts. Set it above zero only when the account is ready.

Edit the value by hand and keep the quotes and escaped quotes exactly as they are.

## 8. First deploy

Check the build without publishing anything:

    npm run build

This runs a dry run: it uploads nothing and needs no login. Then publish:

    npx wrangler deploy

The first deploy creates the Worker and the Durable Object database. A Worker that is not published on a
`workers.dev` address (`workers_dev = false` in `apps/relay/wrangler.toml`) needs an address of its own.
Attach one under Custom Domains or Routes for the Worker:

https://developers.cloudflare.com/workers/configuration/routing/custom-domains/

The exact place in the Cloudflare dashboard is described there. Deploy again after adding the address.

## 9. Check the health route

Open this in a browser or run it with `curl`, using your Worker's own address:

    curl https://relay.example.com/v1/health

A healthy relay answers with a 200 status and a small body:

    {"ok":true,"version":"0.1.0"}

`version` is `RELEASE_VERSION` from `apps/relay/wrangler.toml`. The health route needs no sign-in, no ledger
and no limits, so it still answers when the rest of the relay is misconfigured. If it does not answer, check
the deploy output first, then the address, then the Custom Domain record.

## 10. What can go wrong

- **500 on every route, health is fine.** `LIMITS_JSON` is not valid JSON or a field is missing. Compare it
  with the seven fields above.
- **403 `origin_not_allowed`.** The site's address is not in `ALLOWED_ORIGINS`. The origin must match
  exactly, scheme included, with no trailing slash.
- **403 `not_allowed`.** The signed-in address is not on the approved list, or the approval is bound to a
  different Google account. Add the `allow:` key, or hand the address over as shown in step 3.
- **401 `unauthenticated`.** The sign-in token is missing, expired or made for another client id. Check
  `GOOGLE_CLIENT_ID` in `apps/relay/wrangler.toml` against the Google OAuth client.
- **503 `upstream_unavailable`.** The relay could not reach a service it needs, usually Google's sign-in
  keys, the approved-email list or its own ledger. It is not a sign-in problem: nobody is signed out. Try
  again in a minute.
- **429.** A monthly allowance or the spend ceiling is used up. Nothing is charged for a refused call.

## 11. Later changes

After the first deploy, the usual order is: change `ALLOWED_ORIGINS` or `LIMITS_JSON` in
`apps/relay/wrangler.toml`, run `npm run build` to check, then `npx wrangler deploy`. Secrets change on their
own with `npx wrangler secret put`, which publishes a new version immediately.

Keep the real ids and the real origins out of the repository, and keep every secret out of it, always.
