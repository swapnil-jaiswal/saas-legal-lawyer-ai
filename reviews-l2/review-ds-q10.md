# Review: l2/q10-hindi-check

Branch: `origin/l2/q10-hindi-check`
Commit reviewed: `ccbd712091dbac04097f0b2d832290af19eab6e8` (Hindi: labels for December lawyer changes)

Merge conflict resolutions in `packages/core/src/doctypes/appeals.ts`, `apps/web/src/app/useExport.ts` and `packages/core/src/i18n-areas/index.ts` (and the combined hunks in `buildDocument.ts` and `matter.ts`) keep both sides. No behaviour was dropped or duplicated there.

## MEDIUM

### 1. HTTPS requirement lost in Hindi manual-citation strings
File: `packages/core/src/i18n-areas/authorities.ts:104`, `:107`, `:122`

`ManualConfirmForm` / `validateManualConfirmation` require an absolute `https:` URL, but the Hindi label simply drops `(https)`, the hint turns "https link" into "सुरक्षित लिंक" (a secure link of any kind), and the error asks for a "सुरक्षित स्रोत लिंक" without saying that the link must begin with `https`. An advocate pasting an `http://` or bare link sees an error that never explains the actual requirement.

Suggested fixes:
- line 104: `'स्रोत लिंक (एचटीटीपीएस)'`
- line 107: `'जिस पृष्ठ पर आपने अंश पढ़ा उसका एचटीटीपीएस लिंक, जैसे किसी विधि रिपोर्ट या वेबसाइट का पृष्ठ।'`
- line 122: `'एचटीटीपीएस स्रोत लिंक डालें।'`

### 2. Registry defect-checks Hindi uses wrong/colloquial words
File: `packages/core/src/i18n-areas/defect_checks.ts:7`, `:10`, `:12`, `:13`, `:29`

- `रजिस्ट्री की दोष जाँचें` is awkward word order; the existing catalogue says `रजिस्ट्री की त्रुटियाँ` for registry defects (and `रजिस्ट्री जाँच सूची` in the export panel).
- `स्मरण` means remembrance/memory, not "reminder"; standard is `अनुस्मारक`.
- `टिक करते हैं` is colloquial Hinglish; the catalogue elsewhere uses `निशान लगाते हैं`.
- `बिल्ट-इन` is left as an English loanword instead of formal Hindi.

Suggested fixes:
- line 7 and line 29: `'रजिस्ट्री दोषों की जाँचें'`
- line 10: `'अंतर्निहित जाँचें ऐप के साथ आती हैं और आप उनमें से कोई भी बंद कर सकते हैं। आपकी अपनी जाँचें केवल अनुस्मारक हैं, जिन्हें आप डाउनलोड से पहले जाँच सूची में स्वयं निशान लगाते हैं।'`
- line 12: `'अंतर्निहित जाँचें'`
- line 13: `'इस संस्करण में कोई अंतर्निहित जाँच नहीं है।'`

### 3. Case/application numbers use Hinglish instead of standard legal Hindi
File: `packages/core/src/i18n-areas/stay_title.ts:31`, `:35`

`नंबर` and especially `केस नंबर` are not formal legal Hindi; existing entries use `संख्या` and `वाद संख्या` (`parties.case.application_number`: `स्थगन प्रार्थना-पत्र संख्या`).

Suggested fixes:
- line 31: `'स्थगन आवेदन की अपनी संख्या'`
- line 35: `'मुख्य वाद की संख्या'`

### 4. Wrong verb form "पुष्ट करें" in manual confirmation
File: `packages/core/src/i18n-areas/authorities.ts:91`, `:94`

`पुष्ट` is an adjective; the verb is `पुष्टि करें`. The same new block already uses `पुष्टि` at lines 113, 125 and 130.

Suggested fixes:
- line 91: `'निर्णय की स्वयं पुष्टि करें'`
- line 94: `'उस निर्णय की पुष्टि करें जो इंडियन कानून पर नहीं है'`

### 5. New `doctype.question/field/annexure` Hindi entries are dead keys
File: `packages/core/src/i18n-areas/doctypes.ts:100-126`

The eight entries added in commit `ccbd712` are referenced only by `packages/core/src/i18n.hindiDecember.test.ts`; no screen reads `doctype.question.*`, `doctype.field.*` or `doctype.annexure.*`. The definitions keep their English `label`/`description` (`packages/core/src/doctypes/appeals.ts:100`, `:115`, `:198`, `packages/core/src/doctypes/applications.ts:35`, `packages/core/src/doctypes/notices.ts:7`), and `buildDocument.ts:708` matches answers by that English label. So the new labels are still English wherever the definitions feed the UI, and the new Hindi strings never appear. Add a lookup helper (for example in `apps/web/src/features/doctype/docTypeName.ts`) keyed by `doctype.question.${key}`, `doctype.field.${key}` and the annexure description key, and use it where those labels are shown; keep the English label for matching stored answers.

## LOW

### 6. "blank line" translated as "blank space"
File: `packages/core/src/i18n-areas/stay_title.ts:51`

The English says the unfilled token prints as a blank line; `खाली स्थान` means blank space. The catalogue uses `खाली पंक्ति` elsewhere (`export_panel.ts:76`, `parties.ts:33`).

Suggested fix: `'यह शीर्षक {token} को नहीं भरता। वह खाली पंक्ति के रूप में छपेगा।'`

### 7. Awkward verb and missing "है" in PDF signing notice
File: `packages/core/src/i18n-areas/pdf_join.ts:110`

`अपने डिजिटल हस्ताक्षर करें` should use `लगाएँ` or `से हस्ताक्षर करें`, and the second sentence reads better in formal Hindi with `है`.

Suggested fix: `'ई-फाइलिंग से पहले हर पीडीएफ पर अपने डिजिटल हस्ताक्षर लगाएँ। आरज़ी फ़ाइलों पर हस्ताक्षर नहीं करता है।'`
