# h6-error-words (READ ONLY)

Base: 8bb921a8 (Release 1.57.0). Point still open: no origin/l1/* branch covers this wording survey; no repo file was changed, no commit, no push.

Scope read: packages/core/src/messages.ts, packages/core/src/i18n.ts, all packages/core/src/i18n-areas/*.ts (error/fault/block keys), packages/core/src/reading/docUsedUp.ts, apps/relay/src/routes/*.ts fault texts and apps/relay/src/i18n-areas/relay_faults.ts, export checks (ExportChecks.tsx / ExportPanel.tsx / export_panel.ts / pdf_join.ts / annexure checks), dictation (dictation.ts, dictationClient.ts, recorder.ts), reading (reading.ts, ReadingPanel.tsx), plus hardcoded status strings in apps/web/src/app/useDrafts.ts, useAuthorities.ts, main.tsx, frame.ts.

Notes on the two big sets:
- relay_faults.ts: every fault shows the shared three lines (relay_fault.safe "Your text is safe...", Try again, no_auto), and each class has happened + now pairs. None of these made the ten worst. Minor: relay_fault.model.cut_off.happened repeats the action ("Ask for a shorter section.") that .now says again.
- Route-level relay strings in apps/relay/src/routes/*.ts ("The request is missing a valid field." etc.) are codes-mapped on the client before display, so an advocate does not read them directly; messages.ts carries the advocate-facing text.

## Ten worst

1. packages/core/src/i18n-areas/workspace.ts:237-238 (also authorities.ts:52,58; citations.ts:36,52; apps/web/src/app/useAuthorities.ts:195-196)
   Current: "Lookup failed"
   Missing: what was looked up, what is safe, what to do. It is a bare status word on the judgment/authority panel and in the Draft stage.
   Better: "The judgment could not be looked up. Your list is unchanged. Check the connection, then try again."

2. packages/core/src/i18n-areas/reading.ts:299 (workspace.msg.autosave reason set in apps/web/src/app/useReading.ts:450,570)
   Current: "You have reached one of your limits."
   Missing: which limit, how long, what to do; says nothing about the document just handled.
   Better: "You have reached a limit on reading documents. Nothing more was sent, and your text is unchanged. Open your usage meter to see which limit and when it starts again."

3. packages/core/src/i18n-areas/reading.ts:149
   Current: "This file is larger than {size} MB and was not read."
   Missing: what is safe and what to do next (contrast reading.error.password and .damaged on lines 141 and 145, which both end with an action).
   Better: "This file is larger than {size} MB, so it was not read and nothing was sent. Choose a smaller file."

4. packages/core/src/i18n-areas/dictation.ts:68 (same shape at :85 "This browser cannot record sound.")
   Current: "No microphone was found on this device."
   Missing: what is safe (nothing recorded) and what to do next.
   Better: "No microphone was found on this device, so nothing was recorded. Connect or allow a microphone and try again."

5. packages/core/src/i18n-areas/dictation.ts:158
   Current: "This box is unavailable right now."
   Missing: what happened to the dictated words, whether anything was inserted, what to do instead.
   Better: "This box cannot take dictated words right now, so nothing was inserted. Choose another box, or type into this one yourself."

6. packages/core/src/i18n-areas/export_panel.ts:141 (same text at workspace.ts:69)
   Current: "The file cannot be written until the blocked items above are cleared. Nothing is saved while a check blocks."
   Missing/misleading: "Nothing is saved" reads as if the draft is lost; it means no file is downloaded. The draft's own safety is not stated.
   Better: "The file cannot be written until the blocked items above are cleared. No file is saved while a check blocks; your draft and its text stay in the app. Clear the items above, then try again."

7. packages/core/src/i18n-areas/pdf_join.ts:143 (and :147 for the one-byte branch)
   Current: "The made file for {part} is {over} bytes larger than the {limit} MB size limit."
   Missing: whether any file was kept and what to do next (contrast over_limits at :184, which says to remove parts and try again).
   Better: "The made file for {part} is {over} bytes larger than the {limit} MB size limit, so it was not kept. Choose smaller scans or fewer pages, then make the file again."

8. packages/core/src/i18n-areas/scans.ts:16
   Current: "{name} is not a JPG, a PNG or a PDF, so it was not added."
   Missing: what to do next (the neighbouring damaged/heic keys do end with an action).
   Better: "{name} is not a JPG, a PNG or a PDF, so it was not added. Save it in one of those formats, then add it again."

9. apps/web/src/app/useDrafts.ts:35
   Current: "This draft was deleted in another tab. Your change was not saved."
   Missing: what is safe (other drafts/this device untouched) and what to do next.
   Better: "This draft was deleted in another tab, so this change was not saved. Your other drafts are untouched. Go back to your drafts and open one that is still there."

10. packages/core/src/messages.ts:52
   Current: "Your answer on an earlier petition does not match the earlier cases recorded, so the file states nothing about it."
   Missing: what to do next, though the neighbouring key sets a condition.
   Better: "Your answer on an earlier petition does not match the earlier cases recorded, so the file states nothing about it. Change the answer or the recorded cases so they agree, then export again."

## Also weak, below the ten

- frame.ts:51 "Sync failed. Your drafts are safe on this device." (no next step; line 60 has "try again").
- workspace.ts:23 "This draft is no longer here." (no safe line, no next step).
- reading.ts:165 "This file has nothing in it." (no next step; compare reading.error.nothing_readable at :166).
- reading.ts:101 "Nothing in this document can be sent." (no reason, no next step).
- dictation.ts:85 "This browser cannot record sound." (no safe line, no next step).
- pdf_join.ts:190 "The file {file} could not be opened. {why}" (why fragments such as "It needs a password." carry no action or note that other files are kept).
- backup.ts:125 "The backup could not be imported. Check the file and the password." (no statement that the device was unchanged, unlike the duplicate-drafts key at :87).
- messages.ts:106 fallback UNKNOWN is fine on next step, but the same pattern is repeated in workspace.ts:22 load_failed without saying the draft is intact.
