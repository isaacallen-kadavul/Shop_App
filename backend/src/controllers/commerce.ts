import { Router } from 'express';
import { OrderStatus } from '@prisma/client';
import { z } from 'zod';
import { authenticate, requireOrderStaff, requireServiceSession } from '../middleware/auth';
import { isSuperAdmin } from '../security/branchAccess';
import { addressSchema, adminOrderQuerySchema, checkoutSchema, pageSchema } from '../commerceSchemas';
import * as commerce from '../services/commerce';

const router = Router();
const uuidParam = (value: string | string[]) => z.string().uuid().parse(String(value));

router.get('/addresses', authenticate, async (req, res) => res.json({ items: await commerce.listAddresses(req.auth!.userId) }));
router.post('/addresses', authenticate, async (req, res) => res.status(201).json(await commerce.createAddress(req.auth!.userId, addressSchema.parse(req.body))));
router.put('/addresses/:addressId', authenticate, async (req, res) => res.json(await commerce.updateAddress(req.auth!.userId, uuidParam(req.params.addressId), addressSchema.parse(req.body))));
router.delete('/addresses/:addressId', authenticate, async (req, res) => {
  await commerce.deleteAddress(req.auth!.userId, uuidParam(req.params.addressId));
  res.status(204).end();
});

router.get('/checkout/quote', authenticate, requireServiceSession, async (req, res) => res.json(await commerce.checkoutQuote(req.auth!.userId, req.serviceStoreId!)));
router.post('/orders/checkout', authenticate, requireServiceSession, async (req, res) => {
  const input = checkoutSchema.parse(req.body);
  res.status(201).json(await commerce.placeOrder(req.auth!.userId, input.addressId, input.paymentMethod, req.serviceStoreId!, req.serviceBoundaryVersion!));
});
router.get('/orders', authenticate, async (req, res) => {
  const page = pageSchema.parse(req.query);
  res.json(await commerce.listOrders(req.auth!.userId, page.page, page.limit));
});
router.get('/orders/:orderId', authenticate, async (req, res) => res.json(await commerce.getOrder(req.auth!.userId, uuidParam(req.params.orderId))));
router.post('/orders/:orderId/payment', authenticate, async (req, res) => res.json(await commerce.getOrderPayment(req.auth!.userId, uuidParam(req.params.orderId))));
router.post('/orders/:orderId/cancel', authenticate, async (req, res) => res.json(await commerce.cancelOrder(req.auth!.userId, uuidParam(req.params.orderId))));
router.post('/payments/razorpay/verify', authenticate, async (req, res) => {
  const input = z.object({ providerOrderId: z.string().min(1).max(100), providerPaymentId: z.string().min(1).max(100), signature: z.string().regex(/^[a-f0-9]{64}$/i) }).parse(req.body);
  res.json({ order: await commerce.verifyRazorpayPayment(req.auth!.userId, input) });
});

export const adminCommerceRoutes = Router();
adminCommerceRoutes.use(authenticate);
adminCommerceRoutes.get('/orders', requireOrderStaff, async (req, res) => {
  const query = adminOrderQuerySchema.parse(req.query);
  const storeId = isSuperAdmin(req.auth!.role) ? undefined : req.auth!.branchId!;
  res.json(await commerce.adminListOrders(query.status, query.page, query.limit, storeId));
});
adminCommerceRoutes.get('/orders/:orderId', requireOrderStaff, async (req, res) => res.json(await commerce.adminGetOrder(uuidParam(req.params.orderId), isSuperAdmin(req.auth!.role) ? undefined : req.auth!.branchId!)));
adminCommerceRoutes.patch('/orders/:orderId/status', requireOrderStaff, async (req, res) => {
  const input = z.object({ status: z.nativeEnum(OrderStatus), note: z.string().trim().max(300).optional() }).parse(req.body);
  res.json(await commerce.adminUpdateOrderStatus(req.auth!.userId, uuidParam(req.params.orderId), input.status, input.note, isSuperAdmin(req.auth!.role) ? undefined : req.auth!.branchId!));
});
adminCommerceRoutes.post('/orders/:orderId/cod-payment', requireOrderStaff, async (req, res) => res.json(await commerce.adminMarkCodPaid(req.auth!.userId, uuidParam(req.params.orderId), isSuperAdmin(req.auth!.role) ? undefined : req.auth!.branchId!)));

export const razorpayWebhook = Router();
razorpayWebhook.post('/', async (req, res) => {
  if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: { code: 'WEBHOOK_INVALID', message: 'Expected raw payment webhook body.' } });
  res.json(await commerce.handleRazorpayWebhook(req.body, req.header('x-razorpay-signature'), req.header('x-razorpay-event-id')));
});

export default router;
