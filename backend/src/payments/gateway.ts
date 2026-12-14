export type GatewayOrder = { id: string; amount: number; currency: string };
export type GatewayPayment = { id: string; order_id: string; amount: number; currency: string; status: string; captured: boolean };
export type GatewayRefund = { id: string; payment_id: string; amount: number; status: string; receipt?: string | null; notes?: Record<string, string> };

export interface PaymentGateway {
  readonly name: string;
  createOrder(input: { amountMinor: number; currency: string; receipt: string; freshcartOrderId: string }): Promise<GatewayOrder>;
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  fetchOrderPayments(orderId: string): Promise<{ items: GatewayPayment[] }>;
  fetchRefunds(paymentId: string): Promise<{ items: GatewayRefund[] }>;
  createRefund(input: { paymentId: string; amountMinor: number; receipt: string; freshcartOrderId: string; idempotencyKey: string }): Promise<GatewayRefund>;
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean;
}
