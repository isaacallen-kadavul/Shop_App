import { Router } from 'express';
import { z } from 'zod';
import * as serviceArea from '../services/serviceArea';

const router = Router();
router.post('/resolve', async (req, res) => {
  const input = z.object({ latitude: z.number(), longitude: z.number(), accuracyMeters: z.number() }).parse(req.body);
  res.json(await serviceArea.resolveServiceArea(input.latitude, input.longitude, input.accuracyMeters));
});

export default router;
