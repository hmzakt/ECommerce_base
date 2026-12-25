import multer from 'multer';
import { z } from 'zod';
import { AppError } from '../../../common/errors/AppError.js';
import { ErrorCodes } from '../../../common/errors/errorCodes.js';

const ALLOWED_MIME_TYPES = new Set([
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
  'application/wps-office.xls',
  'application/wps-office.xlsx',
]);

const ALLOWED_EXTENSIONS = /\.(xlsx|xls)$/i;

// Multer in-memory storage for up to 10 Excel files
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB per file
    files: 10, // Max 10 files per request
  },
  fileFilter: (req, file, cb) => {
    const isExtensionValid = ALLOWED_EXTENSIONS.test(file.originalname);
    const isMimeValid = ALLOWED_MIME_TYPES.has(file.mimetype);

    if (isExtensionValid || isMimeValid) {
      cb(null, true);
    } else {
      cb(
        new AppError(
          `Invalid file format for "${file.originalname}". Only .xls and .xlsx Excel files are allowed.`,
          400,
          ErrorCodes.VALIDATION_ERROR
        )
      );
    }
  },
});

/**
 * Multer middleware handling up to 10 files with field name 'files' or 'file'
 */
export const excelUploadMiddleware = (req, res, next) => {
  upload.any()(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError('File size exceeds the 10MB limit.', 400, ErrorCodes.VALIDATION_ERROR)
        );
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return next(
          new AppError('Maximum 10 files can be uploaded at a time.', 400, ErrorCodes.VALIDATION_ERROR)
        );
      }
      return next(new AppError(err.message, 400, ErrorCodes.VALIDATION_ERROR));
    }
    if (err) {
      return next(err);
    }

    // Standardize files onto req.files
    if (!req.files || req.files.length === 0) {
      if (req.file) {
        req.files = [req.file];
      }
    }

    next();
  });
};

/**
 * Zod schema to validate form-level defaults
 */
export const importProductSchema = z.object({
  body: z.object({
    categoryId: z
      .string()
      .uuid('Category ID must be a valid UUID')
      .optional()
      .nullable()
      .or(z.literal('')),
    price: z
      .union([z.number(), z.string()])
      .transform((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)))
      .refine((val) => val === undefined || (!isNaN(val) && val >= 0), {
        message: 'Default price must be a non-negative number',
      })
      .optional(),
    comparePrice: z
      .union([z.number(), z.string()])
      .transform((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)))
      .refine((val) => val === undefined || (!isNaN(val) && val >= 0), {
        message: 'Default compare-at price must be a non-negative number',
      })
      .optional(),
    costPrice: z
      .union([z.number(), z.string()])
      .transform((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)))
      .refine((val) => val === undefined || (!isNaN(val) && val >= 0), {
        message: 'Default cost price must be a non-negative number',
      })
      .optional(),
    brand: z.string().trim().max(100).optional(),
    isActive: z
      .union([z.boolean(), z.string()])
      .transform((val) => {
        if (typeof val === 'boolean') return val;
        return val === 'true' || val === '1';
      })
      .optional(),
    isFeatured: z
      .union([z.boolean(), z.string()])
      .transform((val) => {
        if (typeof val === 'boolean') return val;
        return val === 'true' || val === '1';
      })
      .optional(),
    duplicateStrategy: z
      .enum(['skip', 'update'])
      .default('skip'),
  }),
});

