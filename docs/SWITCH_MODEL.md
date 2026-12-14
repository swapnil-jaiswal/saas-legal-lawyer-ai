# Choosing the model by configuration

The relay normally reads `MODEL_CONFIG_JSON` (see [SETUP_RELAY.md](SETUP_RELAY.md)). A second setting, `MODELS_JSON`,
names the provider and the model for each use instead. When it is present it wins; when it is absent nothing changes
and the old setting works exactly as before. The shapes below are placeholders: keep real model ids, prices and keys
on your own machine, never in a file that goes into this repository.

## 1. Put the new key in

A key is a secret, so set it with the command — from `apps/relay` — and never write it into a file:

    cd apps/relay
    npx wrangler secret put OPENAI_API_KEY
    npx wrangler secret put OPENAI_API_KEY --env production

The second form is for the live relay. `ANTHROPIC_API_KEY` is set the same way. Each key only goes to its own
service: the provider's address is fixed in the code and cannot be changed by configuration.

## 2. Write MODELS_JSON

Add a line to `[vars]` in `apps/relay/wrangler.toml`, in the same style as `MODEL_CONFIG_JSON` (one line, quotes
escaped), with placeholders only:

    MODELS_JSON = "{\"timeoutMs\":120000,\"drafting\":{\"provider\":\"openai\",\"model\":\"model-id-drafting\",\"maxInputTokens\":200000,\"thinking\":true,\"maxOutputTokens\":16000},\"light\":{\"provider\":\"anthropic\",\"model\":\"model-id-light\",\"maxInputTokens\":200000,\"thinking\":false},\"anthropic\":{\"version\":\"placeholder-version\",\"outputMode\":\"json_schema\"}}"

- `provider` is `anthropic` or `openai`; `model` is the model's id; `maxInputTokens` is the largest input one call
  may have. Never set it above the input limit the provider documents for the model.
- `thinking` says whether the model spends part of its output on thinking before answering. It has no default: say
  `true` for a reasoning model and `false` otherwise. It is never guessed from the model's name.
- `maxOutputTokens` is that use's answer limit; leave it out and the prompt record's own limit is used. A use with
  `thinking: true` is refused unless its answer limit is at least 4000 tokens, because thinking comes out of that
  same limit and the reading prompts ask for much less. So set `maxOutputTokens` of at least 4000 on every use and
  task a thinking model serves. The relay refuses such a use; it never raises the limit for you.
- `anthropic` is needed only when a use names anthropic; keep it as in `MODEL_CONFIG_JSON`.
- For one task on its own model, add `"tasks":{"extract":{ ... }}`. A misspelled task name is refused, not ignored.

## 3. Add the model's price

Add one entry per model id to `PRICES_JSON` in the same file, with amounts from the provider's price page:
`inputUsdPerMTok`, `outputUsdPerMTok`, and `cachedInputUsdPerMTok` only if that page states a cached-input price.
Never guess the cached price: without it cached input is charged at the full input price. A model with no entry is
refused (503), so a missing price is never a free call.

## 4. Check it

Deploy (`npx wrangler deploy --env production` from `apps/relay`), then run one extract on a test draft. If a setting
is missing or wrong the answer is 503 `not_configured` and its message names the exact setting to fix — the name
only, never a key or a model id. `npx wrangler tail` shows each request's kind and status, enough to see whether the
call reached the provider.

## 5. Go back

Delete the `MODELS_JSON` line and deploy again. `MODEL_CONFIG_JSON` then works exactly as before. The new key can
stay: an unused key costs nothing and can be removed later in the provider's console.

## Before another company's model is used

The privacy page (`apps/web/public/privacy.html`) names the company that receives the text. Change that sentence and release the site first, then change `MODELS_JSON`.
