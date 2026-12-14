import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { prisma } from './config/database';
import authRoutes from './controllers/auth';
import catalogRoutes from './controllers/catalog';
import shoppingRoutes from './controllers/shopping';
import commerceRoutes, { adminCommerceRoutes, razorpayWebhook } from './controllers/commerce';
import adminRoutes from './controllers/admin';
import serviceAreaRoutes from './controllers/serviceArea';
import { ApiError, errorHandler, notFound } from './middleware/errors';

export const app = express();
const allowedOrigins = env.CORS_ALLOWED_ORIGINS.split(',').map((v) => v.trim()).filter(Boolean);

app.disable('x-powered-by');
app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
app.use(helmet());
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true);
  callback(new ApiError(403, 'This origin is not allowed.', 'CORS_ORIGIN_DENIED'));
} }));
app.use(pinoHttp({ redact: ['req.headers.authorization', 'req.headers.x-guest-token', 'req.body.password', 'req.body.refreshToken', 'req.body.email', 'req.body.token'] }));
app.use('/api/v1/payments/webhooks/razorpay', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }), express.raw({ type: 'application/json', limit: '256kb' }), razorpayWebhook);
app.use(express.json({ limit: '100kb' }));
app.get('/api/v1/health', async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: 'ok', database: 'ok', timestamp: new Date().toISOString() });
});
app.use('/api/v1/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }), authRoutes);
app.use('/api/v1/catalog', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }), catalogRoutes);
app.use('/api/v1/service-area', rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }), serviceAreaRoutes);
app.use('/api/v1/admin', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }), adminRoutes);
app.use('/api/v1/admin', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }), adminCommerceRoutes);
app.use('/api/v1', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }), commerceRoutes);
app.use('/api/v1', rateLimit({ windowMs: 60 * 1000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false }), shoppingRoutes);
app.use(notFound);
app.use(errorHandler);
