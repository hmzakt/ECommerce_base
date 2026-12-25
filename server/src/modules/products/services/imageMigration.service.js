import { v2 as cloudinary } from 'cloudinary';
import { logger } from '../../../common/logger/index.js';

/**
 * Image Migration Service
 *
 * Fetches external images (from Flipkart, Amazon, or any external CDN)
 * and uploads them directly to Cloudinary storage.
 */
export const imageMigrationService = {
  /**
   * Migrate a single image URL to Cloudinary
   * @param {string} url - External image URL
   * @param {object} options
   * @param {string} [options.folder='products/imported']
   * @param {Map<string, string>} [options.cache] - Cache mapping originalUrl -> cloudinaryUrl
   * @returns {Promise<{ success: boolean, url: string|null, error?: string }>}
   */
  migrateSingleUrl: async (url, { folder = 'products/imported', cache } = {}) => {
    if (!url || typeof url !== 'string') {
      return { success: false, url: null, error: 'Invalid URL provided' };
    }

    const trimmedUrl = url.trim();

    // If already hosted on Cloudinary, reuse as-is
    if (trimmedUrl.includes('res.cloudinary.com')) {
      return { success: true, url: trimmedUrl };
    }

    // Check cache to avoid duplicate uploads
    if (cache && cache.has(trimmedUrl)) {
      return { success: true, url: cache.get(trimmedUrl) };
    }

    try {
      const uploadResult = await cloudinary.uploader.upload(trimmedUrl, {
        folder,
        resource_type: 'image',
        timeout: 20000, // 20s timeout per image
        unique_filename: true,
        overwrite: false,
      });

      const secureUrl = uploadResult.secure_url;
      if (cache) {
        cache.set(trimmedUrl, secureUrl);
      }

      return { success: true, url: secureUrl };
    } catch (err) {
      const errorMsg = err?.message || err?.error?.message || 'Cloudinary upload failed';
      logger.warn(`Failed to migrate image "${trimmedUrl}" to Cloudinary: ${errorMsg}`);
      return { success: false, url: null, error: errorMsg };
    }
  },

  /**
   * Migrate all images for a product row sequentially
   * @param {string[]} imageUrls - Array of image URLs
   * @param {object} options
   * @param {string} [options.folder='products/imported']
   * @param {Map<string, string>} [options.cache]
   * @returns {Promise<{ success: boolean, mainImageUrl: string|null, images: Array<{ url: string, alt?: string, displayOrder: number }>, error?: string }>}
   */
  migrateRowImages: async (imageUrls = [], options = {}) => {
    if (!imageUrls || imageUrls.length === 0) {
      return { success: true, mainImageUrl: null, images: [] };
    }

    const migratedList = [];
    let mainImageError = null;

    for (let i = 0; i < imageUrls.length; i++) {
      const originalUrl = imageUrls[i];
      const result = await imageMigrationService.migrateSingleUrl(originalUrl, options);

      if (result.success && result.url) {
        migratedList.push({
          url: result.url,
          displayOrder: migratedList.length + 1,
        });
      } else if (i === 0) {
        // First image failed
        mainImageError = result.error || 'Main image failed to upload to Cloudinary';
      }
    }

    // If main image was provided but failed to upload to Cloudinary
    if (imageUrls.length > 0 && migratedList.length === 0 && mainImageError) {
      return {
        success: false,
        mainImageUrl: null,
        images: [],
        error: mainImageError,
      };
    }

    return {
      success: true,
      mainImageUrl: migratedList.length > 0 ? migratedList[0].url : null,
      images: migratedList,
    };
  },
};
