import { describe, expect, it } from 'vitest';
import { readNative, readRoman } from './searchWords';

describe('words in Kannada and Hindi', () => {
  it.each([['ಊಟ', 'meals'], ['ಮಸಾಲೆ ದೋಸೆ', 'masala dosa'], ['ಮಜ್ಜಿಗೆ', 'butter milk'], ['चाय', 'tea'], ['पनीर', 'paneer'], ['वड़ा', 'vada']])('reads %s', (typed, menu) => {
    expect(readNative(typed)).toBe(menu);
  });
  it('leaves English alone', () => expect(readNative('masala dosa')).toBe('masala dosa'));
  it.each([['majjige', 'butter milk'], ['Oota', 'meals'], ['anna saaru', 'rice rasam']])('reads %s in English letters', (typed, menu) => {
    expect(readRoman(typed)).toBe(menu);
  });
  it('has nothing to offer for a dish name', () => expect(readRoman('paneer roll')).toBeNull());
});
