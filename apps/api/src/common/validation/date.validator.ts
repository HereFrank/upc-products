const STRICT_UTC_ISO_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;

/**
 * Parses a strict `YYYY-MM-DDTHH:mm:ssZ` UTC timestamp and verifies real calendar validity.
 * Returns `null` when format, bounds, or calendar rollover validation fails.
 */
export function parseStrictUtcIsoDate(raw: string): Date | null {
  const trimmed = raw.trim();
  const match = STRICT_UTC_ISO_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day, hour, minute, second));

  if (
    Number.isNaN(candidate.getTime()) ||
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day ||
    candidate.getUTCHours() !== hour ||
    candidate.getUTCMinutes() !== minute ||
    candidate.getUTCSeconds() !== second
  ) {
    return null;
  }

  return candidate;
}

/**
 * Formats a valid Date into strict `YYYY-MM-DDTHH:mm:ssZ` UTC ISO-8601 without milliseconds.
 */
export function formatUtcIso(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid Date passed to formatUtcIso');
  }

  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
