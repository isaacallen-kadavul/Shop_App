import { z } from 'zod';

const addressFields = {
  label: z.string().trim().min(1).max(40),
  recipientName: z.string().trim().min(1).max(100),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{10,18}$/),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional().nullable(),
  locality: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  postalCode: z.string().trim().regex(/^[0-9]{6}$/),
  deliveryNotes: z.string().trim().max(300).optional().nullable(),
  deliveryLatitude: z.number().min(-90).max(90).optional().nullable(),
  deliveryLongitude: z.number().min(-180).max(180).optional().nullable(),
  isDefault: z.boolean().optional(),
};

export const addressSchema = z.object(addressFields);
export const checkoutSchema = z.object({ addressId: z.string().uuid(), paymentMethod: z.enum(['COD', 'ONLINE']) });
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) });
export const adminOrderQuerySchema = pageSchema.extend({ status: z.enum(['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']).optional() });
