// The words an advocate types in "Tell Arzi what to change" are ordinary Hindi, not a person's name: an ordinary
// instruction for a revision goes out letter for letter, and the same instruction with an invented full name still
// has the name replaced.
import { describe, expect, it } from 'vitest';
import * as K from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import * as S from '@arzi/core/sections';
import { buildOutgoing } from './outgoing';
import { withRequestHidden } from './docAnswerNames';

const AT = '2026-12-21T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const INVENTED = 'कर्नवीर झल्लार';

const INSTRUCTIONS: readonly string[] = [
  'इस वाक्य को छोटा करो।',
  'पहला वाक्य हटाओ और आखिरी वाक्य जोड़ो।',
  'दूसरा पैराग्राफ थोड़ा बड़ा करो।',
  'तीसरे अनुच्छेद को सुस्पष्ट हिंदी में लिखो।',
  'शीर्षक को औपचारिक बनाओ।',
  'यह वाक्य स्पष्ट करो और शब्द कम करो।',
  'प्रार्थना का पहला वाक्य बदलो।',
  'न्यायालय का नाम सही करो।',
  'इस वाक्य में तारीख जोड़ो।',
  'अंतिम पैराग्राफ को छोटा कीजिए।',
  'पहला बिंदु हटाइए और दूसरा बिंदु जोड़िए।',
  'इस अनुच्छेद को दो भागों में बाँटो।',
  'वाक्य का क्रम ठीक करो।',
  'इस शब्द को बदलिए और वाक्य दोहराइए।',
  'पूरा पैराग्राफ साफ करो।',
  'यह वाक्य बहुत लंबा है, इसे छोटा करें।',
  'इस वाक्य को आगे बढ़ाओ।',
  'अधूरा वाक्य पूरा कीजिए।',
  'इस वाक्य में से अनावश्यक शब्द निकालो।',
  'शीर्षक को बड़ा और स्पष्ट करो।',
  'दूसरे वाक्य को पहले रखो।',
  'आखिरी पैराग्राफ को आगे करो।',
  'इस वाक्य को स्पष्ट कीजिए।',
  'प्रार्थना में कानूनी और औपचारिक शब्द जोड़ो।',
  'इस वाक्य को हिंदी में लिखो।',
  'पैराग्राफ को अंग्रेज़ी में अनुवाद करो।',
  'पहले वाक्य और आखिरी वाक्य मिलाओ।',
  'इस वाक्य की वर्तनी सुधारो।',
  'वाक्य के अंत में दंड लगाओ।',
  'इस अनुच्छेद को थोड़ा विस्तार से लिखो।',
  'बीच का पैराग्राफ हटा दो।',
  'पहले पैराग्राफ को वैसा ही रखो।',
  'इस वाक्य को संक्षेप में कहो।',
  'तीसरा वाक्य पढ़ो और ठीक करो।',
  'इस वाक्य को दोबारा लिखिए।',
  'प्रार्थना का अंतिम वाक्य सुधारिए।',
  'न्यायालय का नाम निकाल दो।',
  'शीर्षक और पहला वाक्य जोड़ दीजिए।',
  'इस वाक्य में ज़ोर दो।',
  'अंतिम वाक्य को पहले लाओ।',
];

const matterOf = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'Zorvan Quillfeather was evicted.', source: 'advocate', status: 'confirmed', quote: null,
    createdAt: AT }],
  chronology: [], annexures: [], interview: [],
  sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'The old paragraph.', factIds: ['f1'], basis: null }] }] } },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});

const sentInstruction = (instruction: string): string => {
  const matter = matterOf();
  const request = S.buildSectionRequest({ m: matter, matterId: MATTER_ID, sectionId: 'facts', instruction,
    requestId: 'req-1', passageText: () => null });
  const map = withRequestHidden(K.buildMaskMapFromParties(matter.parties), null, matter, request);
  const body = buildOutgoing('model', request, map);
  if (!body.ok) throw new Error(body.message);
  const sent = JSON.parse(body.body.json) as { instruction: string };
  return sent.instruction;
};

describe('the Hindi words of an instruction to change a draft', () => {
  it('lets forty ordinary instructions go out letter for letter', () => {
    expect(INSTRUCTIONS).toHaveLength(40);
    for (const instruction of INSTRUCTIONS) expect(sentInstruction(instruction), instruction).toBe(instruction);
  });

  it('still replaces an invented full name inside each of them', () => {
    for (const instruction of INSTRUCTIONS) {
      const withName = `${INVENTED} ${instruction}`;
      const out = sentInstruction(withName);
      expect(out, instruction).not.toContain(INVENTED);
      expect(out, instruction).toMatch(/^\[\[PARTY_\d+\]\] /);
      expect(out.slice(out.indexOf(' ') + 1), instruction).toBe(instruction);
    }
  });
});
