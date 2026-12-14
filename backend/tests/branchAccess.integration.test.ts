import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

const enabled = process.env.RUN_DB_INTEGRATION === 'true';

describe.skipIf(!enabled)('branch authorization API integration', () => {
  let prisma: any;
  let app: any;
  let server: any;
  let baseUrl: string;
  let secret: string;
  let branch1: any;
  let branch2: any;
  let superAdmin: any;
  let staff1: any;
  let staff2: any;
  let customer: any;
  let category: any;
  let product: any;
  let branch2Order: any;
  const suffix = randomUUID().replaceAll('-', '');
  const created = { stores: [] as string[], users: [] as string[], categories: [] as string[], products: [] as string[], orders: [] as string[] };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    if (!process.env.DATABASE_URL) throw new Error('Run with the project .env loaded; credentials are never printed.');
    secret = process.env.JWT_ACCESS_SECRET ?? 'integration-test-jwt-secret-with-at-least-32-characters';
    process.env.JWT_ACCESS_SECRET = secret;
    ({ prisma } = await import('../src/config/database'));
    ({ app } = await import('../src/app'));

    const [existing1, existing2] = await Promise.all([
      prisma.store.findUnique({ where: { key: 'branch-1' } }),
      prisma.store.findUnique({ where: { key: 'branch-2' } }),
    ]);
    if (existing1 || existing2) throw new Error('Refusing to modify existing branch-1/branch-2 records in the integration database.');

    branch1 = await prisma.store.create({ data: { key: 'branch-1', name: `Test branch 1 ${suffix}`, enabled: false } });
    created.stores.push(branch1.id);
    branch2 = await prisma.store.create({ data: { key: 'branch-2', name: `Test branch 2 ${suffix}`, enabled: false } });
    created.stores.push(branch2.id);
    const makeUser = async (role: string, branchId: string | null, label: string) => {
      const user = await prisma.user.create({ data: {
        email: `${label}-${suffix}@example.test`, name: `${label} ${suffix}`,
        passwordHash: 'integration-only-hash', role, branchId,
      } });
      created.users.push(user.id);
      return user;
    };
    superAdmin = await makeUser('SUPER_ADMIN', null, 'superadmin');
    staff1 = await makeUser('BRANCH_1_STAFF', branch1.id, 'staff1');
    staff2 = await makeUser('BRANCH_2_STAFF', branch2.id, 'staff2');
    customer = await makeUser('USER', null, 'customer');
    category = await prisma.category.create({ data: { slug: `access-test-${suffix}`, name: `Access ${suffix}`, imageUrl: 'https://example.test/category.png' } });
    created.categories.push(category.id);
    product = await prisma.product.create({ data: {
      slug: `access-test-${suffix}`, categoryId: category.id, name: `Access item ${suffix}`,
      imageUrl: 'https://example.test/item.png', unitLabel: 'each', priceMinor: 100, stockQuantity: 0,
    } });
    created.products.push(product.id);
    await prisma.branchInventory.createMany({ data: [branch1, branch2].map((store) => ({ storeId: store.id, productId: product.id, stockQuantity: 4 })) });
    branch2Order = await prisma.order.create({ data: {
      orderNumber: `IT${suffix.slice(0, 26)}`, userId: customer.id, storeId: branch2.id,
      paymentMethod: 'COD', subtotalMinor: 100, discountMinor: 0, deliveryFeeMinor: 0, taxMinor: 0, totalMinor: 100,
      addressSnapshot: { city: 'test fixture' },
    } });
    created.orders.push(branch2Order.id);

    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  }, 30000);

  afterAll(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close((error: Error | undefined) => error ? reject(error) : resolve()));
    if (prisma) {
      if (created.orders.length) await prisma.order.deleteMany({ where: { id: { in: created.orders } } });
      if (created.stores.length) await prisma.branchInventory.deleteMany({ where: { storeId: { in: created.stores } } });
      if (created.products.length) await prisma.product.deleteMany({ where: { id: { in: created.products } } });
      if (created.categories.length) await prisma.category.deleteMany({ where: { id: { in: created.categories } } });
      if (created.users.length) await prisma.user.deleteMany({ where: { id: { in: created.users } } });
      if (created.stores.length) await prisma.store.deleteMany({ where: { id: { in: created.stores } } });
      await prisma.$disconnect();
    }
  }, 30000);

  function token(user: any) { return jwt.sign({ role: user.role }, secret, { subject: user.id, expiresIn: '5m' }); }
  async function request(path: string, user: any) {
    return fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${token(user)}` } });
  }

  it('allows Super Admin both branches, branch staff only their branch, and denies customers', async () => {
    expect((await request(`/admin/stores/${branch1.id}/inventory`, superAdmin)).status).toBe(200);
    expect((await request(`/admin/stores/${branch2.id}/inventory`, superAdmin)).status).toBe(200);
    expect((await request(`/admin/stores/${branch1.id}/inventory`, staff1)).status).toBe(200);
    expect((await request(`/admin/stores/${branch2.id}/inventory`, staff1)).status).toBe(403);
    const deniedInventoryWrite = await fetch(`${baseUrl}/admin/stores/${branch2.id}/inventory/${product.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token(staff1)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ quantity: 1, priceMinorOverride: null, active: true, reason: 'test cross-branch denial' }),
    });
    expect(deniedInventoryWrite.status).toBe(403);
    const ownInventoryWrite = await fetch(`${baseUrl}/admin/stores/${branch1.id}/inventory/${product.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token(staff1)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ quantity: 3, priceMinorOverride: null, active: true, reason: 'test own-branch update' }),
    });
    expect(ownInventoryWrite.status).toBe(200);
    expect((await request(`/admin/stores/${branch2.id}/inventory`, staff2)).status).toBe(200);
    expect((await request(`/admin/stores/${branch1.id}/inventory`, customer)).status).toBe(403);
    expect((await request('/admin/dashboard', staff1)).status).toBe(403);
    expect((await request('/admin/branch/dashboard', customer)).status).toBe(403);
    const dashboard1 = await (await request('/admin/branch/dashboard', staff1)).json() as { totalOrders: number };
    const dashboard2 = await (await request('/admin/branch/dashboard', staff2)).json() as { totalOrders: number };
    expect(dashboard1.totalOrders).toBe(0);
    expect(dashboard2.totalOrders).toBe(1);
  });

  it('hides another branch order from staff while allowing assigned branch and Super Admin', async () => {
    expect((await request(`/admin/orders/${branch2Order.id}`, staff1)).status).toBe(404);
    expect((await request(`/admin/orders/${branch2Order.id}`, staff2)).status).toBe(200);
    expect((await request(`/admin/orders/${branch2Order.id}`, superAdmin)).status).toBe(200);
    const deniedStatusWrite = await fetch(`${baseUrl}/admin/orders/${branch2Order.id}/status`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token(staff1)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    expect(deniedStatusWrite.status).toBe(404);
    const ownStatusWrite = await fetch(`${baseUrl}/admin/orders/${branch2Order.id}/status`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token(staff2)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    expect(ownStatusWrite.status).toBe(200);
    const response = await request('/admin/orders', staff1);
    expect(response.status).toBe(200);
    const body = await response.json() as { items: Array<{ id: string }> };
    expect(body.items.some((order) => order.id === branch2Order.id)).toBe(false);
  });

  it('revokes customer service sessions after a new boundary version is published', async () => {
    // Synthetic coordinates are confined to this disposable integration fixture.
    const polygon = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };
    const saveDraft = async () => fetch(`${baseUrl}/admin/service-areas/${branch1.id}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token(superAdmin)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: `Test zone ${suffix}`, polygon }),
    });
    const firstDraftResponse = await saveDraft();
    expect(firstDraftResponse.status).toBe(201);
    const firstDraft = await firstDraftResponse.json() as { id: string };
    const publish = (versionId: string) => fetch(`${baseUrl}/admin/service-area-versions/${versionId}/publish`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token(superAdmin)}`, 'content-type': 'application/json' },
      body: '{}',
    });
    expect((await publish(firstDraft.id)).status).toBe(200);
    const resolved = await fetch(`${baseUrl}/service-area/resolve`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ latitude: 0.5, longitude: 0.5, accuracyMeters: 10 }),
    });
    const session = await resolved.json() as { eligible: boolean; serviceSession?: string };
    expect(resolved.status).toBe(200);
    expect(session.eligible).toBe(true);
    const customerCatalog = () => fetch(`${baseUrl}/catalog/products`, { headers: { 'x-service-session': session.serviceSession! } });
    expect((await customerCatalog()).status).toBe(200);

    const nextDraftResponse = await saveDraft();
    expect(nextDraftResponse.status).toBe(201);
    const nextDraft = await nextDraftResponse.json() as { id: string };
    expect((await publish(nextDraft.id)).status).toBe(200);
    expect((await customerCatalog()).status).toBe(403);
  });
});
