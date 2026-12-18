# Dictation

Dictation turns speech into text for an advocate's draft. The advocate presses "Dictate", speaks, and reads the
text in a preview box before it is put into the draft. It is built but not released: it is shown only when the
office has switched dictation on. A Dictate button sits with the text boxes that take it: in the action row for the
section instruction, the paragraph editor, each fact, each chronology event and each question answer; under the box
for the bare facts, each interview answer, the interim relief, and the diary's order note and to-do. This page says
what it does, the rules it keeps, and where it stops.

## What it does

- The browser records the speech in pieces and sends each piece to the relay at `/v1/dictate`. The relay checks
  the piece, counts its seconds against the day's allowance, sends it to the speech service and returns the text.
- The text appears in an editable preview. Only "Insert" puts it into the draft; "Discard" throws it away.
- One language choice sits in the workspace header, above the draft: "English", "Hindi (beta)" or "Mixed". The
  choice starts with the language of the draft and is remembered on the device.

## The rules

### Pieces

- A piece is one complete sound file, not a raw stream. The recorder asks the browser for WebM with Opus, MP4 or
  Ogg with Opus, and records at 32 kbit per second.
- The recorder closes a piece after 30 seconds at most. It also closes a piece at a pause once the piece is at
  least 15 seconds old.
- The relay accepts the four required fields `audio`, `mime`, `language` and `durationMs`, plus the optional
  `pieceId` and `words`, and only a container the
  recorder really produces. It measures the sound length from the bytes themselves; a piece longer than
  `maxChunkMs` (shipped as 35 seconds) or larger than the body cap is refused with a fixed answer before the
  speech call and before any seconds are claimed.
- A piece shorter than 500 milliseconds is not sent.

### Pauses

- The recorder watches the sound level every 100 milliseconds. Once a piece is at least 15 seconds old, a drop
  below the silence threshold closes that piece and starts the next on the same microphone stream before the old
  one stops, so no sound is lost at a cut.
- A piece with no sound above the silence threshold is dropped, not sent.
- Pieces are sent one at a time, in order. Their text is joined in the same order. A failed piece keeps the rest
  of the text and offers "Try again" or "Leave it out"; its seconds still count.

### Limits

- Two daily limits sit in `LIMITS_JSON`: `dictationSecondsPerDayPerAccount` (shipped as 1800 seconds, 30 minutes)
  and `dictationSecondsPerDayTotal` over all accounts (shipped as 12000 seconds, 200 minutes). Either one reached
  pauses dictation for the rest of the day.
- Each piece claims the larger of the length the browser states (capped at `maxChunkMs`) and the length measured
  from the sound bytes, rounded up to whole seconds. The claim is taken before the speech call.
- The seconds stay counted when a call succeeds, and also when it fails or times out after it started. They are
  given back only when the call was never made or the speech service refused before working. An unsettled claim
  that was never dispatched is given back after two minutes when the ledger next looks; a claim that was
  dispatched stays counted, however long the call runs.
- A day is a UTC day: the count starts again at midnight UTC, half past five in the morning in India. Keys of days
  older than three days are removed by the ledger's daily alarm.
- When the allowance is used up the relay answers `429 dictation_paused` and the screen says "Your time for
  dictation today is used up. Come back tomorrow." Beside the Dictate button, before and while recording, the screen shows the minutes left today, and
  recording stops by itself when they reach zero.

### Preview before insert

- The first press of "Dictate" opens a notice before the microphone is asked for: "Your speech is sent in short
  parts through Arzi's server to Cloudflare's speech service to be turned into text. Arzi does not store the
  sound. Names you speak are not masked in the sound. Personal words you save for dictation are kept in this
  browser for this account and sent with each dictated piece to help the speech service in English and Hindi.
  Arzi's server counts the seconds used each day. Cloudflare handles the sound under its own terms for that
  service. Please check the text." The choice is remembered on the device.
- Text arrives in the preview as pieces come back. What the advocate has already edited is kept when a later
  piece arrives. Nothing is inserted by itself: "Insert" puts the edited text into the draft, and "Discard"
  clears it.
- The preview carries the reminder "Check numbers, dates, sections and names."

### Nothing stored or logged

- The sound stays in the browser's memory until it is sent or dropped, and its buffers are cleared on success or
  discard. It is never saved.
- The relay does not log or echo the sound, the text or the speech service's answer. Its error answers are fixed
  words.
- No sound and no dictated text is stored on the server. The usage ledger keeps only the counting record: the
  seconds used per UTC day for the account and in total, and a temporary claim record for each call (the account
  number, the day, the seconds and the time), removed with its day after three days.

## Known limits

- Hindi is marked beta: the choice reads "Hindi (beta)", and the Hindi words of the interface wait for a check by
  a native speaker. Mixed speech is sent to the speech model as Hindi with a hint list that holds both scripts, so
  English words may come back in Devanagari letters. In the Hindi hint list, the words for rejoinder
  (पुनर्निवेदन) and counter affidavit (प्रतिपत्र) also wait for a native speaker's check.
- Claim records are kept per call: in the shared Durable Object, a claim loads only the open index of outstanding
  claims, not each claim record, and writes both counters, the claim and the index in one step, all in the same
  queue as the monthly counters.
