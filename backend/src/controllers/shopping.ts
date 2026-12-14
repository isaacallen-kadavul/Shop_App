import { Router } from 'express';
import { z } from 'zod';
import { requireServiceSession, resolveShoppingOwner } from '../middleware/auth';
import * as shopping from '../services/shopping';

const router = Router();
router.use(requireServiceSession, resolveShoppingOwner);
router.get('/cart', async (req, res) => res.json(await shopping.getCart(req.ownerKey!, req.serviceStoreId!)));
router.put('/cart/items/:productId', async (req, res) => {
  const productId = z.string().uuid().parse(req.params.productId);
  const { quantity } = z.object({ quantity: z.number().int().min(0).max(99) }).parse(req.body);
  res.json(await shopping.setCartQuantity(req.ownerKey!, productId, quantity, req.serviceStoreId!));
});
router.delete('/cart', async (req, res) => res.json(await shopping.clearCart(req.ownerKey!)));
router.get('/wishlist', async (req, res) => res.json(await shopping.getWishlist(req.ownerKey!, req.serviceStoreId!)));
router.put('/wishlist/:productId', async (req, res) => res.json(await shopping.addWishlist(req.ownerKey!, z.string().uuid().parse(req.params.productId), req.serviceStoreId!)));
router.delete('/wishlist/:productId', async (req, res) => res.json(await shopping.removeWishlist(req.ownerKey!, z.string().uuid().parse(req.params.productId), req.serviceStoreId!)));

export default router;
