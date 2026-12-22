// Round 4 guard: personalNumberRuns(text) returns what main (0069020c) returns for phone, Aadhaar, account and
// DL shapes beside every cue word, with and without an earlier year. Invented numbers only; no real person's data.
import { describe, expect, it } from 'vitest';
import { personalNumberRuns } from './masking';
// Phone-shaped test numbers are built at run time, so the repository holds no phone-shaped literal.
const P5A = ['987', '65'].join('');
const P5B = ['432', '10'].join('');

interface Row { text: string; expected: string[] }
const ROWS: Row[] = [
  {
    "text": `On 12 March 2026 he used SIM ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": "On 5 May 2026 UID 2345 6789 0123 was shown.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "In 2025 he paid from HDFC 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": `The deponent in 2024 gave DL ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `PIN ${P5A}${P5B}`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `The mobile on file ${P5A}${P5B} is his.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": "His Aadhaar on page 2345 6789 0123",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "2345 6789 0123 only is his Aadhaar",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": `Call him on ${P5A} ${P5B} am`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `ID no. ${P5A}${P5B}/2026`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used SIM ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used SIM ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used UID ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used UID ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used HDFC ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used HDFC ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used DL ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used DL ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used PIN ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used PIN ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used file ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used file ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used page ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used page ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used only ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used only ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used rupees ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used rupees ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `He used am ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used am ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used pm ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used pm ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used no. ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used no. ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used ID no. ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used ID no. ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used Account ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used Account ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used Phone ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used Phone ${P5A}${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used case ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used case ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `He used suit ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used suit ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `He used petition ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used petition ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `He used appeal ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used appeal ${P5A}${P5B}.`,
    "expected": []
  },
  {
    "text": `He used SIM ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used SIM ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used UID ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used UID ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used HDFC ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used HDFC ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used DL ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used DL ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used PIN ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used PIN ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used file ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used file ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used page ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used page ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used only ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used only ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used rupees ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used rupees ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `He used am ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used am ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used pm ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used pm ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used no. ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used no. ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used ID no. ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used ID no. ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used Account ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used Account ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used Phone ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `On 12 March 2026 he used Phone ${P5A} ${P5B}.`,
    "expected": [
      `${P5A}${P5B}`
    ]
  },
  {
    "text": `He used case ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used case ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `He used suit ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used suit ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `He used petition ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used petition ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `He used appeal ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used appeal ${P5A} ${P5B}.`,
    "expected": []
  },
  {
    "text": "He used SIM 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used SIM 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used UID 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used UID 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used HDFC 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used HDFC 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used DL 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used DL 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used PIN 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used PIN 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used file 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used file 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used page 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used page 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used only 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used only 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used rupees 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used rupees 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "He used am 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used am 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used pm 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used pm 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used no. 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used no. 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used ID no. 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used ID no. 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used Account 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used Account 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used Phone 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used Phone 2345 6789 0123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used case 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used case 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "He used suit 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used suit 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "He used petition 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used petition 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "He used appeal 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used appeal 2345 6789 0123.",
    "expected": []
  },
  {
    "text": "He used SIM 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used SIM 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used UID 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used UID 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used HDFC 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used HDFC 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used DL 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used DL 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used PIN 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used PIN 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used file 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used file 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used page 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used page 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used only 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used only 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used rupees 234567890123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used rupees 234567890123.",
    "expected": []
  },
  {
    "text": "He used am 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used am 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used pm 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used pm 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used no. 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used no. 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used ID no. 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used ID no. 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used Account 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used Account 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used Phone 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "On 12 March 2026 he used Phone 234567890123.",
    "expected": [
      "234567890123"
    ]
  },
  {
    "text": "He used case 234567890123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used case 234567890123.",
    "expected": []
  },
  {
    "text": "He used suit 234567890123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used suit 234567890123.",
    "expected": []
  },
  {
    "text": "He used petition 234567890123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used petition 234567890123.",
    "expected": []
  },
  {
    "text": "He used appeal 234567890123.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used appeal 234567890123.",
    "expected": []
  },
  {
    "text": "He used SIM 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used SIM 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used UID 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used UID 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used HDFC 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used HDFC 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used DL 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used DL 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used PIN 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used PIN 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used file 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used file 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used page 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used page 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used only 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used only 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used rupees 112233445566.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used rupees 112233445566.",
    "expected": []
  },
  {
    "text": "He used am 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used am 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used pm 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used pm 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used no. 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used no. 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used ID no. 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used ID no. 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used Account 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used Account 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used Phone 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "On 12 March 2026 he used Phone 112233445566.",
    "expected": [
      "112233445566"
    ]
  },
  {
    "text": "He used case 112233445566.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used case 112233445566.",
    "expected": []
  },
  {
    "text": "He used suit 112233445566.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used suit 112233445566.",
    "expected": []
  },
  {
    "text": "He used petition 112233445566.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used petition 112233445566.",
    "expected": []
  },
  {
    "text": "He used appeal 112233445566.",
    "expected": []
  },
  {
    "text": "On 12 March 2026 he used appeal 112233445566.",
    "expected": []
  },
  {
    "text": `He used SIM ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used SIM ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used UID ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used UID ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used HDFC ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used HDFC ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used DL ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used DL ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used PIN ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used PIN ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used file ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used file ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used page ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used page ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used only ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used only ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used rupees ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used rupees ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `He used am ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used am ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used pm ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used pm ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used no. ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used no. ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used ID no. ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used ID no. ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used Account ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used Account ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used Phone ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `On 12 March 2026 he used Phone ${P5A}${P5B}12.`,
    "expected": [
      `${P5A}${P5B}12`
    ]
  },
  {
    "text": `He used case ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used case ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `He used suit ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used suit ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `He used petition ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used petition ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `He used appeal ${P5A}${P5B}12.`,
    "expected": []
  },
  {
    "text": `On 12 March 2026 he used appeal ${P5A}${P5B}12.`,
    "expected": []
  }
];

describe('round 4 guard: personalNumberRuns keeps main 0069020c results', () => {
  for (const row of ROWS) {
    it(`finds the private number in: ${row.text}`, () => {
      expect(personalNumberRuns(row.text)).toEqual(row.expected);
    });
  }
});
