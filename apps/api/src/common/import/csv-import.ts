import { parse } from 'csv-parse/sync';
import { parseStrictUtcIsoDate } from '../validation/date.validator';
import { validateUpc } from '../validation/upc.validator';

const EXPECTED_HEADERS = [
  'Id',
  'UpcDescription',
  'UpcCode',
  'CategoryCode',
  'SubCategoryCode',
  'DateAdded',
  'UpdatedDate',
  'AddedBy',
  'ModifiedBy',
] as const;

const EXPECTED_COLUMN_COUNT = EXPECTED_HEADERS.length;

interface CsvInfoMetadata {
  lines: number;
}

interface CsvInfoRow {
  info: CsvInfoMetadata;
  record: string[];
}

/**
 * Validated sub-category mapping derived from accepted CSV rows.
 */
export interface ParsedSubCategory {
  code: string;
  categoryCode: string;
}

/**
 * Validated product record ready for persistence.
 */
export interface ParsedCsvProduct {
  line: number;
  sourceId: number | null;
  upcDescription: string;
  upcCode: string;
  categoryCode: string;
  subCategoryCode: string;
  dateAdded: Date;
  updatedDate: Date;
  addedBy: string;
  modifiedBy: string;
}

/**
 * Traceable record of a rejected CSV row.
 */
export interface RejectedCsvRow {
  line: number;
  sourceId: number | null;
  upcCode: string;
  reason: string;
}

/**
 * Aggregate counts returned by `parseProductsCsv`.
 */
export interface CsvImportSummary {
  totalRows: number;
  validRows: number;
  rejectedRows: number;
  categoriesCount: number;
  subCategoriesCount: number;
}

/**
 * Complete result of parsing and validating a products CSV payload.
 */
export interface CsvImportResult {
  categories: string[];
  subCategories: ParsedSubCategory[];
  products: ParsedCsvProduct[];
  rejected: RejectedCsvRow[];
  summary: CsvImportSummary;
}

function parseSourceId(rawId: string): number | null {
  if (!/^\d+$/.test(rawId)) {
    return null;
  }

  return Number.parseInt(rawId, 10);
}

