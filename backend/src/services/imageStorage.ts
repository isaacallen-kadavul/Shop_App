import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';
import { ApiError } from '../middleware/errors';

export type ImageFolder = 'freshcart/products' | 'freshcart/categories';

export async function uploadImage(buffer: Buffer, folder: ImageFolder) {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new ApiError(503, 'Image uploads are not configured on this server.', 'IMAGE_STORAGE_NOT_CONFIGURED');
  }

  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });

  return new Promise<{ imageUrl: string; publicId: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp', 'avif'],
        unique_filename: true,
        overwrite: false,
      },
      (error, result) => {
        if (error || !result) {
          reject(new ApiError(502, 'Image upload failed. Check the image and try again.', 'IMAGE_UPLOAD_FAILED'));
          return;
        }
        resolve({ imageUrl: result.secure_url, publicId: result.public_id });
      },
    );
    stream.end(buffer);
  });
}
