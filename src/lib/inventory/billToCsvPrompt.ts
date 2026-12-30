/**
 * Zero-cost client-side AI Wholesale Bill & Messy List -> CSV helper (US-48).
 * Single source of truth for Bulk Import CSV headers, prompt generation,
 * forgiving RFC-4180-style CSV parsing, duplicate detection, and master reconciliation.
 */

export const BULK_IMPORT_CSV_HEADERS = [
  'nameEn',
  'categoryId',
  'unit',
  'brand',
  'barcode',
  'mrp',
  'sellingPrice',
  'stockQty',
  'masterItemId',
] as const;

export type BulkImportHeader = (typeof BULK_IMPORT_CSV_HEADERS)[number];

export interface CanonicalCategoryOption {
  id: string;
  nameEn: string;
}

export interface ExistingShelfRef {
  id: string;
  masterItemId?: string;
  barcode?: string;
  nameEn: string;
}

export interface MasterReconcileCandidate {
  id: string;
  barcode?: string;
  nameEn: string;
  categoryId?: string;
  brand?: string;
  unit?: string;
  imageUrl?: string;
  hasVerifiedImage?: boolean;
}

export type BillRowStatus = 'ready' | 'warning' | 'error';

export type BillRowIssueCode =
  | 'missing_name'
  | 'invalid_selling_price'
  | 'selling_above_mrp'
  | 'missing_mrp'
  | 'unknown_category'
  | 'duplicate_in_paste'
  | 'already_on_shelf';

export interface ParsedBillCsvRow {
  rowId: string;
  nameEn: string;
  categoryId: string;
  unit: string;
  brand: string;
  barcode: string;
  mrp: string;
  sellingPrice: string;
  stockQty: string;
  masterItemId: string;
  matchedImageUrl?: string;
  matchedHasVerifiedImage?: boolean;
  status: BillRowStatus;
  errors: BillRowIssueCode[];
  warnings: BillRowIssueCode[];
  isDuplicate: boolean;
}

const MAX_CHATGPT_QUERY_CHARS = 1800;

/**
 * Builds a concise, copy-ready prompt dynamically referencing HyloDirect's
 * exact Bulk Import CSV headers and canonical category IDs.
 */
export function buildBillToCsvPrompt(categories: CanonicalCategoryOption[]): string {
  const headerLine = BULK_IMPORT_CSV_HEADERS.join(',');
  const catList =
    categories.length > 0
      ? categories
          .slice(0, 30)
          .map((c) => c.id)
          .join(', ')
      : 'groceries, dairy, snacks, beverages, personal-care, home-care';

  return [
    'Read the attached wholesale bill photo, handwritten register, or messy product list.',
    `Output ONLY valid CSV with this exact header row: ${headerLine}`,
    `Use categoryId ONLY from: ${catList}`,
    'Rules:',
    '1. Do NOT invent barcodes, MRP, or selling prices. Leave illegible cells blank.',
    '2. Quote any field containing a comma (e.g. "Tata Salt, Vacuum").',
    '3. Keep unit short (e.g. 500 g, 1 kg, 1 L, 12 pcs). Leave masterItemId blank.',
    '4. Output no explanations, no markdown notes, only the CSV rows.',
  ].join('\n');
}

/**
 * Mirrors US-24 Open ChatGPT URL helper with safe URL length cap.
 */
export function buildBillChatGptUrl(prompt: string): string {
  const trimmed = prompt.trim().slice(0, MAX_CHATGPT_QUERY_CHARS);
  return `https://chatgpt.com/?q=${encodeURIComponent(trimmed)}`;
}

/**
 * Parses a single CSV line handling double-quoted fields containing commas and escaped quotes.
 */
export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

const HEADER_ALIASES: Record<string, BulkImportHeader> = {
  nameen: 'nameEn',
  name: 'nameEn',
  productname: 'nameEn',
  product: 'nameEn',
  item: 'nameEn',
  itemname: 'nameEn',
  categoryid: 'categoryId',
  category: 'categoryId',
  unit: 'unit',
  packsize: 'unit',
  size: 'unit',
  brand: 'brand',
  barcode: 'barcode',
  ean: 'barcode',
  upc: 'barcode',
  mrp: 'mrp',
  sellingprice: 'sellingPrice',
  price: 'sellingPrice',
  rate: 'sellingPrice',
  saleprice: 'sellingPrice',
  stockqty: 'stockQty',
  stock: 'stockQty',
  qty: 'stockQty',
  quantity: 'stockQty',
  masteritemid: 'masterItemId',
  sku: 'masterItemId',
};

