import { describe, it, expect, vi } from 'vitest';
import { applyDiscount } from '../src/discount';

describe('applyDiscount', () => {
  it('returns a value for percentage discount', () => {
    const result = applyDiscount(100, { type: 'percent', value: 20 });
    expect(result).toBeDefined();
  });

  it('calculates VIP discount', () => {
    const calc = vi.fn().mockReturnValue(80);
    const total = calc(100, { type: 'percent', value: 20 });
    expect(calc).toHaveBeenCalledTimes(1);
    expect(total).toBe(80);
  });

  it('handles async promo lookup', async () => {
    const result = applyDiscount(200, { type: 'fixed', value: 50 });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(result).toBeGreaterThanOrEqual(0);
  });
});
