import { describe, expect, it } from 'vitest';
import { calculateTotals, nextDeliveryStatus } from '../src/services/orderRules';

describe('server order pricing rules', () => {
  it('calculates discounts, per-product tax and free delivery using paise', () => {
    const result = calculateTotals([
      { priceMinor: 9000, compareAtMinor: 10000, quantity: 2, taxRateBps: 500 },
      { priceMinor: 5000, compareAtMinor: 5000, quantity: 1, taxRateBps: 0 },
    ], 4000, 20000, 0);
    expect(result.subtotalMinor).toBe(23000);
    expect(result.discountMinor).toBe(2000);
    expect(result.taxMinor).toBe(900);
    expect(result.deliveryFeeMinor).toBe(0);
    expect(result.totalMinor).toBe(23900);
  });

  it('uses configured default tax and delivery fee below the threshold', () => {
    const result = calculateTotals([{ priceMinor: 10000, quantity: 1 }], 4000, 49900, 500);
    expect(result.items[0].taxMinor).toBe(500);
    expect(result.deliveryFeeMinor).toBe(4000);
    expect(result.totalMinor).toBe(14500);
  });

  it('rejects totals that do not fit the persisted integer paise columns', () => {
    expect(() => calculateTotals([{ priceMinor: 2_147_483_647, quantity: 2 }], 0, 0, 0)).toThrow(RangeError);
  });
});

describe('delivery status sequence', () => {
  it('allows only the next step and stops at delivered or cancelled', () => {
    expect(nextDeliveryStatus('PLACED')).toBe('CONFIRMED');
    expect(nextDeliveryStatus('CONFIRMED')).toBe('PACKED');
    expect(nextDeliveryStatus('PACKED')).toBe('OUT_FOR_DELIVERY');
    expect(nextDeliveryStatus('OUT_FOR_DELIVERY')).toBe('DELIVERED');
    expect(nextDeliveryStatus('DELIVERED')).toBeUndefined();
    expect(nextDeliveryStatus('CANCELLED')).toBeUndefined();
  });
});