function normalizeHeaderKey(raw: string): BulkImportHeader | null {
  const clean = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  return HEADER_ALIASES[clean] ?? null;
}

function normalizeNameKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9\u0C80-\u0CFF]+/g, ' ').trim();
}

function cleanNumericStr(raw: string): string {
  return raw.replace(/[₹,\s]/g, '').replace(/^(?:rs\.?|inr)/i, '').trim();
}

function stripAiChatterAndFences(rawText: string): string[] {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return [];

  // Prefer fenced CSV block if AI wrapped its answer in ```csv ... ```
  const fencedMatch = trimmed.match(/```(?:csv|txt)?\s*([\s\S]*?)```/i);
  const body = fencedMatch ? fencedMatch[1] : trimmed.replace(/```/g, '');

  return body
    .split(/\r?\n/)
    .map((line) => line.replace(/^`+|`+$/g, '').trim())
    .filter((line) => line.length > 0 && line.includes(','));
}

export function revalidateBillRows(
  rows: Array<Omit<ParsedBillCsvRow, 'status' | 'errors' | 'warnings' | 'isDuplicate'>>,
  categories: CanonicalCategoryOption[],
  existingShelf: ExistingShelfRef[],
  loadedMasters: MasterReconcileCandidate[] = []
): ParsedBillCsvRow[] {
  const validCatIds = new Set(categories.map((c) => c.id.toLowerCase()));
  const shelfBarcodes = new Set(
    existingShelf
      .map((s) => (s.barcode || '').replace(/\D/g, ''))
      .filter((b) => b.length >= 6)
  );
  const shelfMasterIds = new Set(
    existingShelf.map((s) => (s.masterItemId || '').trim()).filter(Boolean)
  );
  const shelfNames = new Set(
    existingShelf.map((s) => normalizeNameKey(s.nameEn)).filter((n) => n.length >= 3)
  );

  const masterByBarcode = new Map<string, MasterReconcileCandidate>();
  const masterByName = new Map<string, MasterReconcileCandidate>();
  for (const m of loadedMasters) {
    const bc = (m.barcode || '').replace(/\D/g, '');
    if (bc.length >= 6) masterByBarcode.set(bc, m);
    const nk = normalizeNameKey(m.nameEn);
    if (nk.length >= 3) masterByName.set(nk, m);
  }

  const seenBarcodes = new Set<string>();
  const seenNames = new Set<string>();
  const seenMasters = new Set<string>();

  return rows.map((base) => {
    const errors: BillRowIssueCode[] = [];
    const warnings: BillRowIssueCode[] = [];
    let isDuplicate = false;

    const cleanBarcode = base.barcode.replace(/\D/g, '');
    const nameKey = normalizeNameKey(base.nameEn);

    // Optional zero-scan reconciliation against already-loaded master items
    let masterItemId = base.masterItemId.trim();
    let matchedImageUrl = base.matchedImageUrl;
    let matchedHasVerifiedImage = base.matchedHasVerifiedImage;
    let categoryId = base.categoryId.trim();
    let brand = base.brand.trim();
    let unit = base.unit.trim();

    if (!masterItemId) {
      const match =
        (cleanBarcode.length >= 6 ? masterByBarcode.get(cleanBarcode) : undefined) ||
        (nameKey.length >= 3 ? masterByName.get(nameKey) : undefined);
      if (match) {
        masterItemId = match.id;
        matchedImageUrl = match.imageUrl;
        matchedHasVerifiedImage = match.hasVerifiedImage;
        if (!categoryId && match.categoryId) categoryId = match.categoryId;
        if (!brand && match.brand) brand = match.brand;
        if (!unit && match.unit) unit = match.unit;
      }
    }

    if (!base.nameEn.trim() && !masterItemId) {
      errors.push('missing_name');
    }

    const spStr = cleanNumericStr(base.sellingPrice);
    const mrpStr = cleanNumericStr(base.mrp);
    const spNum = spStr ? Number(spStr) : NaN;
    const mrpNum = mrpStr ? Number(mrpStr) : NaN;

    if (!spStr || !Number.isFinite(spNum) || spNum <= 0) {
      errors.push('invalid_selling_price');
    }
    if (!mrpStr) {
      warnings.push('missing_mrp');
    } else if (Number.isFinite(spNum) && Number.isFinite(mrpNum) && spNum > mrpNum) {
      errors.push('selling_above_mrp');
    }

    if (categories.length > 0 && categoryId && !validCatIds.has(categoryId.toLowerCase())) {
      warnings.push('unknown_category');
    } else if (categories.length > 0 && !categoryId && !masterItemId) {
      warnings.push('unknown_category');
    }

    const dupInPaste =
      (cleanBarcode.length >= 6 && seenBarcodes.has(cleanBarcode)) ||
      (masterItemId && seenMasters.has(masterItemId)) ||
      (nameKey.length >= 3 && seenNames.has(nameKey));
    if (dupInPaste) {
      warnings.push('duplicate_in_paste');
      isDuplicate = true;
    }

    const dupOnShelf =
      (cleanBarcode.length >= 6 && shelfBarcodes.has(cleanBarcode)) ||
      (masterItemId && shelfMasterIds.has(masterItemId)) ||
      (nameKey.length >= 3 && shelfNames.has(nameKey));
    if (dupOnShelf) {
      warnings.push('already_on_shelf');
      isDuplicate = true;
    }

    if (cleanBarcode.length >= 6) seenBarcodes.add(cleanBarcode);
    if (masterItemId) seenMasters.add(masterItemId);
    if (nameKey.length >= 3) seenNames.add(nameKey);

    const status: BillRowStatus =
      errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'ready';

    return {
      ...base,
      categoryId,
      brand,
      unit,
      barcode: cleanBarcode || base.barcode.trim(),
      mrp: mrpStr,
      sellingPrice: spStr,
      stockQty: cleanNumericStr(base.stockQty) || '10',
      masterItemId,
      matchedImageUrl,
      matchedHasVerifiedImage,
      status,
      errors,
      warnings,
      isDuplicate,
    };
  });
}

/**
 * Forgiving parser for pasted AI-generated or messy spreadsheet CSV text.
 * Supports both full 9-column header and legacy 4-column `masterItemId,mrp,sellingPrice,stockQty`.
 */
export function parseBillCsvText(
  rawText: string,
  categories: CanonicalCategoryOption[],
  existingShelf: ExistingShelfRef[],
  loadedMasters: MasterReconcileCandidate[] = []
): ParsedBillCsvRow[] {
  const lines = stripAiChatterAndFences(rawText);
  if (lines.length === 0) return [];

  // Find header row (first line containing >=2 recognized header aliases)
  let headerIndex = -1;
  let columnMap: Array<BulkImportHeader | null> = [];

  for (let i = 0; i < Math.min(6, lines.length); i++) {
    const cells = splitCsvLine(lines[i]);
    const mapped = cells.map(normalizeHeaderKey);
    const recognizedCount = mapped.filter(Boolean).length;
    if (recognizedCount >= 2) {
      headerIndex = i;
      columnMap = mapped;
      break;
    }
  }

  const dataLines =
    headerIndex >= 0 ? lines.slice(headerIndex + 1) : lines;

  if (columnMap.length === 0) {
    columnMap = [...BULK_IMPORT_CSV_HEADERS];
  }

  const rawRows: Array<Omit<ParsedBillCsvRow, 'status' | 'errors' | 'warnings' | 'isDuplicate'>> = [];

  for (let i = 0; i < dataLines.length && rawRows.length < 200; i++) {
    const cells = splitCsvLine(dataLines[i]);
    if (cells.every((c) => !c.trim())) continue;

    const record: Record<BulkImportHeader, string> = {
      nameEn: '',
      categoryId: '',
      unit: '',
      brand: '',
      barcode: '',
      mrp: '',
      sellingPrice: '',
      stockQty: '10',
      masterItemId: '',
    };

    for (let c = 0; c < cells.length && c < columnMap.length; c++) {
      const targetKey = columnMap[c];
      if (targetKey) record[targetKey] = cells[c].trim();
    }

    // Skip stray chatter lines that slipped in with a comma
    if (!record.nameEn && !record.masterItemId && !record.sellingPrice) continue;

    rawRows.push({
      rowId: `bill_row_${i}_${Date.now()}`,
      ...record,
    });
  }

  return revalidateBillRows(rawRows, categories, existingShelf, loadedMasters);
}
