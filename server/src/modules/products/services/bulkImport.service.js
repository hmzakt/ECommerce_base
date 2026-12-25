import { productRepository } from '../repositories/product.repository.js';
import { categoryRepository } from '../../categories/repositories/category.repository.js';
import { excelImportService } from './excelImport.service.js';
import { imageMigrationService } from './imageMigration.service.js';
import { logger } from '../../../common/logger/index.js';

/**
 * Helper to slugify text
 */
const slugify = (text) => {
  return String(text || '')
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

/**
 * Helper to generate a unique slug
 */
const generateUniqueSlug = async (name) => {
  const baseSlug = slugify(name) || 'product';
  let slug = baseSlug;
  let counter = 1;

  while (true) {
    const existing = await productRepository.findBySlug(slug);
    if (!existing) {
      return slug;
    }
    counter++;
    slug = `${baseSlug}-${counter}`;
  }
};

/**
 * Parse numeric or return null
 */
const parseNumeric = (val) => {
  if (val === null || val === undefined || val === '') return null;
  const num = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
  return isNaN(num) ? null : num;
};

export const bulkImportService = {
  /**
   * Import multiple Excel files sequentially and aggregate results
   *
   * @param {Array<{ buffer: Buffer, originalname: string }>} files - List of uploaded files
   * @param {object} defaults - Form-level defaults (categoryId, price, etc.)
   * @returns {Promise<object>} Grand total and per-file breakdown
   */
  importMultipleFiles: async (files, defaults = {}) => {
    const fileResults = [];
    const grandTotal = {
      total: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
    };

    // Shared caches across all files in the batch
    const categoryCache = new Map();
    const imageCache = new Map();

    for (const file of files) {
      const fileReport = await bulkImportService.importSingleFile(file, defaults, {
        categoryCache,
        imageCache,
      });

      fileResults.push(fileReport);

      grandTotal.total += fileReport.total;
      grandTotal.created += fileReport.created;
      grandTotal.updated += fileReport.updated;
      grandTotal.skipped += fileReport.skipped;
      grandTotal.failed += fileReport.failed;
    }

    return {
      grandTotal,
      files: fileResults,
    };
  },

  /**
   * Import a single Excel file
   *
   * @param {{ buffer: Buffer, originalname: string }} file
   * @param {object} defaults
   * @param {object} caches
   * @returns {Promise<object>}
   */
  importSingleFile: async (file, defaults = {}, { categoryCache, imageCache } = {}) => {
    const filename = file.originalname || 'products.xlsx';
    const report = {
      filename,
      sheetName: '',
      total: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    };

    let parsed;
    try {
      parsed = excelImportService.parseExcelBuffer(file.buffer, filename);
      report.sheetName = parsed.sheetName;
      report.total = parsed.totalRows;
    } catch (err) {
      report.failed = 1;
      report.errors.push({
        row: 0,
        sku: null,
        reason: `Failed to parse Excel file: ${err.message}`,
      });
      return report;
    }

    if (parsed.rows.length === 0) {
      return report;
    }

    // Default values
    const defaultCategoryId = defaults.categoryId || null;
    const defaultPrice = defaults.price !== undefined ? parseFloat(defaults.price) : null;
    const defaultComparePrice = defaults.comparePrice ? parseFloat(defaults.comparePrice) : null;
    const defaultCostPrice = defaults.costPrice ? parseFloat(defaults.costPrice) : null;
    const defaultIsActive = defaults.isActive !== undefined ? Boolean(defaults.isActive) : true;
    const defaultIsFeatured = defaults.isFeatured !== undefined ? Boolean(defaults.isFeatured) : false;
    const duplicateStrategy = defaults.duplicateStrategy === 'update' ? 'update' : 'skip';

    // Process each row sequentially
    for (const item of parsed.rows) {
      const { rowNumber, data: row } = item;

      try {
        // 1. Validate required Product Name
        const name = (row.name || '').trim();
        if (!name) {
          report.failed++;
          report.errors.push({
            row: rowNumber,
            sku: row.sku || null,
            reason: 'Product name (or Model Name) is missing or blank',
          });
          continue;
        }

        // 2. Resolve SKU
        let sku = (row.sku || '').trim();
        if (!sku) {
          // Auto-generate SKU if none provided
          const brandPart = slugify(row.brand || 'PRD').toUpperCase().slice(0, 10);
          const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
          sku = `IMP-${brandPart}-${Date.now().toString(36).toUpperCase()}-${rand}`;
        }
        sku = sku.slice(0, 50); // Ensure within DB varchar limit

        // 3. Check SKU Uniqueness / Duplicate handling
        const existingProduct = await productRepository.findBySku(sku);

        if (existingProduct) {
          if (duplicateStrategy === 'skip') {
            report.skipped++;
            report.errors.push({
              row: rowNumber,
              sku,
              reason: 'SKU already exists in catalogue (skipped per policy)',
            });
            continue;
          }

          // Duplicate strategy is UPDATE
          let imagesToUpdate = undefined;
          if (row.imageUrls && row.imageUrls.length > 0) {
            const imageResult = await imageMigrationService.migrateRowImages(row.imageUrls, {
              folder: 'products/imported',
              cache: imageCache,
            });
            if (imageResult.images.length > 0) {
              imagesToUpdate = imageResult.images;
            }
          }

          const weight = parseNumeric(row.weight);
          const length = parseNumeric(row.length);
          const breadth = parseNumeric(row.breadth);
          const height = parseNumeric(row.height);

          await productRepository.update(existingProduct.id, {
            name,
            brand: (row.brand || existingProduct.brand || 'Generic').trim(),
            description: row.description || existingProduct.description,
            shortDescription: row.shortDescription || existingProduct.shortDescription,
            weight: weight !== null ? weight : existingProduct.weight,
            length: length !== null ? length : existingProduct.length,
            breadth: breadth !== null ? breadth : existingProduct.breadth,
            height: height !== null ? height : existingProduct.height,
            images: imagesToUpdate,
          });

          report.updated++;
          continue;
        }

        // 4. Resolve Brand
        const brand = (row.brand || defaults.brand || 'Generic').trim();

        // 5. Resolve Category
        let categoryId = null;
        if (row.categoryName) {
          const catKey = row.categoryName.toLowerCase().trim();
          if (categoryCache && categoryCache.has(catKey)) {
            categoryId = categoryCache.get(catKey);
          } else {
            const foundCategory = await categoryRepository.findByName(row.categoryName);
            if (foundCategory) {
              categoryId = foundCategory.id;
              if (categoryCache) categoryCache.set(catKey, categoryId);
            }
          }
        }

        // Fallback to form default category
        if (!categoryId && defaultCategoryId) {
          categoryId = defaultCategoryId;
        }

        if (!categoryId) {
          report.failed++;
          report.errors.push({
            row: rowNumber,
            sku,
            reason: `Category "${row.categoryName || 'Unknown'}" could not be resolved, and no default category was selected.`,
          });
          continue;
        }

        // 6. Resolve Price
        let price = parseNumeric(row.price);
        if (price === null && defaultPrice !== null && !isNaN(defaultPrice)) {
          price = defaultPrice;
        }

        if (price === null || price < 0) {
          report.failed++;
          report.errors.push({
            row: rowNumber,
            sku,
            reason: 'Price is missing or invalid in sheet and no valid default price was set',
          });
          continue;
        }

        // 7. Resolve Compare Price & Cost Price
        let compareAtPrice = parseNumeric(row.comparePrice);
        if (compareAtPrice === null && defaultComparePrice !== null && !isNaN(defaultComparePrice)) {
          compareAtPrice = defaultComparePrice;
        }
        if (compareAtPrice !== null && compareAtPrice < price) {
          compareAtPrice = null;
        }

        let costPrice = parseNumeric(row.costPrice);
        if (costPrice === null && defaultCostPrice !== null && !isNaN(defaultCostPrice)) {
          costPrice = defaultCostPrice;
        }

        // 8. Resolve Dimensions & Weight
        const weight = parseNumeric(row.weight);
        const length = parseNumeric(row.length);
        const breadth = parseNumeric(row.breadth);
        const height = parseNumeric(row.height);

        // 9. Resolve Flags
        let isActive = defaultIsActive;
        if (row.isActive !== undefined && row.isActive !== '') {
          isActive = String(row.isActive).toLowerCase() === 'true' || row.isActive === '1' || row.isActive === 1;
        }

        let isFeatured = defaultIsFeatured;
        if (row.isFeatured !== undefined && row.isFeatured !== '') {
          isFeatured = String(row.isFeatured).toLowerCase() === 'true' || row.isFeatured === '1' || row.isFeatured === 1;
        }

        // 10. New Product: Migrate Images to Cloudinary
        let productImages = [];
        if (row.imageUrls && row.imageUrls.length > 0) {
          const imageResult = await imageMigrationService.migrateRowImages(row.imageUrls, {
            folder: 'products/imported',
            cache: imageCache,
          });

          if (!imageResult.success) {
            report.failed++;
            report.errors.push({
              row: rowNumber,
              sku,
              reason: `Image upload to Cloudinary failed: ${imageResult.error}`,
            });
            continue;
          }

          productImages = imageResult.images;
        }

        // 11. Generate Unique Slug
        const slug = await generateUniqueSlug(name);

        // 12. Create Product in DB
        await productRepository.create({
          name,
          slug,
          sku,
          brand,
          description: row.description || null,
          shortDescription: row.shortDescription || null,
          price,
          compareAtPrice,
          costPrice,
          categoryId,
          isActive,
          isFeatured,
          weight,
          length,
          breadth,
          height,
          images: productImages,
        });

        report.created++;
      } catch (rowErr) {
        logger.error(`Error importing row ${rowNumber} (SKU: ${row?.sku}): ${rowErr.message}`);
        report.failed++;
        report.errors.push({
          row: rowNumber,
          sku: row?.sku || null,
          reason: rowErr.message || 'Unknown database error occurred',
        });
      }
    }

    return report;
  },
};
