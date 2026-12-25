import * as XLSX from 'xlsx';

/**
 * Normalizes a header string for case-insensitive, whitespace-agnostic comparison.
 * e.g. "Model Name" -> "modelname", "Seller SKU ID" -> "sellerskuid"
 * @param {string|any} header
 * @returns {string}
 */
export const normalizeHeader = (header) => {
  if (header === null || header === undefined) return '';
  return String(header)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, '');
};

/**
 * Common column aliases mapping normalized header -> standard key
 */
const ALIAS_MAP = {
  // Name
  name: 'name',
  productname: 'name',
  title: 'name',
  modelname: 'name',
  itemname: 'name',

  // SKU
  sku: 'sku',
  sellersku: 'sku',
  skuid: 'sku',
  sellerskuid: 'sku',
  itemcode: 'sku',
  flipkartserialnumber: 'skuFallback',

  // Brand
  brand: 'brand',
  brandname: 'brand',
  manufacturer: 'brand',

  // Description
  description: 'description',
  productdescription: 'description',
  details: 'description',
  about: 'description',

  // Short description / Key features
  shortdescription: 'shortDescription',
  keyfeatures: 'shortDescription',
  summary: 'shortDescription',
  highlights: 'shortDescription',
  features: 'shortDescription',

  // Price & Costs
  price: 'price',
  sellingprice: 'price',
  mrp: 'price',
  listprice: 'price',
  ourprice: 'price',
  compareprice: 'comparePrice',
  compareatprice: 'comparePrice',
  originalprice: 'comparePrice',
  regularprice: 'comparePrice',
  costprice: 'costPrice',
  purchaseprice: 'costPrice',

  // Shipping / Dimensions
  weight: 'weight',
  productweight: 'weight',
  netweight: 'weight',
  quantity: 'weight',
  quantitymeasuringunit: 'quantityUnit',
  length: 'length',
  productlength: 'length',
  breadth: 'breadth',
  width: 'breadth',
  productwidth: 'breadth',
  height: 'height',
  productheight: 'height',

  // Category
  categoryname: 'categoryName',
  category: 'categoryName',
  productcategory: 'categoryName',

  // Flags
  isactive: 'isActive',
  active: 'isActive',
  status: 'isActive',
  isfeatured: 'isFeatured',
  featured: 'isFeatured',

  // Primary image
  mainimageurl: 'mainImageUrl',
  imageurl: 'mainImageUrl',
  image: 'mainImageUrl',
  mainimage: 'mainImageUrl',
  imageurl1: 'mainImageUrl',
  primaryimage: 'mainImageUrl',

  // Extra attributes (helpful for composite descriptions)
  idealfor: 'idealFor',
  form: 'form',
  skintype: 'skinType',
  organictype: 'organicType',
  containertype: 'containerType',
  fragrance: 'fragrance',
  ingredients: 'ingredients',
  maximumshelflife: 'shelfLife',
  shelflife: 'shelfLife',
  maximumshelflifemeasuringunit: 'shelfLifeUnit',
  shelflifeunit: 'shelfLifeUnit',
  searchkeywords: 'searchKeywords',
};

// Patterns for secondary images: otherimageurl1..8, imageurl2..9, image2..9
const isSecondaryImageHeader = (normalized) => {
  return (
    /^otherimageurl\d+$/.test(normalized) ||
    /^imageurl[2-9]\d*$/.test(normalized) ||
    /^image[2-9]\d*$/.test(normalized)
  );
};

// Instruction / metadata regex to skip non-product explanation rows
const INSTRUCTION_ROW_REGEX =
  /(used for:|click here|to be filled|limited to|press ctrl|refers to|possible values|single -|multi -|please write few lines|please see the image guidelines|fast validate|catalog qc)/i;

/**
 * Builds composite rich description from extra fields if needed
 */
