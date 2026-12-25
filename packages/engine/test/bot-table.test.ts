import { expect, it } from 'vitest';
import { winRates } from './match.ts';

it('bots keep the order of their levels at a full table', () => {
  const rates = winRates(['easy', 'medium', 'hard', 'easy', 'medium', 'hard'], 150, 23);
  const level = (at: number) => rates[at]! + rates[at + 3]!;
  expect(rates.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
  expect(level(1)).toBeGreaterThan(level(0));
  expect(level(2)).toBeGreaterThan(level(1));
}, 60_000);
