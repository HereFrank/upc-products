/**
 * Formats an ISO-8601 UTC timestamp deterministically as "YYYY-MM-DD HH:mm:ss UTC".
 */
export function formatUtcDateTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }

  const iso = parsed.toISOString();
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 19);
  return `${datePart} ${timePart} UTC`;
}
