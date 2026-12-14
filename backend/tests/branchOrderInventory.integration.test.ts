import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const enabled = process.env.RUN_DB_INTEGRATION === 'true';

describe.skipIf(!enabled)('branch order inventory integration', () => {
  let prisma: any;
  let commerce: any;
  let OrderStatus: any;
  let PaymentMethod: any;
  let PaymentStatus: any;
  const fixtures: any[] = [];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = process.env.INTEGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    if (!process.env.DATABASE_URL) throw new Error('Set INTEGRATION_DATABASE_URL to a migrated disposable PostgreSQL database.');
    process.env.JWT_ACCESS_SECRET ??= 'integration-test-jwt-secret-with-at-least-32-characters';
    process.env.PAYMENT_COD_ENABLED = 'true';
    process.env.PAYMENT_GATEWAY = 'none';
    ({ prisma } = await import('../src/config/database'));
    commerce = await import('../src/services/commerce');
    ({ OrderStatus, PaymentMethod, PaymentStatus } = await import('@prisma/client'));
  });

  afterEach(async () => {
    for (const fixture of fixtures.splice(0)) {
      await prisma.order.deleteMany({ where: { storeId: fixture.store.id } });
      await prisma.shoppingCart.deleteMany({ where: { ownerKey: { in: fixture.users.map((user: any) => `u:${user.id}`) } } });
      await prisma.serviceZone.deleteMany({ where: { storeId: fixture.store.id } });
      await prisma.branchInventory.deleteMany({ where: { storeId: fixture.store.id } });
      await prisma.store.deleteMany({ where: { id: fixture.store.id } });
      await prisma.product.deleteMany({ where: { id: fixture.product.id } });
      await prisma.category.deleteMany({ where: { id: fixture.category.id } });
      await prisma.address.deleteMany({ where: { id: { in: fixture.addresses.map((address: any) => address.id) } } });
      await prisma.user.deleteMany({ where: { id: { in: fixture.users.map((user: any) => user.id) } } });
    }
  });

  afterAll(async () => { await prisma?.$disconnect(); });

  async function createFixture(stock: number, quantities: number[]) {
    const suffix = randomUUID().replaceAll('-', '');
    const store = await prisma.store.create({ data: { key: `order-test-${suffix.slice(0, 24)}`, name: `Order test ${suffix}`, enabled: true, boundaryVersion: 1 } });
    const category = await prisma.category.create({ data: { slug: `order-test-${suffix}`, name: 'Integration test', imageUrl: 'https://example.test/category.png' } });
    const product = await prisma.product.create({ data: { slug: `order-test-${suffix}`, categoryId: category.id, name: 'Integration stock item', imageUrl: 'https://example.test/item.png', unitLabel: 'each', priceMinor: 1000, compareAtMinor: 1200, stockQuantity: 0 } });
    await prisma.branchInventory.create({ data: { storeId: store.id, productId: product.id, stockQuantity: stock, priceMinorOverride: 750, active: true } });
    await prisma.serviceZone.create({ data: {
      storeId: store.id, name: 'test-only-zone', approved: true, enabled: true, boundaryVersion: 1,
      polygon: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
    } });
    const users = [];
    const addresses = [];
    for (let index = 0; index < quantities.length; index++) {
      const user = await prisma.user.create({ data: { email: `${suffix}-${index}@example.test`, name: `Test ${index}`, passwordHash: 'integration-only-hash' } });
      const address = await prisma.address.create({ data: {
        userId: user.id, label: 'Test', recipientName: user.name, phone: '9000000000',
        line1: '1 Test Lane', locality: 'Integration', city: 'Test City', state: 'Test State', postalCode: '600001',
        deliveryLatitude: 0.5, deliveryLongitude: 0.5,
      } });
      const cart = await prisma.shoppingCart.create({ data: { ownerKey: `u:${user.id}` } });
      await prisma.cartItem.create({ data: { cartId: cart.id, productId: product.id, quantity: quantities[index] } });
      users.push(user);
      addresses.push(address);
    }
    const fixture = { store, category, product, users, addresses };
    fixtures.push(fixture);
    return fixture;
  }

  it('stores the branch price snapshot and restores stock only once on eligible cancellation', async () => {
    const fixture = await createFixture(3, [2]);
    const { user } = fixture.users[0] ? { user: fixture.users[0] } : { user: null };
    const address = fixture.addresses[0];
    const result = await commerce.placeOrder(user.id, address.id, PaymentMethod.COD, fixture.store.id, fixture.store.boundaryVersion);
    const orderId = result.order.id;
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    expect(order.storeId).toBe(fixture.store.id);
    expect(order.items[0].unitPriceMinor).toBe(750);
    expect((await prisma.branchInventory.findUniqueOrThrow({ where: { storeId_productId: { storeId: fixture.store.id, productId: fixture.product.id } } })).stockQuantity).toBe(1);

    await commerce.cancelOrder(user.id, orderId);
    await expect(commerce.cancelOrder(user.id, orderId)).rejects.toMatchObject({ code: 'ORDER_CANNOT_BE_CANCELLED' });
    const inventory = await prisma.branchInventory.findUniqueOrThrow({ where: { storeId_productId: { storeId: fixture.store.id, productId: fixture.product.id } } });
    expect(inventory.stockQuantity).toBe(3);
    expect(await prisma.branchInventoryAdjustment.count({ where: { inventoryId: inventory.id } })).toBe(2);
  });

  it('allows only one of two simultaneous orders to reserve the final unit', async () => {
    const fixture = await createFixture(1, [1, 1]);
    const attempts = await Promise.allSettled(fixture.users.map((user: any, index: number) =>
      commerce.placeOrder(user.id, fixture.addresses[index].id, PaymentMethod.COD, fixture.store.id, fixture.store.boundaryVersion),
    ));
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    const inventory = await prisma.branchInventory.findUniqueOrThrow({ where: { storeId_productId: { storeId: fixture.store.id, productId: fixture.product.id } } });
    expect(inventory.stockQuantity).toBe(0);
    expect(inventory.stockQuantity).toBeGreaterThanOrEqual(0);
    expect(await prisma.order.count({ where: { storeId: fixture.store.id } })).toBe(1);
  });
});
