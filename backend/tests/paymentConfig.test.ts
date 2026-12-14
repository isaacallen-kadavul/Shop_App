import { describe, expect, it } from 'vitest';
import { razorpayKeyModeAllowed } from '../src/config/paymentConfig';

describe('Razorpay key mode safety', () => {
  it('allows a test key without enabling live charges', () => {
    expect(razorpayKeyModeAllowed('rzp_test_abc', false)).toBe(true);
  });

  it('rejects live credentials while the explicit live switch is off', () => {
    expect(razorpayKeyModeAllowed('rzp_live_abc', false)).toBe(false);
  });

  it('allows a live key only when the explicit live switch is on', () => {
    expect(razorpayKeyModeAllowed('rzp_live_abc', true)).toBe(true);
  });

  it('rejects an unrecognized key prefix even when live mode is enabled', () => {
    expect(razorpayKeyModeAllowed('unexpected_key', true)).toBe(false);
  });
});
