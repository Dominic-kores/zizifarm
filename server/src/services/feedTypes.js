// Common feeds on Kenyan livestock farms, offered as suggestions.
// The Feeds form saves the chosen name at the start of the notes,
// as "<feed> — <notes>", which is how analytics finds the feed type.
export const FEED_TYPES = [
  "Dairy meal",
  "Hay",
  "Napier grass",
  "Silage",
  "Maize germ",
  "Mineral lick",
  "Chick mash",
  "Growers mash",
  "Layers mash",
  "Broiler starter",
  "Broiler finisher",
  "Pig creep feed",
  "Sow and weaner meal",
  "Pig finisher",
];

const known = new Map(FEED_TYPES.map((name) => [name.toLowerCase(), name]));

// Work out the feed type from a record's notes.
export function feedType(notes) {
  const text = (notes || "").trim();

  if (!text) return "Not specified";

  const head = text.split(" — ")[0].trim();

  if (known.has(head.toLowerCase())) return known.get(head.toLowerCase());

  // A typed feed name from the Feeds form, e.g. "Brewers waste — ...".
  if (text.includes(" — ") && head.length <= 80) return head;

  return "Not specified";
}
