import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { matchesHmac } from '../src/payments/signatures';

describe('gateway signature checks', () => {
  it('verifies the exact checkout order/payment payload', () => {
    const message = 'order_123|pay_456';
    const signature = createHmac('sha256', 'server-secret').update(message).digest('hex');
    expect(matchesHmac('server-secret', message, signature)).toBe(true);
    expect(matchesHmac('server-secret', `${message}|tampered`, signature)).toBe(false);
    expect(matchesHmac('wrong-secret', message, signature)).toBe(false);
  });

  it('uses the unmodified raw webhook bytes', () => {
    const raw = Buffer.from('{"event":"payment.captured"}');
    const signature = createHmac('sha256', 'webhook-secret').update(raw).digest('hex');
    expect(matchesHmac('webhook-secret', raw, signature)).toBe(true);
    expect(matchesHmac('webhook-secret', Buffer.from('{ "event": "payment.captured" }'), signature)).toBe(false);
    expect(matchesHmac('webhook-secret', raw, 'not-a-signature')).toBe(false);
  });
});
