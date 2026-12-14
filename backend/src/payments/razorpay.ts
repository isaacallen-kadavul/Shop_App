import { env } from '../config/env';
import { ApiError } from '../middleware/errors';
import type { GatewayOrder, GatewayPayment, GatewayRefund, PaymentGateway } from './gateway';
import { matchesHmac } from './signatures';

export class RazorpayGateway implements PaymentGateway {
  readonly name = 'razorpay';

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`https://api.razorpay.com/v1${path}`, {
      ...init,
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    const body = await response.json().catch(() => ({})) as any;
    if (!response.ok) throw new ApiError(502, 'Payment provider request failed.', 'PAYMENT_GATEWAY_UNAVAILABLE');
    return body as T;
  }

  async createOrder(input: { amountMinor: number; currency: string; receipt: string; freshcartOrderId: string }): Promise<GatewayOrder> {
    const created = await this.request<GatewayOrder>('/orders', { method: 'POST', body: JSON.stringify({
      amount: input.amountMinor, currency: input.currency, receipt: input.receipt,
      notes: { freshcartOrderId: input.freshcartOrderId },
    }) });
    if (!created.id || created.amount !== input.amountMinor || created.currency !== input.currency) {
      throw new ApiError(502, 'Payment provider returned an invalid payment order.', 'PAYMENT_GATEWAY_INVALID_RESPONSE');
    }
    return created;
  }

  fetchPayment(paymentId: string) {
    return this.request<GatewayPayment>(`/payments/${encodeURIComponent(paymentId)}`);
  }

  fetchOrderPayments(orderId: string) {
    return this.request<{ items: GatewayPayment[] }>(`/orders/${encodeURIComponent(orderId)}/payments?count=100`);
  }

  fetchRefunds(paymentId: string) {
    return this.request<{ items: GatewayRefund[] }>(`/payments/${encodeURIComponent(paymentId)}/refunds?count=100`);
  }

  createRefund(input: { paymentId: string; amountMinor: number; receipt: string; freshcartOrderId: string; idempotencyKey: string }) {
    return this.request<GatewayRefund>(`/payments/${encodeURIComponent(input.paymentId)}/refund`, {
      method: 'POST',
      headers: { 'X-Refund-Idempotency': input.idempotencyKey },
      body: JSON.stringify({
        amount: input.amountMinor,
        speed: 'normal',
        receipt: input.receipt,
        notes: { freshcartOrderId: input.freshcartOrderId, freshcartPaymentId: input.receipt },
      }),
    });
  }

  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string) {
    return matchesHmac(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`, signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string | undefined) {
    if (!signature) return false;
    return matchesHmac(env.RAZORPAY_WEBHOOK_SECRET, rawBody, signature);
  }
}
