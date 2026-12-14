import { randomBytes } from 'node:crypto';
import { OrderStatus, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { env, razorpayConfigured } from '../config/env';
import { prisma } from '../config/database';
import { ApiError } from '../middleware/errors';
import { calculateTotals, nextDeliveryStatus } from './orderRules';
import { getPaymentGateway } from '../payments';
import { isAddressInStore } from './serviceArea';

const orderInclude = { items: true, statusHistory: { orderBy: { createdAt: 'asc' as const } }, payments: true };

function addressDto(row: any) {
  return {
    id: row.id, label: row.label, recipientName: row.recipientName, phone: row.phone,
    line1: row.line1, line2: row.line2, locality: row.locality, city: row.city,
    state: row.state, postalCode: row.postalCode, deliveryNotes: row.deliveryNotes,
    deliveryLatitude: row.deliveryLatitude, deliveryLongitude: row.deliveryLongitude,
    isDefault: row.isDefault,
  };
}

function snapshot(row: any) {
  return {
    label: row.label, recipientName: row.recipientName, phone: row.phone,
    line1: row.line1, line2: row.line2, locality: row.locality, city: row.city,
    state: row.state, postalCode: row.postalCode, deliveryNotes: row.deliveryNotes,
    deliveryLatitude: row.deliveryLatitude, deliveryLongitude: row.deliveryLongitude,
  };
}

export async function listAddresses(userId: string) {
  const rows = await prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  return rows.map(addressDto);
}

export async function createAddress(userId: string, input: any) {
  const row = await prisma.$transaction(async (tx) => {
    const count = await tx.address.count({ where: { userId } });
    const isDefault = input.isDefault || count === 0;
    if (isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.create({ data: { ...input, userId, isDefault } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return addressDto(row);
}

export async function updateAddress(userId: string, id: string, input: any) {
  const row = await prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({ where: { id, userId } });
    if (!existing) throw new ApiError(404, 'Address not found.', 'ADDRESS_NOT_FOUND');
    if (input.isDefault === true) await tx.address.updateMany({ where: { userId, NOT: { id } }, data: { isDefault: false } });
    const updated = await tx.address.update({ where: { id }, data: input });
    if (existing.isDefault && input.isDefault === false) {
      const next = await tx.address.findFirst({ where: { userId, NOT: { id } }, orderBy: { createdAt: 'desc' } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return addressDto(row);
}

export async function deleteAddress(userId: string, id: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({ where: { id, userId } });
    if (!existing) throw new ApiError(404, 'Address not found.', 'ADDRESS_NOT_FOUND');
    await tx.address.delete({ where: { id } });
    if (existing.isDefault) {
      const next = await tx.address.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function calculateCart(userId: string, storeId: string) {
  const cart = await prisma.shoppingCart.findUnique({
    where: { ownerKey: `u:${userId}` },
    include: { items: { include: { product: { include: { category: true, branchInventory: { where: { storeId } } } } }, orderBy: { createdAt: 'asc' } } },
  });
  if (!cart?.items.length) throw new ApiError(400, 'Your cart is empty.', 'CART_EMPTY');
  const lines = cart.items.map(({ product, quantity }) => {
    const inventory = product.branchInventory[0];
    if (!product.active || !product.category.active || !inventory?.active) throw new ApiError(409, `${product.name} is no longer available in this store.`, 'PRODUCT_UNAVAILABLE');
    if (quantity > inventory.stockQuantity) throw new ApiError(409, `${product.name} has only ${inventory.stockQuantity} left.`, 'INSUFFICIENT_STOCK');
    const pricedProduct = { ...product, stockQuantity: inventory.stockQuantity, priceMinor: inventory.priceMinorOverride ?? product.priceMinor };
    return { product: pricedProduct, inventoryId: inventory.id, priceMinor: pricedProduct.priceMinor, compareAtMinor: product.compareAtMinor, taxRateBps: product.taxRateBps, quantity };
  });
  return { cart, ...calculateTotals(lines, env.DELIVERY_FEE_MINOR, env.FREE_DELIVERY_THRESHOLD_MINOR, env.TAX_RATE_BPS) };
}

function quoteDto(value: Awaited<ReturnType<typeof calculateCart>>) {
  return {
    currency: 'INR',
    items: value.items.map(({ product, quantity, lineTotalMinor, taxRateBps, taxMinor }) => ({
      productId: product.id, name: product.name, imageUrl: product.imageUrl,
      unitLabel: product.unitLabel, quantity, unitPriceMinor: product.priceMinor,
      lineTotalMinor, taxRateBps, taxMinor, availableQuantity: product.stockQuantity,
    })),
    subtotalMinor: value.subtotalMinor,
    discountMinor: value.discountMinor,
    deliveryFeeMinor: value.deliveryFeeMinor,
    taxMinor: value.taxMinor,
    totalMinor: value.totalMinor,
    codEnabled: env.PAYMENT_COD_ENABLED,
    onlinePaymentEnabled: razorpayConfigured,
  };
}

export async function checkoutQuote(userId: string, storeId: string) {
  return quoteDto(await calculateCart(userId, storeId));
}

function makeOrderNumber() {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  return `FC${date}${randomBytes(5).toString('hex').toUpperCase()}`;
}

async function restoreReservedStock(tx: Prisma.TransactionClient, storeId: string | null, items: Array<{ productId: string | null; quantity: number }>, reason: string) {
  for (const item of items) {
    if (!item.productId) continue;
    if (!storeId) {
      await tx.product.update({ where: { id: item.productId }, data: { stockQuantity: { increment: item.quantity } } });
      continue;
    }
    const inventory = await tx.branchInventory.findUnique({ where: { storeId_productId: { storeId, productId: item.productId } } });
    if (!inventory) continue;
    await tx.branchInventory.update({ where: { id: inventory.id }, data: { stockQuantity: { increment: item.quantity } } });
    await tx.branchInventoryAdjustment.create({ data: { inventoryId: inventory.id, previousStock: inventory.stockQuantity, newStock: inventory.stockQuantity + item.quantity, reason } });
  }
}

async function reserveAndCreateOrderOnce(userId: string, addressId: string, method: PaymentMethod, storeId: string, boundaryVersion: number) {
  return prisma.$transaction(async (tx) => {
    const address = await tx.address.findFirst({ where: { id: addressId, userId } });
    if (!address) throw new ApiError(404, 'Choose one of your saved delivery addresses.', 'ADDRESS_NOT_FOUND');
    const store = await tx.store.findFirst({ where: { id: storeId, enabled: true, boundaryVersion } });
    if (!store) throw new ApiError(403, 'Service areas have changed. Check your location again to continue.', 'SERVICE_SESSION_EXPIRED');
    if (address.deliveryLatitude == null || address.deliveryLongitude == null || !await isAddressInStore(storeId, address.deliveryLatitude, address.deliveryLongitude, tx)) {
      throw new ApiError(409, 'The delivery address is outside the verified service area. Update its location and try again.', 'ADDRESS_OUTSIDE_SERVICE_AREA');
    }
    const cart = await tx.shoppingCart.findUnique({
      where: { ownerKey: `u:${userId}` },
      include: { items: { include: { product: { include: { category: true, branchInventory: { where: { storeId } } } } }, orderBy: { createdAt: 'asc' } } },
    });
    if (!cart?.items.length) throw new ApiError(400, 'Your cart is empty.', 'CART_EMPTY');
    const pricedLines = cart.items.map(({ product, quantity }) => {
      const inventory = product.branchInventory[0];
      if (!product.active || !product.category.active || !inventory?.active) throw new ApiError(409, `${product.name} is no longer available in this store.`, 'PRODUCT_UNAVAILABLE');
      if (quantity > inventory.stockQuantity) throw new ApiError(409, `${product.name} has only ${inventory.stockQuantity} left.`, 'INSUFFICIENT_STOCK');
      const pricedProduct = { ...product, stockQuantity: inventory.stockQuantity, priceMinor: inventory.priceMinorOverride ?? product.priceMinor };
      return { product: pricedProduct, inventoryId: inventory.id, priceMinor: pricedProduct.priceMinor, compareAtMinor: product.compareAtMinor, taxRateBps: product.taxRateBps, quantity };
    });
    const totals = calculateTotals(pricedLines, env.DELIVERY_FEE_MINOR, env.FREE_DELIVERY_THRESHOLD_MINOR, env.TAX_RATE_BPS);
    const lines = totals.items;
    for (const { product, quantity, inventoryId } of lines) {
      const current = await tx.branchInventory.findUnique({ where: { id: inventoryId } });
      if (!current) throw new ApiError(409, `${product.name} is no longer available.`, 'PRODUCT_UNAVAILABLE');
      const result = await tx.branchInventory.updateMany({
        where: { id: inventoryId, active: true, stockQuantity: { gte: quantity } },
        data: { stockQuantity: { decrement: quantity } },
      });
      if (result.count !== 1) throw new ApiError(409, `${product.name} just sold out. Review your cart and try again.`, 'INSUFFICIENT_STOCK');
      await tx.branchInventoryAdjustment.create({ data: { inventoryId, previousStock: current.stockQuantity, newStock: current.stockQuantity - quantity, reason: 'Order reservation' } });
    }
    const order = await tx.order.create({
      data: {
        orderNumber: makeOrderNumber(), userId, storeId, paymentMethod: method,
        subtotalMinor: totals.subtotalMinor, discountMinor: totals.discountMinor,
        deliveryFeeMinor: totals.deliveryFeeMinor, taxMinor: totals.taxMinor, totalMinor: totals.totalMinor,
        addressSnapshot: snapshot(address) as Prisma.InputJsonValue,
        items: { create: lines.map(({ product, quantity, unitCompareMinor, lineTotalMinor, taxRateBps, taxMinor }) => ({
          productId: product.id, productName: product.name, productImageUrl: product.imageUrl,
          unitLabel: product.unitLabel, quantity, unitPriceMinor: product.priceMinor,
          unitCompareMinor, lineTotalMinor, taxRateBps, taxMinor,
        })) },
        statusHistory: { create: { actorId: userId, status: OrderStatus.PLACED, note: 'Order placed' } },
        payments: method === PaymentMethod.COD ? { create: { provider: 'cash_on_delivery', amountMinor: totals.totalMinor } } : undefined,
      },
      include: orderInclude,
    });
    await tx.shoppingCart.delete({ where: { id: cart.id } });
    return order;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function reserveAndCreateOrder(userId: string, addressId: string, method: PaymentMethod, storeId: string, boundaryVersion: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await reserveAndCreateOrderOnce(userId, addressId, method, storeId, boundaryVersion);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034') throw error;
      if (attempt === 2) throw new ApiError(409, 'Stock changed while your order was being placed. Refresh your cart and try again.', 'INVENTORY_CONFLICT');
    }
  }
  throw new ApiError(409, 'Stock changed while your order was being placed. Refresh your cart and try again.', 'INVENTORY_CONFLICT');
}

function orderDto(order: any) {
  return {
    id: order.id, orderNumber: order.orderNumber, status: order.status,
    paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus,
    currency: order.currency, subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor, deliveryFeeMinor: order.deliveryFeeMinor,
    taxMinor: order.taxMinor, totalMinor: order.totalMinor,
    address: order.addressSnapshot,
    items: order.items.map((item: any) => ({
      id: item.id, productId: item.productId, name: item.productName,
      imageUrl: item.productImageUrl, unitLabel: item.unitLabel,
      quantity: item.quantity, unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.lineTotalMinor, taxRateBps: item.taxRateBps, taxMinor: item.taxMinor,
    })),
    paymentLaunch: razorpayConfigured && order.status === OrderStatus.PLACED
      && [PaymentStatus.PENDING, PaymentStatus.FAILED].includes(order.paymentStatus)
      ? (() => {
          const payment = order.payments?.filter((row: any) => row.provider === 'razorpay').sort((a: any, b: any) => b.createdAt.getTime() - a.createdAt.getTime())[0];
          return payment ? { providerOrderId: payment.providerOrderId, keyId: env.RAZORPAY_KEY_ID, amountMinor: payment.amountMinor, currency: payment.currency } : null;
        })()
      : null,
    statusHistory: order.statusHistory.map((event: any) => ({ status: event.status, note: event.note, createdAt: event.createdAt })),
    createdAt: order.createdAt, updatedAt: order.updatedAt, cancelledAt: order.cancelledAt,
  };
}

export async function placeOrder(userId: string, addressId: string, method: PaymentMethod, storeId: string, boundaryVersion: number) {
  if (method === PaymentMethod.COD && !env.PAYMENT_COD_ENABLED) throw new ApiError(400, 'Cash on delivery is currently unavailable.', 'PAYMENT_METHOD_UNAVAILABLE');
  if (method === PaymentMethod.ONLINE && !razorpayConfigured) throw new ApiError(503, 'Online payments are not configured yet.', 'PAYMENT_NOT_CONFIGURED');
  const order = await reserveAndCreateOrder(userId, addressId, method, storeId, boundaryVersion);
  if (method === PaymentMethod.COD) return { order: orderDto(order) };
  try {
    const gateway = getPaymentGateway();
    const gatewayOrder = await gateway.createOrder({ amountMinor: order.totalMinor, currency: order.currency, receipt: order.orderNumber, freshcartOrderId: order.id });
    await prisma.payment.create({ data: {
      orderId: order.id, provider: gateway.name, providerOrderId: gatewayOrder.id,
      amountMinor: order.totalMinor, currency: order.currency,
    } });
    return {
      order: orderDto(order),
      payment: { provider: 'razorpay', providerOrderId: gatewayOrder.id, keyId: env.RAZORPAY_KEY_ID, amountMinor: order.totalMinor, currency: order.currency },
    };
  } catch (error) {
    await releaseFailedCheckout(userId, order.id);
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, 'The payment service could not start. Your stock has been released; try again.', 'PAYMENT_GATEWAY_UNAVAILABLE');
  }
}

export async function releaseFailedCheckout(userId: string, orderId: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, userId, status: OrderStatus.PLACED }, include: { items: true } });
    if (!existing) return;
    const changed = await tx.order.updateMany({ where: { id: orderId, userId, status: OrderStatus.PLACED }, data: { status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.CANCELLED, cancelledAt: new Date() } });
    if (changed.count !== 1) return;
    await tx.payment.updateMany({ where: { orderId, status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, data: { status: PaymentStatus.CANCELLED } });
    await restoreReservedStock(tx, existing.storeId, existing.items, 'Payment setup failed; stock released');
    await tx.orderStatusEvent.create({ data: { orderId, actorId: userId, status: OrderStatus.CANCELLED, note: 'Payment setup failed; stock released' } });
  });
}

/**
 * Release stock held by an abandoned online checkout. Before releasing, ask Razorpay
 * for every payment attempt and keep the reservation while any attempt is unsettled.
 * A late capture is still possible, so the webhook queues an idempotent refund.
 */
export async function expireAbandonedOnlinePayments(now = new Date()) {
  if (!razorpayConfigured) return 0;
  const cutoff = new Date(now.getTime() - env.ONLINE_PAYMENT_RESERVATION_MINUTES * 60_000);
  const candidates = await prisma.payment.findMany({
    where: {
      provider: 'razorpay', providerOrderId: { not: null },
      status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] }, updatedAt: { lt: cutoff },
      order: { is: { status: OrderStatus.PLACED, paymentMethod: PaymentMethod.ONLINE, paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } } },
    },
    include: { order: { include: { items: true } } },
    orderBy: { updatedAt: 'asc' }, take: 100,
  });
  const gateway = getPaymentGateway();
  let released = 0;
  for (const payment of candidates) {
    try {
      const attempts = await gateway.fetchOrderPayments(payment.providerOrderId!);
      const safeToExpire = attempts.items.every((attempt) =>
        attempt.status === 'failed' && attempt.captured === false
        && attempt.amount === payment.amountMinor && attempt.currency === payment.currency,
      );
      if (!safeToExpire) continue;

      const didRelease = await prisma.$transaction(async (tx) => {
        const orderChanged = await tx.order.updateMany({
          where: {
            id: payment.orderId, status: OrderStatus.PLACED, paymentMethod: PaymentMethod.ONLINE,
            paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
          },
          data: { status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.CANCELLED, cancelledAt: now },
        });
        if (!orderChanged.count) return false;
        const paymentChanged = await tx.payment.updateMany({
          where: { id: payment.id, status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] }, updatedAt: { lt: cutoff } },
          data: { status: PaymentStatus.CANCELLED },
        });
        if (paymentChanged.count !== 1) throw new ApiError(409, 'The payment state changed during reservation expiry.', 'PAYMENT_STATE_CHANGED');
        await restoreReservedStock(tx, payment.order.storeId, payment.order.items, 'Online payment session expired; stock released');
        await tx.orderStatusEvent.create({
          data: { orderId: payment.orderId, status: OrderStatus.CANCELLED, note: 'Online payment session expired; stock released' },
        });
        return true;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (didRelease) released += 1;
    } catch (error) {
      // Gateway or serialization failures keep the stock reserved for a later safe retry.
      console.error('Online reservation expiry deferred for order', payment.orderId, error instanceof Error ? error.message : 'unknown error');
    }
  }
  return released;
}

function statusFromRefund(refund: { status: string }) {
  if (refund.status === 'processed') return PaymentStatus.REFUNDED;
  if (refund.status === 'failed') return PaymentStatus.REFUND_FAILED;
  return PaymentStatus.REFUND_PENDING;
}

async function storeRefundStatus(paymentId: string, orderId: string, providerRefundId: string, status: PaymentStatus) {
  await prisma.$transaction(async (tx) => {
    const paymentChanged = await tx.payment.updateMany({
      where: { id: paymentId, status: PaymentStatus.REFUND_PENDING },
      data: { providerRefundId, status },
    });
    if (!paymentChanged.count) return;
    const orderChanged = await tx.order.updateMany({
      where: { id: orderId, status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.REFUND_PENDING },
      data: { paymentStatus: status },
    });
    if (orderChanged.count !== 1) throw new ApiError(409, 'The cancelled order state changed while recording its refund.', 'PAYMENT_STATE_CHANGED');
  });
}

/** Reconcile captured payments on expired orders and request one idempotent full refund. */
export async function processPendingRazorpayRefunds() {
  if (!razorpayConfigured) return 0;
  const pending = await prisma.payment.findMany({
    where: {
      provider: 'razorpay', status: PaymentStatus.REFUND_PENDING, providerPaymentId: { not: null },
      order: { is: { status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.REFUND_PENDING } },
    },
    include: { order: true }, orderBy: { updatedAt: 'asc' }, take: 50,
  });
  const gateway = getPaymentGateway();
  let reconciled = 0;
  for (const payment of pending) {
    try {
      const existing = await gateway.fetchRefunds(payment.providerPaymentId!);
      const matching = existing.items.find((refund) => refund.receipt === payment.id || refund.notes?.freshcartPaymentId === payment.id);
      if (matching) {
        if (matching.payment_id !== payment.providerPaymentId || matching.amount !== payment.amountMinor) {
          throw new Error('Razorpay returned a refund with a mismatched payment or amount.');
        }
        await storeRefundStatus(payment.id, payment.orderId, matching.id, statusFromRefund(matching));
        reconciled += 1;
        continue;
      }
      // An unrelated/manual refund exists; do not risk issuing a second refund silently.
      if (existing.items.length) {
        await storeRefundStatus(payment.id, payment.orderId, existing.items[0].id, PaymentStatus.REFUND_FAILED);
        console.error('Razorpay refund requires operator review for order', payment.orderId);
        continue;
      }
      const refund = await gateway.createRefund({
        paymentId: payment.providerPaymentId!, amountMinor: payment.amountMinor,
        receipt: payment.id, freshcartOrderId: payment.orderId, idempotencyKey: payment.id,
      });
      if (refund.payment_id !== payment.providerPaymentId || refund.amount !== payment.amountMinor || !refund.id) {
        throw new Error('Razorpay returned a refund with a mismatched payment or amount.');
      }
      await storeRefundStatus(payment.id, payment.orderId, refund.id, statusFromRefund(refund));
      reconciled += 1;
    } catch (error) {
      // Keep the durable queue pending. The gateway request uses the same idempotency key on retry.
      console.error('Razorpay refund reconciliation deferred for order', payment.orderId, error instanceof Error ? error.message : 'unknown error');
    }
  }
  return reconciled;
}

export async function listOrders(userId: string, page: number, limit: number) {
  const rows = await prisma.order.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: orderInclude });
  const total = await prisma.order.count({ where: { userId } });
  return { items: rows.map(orderDto), page, limit, total };
}

export async function getOrder(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, userId }, include: orderInclude });
  if (!order) throw new ApiError(404, 'Order not found.', 'ORDER_NOT_FOUND');
  return orderDto(order);
}

