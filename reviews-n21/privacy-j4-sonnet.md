Model: claude-sonnet-5-5

# Privacy review: origin/main...origin/n21/join-4 (read-only, privacy only)

Checked out at origin/n21/join-4. Line numbers are in that tree. Verdict: no unmasked-REGISTERED-name path found. No new path sends a pasted passage. Residual risks are numbers and unregistered names in free text (R1-R4 below).

## 1. Paths that send data to apps/relay

### 1a. Reading summary "focus" (new)
- apps/web/src/reading/readingClient.ts:167-176. Focus is masked with the document's map via maskFocus (focusMask.ts:36-47 -> maskQuestion + findUnmasked). A registered-name hit refuses (:172), a masked length over 300 refuses (:170,:173). Only `masked` is sent (:175-176). Sent on every summary part (:252) and the summary join (:280).
- Names: cannot leave unmasked if registered or hidden. Names that are not in the register (tenant, witness, heir, opposite counsel) go out as typed. Words shared by two parties are left as typed ("doubtful", focusMask.ts:21, :41).
- NUMBERS: phone / Aadhaar-like numbers are only WARNED about (focusMask.ts:43, :19), never masked or refused. They go out if the advocate ticks. The tick is enforced only in the panel (ReadingPanel.tsx:373-376, :380). readingClient and useReading.onRun (useReading.ts:551-557) do not check the tick. See R1.
- Passages: n/a, the focus is capped at 300 chars (contract.ts MAX_FOCUS_CHARS).
- Relay: apps/relay/src/routes/reading.ts:140-147, :157-166 (focus only on a summary or a summary join, else 400). The focus is placed in the model message at :213-214, :225-226, :238. Not stored. The only log line (:557-558) holds event/task/model/kind/status, not the focus or any text.

### 1b. Summary-join forwarding of part replies (changed)
- readingClient.ts:269-278. Previously part outputs went back verbatim. Now maskDeep(outputs, effective) is applied and holdsName() (:53-61) re-guards every string value AND key. A hit refuses locally (:271). This is a privacy improvement. Gap: the guard only knows registered names, as everywhere.
- The reading transport (useReading.ts:403-437) has no whole-body findUnmasked on the serialised JSON. It relies on the per-field guards above plus the register-moved check (:406-417). Focus (:172), pages and the join (:271) are each guarded, so there is no hole today. A future field added to ReadingRequest would not be caught automatically.

### 1c. Retry of reading (Try again)
- useReading.ts:777-801. A retry reads the panel's CURRENT papers, task, hidden words and focus (readingPanelSelection, :104-109, ReadingPanel.tsx:302-312). It re-masks through runSnapshot (:509-526) and sends only if the new snapshot equals the ticked one (:798-801). Anything changed means no send, a fresh preview and a new tick. A stale or edited focus cannot go out. maskFocus errors in runSnapshot return null, so nothing is sent (:516-520). Good.
- Retries inside runReading: none (no loop around once(), readingClient.ts:199-222). Same requestId/docId rules as before.

