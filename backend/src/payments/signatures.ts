import { createHmac, timingSafeEqual } from 'node:crypto';

export function matchesHmac(secret: string, message: string | Buffer, signature: string | undefined) {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(message).digest();
  const received = Buffer.from(signature, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
