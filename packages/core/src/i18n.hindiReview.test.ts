// Wording fixes from the l2/q10 review: formal legal Hindi for Uttar Pradesh courts, exact strings.
import { describe, expect, it } from 'vitest'
import { translate } from './i18n'

const EXPECTED: Record<string, string> = {
  'authorities.manual.open': 'निर्णय की स्वयं पुष्टि करें',
  'authorities.manual.heading': 'उस निर्णय की पुष्टि करें जो इंडियन कानून पर नहीं है',
  'authorities.manual.source': 'स्रोत लिंक (एचटीटीपीएस)',
  'authorities.manual.source_hint':
    'जिस पृष्ठ पर आपने अंश पढ़ा उसका एचटीटीपीएस लिंक, जैसे किसी विधि रिपोर्ट या वेबसाइट का पृष्ठ।',
  'authorities.manual.problem.source_url': 'एचटीटीपीएस स्रोत लिंक डालें।',
  'defect_checks.heading': 'रजिस्ट्री दोषों की जाँचें',
  'defect_checks.note':
    'अंतर्निहित जाँचें ऐप के साथ आती हैं और आप उनमें से कोई भी बंद कर सकते हैं। आपकी अपनी जाँचें केवल अनुस्मारक हैं, जिन्हें आप डाउनलोड से पहले जाँच सूची में स्वयं निशान लगाते हैं।',
  'defect_checks.built_in_heading': 'अंतर्निहित जाँचें',
  'defect_checks.built_in_empty': 'इस संस्करण में कोई अंतर्निहित जाँच नहीं है।',
  'defect_checks.list_label': 'रजिस्ट्री दोषों की जाँचें',
  'defect_checks.own_list_label': 'आपकी अपनी दोषों की जाँचें',
  'stay_title.ph_application_number': 'स्थगन आवेदन की अपनी संख्या',
  'stay_title.ph_case_number': 'मुख्य वाद की संख्या',
  'stay_title.unknown_placeholder': 'यह शीर्षक {token} को नहीं भरता। वह अंडरस्कोर (____) की पंक्ति के रूप में छपेगा, जिसे आप हाथ से भरेंगे।',
  'pdf_join.sign_notice':
    'ई-फाइलिंग से पहले हर पीडीएफ पर अपने डिजिटल हस्ताक्षर लगाएँ। आरज़ी फ़ाइलों पर हस्ताक्षर नहीं करता है।',
}

describe('Hindi wording fixes from the l2/q10 review', () => {
  it('uses the reviewed Hindi wording for each key', () => {
    for (const [key, hindi] of Object.entries(EXPECTED)) {
      expect(translate('hi', key), key).toBe(hindi)
    }
  })

  it('keeps every placeholder in the reviewed Hindi strings', () => {
    for (const [key, hindi] of Object.entries(EXPECTED)) {
      const en = translate('en', key)
      const params = (text: string): string[] => [...text.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]!).sort()
      expect(params(hindi), key).toEqual(params(en))
    }
  })
})
