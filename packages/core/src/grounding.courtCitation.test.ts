// A citation in a court paragraph: "ये शब्द थे वादी के." ends its sentence, so the quoted words and the marker belong to
// the witness sentence after it, as they did at commit 1c699e29. Invented names only.
import { expect, it } from 'vitest'
import { propositionFor } from './checks'
import { extractQuotations } from './quotation'
import { sentenceSpanForMarker, splitSentences } from './sentences'

const TEXT = '"मकान तुरंत खाली करो" ये शब्द थे वादी के. गवाह राम लाल ने कहा कि "नोटिस देना ज़रूरी है" {{cite:a1#p1}}।'

it('splits the citation paragraph where it stood at commit 1c699e29', () => {
  expect(splitSentences(TEXT)).toEqual([
    '"मकान तुरंत खाली करो" ये शब्द थे वादी के.',
    'गवाह राम लाल ने कहा कि "नोटिस देना ज़रूरी है" {{cite:a1#p1}}।',
  ])
})

it('attributes the citation to the witness sentence and keeps its quotation', () => {
  const at = TEXT.indexOf('{{')
  expect(propositionFor(TEXT, at)).toBe('गवाह राम लाल ने कहा कि "नोटिस देना ज़रूरी है"।')
  expect(sentenceSpanForMarker(TEXT, at)).toEqual({ from: 41, to: 103 })
  expect(extractQuotations(TEXT).map((quote) => quote.text)).toEqual(['"नोटिस देना ज़रूरी है"'])
})
