# savings-page-l1 — expected saving per petition of two cache changes (read-only note)

Base 8bb921a8. Point is OPEN: no `cache_control` anywhere in the base (`git log --all -S cache_control` empty),
no `origin/l1/*` branch carrying a cache/saving/price change, and no report existed at this path. No repo file
was changed; nothing committed or pushed. No wording of any prompt or legal text changes; old drafts stay as
before.

## What is being saved

1. **Review reference block first + cache mark** (`apps/relay/src/routes/reading.ts:240-242` order only):
   the second-paper block (21,414 chars in the measured 8-page reference, including its heading and `Page N:`
   labels; cap `READING_REFERENCE_MAX_CHARS = 60,000` at `packages/core/src/reading/contract.ts:68`) is moved
   ahead of the paper's pages and marked as a cached prefix. With the same `reading.review` system record and
   schema, every review part after the first reads it from cache.
   Chars saved: `21,414` (2 parts), `21,414 x (parts-1) = 149,898` (8 parts). At the contract cap:
   `60,000` (2 parts) to `60,000 x 7 = 420,000` (8 parts).

2. **`system.common` as its own cached block**: split the joined system text into `system.common` and the task
   record, put the cache breakpoint after `system.common`, and read cached-token billing
   (`apps/relay/src/upstream/anthropic.ts:28-35` `readUsage`; `packages/core/src/prices.ts:86-99`). `system.common`
   is byte-identical in all 17 requests of the measured petition, so 16 copies become cached input; identical task
   records add one copy of `reading.summary` and one of `reading.review` (more for more review parts). In the
   configured `json_schema` mode (`wrangler.toml:103`) the schema sits in `output_config`, not in the cached prefix;
   in `forced_tool` mode the repeated schema (7,150 chars measured) would join the prefix.
   Chars saved per petition: `16*C + S + R` for 17 requests and a 2-part review; with an 8-part review there are
   23 requests: `22*C + S + 7*R` (C = len(system.common), S/R = len of the repeated summary/review task records).

## Prices and models — what the repository actually has

The repository deliberately ships **no numeric model prices**: `PRICES_JSON` in `apps/relay/wrangler.toml:53,104`
has an empty `models` map, and `packages/core/src/types.ts:92,112` says price values live only in relay config,
never in the repo. `prices.ts` is the parser/cost calculator, not a price table. The only populated price table in
the repo is `scripts/testbench/wrangler.toml:29`: `bench-drafting-1` input $3 / output $15 per Mtok and
`bench-light-1` input $1 / output $5; it sets no `cachedInputUsdPerMTok` (with none, `prices.ts:93` charges every
input token at full price, i.e. **$0 saving**). The documented model names are `claude-opus-5-5` for drafting and
`claude-sonnet-5-5` for light tasks (`docs/BUILD_PLAN.md:46`, `apps/relay/src/config.test.ts:9`); the reading
route's prompt records carry their own tier (placeholders in the reading tests use `drafting`), so the worked
figures below assume reading/review run on the drafting tier.

