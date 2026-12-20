# Recheck: l2/q10-hindi-check

Branch: `origin/l2/q10-hindi-check`
Earlier review: `origin/l2/rv-q10:reviews-l2/review-ds-q10.md`, written against `ccbd712091dbac04097f0b2d832290af19eab6e8`.
Commits after it: `fe8b9140e8e8d1d39bc5a9120dbb3d60fea851c0` "Hindi: wording fixes from review" (one commit, touches `authorities.ts`, `defect_checks.ts`, `stay_title.ts`, `pdf_join.ts` and adds `packages/core/src/i18n.hindiReview.test.ts`). No merge or other commits.

## Earlier MEDIUM findings

### 1. HTTPS requirement lost in Hindi manual-citation strings — FIXED
`packages/core/src/i18n-areas/authorities.ts:104` now reads `स्रोत लिंक (एचटीटीपीएस)`; `:107` reads `जिस पृष्ठ पर आपने अंश पढ़ा उसका एचटीटीपीएस लिंक, जैसे किसी विधि रिपोर्ट या वेबसाइट का पृष्ठ।`; `:122` reads `एचटीटीपीएस स्रोत लिंक डालें।`. All three name HTTPS; `सुरक्षित` is gone. Wording matches the suggested fixes.

### 2. Registry defect-checks Hindi uses wrong/colloquial words — FIXED
`packages/core/src/i18n-areas/defect_checks.ts:7` and `:29` now read `रजिस्ट्री दोषों की जाँचें`; `:10` uses `अंतर्निहित`, `अनुस्मारक` and `जाँच सूची में स्वयं निशान लगाते हैं` (with the comma after `अनुस्मारक हैं,`); `:12` `अंतर्निहित जाँचें`; `:13` `इस संस्करण में कोई अंतर्निहित जाँच नहीं है।`. Matches the suggested fixes. Remaining inconsistency (LOW, not from the earlier list): `:30` `defect_checks.own_list_label` still reads `आपकी अपनी दोष जाँचें`, the old word order, while `:15` and `:30` use `दोष जाँचें`; consider `आपकी अपनी दोषों की जाँचें`.

### 3. Case/application numbers use Hinglish instead of standard legal Hindi — FIXED
`packages/core/src/i18n-areas/stay_title.ts:31` reads `स्थगन आवेदन की अपनी संख्या`; `:35` reads `मुख्य वाद की संख्या`. Matches the suggested fixes; `नंबर` and `केस` are gone.

### 4. Wrong verb form "पुष्ट करें" in manual confirmation — FIXED
`packages/core/src/i18n-areas/authorities.ts:91` reads `निर्णय की स्वयं पुष्टि करें`; `:94` reads `उस निर्णय की पुष्टि करें जो इंडियन कानून पर नहीं है`. Matches the suggested fixes. (`:127` `वकील द्वारा पुष्ट` is a past participle, where `पुष्ट` is correct, so it was left alone — right call.)

### 5. New `doctype.question/field/annexure` Hindi entries are dead keys — NOT FIXED
`packages/core/src/i18n-areas/doctypes.ts:100-126` is unchanged; the eight entries are still referenced only by `packages/core/src/i18n.hindiDecember.test.ts` (and now `i18n.hindiReview.test.ts` does not touch them). Searching non-test code for `doctype.question.`, `doctype.field.` and `doctype.annexure.` returns only the catalogue file itself. No lookup helper was added in `apps/web/src/features/doctype/docTypeName.ts` or elsewhere, and the doc type definitions still carry English `label`/`description` that `buildDocument.ts:708` matches answers by. The labels remain English wherever the definitions feed the UI and the Hindi strings still never appear. The suggested helper is still needed.

## Earlier LOW findings

### 6. "blank line" translated as "blank space" — FIXED
`packages/core/src/i18n-areas/stay_title.ts:51` now reads `यह शीर्षक {token} को नहीं भरता। वह खाली पंक्ति के रूप में छपेगा।` Exactly the suggested fix; `{token}` is kept and matches the English placeholder.

### 7. Awkward verb and missing "है" in PDF signing notice — FIXED
`packages/core/src/i18n-areas/pdf_join.ts:110` now reads `ई-फाइलिंग से पहले हर पीडीएफ पर अपने डिजिटल हस्ताक्षर लगाएँ। आरज़ी फ़ाइलों पर हस्ताक्षर नहीं करता है।` Exactly the suggested fix.

## New HIGH problems

None found.

- Placeholders: every key changed in `fe8b914` keeps the same `{...}` set as its English string. `stay_title.unknown_placeholder` keeps `{token}`; the test in `packages/core/src/i18n.hindiReview.test.ts` checks this and matches the catalogue strings as written.
- Key coverage: scanned all 83 files in `packages/core/src/i18n-areas/` (1755 keys). No duplicate keys across files, no missing `en` or `hi`, and no placeholder mismatch between `en` and `hi` (the one apparent hit, `reading.ts:154`, is an object reference whose `DOCUMENT_USED_UP_WORDS` pair holds both languages).
- Legal Hindi: the new wording is standard formal Hindi for a court filing context (`वाद`, `संख्या`, `पुष्टि`, `अनुस्मारक`, `अंतर्निहित`, `खाली पंक्ति`). `एचटीटीपीएस` is a transliteration rather than the Latin acronym, but it is unambiguous and not wrong.
- Scrubbing: the only non-wording change is the new test file; no source behaviour, keys or export paths were changed.
