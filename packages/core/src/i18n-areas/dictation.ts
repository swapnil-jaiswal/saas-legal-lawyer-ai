// Dictation: the bar, its notice, the language choice, the preview and the plain words of
// failure. Every key starts with "dictation.". The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const dictationWords: UiCatalogue = {
  // The button and the language choice.
  'dictation.button.dictate': { en: 'Dictate', hi: 'बोलकर लिखें' },
  'dictation.button.stop': { en: 'Stop', hi: 'रोकें' },
  'dictation.language.label': { en: 'Language', hi: 'भाषा' },
  'dictation.language.en': { en: 'English', hi: 'अंग्रेज़ी' },
  'dictation.language.hi': { en: 'Hindi (beta)', hi: 'हिंदी (बीटा)' },
  'dictation.language.mix': { en: 'Mixed', hi: 'मिली-जुली' },

  // The first-use notice, shown before the microphone is asked for.
  'dictation.notice.title': { en: 'Before you start', hi: 'शुरू करने से पहले' },
  'dictation.notice.text': {
    en: 'Your speech is sent in short parts through Arzi\'s server to Cloudflare\'s speech service to be turned into text. '
      + 'Arzi does not store the sound. Names you speak are not masked in the sound. '
      + 'Personal words you save for dictation are kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi. '
      + 'Arzi\'s server counts the seconds used each day. Cloudflare handles the sound under its own terms for that service. '
      + 'Please check the text.',
    hi: 'आपकी बोली छोटे हिस्सों में Arzi के सर्वर से होकर Cloudflare की वाणी सेवा को पाठ में बदलने के लिए भेजी जाती है। '
      + 'Arzi आवाज़ संग्रहीत नहीं करता। आप जो नाम बोलते हैं, वे आवाज़ में छिपाए नहीं जाते। '
      + 'बोलकर लिखने के लिए आप जो व्यक्तिगत शब्द सहेजते हैं, वे इसी ब्राउज़र में इस खाते के लिए रखे जाते हैं और अंग्रेज़ी और हिंदी में वाणी सेवा की सहायता के लिए बोलकर लिखे गए हर हिस्से के साथ भेजे जाते हैं। '
      + 'Arzi का सर्वर हर दिन इस्तेमाल हुए सेकंड गिनता है। Cloudflare उस सेवा के अपने नियमों के तहत आवाज़ संभालता है। '
      + 'कृपया पाठ की जाँच करें।',
  },
  'dictation.notice.continue': { en: 'Continue', hi: 'आगे बढ़ें' },
  // The same notice in short, for the card over the page; "Read more" shows dictation.notice.text in full.
  'dictation.notice.short_1': {
    en: 'Your voice goes through Arzi to Cloudflare\'s speech service to become text.',
    hi: 'आपकी आवाज़ पाठ में बदलने के लिए Arzi से होकर Cloudflare की वाणी सेवा तक जाती है।',
  },
  'dictation.notice.short_2': { en: 'Arzi does not keep the sound.', hi: 'Arzi आवाज़ नहीं रखता।' },
  'dictation.notice.short_3': {
    en: 'Names you say, and personal words you save, go to the speech service as they are.',
    hi: 'आप जो नाम बोलते हैं और जो व्यक्तिगत शब्द सहेजते हैं, वे वैसे ही वाणी सेवा तक जाते हैं।',
  },
  'dictation.mic.no_box': {
    en: 'Click in a box in the draft first, then press Dictate.',
    hi: 'पहले ड्राफ़्ट के किसी बॉक्स में क्लिक करें, फिर “बोलकर लिखें” दबाएँ।',
  },
  'dictation.mic.no_box_header_touch': {
    en: 'Tap a box in the draft first, then tap Dictate.',
    hi: 'पहले ड्राफ़्ट के किसी बॉक्स पर टैप करें, फिर “बोलकर लिखें” पर टैप करें।',
  },
  'dictation.mic.no_box_touch': {
    en: 'Tap a box in the draft first, then tap Dictate.',
    hi: 'पहले ड्राफ़्ट के किसी बॉक्स पर टैप करें, फिर “बोलकर लिखें” पर टैप करें।',
  },
  'dictation.mic.not_a_box': {
    en: 'Dictate does not write in this box. Use it in a box for words, such as Bare facts.',
    hi: '“बोलकर लिखें” इस बॉक्स में नहीं लिखता। इसे शब्दों वाले बॉक्स में इस्तेमाल करें, जैसे “मूल तथ्य”।',
  },
  'dictation.notice.read_more': { en: 'Read more', hi: 'और पढ़ें' },
  'dictation.notice.read_less': { en: 'Show less', hi: 'कम दिखाएँ' },
  'dictation.notice.not_now': { en: 'Not now', hi: 'अभी नहीं' },

  // The balance left today.
  'dictation.minutes_left': { en: 'Dictation: {minutes} min left today', hi: 'बोलकर लिखना: आज {minutes} मिनट शेष' },
  'dictation.minutes_left_one': { en: 'Dictation: 1 min left today', hi: 'बोलकर लिखना: आज 1 मिनट शेष' },

  // Plain words of failure.
  'dictation.error.mic_denied': {
    en: 'The microphone is not allowed. Allow it for this page and try again.',
    hi: 'माइक्रोफ़ोन की अनुमति नहीं है। इस पृष्ठ के लिए अनुमति दें और फिर कोशिश करें।',
  },
  'dictation.error.no_microphone': { en: 'No microphone was found on this device.', hi: 'इस डिवाइस पर कोई माइक्रोफ़ोन नहीं मिला।' },
  'dictation.error.paused': {
    en: 'Your time for dictation today is used up. Come back tomorrow.',
    hi: 'आज बोलकर लिखने का समय पूरा हो गया है। कल फिर आएँ।',
  },
  'dictation.error.offline': {
    en: 'There is no connection. Check the internet and try again.',
    hi: 'कनेक्शन नहीं है। इंटरनेट जाँचें और फिर कोशिश करें।',
  },
  'dictation.error.signed_out': {
    en: 'You are signed out. Sign in again to dictate.',
    hi: 'आपका साइन-इन समाप्त हो गया है। बोलकर लिखने के लिए फिर साइन-इन करें।',
  },
  'dictation.error.unavailable': {
    en: 'Dictation is not available right now. Try again later.',
    hi: 'बोलकर लिखना अभी उपलब्ध नहीं है। बाद में फिर कोशिश करें।',
  },
  'dictation.error.unsupported': { en: 'This browser cannot record sound.', hi: 'यह ब्राउज़र आवाज़ रिकॉर्ड नहीं कर सकता।' },

  // The preview: edited or checked by the advocate, never inserted by itself.
  'dictation.preview.insert': { en: 'Insert', hi: 'जोड़ें' },
  'dictation.preview.discard': { en: 'Discard', hi: 'छोड़ दें' },

  // Per-part refusals.
  'dictation.error.too_long': {
    en: 'That part was longer than the time left today. Try a shorter part.',
    hi: 'वह हिस्सा आज बचे समय से लंबा था। छोटा हिस्सा बोलकर कोशिश करें।',
  },
  'dictation.error.not_allowed': {
    en: 'Dictation is not allowed for this account.',
    hi: 'इस खाते के लिए बोलकर लिखने की अनुमति नहीं है।',
  },
  'dictation.error.service_busy': {
    en: 'The speech service is busy. Try again in a little while.',
    hi: 'बोलकर लिखने की सेवा अभी व्यस्त है। थोड़ी देर बाद दोबारा कोशिश करें।',
  },
  // Under a minute left today, said in words with no number in them.
  'dictation.less_than_a_minute': {
    en: 'Dictation: less than a minute left today',
    hi: 'बोलकर लिखना: आज एक मिनट से कम शेष',
  },

  // The draft header and the review bar (owner decisions, 19 Dec 2026). Whole-sentence keys carry {label}.
  'dictation.bar.dictate_into': { en: 'Dictate into {label}', hi: '{label} में बोलकर लिखें' },
  'dictation.bar.choose_target': {
    en: 'Click where you want the words to go.',
    hi: 'जहाँ आप शब्द रखना चाहें, वहाँ क्लिक करें।',
  },
  'dictation.bar.choose_target_touch': {
    en: 'Tap where you want the words to go.',
    hi: 'जहाँ आप शब्द रखना चाहें, वहाँ टैप करें।',
  },
  'dictation.bar.show_target': { en: 'Show {label}', hi: '{label} दिखाएँ' },
  'dictation.bar.listening': { en: 'Listening', hi: 'सुन रहा है' },
  'dictation.bar.mic_starting': { en: 'Starting the microphone…', hi: 'माइक्रोफ़ोन चालू हो रहा है…' },
  'dictation.bar.writing': { en: 'Writing what you said…', hi: 'आपकी बात लिखी जा रही है…' },
  'dictation.bar.ready_review': { en: 'Ready to review', hi: 'जाँच के लिए तैयार' },
  'dictation.bar.gap_missing': { en: '{start}–{end} missing', hi: '{start}–{end} छूटा हुआ' },
  'dictation.bar.retry_gap': { en: 'Retry (counts again)', hi: 'फिर कोशिश करें (फिर गिना जाएगा)' },
  'dictation.bar.type_instead': { en: 'Type instead', hi: 'इसके बजाय टाइप करें' },
  'dictation.bar.insert_into': { en: 'Insert into {label}', hi: '{label} में जोड़ें' },
  // Phone review bar: one short line above the transcript saying where the words go, one short row, and the
  // foot mic's Undo beside the mic after Insert (never in the bar).
  'dictation.bar.into': { en: 'Into {label}', hi: '{label} में' },
  'dictation.bar.dictate_more': { en: 'Dictate more', hi: 'और बोलकर लिखें' },
  'dictation.bar.undo_insert': { en: 'Undo insert', hi: 'जोड़ना वापस लें' },
  // The foot Undo beside the mic names the box it undoes, so a phone has no two controls with the same name.
  'dictation.bar.undo_insert_into': { en: 'Undo insert into {label}', hi: '{label} में जोड़ना वापस लें' },
  'dictation.bar.jump_latest': { en: 'Jump to latest', hi: 'नवीनतम पर जाएँ' },
  'dictation.bar.text_label': { en: 'Dictated text to check', hi: 'जाँचने के लिए बोलकर लिखा पाठ' },

  // Retry or leave out was asked for while the microphone is still on.
  'dictation.error.still_recording': {
    en: 'Stop first, then try that part again.',
    hi: 'पहले रोकें, फिर उस हिस्से पर फिर कोशिश करें।',
  },

  // The microphone track ended or the device went away while recording: the recording stops, the words already
  // sent are kept, and this says plainly what happened and what to do.
  'dictation.error.mic_lost': {
    en: 'The microphone was lost. Check it, then press Dictate again.',
    // translator: check
    hi: 'माइक्रोफ़ोन काम नहीं कर रहा। उसे जाँचें, फिर “बोलकर लिखें” दबाएँ।',
  },

  // A recording ended with nothing heard: no text and no failed part (Firefox for Android, a muted microphone).
  'dictation.error.no_speech': {
    en: 'Nothing was heard. Check that the microphone is not muted or used by another app, then press Dictate to try again.',
    hi: 'कुछ सुनाई नहीं दिया। जाँचें कि माइक्रोफ़ोन म्यूट न हो और किसी दूसरे ऐप में इस्तेमाल न हो रहा हो, फिर दोबारा कोशिश करने के लिए बोलकर लिखें दबाएँ।',
  },

  // DS L5: fallback for a target box with an empty label.
  'dictation.bar.this_box': { en: 'this box', hi: 'इस बॉक्स' },

  // Shown when dictation is switched off while the bar still holds text or gaps (R3 NEW-1, OP M3).
  'dictation.bar.switched_off': { en: 'Dictation is switched off.', hi: 'बोलकर लिखना बंद है।' },

  // OP M3: Insert is held back because the target box is disabled.
  'dictation.bar.box_unavailable': {
    en: 'This box is unavailable right now.',
    hi: 'यह बॉक्स अभी उपलब्ध नहीं है।',
  },
}
