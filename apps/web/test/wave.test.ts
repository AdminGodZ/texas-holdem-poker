import { describe, expect, it } from 'vitest';
import { FLAT, flightAt, Wave } from '../src/scene/wave.ts';

describe('the wave of the last card', () => {
  const wave = new Wave({ x: 900, y: 340 }, 1500, 1.25);

  it('reaches every place exactly when its front has come that far', () => {
    for (const place of [{ x: 800, y: 340 }, { x: 500, y: 340 }, { x: 720, y: 650 }, { x: 260, y: 90 }]) {
      expect(wave.radius(wave.arrival(place))).toBeCloseTo(wave.distance(place), 5);
    }
  });

  it('runs flat across the table, gets slower and stops at the end of its reach', () => {
    expect(wave.distance({ x: 900, y: 340 + 100 * FLAT })).toBeCloseTo(100);
    expect(wave.radius(0.2)).toBeGreaterThan(wave.radius(0.4) - wave.radius(0.2));
    expect(wave.radius(-1)).toBe(0);
    expect(wave.radius(9)).toBe(1500);
    // Even the furthest corner of a wide screen is reached at some point.
    expect(wave.arrival({ x: 9000, y: 9000 })).toBeLessThan(1.25);
  });

  it('puts every card back exactly where it was', () => {
    for (const share of [-1, 0, 1, 2]) {
      const { up, lean, out } = flightAt(share);
      for (const value of [up, lean, out]) expect(value).toBeCloseTo(0, 5);
    }
    const flight = Array.from({ length: 101 }, (_, i) => flightAt(i / 100).up);
    expect(Math.max(...flight)).toBeCloseTo(1, 2);
    // No card falls through the table, and none of them jumps from one place to another.
    expect(Math.min(...flight)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...flight.slice(1).map((up, i) => Math.abs(up - flight[i]!)))).toBeLessThan(0.08);
  });
});
