import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  excelImportService,
  normalizeHeader,
  isValidImageUrl,
  buildCompositeDescription,
} from '../../src/modules/products/services/excelImport.service.js';
import { bulkImportService } from '../../src/modules/products/services/bulkImport.service.js';
import { productRepository } from '../../src/modules/products/repositories/product.repository.js';
import { categoryRepository } from '../../src/modules/categories/repositories/category.repository.js';
import { imageMigrationService } from '../../src/modules/products/services/imageMigration.service.js';

describe('Excel Import Service Unit Tests', () => {
  test('normalizeHeader normalizes case, spaces, and punctuation', () => {
    assert.equal(normalizeHeader('Model Name'), 'modelname');
    assert.equal(normalizeHeader('  Seller SKU ID  '), 'sellerskuid');
    assert.equal(normalizeHeader('Main Image URL'), 'mainimageurl');
    assert.equal(normalizeHeader('Price (₹)'), 'price');
    assert.equal(normalizeHeader(null), '');
  });

  test('isValidImageUrl identifies valid HTTP/HTTPS URLs and filters templates', () => {
    assert.equal(isValidImageUrl('https://img.fkcdn.com/image.jpg'), true);
    assert.equal(isValidImageUrl('http://example.com/pic.png'), true);
    assert.equal(isValidImageUrl('ftp://invalid.com/file'), false);
    assert.equal(isValidImageUrl('not-a-url'), false);
    assert.equal(isValidImageUrl('http://www.company.com/images/SKUID_image.jpeg'), false);
  });

  test('buildCompositeDescription appends extra attributes cleanly', () => {
    const desc = buildCompositeDescription('Basic description.', {
      idealFor: 'Men::Women',
      form: 'Gel',
      fragrance: 'Rose',
    });

    assert.ok(desc.includes('Basic description.'));
    assert.ok(desc.includes('• Ideal For: Men, Women'));
    assert.ok(desc.includes('• Form: Gel'));
    assert.ok(desc.includes('• Fragrance: Rose'));
  });

  test('parseExcelBuffer parses generic single-sheet workbook', () => {
    const headers = ['name', 'sku', 'brand', 'price', 'mainImageUrl', 'description'];
    const row1 = ['Luxury Scented Candle', 'CANDLE-01', 'Maison', 1299, 'https://example.com/candle.jpg', 'Soy wax candle'];
    const row2 = ['Linen Room Spray', 'SPRAY-01', 'Maison', 799, 'https://example.com/spray.jpg', 'Natural mist'];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, row1, row2]);
    XLSX.utils.book_append_sheet(wb, ws, 'Products');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const result = excelImportService.parseExcelBuffer(buffer, 'test.xlsx');
    assert.equal(result.totalRows, 2);
    assert.equal(result.rows[0].data.name, 'Luxury Scented Candle');
    assert.equal(result.rows[0].data.sku, 'CANDLE-01');
    assert.equal(result.rows[0].data.price, '1299');
    assert.equal(result.rows[0].data.mainImageUrl, 'https://example.com/candle.jpg');
    assert.equal(result.rows[1].data.name, 'Linen Room Spray');
  });

  test('parseExcelBuffer skips instruction/metadata rows in marketplace templates', () => {
    const headers = ['Model Name', 'Seller SKU ID', 'Brand', 'Main Image URL'];
    const instructionRow1 = ['Single - Text\nUsed For: ID, Title', 'Text - limited to 64 chars', 'Single - Text', 'URL'];
    const instructionRow2 = ['Please write few lines describing...', 'To be filled by seller', 'Single - Text', 'URL'];
    const validDataRow = ['Rose Body Wash Gel', 'BW-ROSE-001', 'Elecsera', 'https://img.fkcdn.com/rose.jpg'];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, instructionRow1, instructionRow2, validDataRow]);
    XLSX.utils.book_append_sheet(wb, ws, 'Catalogue');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const result = excelImportService.parseExcelBuffer(buffer, 'flipkart.xlsx');
    assert.equal(result.totalRows, 1);
    assert.equal(result.rows[0].data.name, 'Rose Body Wash Gel');
    assert.equal(result.rows[0].data.sku, 'BW-ROSE-001');
    assert.equal(result.rows[0].data.brand, 'Elecsera');
  });
});