**Assumptions for the dollar column** (all stated so L1 can rescale to the owner's real `PRICES_JSON`):
about **4 characters per token** (given); drafting input price **$3.00/Mtok**; cached-input price **$0.30/Mtok**
(10% of input, the usual Anthropic cache-read ratio — change it to the configured `cachedInputUsdPerMTok`);
`system.common` length **C = 6,000 chars** and each repeated task record **S = R = 2,000 chars** (these texts
live only in the private KV; `reading/contract.ts:22-25` bounds three reading records together at 40,000 bytes,
so the exact lengths cannot be read from the repo). Saving = `chars / 4 x (input - cached) / 1,000,000` USD.
At the measured `prices.ts:86-99` model, the cached part is billed at `cachedInputUsdPerMTok` and the rest at full
input; here delta = $2.70/Mtok.

## Expected saving per petition (USD)

| case | change 1: chars / tokens / USD | change 2: chars / tokens / USD | total USD |
|---|---|---|---|
| 2-part review (2 calls) | 21,414 / 5,354 / $0.0145 | 8,000 / 2,000 / $0.0054 | **$0.0199** |
| 8-part review (8 calls) | 149,898 / 37,475 / $0.1012 | 56,000 / 14,000 / $0.0378 | **$0.1390** |
| whole writ petition (17 calls, 2-part review) | 21,414 / 5,354 / $0.0145 | 100,000 / 25,000 / $0.0675 | **$0.0820** |
| whole petition, 8-part review (23 calls) | 149,898 / 37,475 / $0.1012 | 148,000 / 37,000 / $0.0999 | **$0.2011** |

Sensitivity: each $1/Mtok of `(input - cached)` is worth `chars/4/1e6` USD: $0.00535 per 2-part reference saving,
$0.03747 per 8-part reference saving. At delta $13.50/Mtok (e.g. $15 input, $1.50 cached) multiply the table by
5: $0.099 / $0.695 / $0.410 / $1.005. Each extra 1,000 chars of `system.common` across the 17-request petition adds
16,000 cached chars = 4,000 tokens = $0.0108 at $2.70/Mtok. With the reference at its 60,000-char cap, change 1
alone saves $0.0405 (2 parts) or $0.2835 (8 parts) at this price.

## Risks

- **No cache hit without explicit marking and supported minimum.** Anthropic caches only an explicitly marked
  prefix (tools, then system, then messages) and has a minimum cacheable length (usually 1,024 tokens): the
  21,414-char reference is ~5,354 tokens and clears it; `system.common` must exceed ~4,096 chars at 4 chars/token,
  or change 2 writes no cache and saves nothing. OpenAI caches the longest shared prefix automatically (>=1,024
  tokens) but reports `cached_tokens` only when it hits.
- **Cache misses / timing.** Provider cache TTL is short (about 5 minutes). Review parts and draft/revise requests
  must arrive inside the TTL; a retry, a pause, a changed prompt-record version, a changed language record, or a
  changed reference invalidates the hit and charges full input again. The first call in each prefix writes the
  cache; providers often price a cache write above plain input (commonly 1.25x), and `prices.ts` has no
  cache-write price field, so the write premium is not in the table above (roughly $0.004 on the 21,414-char
  reference write at $3 input, reducing the 2-part change-1 figure to about $0.010 if the adapter bills it).
- **Billing must read the cache fields.** `anthropic.ts:28-35` reads only `input_tokens` and `output_tokens`;
  Anthropic also reports `cache_creation_input_tokens` and `cache_read_input_tokens` (and cached input is omitted
  from `input_tokens`). Until `readUsage` maps cached reads to `cachedInputTokens` (and handles creation tokens)
  and `PRICES_JSON` carries `cachedInputUsdPerMTok`, the ledger either undercounts input or settles it at the full
  input price (`prices.ts:93`), so the cash saving is zero or the counter is wrong.
- **Ordering / semantics.** Moving the second paper ahead of the paper (`reading.ts:240-242`) sends the same
  words in a different order: the model reads the reference before the principal paper, and a review point may
  name either. Check that review output quality and citation checking (`quoteIsOnPage` on the original reference)
  stay the same; part 1 has no hit, only later parts do. Two separate breakpoints are needed (after
  `system.common`, after the reference block); the provider allows at most 4 per request. With no reference, or
  a one-part review, change 1 saves nothing.
- **Cross-task prefixes.** `system.common` caching helps all 17 requests, but the task record after it differs
  per request; only repeated task types (`reading.summary` parts, `reading.review` parts, repeated `revise`,
  repeated `support_check`) get the extra task-record hit. `json_schema` mode does not cache the output schema
  (only `forced_tool` would), and the `matter`/user prefix in draft/revise still diverges inside `system` by
  section, so the repeated matter block is not a cache hit without a wording/data change.
