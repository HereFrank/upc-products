import { formatUtcIso, parseStrictUtcIsoDate } from '../../../common/validation/date.validator';

describe('date.validator', () => {
  describe('parseStrictUtcIsoDate', () => {
    it('parses valid strict UTC ISO-8601 timestamps', () => {
      const parsed = parseStrictUtcIsoDate('2026-03-10T15:20:00Z');
      expect(parsed).toBeInstanceOf(Date);
      expect(parsed?.toISOString()).toBe('2026-03-10T15:20:00.000Z');
    });

    it('parses leap-day UTC timestamps on valid leap years', () => {
      const parsed = parseStrictUtcIsoDate('2024-02-29T23:59:59Z');
      expect(parsed?.toISOString()).toBe('2024-02-29T23:59:59.000Z');
    });

    it('rejects impossible calendar dates like 2026-02-30T10:00:00Z', () => {
      expect(parseStrictUtcIsoDate('2026-02-30T10:00:00Z')).toBeNull();
      expect(parseStrictUtcIsoDate('2025-02-29T10:00:00Z')).toBeNull();
      expect(parseStrictUtcIsoDate('2026-13-01T10:00:00Z')).toBeNull();
    });

    it('rejects non-ISO formats, timezone offsets, and invalid time parts', () => {
      expect(parseStrictUtcIsoDate('15/03/2026 10:00')).toBeNull();
      expect(parseStrictUtcIsoDate('2026-03-10T15:20:00-06:00')).toBeNull();
      expect(parseStrictUtcIsoDate('2026-03-10T24:00:00Z')).toBeNull();
      expect(parseStrictUtcIsoDate('')).toBeNull();
    });
  });

  describe('formatUtcIso', () => {
    it('formats a Date as UTC ISO-8601 without milliseconds', () => {
      const date = new Date('2026-03-10T15:20:00.456Z');
      expect(formatUtcIso(date)).toBe('2026-03-10T15:20:00Z');
    });

    it('throws RangeError for an invalid Date', () => {
      expect(() => formatUtcIso(new Date('invalid'))).toThrow(RangeError);
    });
  });
});
