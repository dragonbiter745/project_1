import { describe, expect, it } from 'vitest';
import { progressAt } from './scroll';

describe('progressAt', () => {
  it('runs 0 to 1 across the section and holds at both ends', () => {
    expect(progressAt(0, 100, 400)).toBe(0);
    expect(progressAt(100, 100, 400)).toBe(0);
    expect(progressAt(300, 100, 400)).toBe(0.5);
    expect(progressAt(500, 100, 400)).toBe(1);
    expect(progressAt(9000, 100, 400)).toBe(1);
  });

  it('survives a section no taller than the screen', () => {
    expect(progressAt(101, 100, 0)).toBe(1);
    expect(progressAt(99, 100, -50)).toBe(0);
  });
});
