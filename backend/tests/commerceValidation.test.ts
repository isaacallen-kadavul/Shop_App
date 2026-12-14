import { describe, expect, it } from 'vitest';
import { addressSchema, checkoutSchema } from '../src/commerceSchemas';

describe('commerce request validation', () => {
  it('accepts an Indian delivery address and trims user input', () => {
    const address = addressSchema.parse({
      label: '  Home ', recipientName: ' Asha Rao ', phone: '+91 98765 43210',
      line1: '12 Lake Road', locality: 'Green Park', city: 'Bengaluru',
      state: 'Karnataka', postalCode: '560001', isDefault: true,
    });
    expect(address.label).toBe('Home');
    expect(address.recipientName).toBe('Asha Rao');
  });

  it('rejects malformed PIN codes and non-owned pricing fields', () => {
    expect(() => addressSchema.parse({ label: 'Home', recipientName: 'Asha', phone: '9876543210', line1: '12 Lake Road', locality: 'Green Park', city: 'Bengaluru', state: 'Karnataka', postalCode: '5600' })).toThrow();
    const checkout = checkoutSchema.parse({ addressId: '5d581d2f-8dcb-41d4-9018-4059ed6b45d7', paymentMethod: 'COD', totalMinor: 1 });
    expect(checkout).toEqual({ addressId: '5d581d2f-8dcb-41d4-9018-4059ed6b45d7', paymentMethod: 'COD' });
  });

  it('does not accept an unsupported payment method', () => {
    expect(() => checkoutSchema.parse({ addressId: '5d581d2f-8dcb-41d4-9018-4059ed6b45d7', paymentMethod: 'CARD' })).toThrow();
  });
});
