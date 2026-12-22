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
  it('stops at four words', () => {
    expect(hindiTitleNames('श्री क ख ग घ ङ')[0]).toBe('क ख ग घ');
  });
});
