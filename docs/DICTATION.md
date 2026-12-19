# Dictation

Dictation turns speech into text for an advocate's draft. There is one "Dictate" button for the whole draft, in the
draft header at the top, and one review bar that appears at the foot of the screen while dictating and while the
text waits to be checked. No box carries its own Dictate strip. It is built but not released: it is shown only
when the office has switched dictation on. This page says what it does, the rules it keeps, and where it stops.

## The single button and the review bar

- **One button in the draft header.** The header holds "Dictate", a line that says where the words will go, the
  minutes left today and the shortcut Ctrl+Shift+Y (Cmd+Shift+Y on a Mac). Before any box is chosen the line reads
  "Click where you want the words to go." The advocate clicks the box they want to speak into; the line then names
  it, for example "Dictate into Bare facts". If that box is on another stage or is closed, the line becomes a
  "Show <label>" button that opens the stage and brings the box into view. While the microphone is on the button
  reads "Stop".
- **One review bar at the foot of the screen.** It appears when the microphone starts and stays while the sound is
  being written, while the text waits to be checked, and if dictation pauses or fails. It shows the sound bars, the
  listening word, the timer, the language choice, the editable text, any missing part and the two actions: "Insert
  into <label>" and "Discard". On a phone the bar sits above the keyboard and takes the place of the bottom
  navigation while it is open.
- **Insert puts the words in the box that was focused when dictating started.** That box is fixed from "Dictate"
  until "Insert" or "Discard", so clicking somewhere else meanwhile does not move the words. After Insert the focus
  goes back to the box and "Undo insert" in the header takes the insert back while the box still holds exactly the
  inserted text.
- **Nothing is lost when the screen changes.** The box being dictated into can scroll away, fold, or move to
  another stage without stopping the microphone; the text stays in the review bar. Closing the draft or opening
  another one while dictation is recording or holds text not yet inserted asks first, with "Go back" and
  "Close anyway".

## Where the words go

- Dictation goes into these boxes: the section instruction, the paragraph editor, each fact, each chronology
  event, each question answer, the bare facts, each interview answer, the interim relief, and the diary's order
  note and to-do. No box carries its own Dictate strip. The one header button works for whichever of these boxes
  was focused last, and the review bar says "Insert into <label>" with that box's name.

## What it does

- The browser records the speech in pieces and sends each piece to the relay at `/v1/dictate`. The relay checks
  the piece, counts its seconds against the day's allowance, sends it to the speech service and returns the text.
- The text appears in the review bar's editable text area. Only "Insert" puts it into the draft; "Discard" throws
  it away.
- One language choice sits in the review bar: it offers "English", "Hindi (beta)" or "Mixed". It waits while the microphone
  is on. The choice starts with the language of the draft and is remembered on the device.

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
- A piece with no sound above the silence threshold is dropped, not sent, once the sound meter is seen to work. A meter that reads exactly zero for the whole recording (Firefox for Android) cannot judge, so its pieces are sent at Stop rather than lost. A microphone muted at the device also reads zero, so its silence is sent too and the advocate sees "Nothing was heard".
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
- When the allowance is used up the relay answers `429 dictation_paused` and the review bar says "Your time for
  dictation today is used up. Come back tomorrow." The header shows the minutes left today beside the Dictate
  button, and recording stops by itself when they reach zero.

### Checking the text before insert

- Text arrives in the review bar's text area as pieces come back; the newest phrase is tinted briefly. What the
  advocate has already edited is kept when a later piece arrives. Nothing is inserted by itself: "Insert into
  <label>" puts the edited text into the draft box, and "Discard" clears it.
- The review bar does not insert anything by itself; the advocate checks the words in the text area against the
  reminder "Check numbers, dates, sections and names." kept in the dictation notice text.
- A piece that could not be turned into text is listed in the bar as "0:12–0:19 missing" with "Retry (counts
  again)" and "Type instead". Insert waits until every missing part is retried or left out.
- The first press of "Dictate" on a device that has not seen the notice, from the header button or Ctrl+Shift+Y,
  shows the first-use notice before the microphone starts, with "Continue" and "Cancel": no microphone is asked
  for before "Continue", "Continue" is remembered on the device, and "Cancel" starts nothing. It is the same
  notice the old strip shows. The notice reads: "Your speech is sent in short parts through Arzi's server to
  Cloudflare's speech service to be turned into text. Arzi does not store the sound. Names you speak are not
  masked in the sound. Personal words you save for dictation are kept in this browser for this account and sent
  with each dictated piece to help the speech service in English and Hindi. Arzi's server counts the seconds used
  each day. Cloudflare handles the sound under its own terms for that service. Please check the text."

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
