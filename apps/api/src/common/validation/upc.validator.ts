const UPC_FORMAT_REGEX = /^\d{12}$/;

/**
 * Validated UPC-A result with normalized 12-digit string.
 */
export interface UpcValidationSuccess {
  valid: true;
  value: string;
}

/**
 * Rejected UPC-A result with a human-readable reason.
 */
export interface UpcValidationFailure {
  valid: false;
  reason: string;
}

export type UpcValidationResult = UpcValidationSuccess | UpcValidationFailure;

/**
 * Normalizes a raw UPC input by trimming surrounding whitespace while preserving leading zeros.
 */
export function normalizeUpc(raw: string): string {
  return raw.trim();
}

/**
 * Checks whether a UPC string is strictly 12 ASCII digits.
 */
export function isValidUpcFormat(upc: string): boolean {
  return UPC_FORMAT_REGEX.test(upc);
}

/**
 * Validates the GS1 mod-10 UPC-A check digit on a 12-digit UPC string.
 */
export function isValidUpcACheckDigit(upc: string): boolean {
  if (!isValidUpcFormat(upc)) {
    return false;
  }

  let oddSum = 0;
  let evenSum = 0;

  for (let i = 0; i < 11; i += 1) {
    const digit = upc.charCodeAt(i) - 48;
    if (i % 2 === 0) {
      oddSum += digit;
    } else {
      evenSum += digit;
    }
  }

  const total = oddSum * 3 + evenSum;
  const expectedCheckDigit = (10 - (total % 10)) % 10;
  const actualCheckDigit = upc.charCodeAt(11) - 48;

  return actualCheckDigit === expectedCheckDigit;
}

/**
 * Normalizes and validates a raw UPC string for format and UPC-A check digit.
 */
export function validateUpc(raw: string): UpcValidationResult {
  const normalized = normalizeUpc(raw);

  if (normalized.length === 0) {
    return { valid: false, reason: 'UPC code is required' };
  }

  if (!isValidUpcFormat(normalized)) {
    return {
      valid: false,
      reason: 'UPC code must be exactly 12 ASCII digits',
    };
  }

  if (!isValidUpcACheckDigit(normalized)) {
    return { valid: false, reason: 'UPC-A check digit is invalid' };
  }

  return { valid: true, value: normalized };
}
