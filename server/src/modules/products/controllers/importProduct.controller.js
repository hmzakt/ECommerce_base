import { bulkImportService } from '../services/bulkImport.service.js';
import { categoryRepository } from '../../categories/repositories/category.repository.js';
import { sendSuccess } from '../../../common/utils/response.js';
import { AppError } from '../../../common/errors/AppError.js';
import { ErrorCodes } from '../../../common/errors/errorCodes.js';

export const importProductController = {
  /**
   * Bulk import products from one or more Excel files
   * POST /api/v1/admin/products/import
   */
  importProducts: async (req, res) => {
    const files = req.files || [];

    if (!files || files.length === 0) {
      throw AppError.badRequest(
        'Please upload at least one Excel file (.xls or .xlsx).',
        ErrorCodes.VALIDATION_ERROR
      );
    }

    const {
      categoryId,
      price,
      comparePrice,
      costPrice,
      brand,
      isActive,
      isFeatured,
      duplicateStrategy,
    } = req.body;

    // If a default categoryId was supplied, verify it exists
    if (categoryId && categoryId.trim() !== '') {
      const categoryExists = await categoryRepository.findById(categoryId);
      if (!categoryExists) {
        throw AppError.badRequest(
          'The selected default category does not exist.',
          ErrorCodes.NOT_FOUND
        );
      }
    }

    const defaults = {
      categoryId: categoryId && categoryId.trim() !== '' ? categoryId : null,
      price,
      comparePrice,
      costPrice,
      brand,
      isActive,
      isFeatured,
      duplicateStrategy: duplicateStrategy || 'skip',
    };

    const result = await bulkImportService.importMultipleFiles(files, defaults);

    return sendSuccess(res, {
      message: `Processed ${result.files.length} file(s): ${result.grandTotal.created} product(s) created, ${result.grandTotal.updated} updated, ${result.grandTotal.skipped} skipped, ${result.grandTotal.failed} failed.`,
      data: result,
      statusCode: 200,
    });
  },
};

