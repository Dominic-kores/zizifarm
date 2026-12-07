// Must match BULK_LIMIT in server/src/routes/animals.js.
export const BULK_LIMIT = 200;

// Sequential tags such as SHP-001 … SHP-100. Numbers are zero-padded to
// the width of the largest one so the tags sort correctly.
export function generateTags(prefix, start, count) {
  const width = String(start + count - 1).length;

  return Array.from(
    { length: count },
    (_, index) =>
      `${prefix}${String(start + index).padStart(width, "0")}`
  );
}
