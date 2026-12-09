import {
  isValidUpcACheckDigit,
  isValidUpcFormat,
  normalizeUpc,
  validateUpc,
} from '../../../common/validation/upc.validator';

describe('upc.validator', () => {
  describe('normalizeUpc', () => {
    it('trims leading and trailing whitespace while preserving leading zeros', () => {
      expect(normalizeUpc(' 863794026546 ')).toBe('863794026546');
      expect(normalizeUpc('  010433218194\t')).toBe('010433218194');
    });
  });

  describe('isValidUpcFormat', () => {
    it('accepts 12 ASCII digits including leading zeros', () => {
      expect(isValidUpcFormat('010433218194')).toBe(true);
      expect(isValidUpcFormat('863794026546')).toBe(true);
    });

    it('rejects 11-digit codes, scientific notation, and non-digit characters', () => {
      expect(isValidUpcFormat('10433218194')).toBe(false);
      expect(isValidUpcFormat('4.24E+11')).toBe(false);
      expect(isValidUpcFormat('32871O122691')).toBe(false);
    });
  });

  describe('isValidUpcACheckDigit', () => {
    it('accepts valid UPC-A check digits including leading-zero codes', () => {
      expect(isValidUpcACheckDigit('010433218194')).toBe(true);
      expect(isValidUpcACheckDigit('863794026546')).toBe(true);
    });

    it('rejects invalid UPC-A check digits and malformed codes', () => {
      expect(isValidUpcACheckDigit('600133890832')).toBe(false);
      expect(isValidUpcACheckDigit('10433218194')).toBe(false);
    });
  });

  describe('validateUpc', () => {
    it('normalizes whitespace and preserves leading zeros for valid UPCs', () => {
      expect(validateUpc(' 863794026546 ')).toEqual({
        valid: true,
        value: '863794026546',
      });
      expect(validateUpc('010433218194')).toEqual({
        valid: true,
        value: '010433218194',
      });
    });

    it('rejects empty, 11-digit, scientific notation, letter-O, and bad check-digit UPCs with clear reasons', () => {
      expect(validateUpc('')).toEqual({
        valid: false,
        reason: expect.any(String),
      });
      expect(validateUpc('10433218194')).toEqual({
        valid: false,
        reason: expect.stringContaining('12'),
      });
      expect(validateUpc('4.24E+11')).toEqual({
        valid: false,
        reason: expect.stringContaining('12'),
      });
      expect(validateUpc('32871O122691')).toEqual({
        valid: false,
        reason: expect.stringContaining('12'),
      });
      expect(validateUpc('600133890832')).toEqual({
        valid: false,
        reason: expect.stringContaining('check digit'),
      });
    });
  });
});