### 1d. Drafting requests with docAnswers (new)
- useDrafting.ts:378-382. docAnswerLines (docAnswers.ts:29-39) appends every non-empty typed answer of the document type to matter.answers as {question: fixed label, answer: typed text}. This includes filed_under, questions_of_law, main_case, interim_relief, proposed_amendment, deceased_party, legal_representatives, notice_address, cheque_particulars and reply_being_answered. The last six are in doctypes/applications.ts:50-66, notices.ts:32,64 and pleadings.ts:26,57. yes/no answers become "Yes"/"No".
- The body then goes through deps.build -> buildOutgoing (outgoing.ts:189, :201 maskDeep, :205 findUnmasked on the exact serialised string) at preview (useDrafting.ts:545) and again at confirm (:616), with a same-bytes check, and the advocate sees the exact JSON. A registered or hidden name in any answer is masked or the send is refused.
- NOT covered: names not in the register (legal representatives, deceased's heirs, a notice addressee who is not a party), addresses, cheque and bank numbers, case numbers, court-fee amounts. Masking only substitutes register names and hidden words; numbers are masked only if the advocate hid them as hidden words (masking.ts:223-247). See R2/R3.
- Appeal particulars / court fee / valuation: stored in matter.fieldValues (MatterWorkspace.tsx:1498-1501). fieldValues is NOT read by buildDocRequest or toPromptMatter (sections.ts:55-76) and has no other relay path (grep: only exportGate.ts:428, printedTexts.ts:226, buildDocument.ts:733). Court fee and appeal particulars do not leave the browser. Verified clean.
- filed_under / appeal_late are new InterviewKeys (matter.ts, matterOps.ts INTERVIEW_KEYS). The interview answer rides in toPromptMatter.interview (sections.ts:66), masked by the same buildOutgoing. Abatement answers (setting_aside_abatement) are boolean only, so nothing sensitive. deceased_party and legal_representatives are text (R2).
- Relay: apps/relay is unchanged for drafting in this diff, so there is no new relay logging or storage of these answers. The diff touches only routes/reading.ts and upstream/readingSchema.ts.

### 1e. Manual citation / pasted judgment passage (new)
- Pasted passage: ManualConfirmForm.tsx:59,146-150 (state only) -> validateManualConfirmation (manualCitation.ts:70-81) -> useAuthorities.confirmManually (useAuthorities.ts ~1728-1770) -> manualConfirmationRecord (manualCitation.ts:84-92), which stores a SHA-256 digest only. No fetch, transport or relay call touches the passage. The record has paragraphNumber, sourceUrl, passageHash, confirmedAt. The passage text cannot leave the browser by any path in the diff. Verified.
- runChecks.ts:220-227: a manual authority (empty ikDocId) is skipped, with no Indian Kanoon lookup and no model support-check, so no citation text goes out for it. useAuthorities.ts ~1266-1271: viewer shows nothing, no fetch.
- authoritiesFor (useDrafting.ts:340-347) sends an authority only if it has fetched passages. A manual entry has passages: [], so its title (the typed citation) and sourceUrl are not sent to drafting.
- Minor: the passage textarea (ManualConfirmForm.tsx:143-151) has no spellCheck={false} / autoComplete="off". The citation and URL inputs set autoComplete off (:129,:167,:180), but this one does not. With browser "enhanced spell check" (Chrome) the pasted judgment text could be sent to the browser vendor. Browser-level, not the app. See R4.
- Minor: passageHash is an unsalted SHA-256 of a public judgment passage. It cannot be reversed. It confirms a guess only for someone who already has the text. Low.

### 1f. Other new code with no relay path
Checked, with no outbound call found: reportOrder / defectSettings stores, own defect checks, filing checklist, calendar alarm words (calendarFile.ts, local .ics only), margins, stayTitle, pdfJoin and docx export, annexure fields (application/impugned). The grep for fetch / post / sendBeacon / XMLHttpRequest / console / localStorage across added non-test lines found only: the focus and reading transport above, localStorage stores (defectSettingsStore.ts, reportOrderStore.ts), and comments.

## 2. Logs
- No new console.* in the diff. Only the existing relay line (reading.ts:557-558) fixed fields: event, task, model, provider, kind, status. It never logs focus, pages, answers or errors containing the request. The client discards thrown fetch errors (useReading.ts:435-437).
- e2e/manualCitation.spec.ts:4005-4007 asserts no relay request carried the pasted passage.

## 3. Backups
- App.tsx ~894-896: encryptBackup (password) now also carries defectChecks (the advocate's own free-text reminders) and settings.reportOrder, inside the encrypted payload. Plain file contains ciphertext only. Restore (:924-931) writes them to localStorage only after a clean restore. backup.ts checkPayload drops damaged optional blocks. No new unmasked leak (the backup already holds unmasked drafts by design, encrypted). docAnswers, fieldValues and manualConfirmation (hash, no passage) ride in the drafts inside the encrypted file.
- Own defect checks may contain client names if the advocate types them. Local and encrypted only, never sent to the relay (defectSettings.ts comments, not in any request builder).

## 4. Drive sync
- sync.ts:201 only adds margins and marginsByDoc to EDITABLE_FIELDS (numbers). Drive scope is drive.appdata (driveToken.ts:6, drive.ts:82,179). docAnswers, fieldValues and manualConfirmation are part of the draft body, which already syncs unmasked to the advocate's own appData folder (existing design, unchanged). The pasted passage is not in the body, only its digest. Defect checks and report order are NOT in Drive, only in the local file backup. No relay involvement.

## 5. Residual risks (ranked)
- R1 (medium): Reading focus numbers (phone/Aadhaar-like) are warn-only, with the guard only in the panel tick. readingClient.ts:167-176 sends them after a tick. Suggest refusing or masking phone/Aadhaar-like numbers in the focus in runReading, as for names, or at least making onRun reject when focusWarned and unticked.
- R2 (medium): New free-text docAnswers (legal_representatives, deceased_party, notice_address, cheque_particulars, main_case, proposed_amendment, interim_relief) reach the relay with only register names masked (useDrafting.ts:380, outgoing.ts:201-205). The preview shows them, but there is no doubtful-word or number warning like reading has. Suggest a hint on these questions ("use hidden words for names and numbers").
- R3 (low-medium): Court fee is safe (fieldValues is not sent), but court-fee or amount text typed into the free-text answers would go out. No check.
- R4 (low): the passage textarea lacks spellcheck off (browser-level exposure of a pasted judgment).
- R5 (low): the reading transport has no final whole-body guard (see 1b), so it is robust only as long as each field keeps its own.

No file changes were made to the application repo. Review only.