export const buildCompositeDescription = (baseDesc, extra = {}) => {
  const sections = [];

  if (baseDesc && String(baseDesc).trim()) {
    sections.push(String(baseDesc).trim());
  }

  const details = [];
  if (extra.idealFor) details.push(`• Ideal For: ${String(extra.idealFor).replace(/::/g, ', ')}`);
  if (extra.form) details.push(`• Form: ${extra.form}`);
  if (extra.skinType) details.push(`• Skin Type: ${String(extra.skinType).replace(/::/g, ', ')}`);
  if (extra.organicType) details.push(`• Type: ${extra.organicType}`);
  if (extra.containerType) details.push(`• Container: ${extra.containerType}`);
  if (extra.fragrance) details.push(`• Fragrance: ${String(extra.fragrance).replace(/::/g, ', ')}`);
  if (extra.shelfLife) {
    details.push(`• Shelf Life: ${extra.shelfLife} ${extra.shelfLifeUnit || ''}`.trim());
  }
  if (extra.ingredients) details.push(`• Ingredients: ${extra.ingredients}`);

  if (details.length > 0) {
    sections.push(`Product Details:\n${details.join('\n')}`);
  }

  return sections.join('\n\n') || null;
};

/**
 * Builds formatted short description
 */
export const formatShortDescription = (shortDesc) => {
  if (!shortDesc) return null;
  const str = String(shortDesc).trim();
  if (!str) return null;

  // If separated by double colons e.g. Feature 1::Feature 2
  if (str.includes('::')) {
    return str
      .split('::')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4)
      .map((s) => `• ${s}`)
      .join('\n');
  }

  return str.slice(0, 500);
};

/**
 * Validates whether a string is an HTTP/HTTPS URL and not a dummy placeholder
 */
export const isValidImageUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return false;
  // Ignore dummy template URLs like www.company.com/images/SKUID_image.jpeg
  if (trimmed.includes('company.com/images') || trimmed.includes('SKUID_image')) return false;
  return true;
};