describe('Bulk Import Service Orchestration Unit Tests', () => {
  test('importSingleFile creates new products with resolved category and price defaults', async () => {
    const originalFindBySku = productRepository.findBySku;
    const originalFindBySlug = productRepository.findBySlug;
    const originalCreate = productRepository.create;
    const originalMigrate = imageMigrationService.migrateRowImages;

    const createdItems = [];

    // Mocks
    productRepository.findBySku = async () => null;
    productRepository.findBySlug = async () => null;
    productRepository.create = async (data) => {
      createdItems.push(data);
      return { id: 'uuid-1', ...data };
    };
    imageMigrationService.migrateRowImages = async (urls) => ({
      success: true,
      mainImageUrl: 'https://res.cloudinary.com/demo/imported.jpg',
      images: [{ url: 'https://res.cloudinary.com/demo/imported.jpg', displayOrder: 1 }],
    });

    try {
      const headers = ['name', 'sku', 'brand', 'mainImageUrl'];
      const row1 = ['Handmade Ceramic Mug', 'MUG-001', 'Atelier', 'https://example.com/mug.jpg'];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([headers, row1]);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      const file = { buffer, originalname: 'mugs.xlsx' };
      const defaults = {
        categoryId: 'cat-uuid-default',
        price: 450,
        duplicateStrategy: 'skip',
      };

      const result = await bulkImportService.importSingleFile(file, defaults);

      assert.equal(result.total, 1);
      assert.equal(result.created, 1);
      assert.equal(result.failed, 0);
      assert.equal(createdItems.length, 1);
      assert.equal(createdItems[0].name, 'Handmade Ceramic Mug');
      assert.equal(createdItems[0].price, 450);
      assert.equal(createdItems[0].categoryId, 'cat-uuid-default');
      assert.equal(createdItems[0].images[0].url, 'https://res.cloudinary.com/demo/imported.jpg');
    } finally {
      productRepository.findBySku = originalFindBySku;
      productRepository.findBySlug = originalFindBySlug;
      productRepository.create = originalCreate;
      imageMigrationService.migrateRowImages = originalMigrate;
    }
  });

  test('importSingleFile respects duplicateStrategy "skip"', async () => {
    const originalFindBySku = productRepository.findBySku;
    const originalCreate = productRepository.create;

    productRepository.findBySku = async (sku) => ({ id: 'existing-id', sku });
    productRepository.create = async () => assert.fail('Create should not be called when skipped');

    try {
      const headers = ['name', 'sku', 'brand'];
      const row = ['Existing Mug', 'DUP-SKU-001', 'Atelier'];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([headers, row]);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      const file = { buffer, originalname: 'dup.xlsx' };
      const result = await bulkImportService.importSingleFile(file, {
        categoryId: 'cat-1',
        price: 200,
        duplicateStrategy: 'skip',
      });

      assert.equal(result.total, 1);
      assert.equal(result.created, 0);
      assert.equal(result.skipped, 1);
      assert.equal(result.failed, 0);
    } finally {
      productRepository.findBySku = originalFindBySku;
      productRepository.create = originalCreate;
    }
  });

  test('importSingleFile respects duplicateStrategy "update"', async () => {
    const originalFindBySku = productRepository.findBySku;
    const originalUpdate = productRepository.update;

    let updatedPayload = null;
    productRepository.findBySku = async (sku) => ({ id: 'existing-id', sku, name: 'Old Name' });
    productRepository.update = async (id, data) => {
      updatedPayload = { id, data };
      return { id, ...data };
    };

    try {
      const headers = ['name', 'sku', 'brand', 'description'];
      const row = ['Updated Name', 'DUP-SKU-001', 'Atelier', 'New updated description'];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([headers, row]);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      const file = { buffer, originalname: 'update.xlsx' };
      const result = await bulkImportService.importSingleFile(file, {
        duplicateStrategy: 'update',
      });

      assert.equal(result.total, 1);
      assert.equal(result.created, 0);
      assert.equal(result.updated, 1);
      assert.equal(result.skipped, 0);
      assert.equal(updatedPayload.data.name, 'Updated Name');
      assert.equal(updatedPayload.data.description, 'New updated description');
    } finally {
      productRepository.findBySku = originalFindBySku;
      productRepository.update = originalUpdate;
    }
  });

  test('importMultipleFiles aggregates grand totals across multiple files', async () => {
    const originalImportSingle = bulkImportService.importSingleFile;

    bulkImportService.importSingleFile = async (file) => {
      if (file.originalname === 'file1.xlsx') {
        return { filename: 'file1.xlsx', sheetName: 'P1', total: 10, created: 8, updated: 0, skipped: 1, failed: 1, errors: [] };
      }
      return { filename: 'file2.xlsx', sheetName: 'P2', total: 5, created: 4, updated: 1, skipped: 0, failed: 0, errors: [] };
    };

    try {
      const files = [
        { buffer: Buffer.from(''), originalname: 'file1.xlsx' },
        { buffer: Buffer.from(''), originalname: 'file2.xlsx' },
      ];

      const res = await bulkImportService.importMultipleFiles(files, {});

      assert.equal(res.grandTotal.total, 15);
      assert.equal(res.grandTotal.created, 12);
      assert.equal(res.grandTotal.updated, 1);
      assert.equal(res.grandTotal.skipped, 1);
      assert.equal(res.grandTotal.failed, 1);
      assert.equal(res.files.length, 2);
    } finally {
      bulkImportService.importSingleFile = originalImportSingle;
    }
  });
});
