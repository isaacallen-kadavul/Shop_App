import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const integrationEnabled = process.env.RUN_DB_INTEGRATION === 'true';

describe.skipIf(!integrationEnabled)('online payment reservation integration', () => {
  let prisma: any;
  let paymentServices: any;
  let OrderStatus: any;
  let PaymentMethod: any;
  let PaymentStatus: any;
  let providerAttempts: any[] = [];
  let providerRefunds = new Map<string, any>();
  let refundPostCount = 0;
  let lastRefundIdempotencyKey = '';
  const fixtures: any[] = [];
  const webhookSecret = 'test-only-webhook-secret';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = process.env.INTEGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    if (!process.env.DATABASE_URL) throw new Error('Set INTEGRATION_DATABASE_URL to a migrated disposable PostgreSQL database.');
    process.env.JWT_ACCESS_SECRET ??= 'integration-test-jwt-secret-with-at-least-32-characters';
    process.env.PAYMENT_GATEWAY = 'razorpay';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_integration';
    process.env.RAZORPAY_KEY_SECRET = 'test-only-key-secret';
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
    process.env.RAZORPAY_LIVE_ENABLED = 'false';
    process.env.ONLINE_PAYMENT_RESERVATION_MINUTES = '5';
    ({ prisma } = await import('../src/config/database'));
    paymentServices = await import('../src/services/commerce');
    ({ OrderStatus, PaymentMethod, PaymentStatus } = await import('@prisma/client'));
  });

  beforeEach(() => {
    providerAttempts = [];
    providerRefunds = new Map();
    refundPostCount = 0;
    lastRefundIdempotencyKey = '';
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const path = new URL(String(input)).pathname;
      if (init.method === 'POST' && path.endsWith('/refund')) {
        refundPostCount += 1;
        lastRefundIdempotencyKey = new Headers(init.headers).get('X-Refund-Idempotency') ?? '';
        const body = JSON.parse(String(init.body));
        const paymentId = path.split('/').at(-2)!;
        const refund = {
          id: `rfnd_${randomUUID()}`, payment_id: paymentId, amount: body.amount,
          status: 'pending', receipt: body.receipt, notes: body.notes,
        };
        providerRefunds.set(paymentId, refund);
        return new Response(JSON.stringify(refund), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (path.includes('/refunds')) {
        const paymentId = path.split('/').at(-2)!;
        const refund = providerRefunds.get(paymentId);
        return new Response(JSON.stringify({ items: refund ? [refund] : [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (path.includes('/orders/') && path.endsWith('/payments')) {
        return new Response(JSON.stringify({ items: providerAttempts }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error(`Unexpected mocked Razorpay request: ${init.method ?? 'GET'} ${path}`);
    }));
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    for (const fixture of fixtures.splice(0)) {
      await prisma.order.deleteMany({ where: { id: fixture.order.id } });
      await prisma.address.deleteMany({ where: { id: fixture.address.id } });
      await prisma.product.deleteMany({ where: { id: fixture.product.id } });
      await prisma.category.deleteMany({ where: { id: fixture.category.id } });
      await prisma.user.deleteMany({ where: { id: fixture.user.id } });
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function createStaleOnlineOrder() {
    const orderNumber = `FCI${randomUUID().replaceAll('-', '').slice(0, 26)}`;
    const user = await prisma.user.create({ data: {
      email: `${orderNumber.toLowerCase()}@example.test`, name: 'Integration User', passwordHash: 'test-only-hash',
    } });
    const category = await prisma.category.create({ data: {
      slug: `${orderNumber.toLowerCase()}-category`, name: 'Integration', imageUrl: 'https://example.test/category.png',
    } });
    const product = await prisma.product.create({ data: {
      slug: `${orderNumber.toLowerCase()}-product`, categoryId: category.id, name: 'Integration Item',
      imageUrl: 'https://example.test/item.png', unitLabel: '1 piece', priceMinor: 1000, stockQuantity: 3,
    } });
    const address = await prisma.address.create({ data: {
      userId: user.id, label: 'Home', recipientName: user.name, phone: '9000000000',
      line1: '1 Test Road', locality: 'Test', city: 'Test City', state: 'Test State', postalCode: '560001', isDefault: true,
    } });
    const order = await prisma.order.create({ data: {
      orderNumber, userId: user.id, status: OrderStatus.PLACED, paymentMethod: PaymentMethod.ONLINE,
      paymentStatus: PaymentStatus.PENDING, subtotalMinor: 2000, discountMinor: 0,
      deliveryFeeMinor: 0, taxMinor: 0, totalMinor: 2000, addressSnapshot: { recipientName: user.name, line1: '1 Test Road' },
      items: { create: [{ productId: product.id, productName: product.name, productImageUrl: product.imageUrl,
        unitLabel: product.unitLabel, quantity: 2, unitPriceMinor: 1000, unitCompareMinor: 1000,
        lineTotalMinor: 2000, taxRateBps: 0, taxMinor: 0 }] },
      statusHistory: { create: [{ status: OrderStatus.PLACED, note: 'Integration test' }] },
    } });
    await prisma.product.update({ where: { id: product.id }, data: { stockQuantity: { decrement: 2 } } });
    const oldDate = new Date(Date.now() - 60 * 60_000);
    const payment = await prisma.payment.create({ data: {
      orderId: order.id, provider: 'razorpay', providerOrderId: `order_${orderNumber}`,
      amountMinor: 2000, currency: 'INR', status: PaymentStatus.PENDING, createdAt: oldDate, updatedAt: oldDate,
    } });
    const fixture = { user, category, product, address, order, payment };
    fixtures.push(fixture);
    return fixture;
  }

  it('releases expired stock and safely refunds a verified late capture', async () => {
    const { product, order, payment } = await createStaleOnlineOrder();
    expect(await paymentServices.expireAbandonedOnlinePayments(new Date())).toBe(1);
    let currentOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    let currentPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    let currentProduct = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(currentOrder.status).toBe(OrderStatus.CANCELLED);
    expect(currentPayment.status).toBe(PaymentStatus.CANCELLED);
    expect(currentProduct.stockQuantity).toBe(3);
    expect(await paymentServices.expireAbandonedOnlinePayments(new Date())).toBe(0);

    const rawBody = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: {
      id: `pay_${order.orderNumber}`, order_id: `order_${order.orderNumber}`,
      amount: 2000, currency: 'INR', captured: true,
    } } } }));
    const signature = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const eventId = `evt_${order.orderNumber}`;
    expect((await paymentServices.handleRazorpayWebhook(rawBody, signature, eventId)).duplicate).toBe(false);
    currentOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    currentPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(currentOrder.status).toBe(OrderStatus.CANCELLED);
    expect(currentOrder.paymentStatus).toBe(PaymentStatus.REFUND_PENDING);
    expect(currentPayment.status).toBe(PaymentStatus.REFUND_PENDING);

    await paymentServices.processPendingRazorpayRefunds();
    expect(refundPostCount).toBe(1);
    expect(lastRefundIdempotencyKey).toBe(payment.id);
    await paymentServices.processPendingRazorpayRefunds();
    expect(refundPostCount).toBe(1);

    providerRefunds.get(`pay_${order.orderNumber}`).status = 'processed';
    await paymentServices.processPendingRazorpayRefunds();
    currentOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    currentPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    currentProduct = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(currentOrder.paymentStatus).toBe(PaymentStatus.REFUNDED);
    expect(currentPayment.status).toBe(PaymentStatus.REFUNDED);
    expect(currentProduct.stockQuantity).toBe(3);
    expect((await paymentServices.handleRazorpayWebhook(rawBody, signature, eventId)).duplicate).toBe(true);
  });

  it('keeps stock reserved while Razorpay has an unsettled payment attempt', async () => {
    const { product, order, payment } = await createStaleOnlineOrder();
    providerAttempts = [{ id: 'pay_authorized_test', order_id: payment.providerOrderId, amount: 2000, currency: 'INR', status: 'authorized', captured: false }];
    expect(await paymentServices.expireAbandonedOnlinePayments(new Date())).toBe(0);
    const currentOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    const currentPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const currentProduct = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(currentOrder.status).toBe(OrderStatus.PLACED);
    expect(currentPayment.status).toBe(PaymentStatus.PENDING);
    expect(currentProduct.stockQuantity).toBe(1);
  });

  it('cancels an attached payment and restores stock only once when payment setup fails', async () => {
    const { user, product, order, payment } = await createStaleOnlineOrder();
    await paymentServices.releaseFailedCheckout(user.id, order.id);
    await paymentServices.releaseFailedCheckout(user.id, order.id);
    const currentOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    const currentPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const currentProduct = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(currentOrder.status).toBe(OrderStatus.CANCELLED);
    expect(currentOrder.paymentStatus).toBe(PaymentStatus.CANCELLED);
    expect(currentPayment.status).toBe(PaymentStatus.CANCELLED);
    expect(currentProduct.stockQuantity).toBe(3);
  });
});