export const excelImportService = {
  /**
   * Parse an Excel file buffer into normalized product rows
   * @param {Buffer} buffer - Excel file buffer
   * @param {string} filename - Original filename for reporting
   * @returns {{ sheetName: string, rows: Array<object>, totalRows: number }}
   */
  parseExcelBuffer: (buffer, filename = 'sheet.xlsx') => {
    const workbook = XLSX.read(buffer, { type: 'buffer' });

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error(`The file "${filename}" contains no worksheets.`);
    }

    // Sheet selection:
    // If workbook has multiple sheets, skip known metadata sheets (Flipkart Summary, Index, etc.)
    const metaSheetNames = ['summary sheet', 'index', 'image guidelines', 'template_version'];
    const chosenSheetName =
      workbook.SheetNames.find((s) => !metaSheetNames.includes(s.toLowerCase().trim())) ||
      workbook.SheetNames[0];

    const worksheet = workbook.Sheets[chosenSheetName];
    if (!worksheet) {
      throw new Error(`Could not access sheet "${chosenSheetName}" in "${filename}".`);
    }

    const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
    if (!rawRows || rawRows.length === 0) {
      return { sheetName: chosenSheetName, rows: [], totalRows: 0 };
    }

    // Find the header row (look within the first 5 rows)
    let headerRowIndex = 0;
    let headerMap = null;

    for (let r = 0; r < Math.min(rawRows.length, 5); r++) {
      const row = rawRows[r];
      if (!Array.isArray(row) || row.length === 0) continue;

      const currentHeaderMap = {};
      let recognizedCount = 0;

      for (let col = 0; col < row.length; col++) {
        const val = row[col];
        const normalized = normalizeHeader(val);
        if (!normalized) continue;

        if (ALIAS_MAP[normalized]) {
          currentHeaderMap[col] = ALIAS_MAP[normalized];
          recognizedCount++;
        } else if (isSecondaryImageHeader(normalized)) {
          currentHeaderMap[col] = 'secondaryImageUrl';
          recognizedCount++;
        }
      }

      // If we recognized at least 2 key columns (e.g., name/sku/brand/price/image), pick this row as header
      if (recognizedCount >= 2) {
        headerRowIndex = r;
        headerMap = currentHeaderMap;
        break;
      }
    }

    // Fallback: If no recognized header found, map headers from row 0
    if (!headerMap) {
      headerRowIndex = 0;
      headerMap = {};
      const row = rawRows[0] || [];
      for (let col = 0; col < row.length; col++) {
        const normalized = normalizeHeader(row[col]);
        if (ALIAS_MAP[normalized]) {
          headerMap[col] = ALIAS_MAP[normalized];
        } else if (isSecondaryImageHeader(normalized)) {
          headerMap[col] = 'secondaryImageUrl';
        }
      }
    }

    const parsedRows = [];

    // Parse data rows starting after headerRowIndex
    for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
      const row = rawRows[i];
      if (!Array.isArray(row) || row.length === 0) continue;

      // Filter out empty rows
      const hasAnyValue = row.some((val) => val !== null && val !== undefined && String(val).trim() !== '');
      if (!hasAnyValue) continue;

      // Check for instruction/template metadata row
      const textSample = row.slice(0, 15).map((v) => String(v || '')).join(' ');
      if (INSTRUCTION_ROW_REGEX.test(textSample)) {
        continue;
      }

      // Extract row data using headerMap
      const rawData = {
        name: null,
        sku: null,
        skuFallback: null,
        brand: null,
        description: null,
        shortDescription: null,
        price: null,
        comparePrice: null,
        costPrice: null,
        weight: null,
        length: null,
        breadth: null,
        height: null,
        categoryName: null,
        isActive: undefined,
        isFeatured: undefined,
        mainImageUrl: null,
        imageUrls: [],
        extra: {},
      };

      for (let col = 0; col < row.length; col++) {
        const fieldKey = headerMap[col];
        if (!fieldKey) continue;

        const val = row[col];
        if (val === null || val === undefined || String(val).trim() === '') continue;

        const strVal = String(val).trim();

        if (fieldKey === 'secondaryImageUrl') {
          if (isValidImageUrl(strVal)) {
            rawData.imageUrls.push(strVal);
          }
        } else if (fieldKey === 'mainImageUrl') {
          if (isValidImageUrl(strVal)) {
            rawData.mainImageUrl = strVal;
            // Prepend main image to imageUrls
            rawData.imageUrls.unshift(strVal);
          }
        } else if (
          [
            'idealFor',
            'form',
            'skinType',
            'organicType',
            'containerType',
            'fragrance',
            'ingredients',
            'shelfLife',
            'shelfLifeUnit',
            'quantityUnit',
          ].includes(fieldKey)
        ) {
          rawData.extra[fieldKey] = strVal;
        } else {
          rawData[fieldKey] = strVal;
        }
      }

      // Fallback SKU from serial number if SKU is empty
      if (!rawData.sku && rawData.skuFallback) {
        rawData.sku = rawData.skuFallback;
      }

      // Deduplicate images and clean up
      rawData.imageUrls = [...new Set(rawData.imageUrls)];
      if (!rawData.mainImageUrl && rawData.imageUrls.length > 0) {
        rawData.mainImageUrl = rawData.imageUrls[0];
      }

      // Build composite rich description if extra fields are present
      rawData.description = buildCompositeDescription(rawData.description, rawData.extra);
      rawData.shortDescription = formatShortDescription(rawData.shortDescription);

      // Only include rows that have at least some identifiable product info (name or sku)
      if (rawData.name || rawData.sku) {
        parsedRows.push({
          rowNumber: i + 1, // 1-based row number for reporting
          data: rawData,
        });
      }
    }

    return {
      sheetName: chosenSheetName,
      rows: parsedRows,
      totalRows: parsedRows.length,
    };
  },
};

