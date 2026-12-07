// Convert integer minor units into Kenyan shillings.
export function money(amountMinor = 0) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
  }).format(Number(amountMinor) / 100);
}

// Format livestock populations and production quantities.
export function number(value = 0) {
  return new Intl.NumberFormat("en-KE", {
    maximumFractionDigits: 3,
  }).format(Number(value));
}

// Display dates consistently using Kenya's timezone.
export function dateTime(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date) + " EAT";
}

// Convert Kenya-local form dates into UTC timestamps.
export function kenyaToISO(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)
  ) {
    throw new Error("Invalid Kenya-local date and time");
  }

  const date = new Date(`${value}+03:00`);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date");
  }

  return date.toISOString();
}

// Convert database enums into readable labels.
export function readable(value = "") {
  return String(value)
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Generate navigation paths for independent farm workspaces.
export function farmPath(farmId, page = "") {
  return `/farms/${farmId}${page ? `/${page}` : ""}`;
}