function assertValidHeader(csvContent: string): void {
  const headerRows = parse(csvContent, {
    bom: true,
    to_line: 1,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as string[][];

  if (headerRows.length === 0) {
    throw new Error('CSV header row is missing');
  }

  const actualHeader = headerRows[0].map((cell: string) => cell.trim());
  const matches =
    actualHeader.length === EXPECTED_COLUMN_COUNT &&
    EXPECTED_HEADERS.every((expected, idx) => actualHeader[idx] === expected);

  if (!matches) {
    throw new Error(
      `Invalid CSV header. Expected: ${EXPECTED_HEADERS.join(',')}`,
    );
  }
}

function rejectRow(
  rejected: RejectedCsvRow[],
  line: number,
  sourceId: number | null,
  upcCode: string,
  reason: string,
): void {
  rejected.push({ line, sourceId, upcCode, reason });
}

/**
 * Parses and validates an RFC-4180 products CSV string without aborting on invalid rows.
 */
export function parseProductsCsv(csvContent: string): CsvImportResult {
  assertValidHeader(csvContent);

  const rawRows = parse(csvContent, {
    bom: true,
    from_line: 2,
    skip_empty_lines: true,
    relax_column_count: true,
    info: true,
  }) as unknown as CsvInfoRow[];

  const categories = new Set<string>();
  const subCategories = new Map<string, string>();
  const seenUpcs = new Set<string>();
  const products: ParsedCsvProduct[] = [];
  const rejected: RejectedCsvRow[] = [];

  for (const entry of rawRows) {
    const line = entry.info.lines;
    const cells = entry.record.map((cell) => cell.trim());
    const rawId = cells[0] ?? '';
    const sourceId = parseSourceId(rawId);
    const rawUpcCode = cells[2] ?? '';

    if (cells.length !== EXPECTED_COLUMN_COUNT) {
      rejectRow(
        rejected,
        line,
        sourceId,
        rawUpcCode,
        `Expected ${EXPECTED_COLUMN_COUNT} columns, got ${cells.length}`,
      );
      continue;
    }

    const upcDescription = cells[1];
    const categoryCode = cells[3].toUpperCase();
    const subCategoryCode = cells[4].toUpperCase();
    const rawDateAdded = cells[5];
    const rawUpdatedDate = cells[6];
    const addedBy = cells[7];
    const modifiedBy = cells[8];

    if (rawId !== '' && sourceId === null) {
      rejectRow(rejected, line, null, rawUpcCode, 'Id must be a valid integer');
      continue;
    }

    if (!upcDescription) {
      rejectRow(
        rejected,
        line,
        sourceId,
        rawUpcCode,
        'UpcDescription is required',
      );
      continue;
    }

    if (!categoryCode) {
      rejectRow(
        rejected,
        line,
        sourceId,
        rawUpcCode,
        'CategoryCode is required',
      );
      continue;
    }

    if (!subCategoryCode) {
      rejectRow(
        rejected,
        line,
        sourceId,
        rawUpcCode,
        'SubCategoryCode is required',
      );
      continue;
    }

    if (!addedBy) {
      rejectRow(rejected, line, sourceId, rawUpcCode, 'AddedBy is required');
      continue;
    }

    if (!modifiedBy) {
      rejectRow(rejected, line, sourceId, rawUpcCode, 'ModifiedBy is required');
      continue;
    }

    const upcResult = validateUpc(rawUpcCode);
    if (!upcResult.valid) {
      rejectRow(rejected, line, sourceId, rawUpcCode, upcResult.reason);
      continue;
    }

    if (!subCategoryCode.startsWith(`${categoryCode}-`)) {
      rejectRow(
        rejected,
        line,
        sourceId,
        upcResult.value,
        `CategoryCode (${categoryCode}) and SubCategoryCode (${subCategoryCode}) prefix mismatch`,
      );
      continue;
    }

    const existingCategory = subCategories.get(subCategoryCode);
    if (existingCategory && existingCategory !== categoryCode) {
      rejectRow(
        rejected,
        line,
        sourceId,
        upcResult.value,
        `SubCategoryCode (${subCategoryCode}) mapped to conflicting CategoryCode (${categoryCode} vs ${existingCategory})`,
      );
      continue;
    }

    const dateAdded = parseStrictUtcIsoDate(rawDateAdded);
    if (!dateAdded) {
      rejectRow(
        rejected,
        line,
        sourceId,
        upcResult.value,
        `DateAdded is invalid UTC ISO-8601 date: "${rawDateAdded}"`,
      );
      continue;
    }

    const updatedDate = parseStrictUtcIsoDate(rawUpdatedDate);
    if (!updatedDate) {
      rejectRow(
        rejected,
        line,
        sourceId,
        upcResult.value,
        `UpdatedDate is invalid UTC ISO-8601 date: "${rawUpdatedDate}"`,
      );
      continue;
    }

    if (updatedDate.getTime() < dateAdded.getTime()) {
      rejectRow(
        rejected,
        line,
        sourceId,
        upcResult.value,
        'UpdatedDate cannot be earlier than DateAdded',
      );
      continue;
    }

    if (seenUpcs.has(upcResult.value)) {
      rejectRow(
        rejected,
        line,
        sourceId,
        upcResult.value,
        `Duplicate UpcCode in CSV: ${upcResult.value}`,
      );
      continue;
    }

    seenUpcs.add(upcResult.value);
    categories.add(categoryCode);
    subCategories.set(subCategoryCode, categoryCode);
    products.push({
      line,
      sourceId,
      upcDescription,
      upcCode: upcResult.value,
      categoryCode,
      subCategoryCode,
      dateAdded,
      updatedDate,
      addedBy,
      modifiedBy,
    });
  }

  const categoryList = Array.from(categories);
  const subCategoryList: ParsedSubCategory[] = Array.from(
    subCategories.entries(),
  ).map(([code, categoryCode]) => ({ code, categoryCode }));

  return {
    categories: categoryList,
    subCategories: subCategoryList,
    products,
    rejected,
    summary: {
      totalRows: rawRows.length,
      validRows: products.length,
      rejectedRows: rejected.length,
      categoriesCount: categoryList.length,
      subCategoriesCount: subCategoryList.length,
    },
  };
}
