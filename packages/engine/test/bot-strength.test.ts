import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, TEMPERS } from '../src/index.ts';
import { alwaysRaises, neverFolds, winRates } from './match.ts';

describe('bots against each other', () => {
  it('get stronger with each level', () => {
    expect(winRates(['medium', 'easy'], 400, 21)[0]).toBeGreaterThan(0);
    expect(winRates(['hard', 'medium'], 800, 22)[0]).toBeGreaterThan(0);
  }, 60_000);

  it.each(BOT_LEVELS)('%s beats someone who never folds and someone who always raises', (level) => {
    expect(winRates([level, neverFolds], 150, 41)[0]).toBeGreaterThan(100);
    expect(winRates([level, alwaysRaises], 150, 42)[0]).toBeGreaterThan(100);
  }, 60_000);

  it.each(TEMPERS)('get stronger with each level when they are all %s', (temper) => {
    expect(winRates([{ level: 'hard', temper }, { level: 'easy', temper }], 400, 51)[0]).toBeGreaterThan(0);
  }, 60_000);
});
