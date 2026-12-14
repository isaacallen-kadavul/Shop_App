import { z } from 'zod';
import { razorpayKeyModeAllowed } from './paymentConfig';

const optional = z.string().optional().default('');
const parsed = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,
  LOW_STOCK_THRESHOLD: z.coerce.number().int().nonnegative().default(10),
  CORS_ALLOWED_ORIGINS: optional,
  SMTP_HOST: optional,
  SMTP_PORT: optional,
  SMTP_SECURE: z.string().refine((v) => v === '' || v === 'true' || v === 'false').optional().default(''),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  EMAIL_FROM: optional,
  APP_BASE_URL: optional,
  DELIVERY_FEE_MINOR: z.coerce.number().int().nonnegative().default(4000),
  FREE_DELIVERY_THRESHOLD_MINOR: z.coerce.number().int().nonnegative().default(49900),
  TAX_RATE_BPS: z.coerce.number().int().min(0).max(10000).default(0),
  PAYMENT_COD_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  PAYMENT_GATEWAY: z.enum(['none', 'razorpay']).default('none'),
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  RAZORPAY_LIVE_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  ONLINE_PAYMENT_RESERVATION_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
}).safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`);
}

export const env = parsed.data;
export const smtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_PORT && env.EMAIL_FROM && env.APP_BASE_URL);
if (env.NODE_ENV === 'production') {
  const requiredSettings = [
    ['CLOUDINARY_CLOUD_NAME', env.CLOUDINARY_CLOUD_NAME],
    ['CLOUDINARY_API_KEY', env.CLOUDINARY_API_KEY],
    ['CLOUDINARY_API_SECRET', env.CLOUDINARY_API_SECRET],
    ['CORS_ALLOWED_ORIGINS', env.CORS_ALLOWED_ORIGINS],
    ['APP_BASE_URL', env.APP_BASE_URL],
    ['SMTP_HOST', env.SMTP_HOST],
    ['SMTP_PORT', env.SMTP_PORT],
    ['SMTP_SECURE', env.SMTP_SECURE],
    ['SMTP_USER', env.SMTP_USER],
    ['SMTP_PASSWORD', env.SMTP_PASSWORD],
    ['EMAIL_FROM', env.EMAIL_FROM],
    ['DELIVERY_FEE_MINOR', process.env.DELIVERY_FEE_MINOR],
    ['FREE_DELIVERY_THRESHOLD_MINOR', process.env.FREE_DELIVERY_THRESHOLD_MINOR],
    ['TAX_RATE_BPS', process.env.TAX_RATE_BPS],
    ['ONLINE_PAYMENT_RESERVATION_MINUTES', process.env.ONLINE_PAYMENT_RESERVATION_MINUTES],
    ['PAYMENT_COD_ENABLED', process.env.PAYMENT_COD_ENABLED],
    ['PAYMENT_GATEWAY', process.env.PAYMENT_GATEWAY],
  ];
  const missingSettings = requiredSettings.filter(([, value]) => value === undefined || value === '').map(([key]) => key);
  if (missingSettings.length) throw new Error(`Production configuration is missing: ${missingSettings.join(', ')}`);
  if (!env.APP_BASE_URL.startsWith('https://')) throw new Error('Production APP_BASE_URL must use HTTPS.');
}

export const razorpayConfigured = Boolean(
  env.PAYMENT_GATEWAY === 'razorpay'
  && env.RAZORPAY_KEY_ID
  && env.RAZORPAY_KEY_SECRET
  && env.RAZORPAY_WEBHOOK_SECRET
  && razorpayKeyModeAllowed(env.RAZORPAY_KEY_ID, env.RAZORPAY_LIVE_ENABLED),
);