export async function getOrderPayment(userId: string, orderId: string) {
  if (!razorpayConfigured) throw new ApiError(503, 'Online payments are not configured yet.', 'PAYMENT_NOT_CONFIGURED');
  const order = await prisma.order.findFirst({ where: { id: orderId, userId }, include: { payments: { where: { provider: 'razorpay' }, orderBy: { createdAt: 'desc' }, take: 1 } } });
  if (!order) throw new ApiError(404, 'Order not found.', 'ORDER_NOT_FOUND');
  if (order.status !== OrderStatus.PLACED || order.paymentMethod !== PaymentMethod.ONLINE || order.paymentStatus === PaymentStatus.PAID) {
    throw new ApiError(409, 'This order is not waiting for an online payment.', 'PAYMENT_RETRY_NOT_AVAILABLE');
  }
  const payment = order.payments[0];
  if (!payment) throw new ApiError(409, 'No payment session exists for this order. Contact support.', 'PAYMENT_SESSION_NOT_FOUND');
  if (payment.status === PaymentStatus.FAILED) {
    await prisma.$transaction(async (tx) => {
      const orderChanged = await tx.order.updateMany({ where: { id: orderId, status: OrderStatus.PLACED, paymentStatus: PaymentStatus.FAILED }, data: { paymentStatus: PaymentStatus.PENDING } });
      if (orderChanged.count !== 1) throw new ApiError(409, 'The payment state changed. Refresh the order and try again.', 'PAYMENT_STATE_CHANGED');
      const paymentChanged = await tx.payment.updateMany({ where: { id: payment.id, status: PaymentStatus.FAILED }, data: { status: PaymentStatus.PENDING, providerPaymentId: null } });
      if (paymentChanged.count !== 1) throw new ApiError(409, 'The payment state changed. Refresh the order and try again.', 'PAYMENT_STATE_CHANGED');
    });
  } else {
    const touched = await prisma.payment.updateMany({ where: { id: payment.id, status: PaymentStatus.PENDING }, data: { updatedAt: new Date() } });
    if (touched.count !== 1) throw new ApiError(409, 'The payment state changed. Refresh the order and try again.', 'PAYMENT_STATE_CHANGED');
  }
  return { provider: 'razorpay', providerOrderId: payment.providerOrderId, keyId: env.RAZORPAY_KEY_ID, amountMinor: payment.amountMinor, currency: payment.currency };
}

