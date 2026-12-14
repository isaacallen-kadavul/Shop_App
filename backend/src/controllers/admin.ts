import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { authenticate, requireAdmin, requireBranchStaff, requireStoreAccess } from '../middleware/auth';
import { ApiError } from '../middleware/errors';
import { getBranchDashboard, getDashboard } from '../services/admin';
import { uploadImage } from '../services/imageStorage';
import * as serviceArea from '../services/serviceArea';

const router = Router();
const acceptedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const receiveImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!acceptedMimeTypes.has(file.mimetype)) {
      callback(new ApiError(400, 'Upload a JPEG, PNG, WebP, or AVIF image.', 'INVALID_IMAGE_TYPE'));
      return;
    }
    callback(null, true);
  },
}).single('image');

function parseImageUpload(req: Parameters<typeof receiveImage>[0], res: Parameters<typeof receiveImage>[1], next: Parameters<typeof receiveImage>[2]) {
  receiveImage(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(413, 'Image must be 5 MB or smaller.', 'IMAGE_TOO_LARGE'));
    }
    if (error instanceof multer.MulterError) return next(new ApiError(400, 'Upload one image using the image field.', 'INVALID_IMAGE_UPLOAD'));
    next(error);
  });
}

router.get('/dashboard', authenticate, requireAdmin, async (_req, res) => res.json(await getDashboard()));
router.get('/branch/dashboard', authenticate, requireBranchStaff, async (req, res) => res.json(await getBranchDashboard(req.auth!.branchId!)));
router.get('/staff', authenticate, requireAdmin, async (_req, res) => res.json(await serviceArea.listStaff()));
router.patch('/staff/:userId/role', authenticate, requireAdmin, async (req, res) => {
  const userId = z.string().uuid().parse(req.params.userId);
  if (userId === req.auth!.userId) throw new ApiError(409, 'You cannot change your own administrator role.', 'SELF_ROLE_CHANGE_DENIED');
  const { role } = z.object({ role: z.enum(['USER', 'SUPER_ADMIN', 'BRANCH_1_STAFF', 'BRANCH_2_STAFF']) }).parse(req.body);
  res.json(await serviceArea.assignStaffRole(userId, role));
});
router.get('/service-areas', authenticate, requireAdmin, async (_req, res) => res.json(await serviceArea.getServiceAreas()));
router.get('/stores', authenticate, requireAdmin, async (_req, res) => res.json(await serviceArea.listStores()));
router.post('/stores', authenticate, requireAdmin, async (req, res) => {
  const input = z.object({ key: z.enum(['branch-1', 'branch-2']), name: z.string().trim().min(2).max(100) }).parse(req.body);
  res.status(201).json(await serviceArea.saveStore(input.key, input.name));
});
router.patch('/stores/:storeId/pin', authenticate, requireAdmin, async (req, res) => {
  const storeId = z.string().uuid().parse(req.params.storeId);
  const input = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).parse(req.body);
  res.json(await serviceArea.updateStorePin(storeId, input.latitude, input.longitude));
});
router.put('/service-areas/:storeId', authenticate, requireAdmin, async (req, res) => {
  const storeId = z.string().uuid().parse(req.params.storeId);
  const input = z.object({ name: z.string().trim().min(2).max(100), polygon: z.unknown() }).parse(req.body);
  res.status(201).json(await serviceArea.saveZoneDraft({ storeId, ...input, createdById: req.auth!.userId }));
});
router.patch('/service-area-versions/:versionId/publish', authenticate, requireAdmin, async (req, res) => {
  const versionId = z.string().uuid().parse(req.params.versionId);
  res.json(await serviceArea.publishZoneVersion(versionId, req.auth!.userId));
});
router.patch('/service-areas/:zoneId/publish', authenticate, requireAdmin, async (req, res) => {
  const zoneId = z.string().uuid().parse(req.params.zoneId);
  const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
  if (enabled) throw new ApiError(409, 'Publish a saved draft version to enable a service area.', 'SERVICE_AREA_DRAFT_REQUIRED');
  res.json(await serviceArea.disableZone(zoneId));
});
router.get('/stores/:storeId/inventory', authenticate, requireStoreAccess('storeId'), async (req, res) => {
  const storeId = z.string().uuid().parse(req.params.storeId);
  res.json(await serviceArea.getBranchInventory(storeId));
});
router.patch('/stores/:storeId/inventory/:productId', authenticate, requireStoreAccess('storeId'), async (req, res) => {
  const storeId = z.string().uuid().parse(req.params.storeId);
  const productId = z.string().uuid().parse(req.params.productId);
  const input = z.object({ quantity: z.number().int().min(0).max(1_000_000), priceMinorOverride: z.number().int().min(0).nullable(), active: z.boolean(), reason: z.string().trim().min(1).max(300) }).parse(req.body);
  res.json(await serviceArea.adjustBranchInventory(storeId, productId, req.auth!.userId, input));
});
router.post('/uploads/:kind', authenticate, requireAdmin, parseImageUpload, async (req, res) => {
  if (!req.file) throw new ApiError(400, 'Choose an image to upload.', 'IMAGE_REQUIRED');
  const kind = z.enum(['products', 'categories']).parse(req.params.kind);
  const folder = kind === 'products' ? 'freshcart/products' : 'freshcart/categories';
  res.status(201).json(await uploadImage(req.file.buffer, folder));
});

export default router;
