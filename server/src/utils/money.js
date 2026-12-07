// Convert a decimal money string into integer minor units.
//
// Example:
// "1500.25" becomes 150025.
//
// Integer storage avoids floating-point rounding problems.

export function toMinor(value) {
  // Require a string with at most two decimal places.
  if (
    typeof value !== "string" ||
    !/^\d{1,7}(\.\d{1,2})?$/.test(value)
  ) {
    throw new Error("Invalid monetary amount");
  }

  const [whole, fraction = ""] = value.split(".");

  const amount =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  // Keep values inside the permitted database range.
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > 999999999
  ) {
    throw new Error("Amount outside permitted range");
  }

  return amount;
}

// Convert stored minor units into farmer-friendly KES.
export function formatMoney(amountMinor) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
  }).format(Number(amountMinor) / 100);
}