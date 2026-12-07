// Normalize different Kenyan phone number formats.
//
// 0712345678   -> +254712345678
// 254712345678 -> +254712345678

export function normalizePhone(value) {
  return value
    .trim()
    .replace(/[\s-]/g, "")
    .replace(/^0/, "+254")
    .replace(/^254/, "+254");
}