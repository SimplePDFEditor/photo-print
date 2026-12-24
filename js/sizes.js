// All lengths in this project are millimetres unless a name says otherwise.
export const MM_PER_INCH = 25.4;
export const PAPER = { w: 210, h: 297 };

const inches = (n) => n * MM_PER_INCH;

// `auto: true` turns the frame to match a landscape or portrait photo.
export const SIZES = [
  { id: '4x6', name: '4 × 6 in', w: inches(4), h: inches(6), auto: true },
  { id: '5x7', name: '5 × 7 in', w: inches(5), h: inches(7), auto: true },
  { id: 'wallet', name: 'Wallet', note: '2.5 × 3.5 in', w: inches(2.5), h: inches(3.5), auto: true },
  { id: 'passport', name: 'Passport', note: '35 × 45 mm', w: 35, h: 45 },
  { id: 'passport-us', name: 'Passport US', note: '2 × 2 in', w: inches(2), h: inches(2) },
  { id: 'custom', name: 'Custom' },
];

export const UNITS = { in: MM_PER_INCH, cm: 10, mm: 1 };