export async function cancelOrder(userId: string, orderId: string) {
  const order = await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, userId }, include: { items: true } });
    if (!existing) throw new ApiError(404, 'Order not found.', 'ORDER_NOT_FOUND');
    if (existing.status !== OrderStatus.PLACED || existing.paymentStatus === PaymentStatus.PAID || existing.paymentMethod === PaymentMethod.ONLINE) {
      throw new ApiError(409, 'This order can no longer be cancelled. Contact support if you need help.', 'ORDER_CANNOT_BE_CANCELLED');
    }
    const changed = await tx.order.updateMany({ where: { id: orderId, userId, status: OrderStatus.PLACED, paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, data: { status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.CANCELLED, cancelledAt: new Date() } });
    if (changed.count !== 1) throw new ApiError(409, 'This order has already changed and cannot be cancelled.', 'ORDER_STATE_CHANGED');
    await tx.payment.updateMany({ where: { orderId, status: PaymentStatus.PENDING }, data: { status: PaymentStatus.CANCELLED } });
    await restoreReservedStock(tx, existing.storeId, existing.items, 'Customer cancelled order');
    await tx.orderStatusEvent.create({ data: { orderId, actorId: userId, status: OrderStatus.CANCELLED, note: 'Cancelled by customer' } });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  });
  return orderDto(order);
}

