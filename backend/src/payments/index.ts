import { env, razorpayConfigured } from '../config/env';
import { ApiError } from '../middleware/errors';
import type { PaymentGateway } from './gateway';
import { RazorpayGateway } from './razorpay';

export function getPaymentGateway(): PaymentGateway {
  if (!razorpayConfigured) throw new ApiError(503, 'Online payments are not configured yet.', 'PAYMENT_NOT_CONFIGURED');
  switch (env.PAYMENT_GATEWAY) {
    case 'razorpay': return new RazorpayGateway();
    case 'none': throw new ApiError(503, 'Online payments are not configured yet.', 'PAYMENT_NOT_CONFIGURED');
  }
  throw new ApiError(503, 'The configured payment gateway is unavailable.', 'PAYMENT_GATEWAY_UNAVAILABLE');
}
