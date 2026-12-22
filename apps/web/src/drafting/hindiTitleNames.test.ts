import { describe, expect, it } from 'vitest';
import { hindiTitleNames } from './hindiTitleNames';

describe('hindiTitleNames', () => {
  it('reads the name after a Hindi title even when its words are ordinary Hindi words', () => {
    expect(hindiTitleNames('श्रीमती रोज़ किंग बनाम राज्य')).toEqual(['रोज़ किंग', 'रोज़', 'किंग']);
  });
  it('ends the name at a relation word, a postposition or punctuation', () => {
    expect(hindiTitleNames('श्री ज़ेंड्रिक वेक्समूर पुत्र स्व. ओरवेक पुरी')).toEqual(['ज़ेंड्रिक वेक्समूर', 'ज़ेंड्रिक', 'वेक्समूर', 'ओरवेक पुरी', 'ओरवेक', 'पुरी']);
    expect(hindiTitleNames('कुमारी सरिता ने हस्ताक्षर किए।')).toEqual(['सरिता']);
    expect(hindiTitleNames('डॉ. रोज़, उपस्थित')).toEqual(['रोज़']);
  });
  it('reads nothing without a title, and a title alone names nobody', () => {
    expect(hindiTitleNames('रोज़ सुनवाई होती है।')).toEqual([]);
    expect(hindiTitleNames('श्रीमती बनाम राज्य')).toEqual([]);
    expect(hindiTitleNames('श्री')).toEqual([]);
  });
  it('ends the name before a Hindi forum', () => {
    expect(hindiTitleNames('श्री द्रावेल उच्च न्यायालय में पेश हुए।')).toEqual(['द्रावेल']);
    expect(hindiTitleNames('डॉ द्रावेल पारिवारिक न्यायालय में पेश हुए।')).toEqual(['द्रावेल']);
    expect(hindiTitleNames('श्रीमती ज़ेंड्रिक वेक्समूर जिला न्यायालय')).toEqual(['ज़ेंड्रिक वेक्समूर', 'ज़ेंड्रिक', 'वेक्समूर']);
  });
  it('reads no name when an office word follows the title', () => {
    for (const office of ['न्यायाधीश', 'न्यायमूर्ति', 'मजिस्ट्रेट', 'जज', 'अधिवक्ता', 'रजिस्ट्रार']) {
      expect(hindiTitleNames(`श्रीमान ${office} ने कहा।`), office).toEqual([]);
    }
    expect(hindiTitleNames('श्री द्रावेल न्यायाधीश ने कहा।')).toEqual(['द्रावेल']);
  });
  it('stops at four words', () => {
    expect(hindiTitleNames('श्री क ख ग घ ङ')[0]).toBe('क ख ग घ');
  });
});