export async function adminListOrders(status?: OrderStatus, page = 1, limit = 25, storeId?: string) {
  const where: Prisma.OrderWhereInput = { ...(status ? { status } : {}), ...(storeId ? { storeId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.order.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: { ...orderInclude, user: { select: { id: true, email: true, name: true } } } }),
    prisma.order.count({ where }),
  ]);
  return { items: rows.map((row) => ({ ...orderDto(row), customer: row.user })), page, limit, total };
}

export async function adminGetOrder(orderId: string, storeId?: string) {
  const row = await prisma.order.findFirst({ where: { id: orderId, ...(storeId ? { storeId } : {}) }, include: { ...orderInclude, user: { select: { id: true, email: true, name: true } } } });
  if (!row) throw new ApiError(404, 'Order not found.', 'ORDER_NOT_FOUND');
  return { ...orderDto(row), customer: row.user };
}

export async function adminUpdateOrderStatus(actorId: string, orderId: string, status: OrderStatus, note?: string, storeId?: string) {
  const order = await prisma.$transaction(async (tx) => {
    const current = await tx.order.findFirst({ where: { id: orderId, ...(storeId ? { storeId } : {}) } });
    if (!current) throw new ApiError(404, 'Order not found.', 'ORDER_NOT_FOUND');
    if (current.paymentMethod === PaymentMethod.ONLINE && current.paymentStatus !== PaymentStatus.PAID) {
      throw new ApiError(409, 'Online payment must be captured before fulfillment can begin.', 'PAYMENT_REQUIRED_FOR_FULFILLMENT');
    }
    if (nextDeliveryStatus(current.status) !== status) throw new ApiError(409, 'Order status must advance one delivery step at a time.', 'INVALID_ORDER_TRANSITION');
    const changed = await tx.order.updateMany({ where: { id: orderId, status: current.status, ...(storeId ? { storeId } : {}) }, data: { status } });
    if (changed.count !== 1) throw new ApiError(409, 'The order status changed. Refresh and try again.', 'ORDER_STATE_CHANGED');
    await tx.orderStatusEvent.create({ data: { orderId, actorId, status, note: note?.trim() || null } });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  });
  return orderDto(order);
}

