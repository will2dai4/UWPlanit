const SEASONS: Record<string, string> = { "1": "Winter", "5": "Spring", "9": "Fall" };

/**
 * Convert a UW term code to a readable name, e.g. "1269" -> "Fall 2026".
 * The first three digits are the years since 1900 and the last is the starting month.
 * Anything that isn't a valid term code is returned unchanged.
 */
export function formatTermCode(code: string): string {
  const match = /^(\d{3})([159])$/.exec(code);
  if (!match) return code;
  return `${SEASONS[match[2]]} ${1900 + Number(match[1])}`;
}
