const UPC_FORMAT_REGEX = /^\d{12}$/;

export interface UpcValidationSuccess {
  valid: true;
  value: string;
}

export interface UpcValidationFailure {
  valid: false;
  message: string;
}

export type UpcValidationResult = UpcValidationSuccess | UpcValidationFailure;

/**
 * Trims surrounding whitespace while preserving leading zeros on UPC strings.
 */
export function normalizeUpc(raw: string): string {
  return raw.trim();
}

/**
 * Checks whether a UPC string contains strictly 12 ASCII digits.
 */
export function isValidUpcFormat(upc: string): boolean {
  return UPC_FORMAT_REGEX.test(upc);
}

/**
 * Validates the GS1 mod-10 check digit on a 12-digit UPC-A code.
 */
export function isValidUpcACheckDigit(upc: string): boolean {
  if (!isValidUpcFormat(upc)) {
    return false;
  }

  let oddSum = 0;
  let evenSum = 0;

  for (let index = 0; index < 11; index += 1) {
    const digit = upc.charCodeAt(index) - 48;
    if (index % 2 === 0) {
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
 * Validates a raw UPC input for format and mod-10 check digit with Spanish user messages.
 */
export function validateUpc(raw: string): UpcValidationResult {
  const normalized = normalizeUpc(raw);

  if (normalized.length === 0) {
    return {
      valid: false,
      message: "El código UPC es obligatorio.",
    };
  }

  if (!isValidUpcFormat(normalized)) {
    return {
      valid: false,
      message: "El código UPC debe tener exactamente 12 dígitos numéricos.",
    };
  }

  if (!isValidUpcACheckDigit(normalized)) {
    return {
      valid: false,
      message: "El dígito verificador UPC-A (módulo 10) no es válido.",
    };
  }

  return {
    valid: true,
    value: normalized,
  };
}