export async function adminMarkCodPaid(actorId: string, orderId: string, storeId?: string) {
  const order = await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id: orderId, ...(storeId ? { storeId } : {}) } });
    if (!existing) throw new ApiError(404, 'Order not found.', 'ORDER_NOT_FOUND');
    if (existing.paymentMethod !== PaymentMethod.COD || existing.status !== OrderStatus.DELIVERED) throw new ApiError(409, 'Only delivered cash-on-delivery orders can be marked paid.', 'PAYMENT_TRANSITION_DENIED');
    const updated = await tx.order.updateMany({ where: { id: orderId, paymentStatus: PaymentStatus.PENDING, ...(storeId ? { storeId } : {}) }, data: { paymentStatus: PaymentStatus.PAID } });
    if (!updated.count) throw new ApiError(409, 'This order is already paid or cannot be changed.', 'PAYMENT_TRANSITION_DENIED');
    const recorded = await tx.payment.updateMany({ where: { orderId, provider: 'cash_on_delivery', status: PaymentStatus.PENDING }, data: { status: PaymentStatus.PAID } });
    if (!recorded.count) throw new ApiError(409, 'Cash collection is not awaiting payment for this order.', 'PAYMENT_TRANSITION_DENIED');
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  });
  return orderDto(order);
}

export async function verifyRazorpayPayment(userId: string, input: { providerOrderId: string; providerPaymentId: string; signature: string }) {
  if (!razorpayConfigured) throw new ApiError(503, 'Online payments are not configured yet.', 'PAYMENT_NOT_CONFIGURED');
  const payment = await prisma.payment.findUnique({ where: { providerOrderId: input.providerOrderId }, include: { order: true } });
  if (!payment || payment.provider !== 'razorpay' || payment.order.userId !== userId) throw new ApiError(404, 'Payment order not found.', 'PAYMENT_NOT_FOUND');
  const gateway = getPaymentGateway();
  if (!gateway.verifyCheckoutSignature(input.providerOrderId, input.providerPaymentId, input.signature)) throw new ApiError(400, 'Payment verification failed.', 'PAYMENT_SIGNATURE_INVALID');
  const remote = await gateway.fetchPayment(input.providerPaymentId);
  if (remote.order_id !== input.providerOrderId || remote.amount !== payment.amountMinor || remote.currency !== payment.currency || remote.status !== 'captured' || remote.captured !== true) {
    throw new ApiError(409, 'The payment has not been captured for this order.', 'PAYMENT_NOT_CAPTURED');
  }
  const changed = await prisma.$transaction(async (tx) => {
    const orderChanged = await tx.order.updateMany({ where: { id: payment.orderId, userId, status: OrderStatus.PLACED, paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, data: { paymentStatus: PaymentStatus.PAID } });
    if (orderChanged.count !== 1) {
      const lateOrder = await tx.order.findUnique({ where: { id: payment.orderId } });
      if (lateOrder?.status !== OrderStatus.CANCELLED || lateOrder.paymentStatus !== PaymentStatus.CANCELLED || payment.status !== PaymentStatus.CANCELLED) return false;
      const latePaymentChanged = await tx.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.CANCELLED },
        data: { providerPaymentId: input.providerPaymentId, signatureVerified: true, status: PaymentStatus.REFUND_PENDING },
      });
      if (latePaymentChanged.count !== 1) return false;
      const queued = await tx.order.updateMany({ where: { id: payment.orderId, status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.CANCELLED }, data: { paymentStatus: PaymentStatus.REFUND_PENDING } });
      if (queued.count !== 1) throw new ApiError(409, 'The order state changed while queuing its refund.', 'PAYMENT_STATE_CHANGED');
      return 'refundQueued' as const;
    }
    const paymentChanged = await tx.payment.updateMany({ where: { id: payment.id, status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, data: { providerPaymentId: input.providerPaymentId, signatureVerified: true, status: PaymentStatus.PAID } });
    if (paymentChanged.count !== 1) throw new ApiError(409, 'The payment state changed. Refresh the order and try again.', 'PAYMENT_STATE_CHANGED');
    return true;
  });
  if (changed === 'refundQueued') return getOrder(userId, payment.orderId);
  if (!changed) {
    const latest = await prisma.payment.findUnique({ where: { id: payment.id } });
    if (latest?.status !== PaymentStatus.PAID || latest.providerPaymentId !== input.providerPaymentId) {
      throw new ApiError(409, 'This order is no longer waiting for this payment.', 'PAYMENT_STATE_CHANGED');
    }
  }
  return getOrder(userId, payment.orderId);
}

export function verifyRazorpayWebhook(rawBody: Buffer, signature: string | undefined) {
  if (!razorpayConfigured || !signature) throw new ApiError(400, 'Invalid payment webhook signature.', 'WEBHOOK_SIGNATURE_INVALID');
  const gateway = getPaymentGateway();
  if (!gateway.verifyWebhookSignature(rawBody, signature)) throw new ApiError(400, 'Invalid payment webhook signature.', 'WEBHOOK_SIGNATURE_INVALID');
}

export async function handleRazorpayWebhook(rawBody: Buffer, signature: string | undefined, eventId: string | undefined) {
  verifyRazorpayWebhook(rawBody, signature);
  if (!eventId || eventId.length > 150) throw new ApiError(400, 'Payment webhook event ID is missing.', 'WEBHOOK_EVENT_ID_MISSING');
  let event: any;
  try { event = JSON.parse(rawBody.toString('utf8')); } catch { throw new ApiError(400, 'Malformed payment webhook.', 'WEBHOOK_INVALID'); }
  const eventType = String(event.event ?? '');
  try {
    await prisma.$transaction(async (tx) => {
      await tx.paymentEvent.create({ data: { provider: 'razorpay', providerEventId: eventId, eventType } });
      if (eventType !== 'payment.captured' && eventType !== 'payment.failed') return;
      const entity = event.payload?.payment?.entity;
      if (!entity?.order_id || !entity?.id) return;
      const payment = await tx.payment.findUnique({ where: { providerOrderId: entity.order_id }, include: { order: true } });
      if (!payment) return;
      if (entity.amount !== payment.amountMinor || entity.currency !== payment.currency) return;
      if (eventType === 'payment.captured' && entity.captured === true) {
        if (payment.order.status === OrderStatus.CANCELLED && payment.order.paymentStatus === PaymentStatus.CANCELLED && payment.status === PaymentStatus.CANCELLED) {
          const paymentChanged = await tx.payment.updateMany({
            where: { id: payment.id, status: PaymentStatus.CANCELLED },
            data: { providerPaymentId: entity.id, signatureVerified: true, status: PaymentStatus.REFUND_PENDING },
          });
          if (paymentChanged.count !== 1) return;
          const orderChanged = await tx.order.updateMany({
            where: { id: payment.orderId, status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.CANCELLED },
            data: { paymentStatus: PaymentStatus.REFUND_PENDING },
          });
          if (orderChanged.count !== 1) throw new ApiError(409, 'The order state changed while queuing its refund.', 'PAYMENT_STATE_CHANGED');
          return;
        }
        if (payment.order.paymentStatus === PaymentStatus.PAID || payment.order.paymentStatus === PaymentStatus.CANCELLED || payment.order.paymentStatus === PaymentStatus.REFUNDED || payment.order.paymentStatus === PaymentStatus.REFUND_PENDING || payment.order.paymentStatus === PaymentStatus.REFUND_FAILED) return;
        const orderChanged = await tx.order.updateMany({ where: { id: payment.orderId, status: OrderStatus.PLACED, paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, data: { paymentStatus: PaymentStatus.PAID } });
        if (orderChanged.count !== 1) return;
        const paymentChanged = await tx.payment.updateMany({ where: { id: payment.id, status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, data: { providerPaymentId: entity.id, signatureVerified: true, status: PaymentStatus.PAID } });
        if (paymentChanged.count !== 1) throw new ApiError(409, 'The payment state changed while processing the webhook.', 'PAYMENT_STATE_CHANGED');
      } else if (eventType === 'payment.failed') {
        if (payment.status === PaymentStatus.PAID || payment.order.paymentStatus !== PaymentStatus.PENDING) return;
        const orderChanged = await tx.order.updateMany({ where: { id: payment.orderId, status: OrderStatus.PLACED, paymentStatus: PaymentStatus.PENDING }, data: { paymentStatus: PaymentStatus.FAILED } });
        if (orderChanged.count !== 1) return;
        const paymentChanged = await tx.payment.updateMany({ where: { id: payment.id, status: PaymentStatus.PENDING }, data: { providerPaymentId: entity.id, status: PaymentStatus.FAILED } });
        if (paymentChanged.count !== 1) throw new ApiError(409, 'The payment state changed while processing the webhook.', 'PAYMENT_STATE_CHANGED');
      }
    });
  } catch (error: any) {
    if (error?.code === 'P2002') return { received: true, duplicate: true };
    throw error;
  }
  return { received: true, duplicate: false };
}
